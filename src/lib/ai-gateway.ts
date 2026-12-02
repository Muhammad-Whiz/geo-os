import { db } from '@/lib/db'
import { openSecret, sealSecret } from '@/lib/crypto-vault'
import { hasPerm, type Perm } from '@/lib/rbac'
import type { Session } from 'next-auth'

// Provider-independent AI gateway. Design rules (from the platform directive):
// - The platform must not depend on one AI company. Providers are rows in the
//   AiProvider table (kind: zai | gemini | groq | openrouter | openai_compatible)
//   and every key is sealed with AES-256-GCM, never returned by any API.
// - AI interprets; the backend executes. Every tool call runs through the same
//   RBAC permission checks as the normal API surface, under the signed-in user.
// - No CCTV footage or biometric data is ever sent to an AI provider. Tools
//   return metadata only (names, statuses, counts, time windows).

export const AI_KINDS = ['zai', 'gemini', 'groq', 'openrouter', 'openai_compatible'] as const
export type AiKind = (typeof AI_KINDS)[number]

// OpenAI-compatible chat endpoints. Gemini exposes one officially, so the
// same client code drives Gemini, Groq, OpenRouter and any custom gateway.
export const KIND_BASE_URLS: Record<Exclude<AiKind, 'zai'>, string> = {
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  openai_compatible: '', // must come from the provider row's baseUrl
}

export const KIND_DOCS: Record<AiKind, string> = {
  zai: 'Built-in gateway of this deployment. No key required; chat, speech-to-text and text-to-speech come from the platform.',
  gemini: 'Create a key at https://aistudio.google.com/apikey. Model examples: gemini-2.0-flash, gemini-2.5-flash. Check current free-tier limits on the official pricing page.',
  groq: 'Create a key at https://console.groq.com/keys. Model examples: llama-3.3-70b-versatile, meta-llama/llama-4-scout-17b-16e-instruct. Check current free-tier limits on console.groq.com/docs/rate-limits.',
  openrouter: 'Create a key at https://openrouter.ai/keys. Any model id on openrouter.ai/models works; ids ending in :free are free-tier. Check daily caps on the official docs.',
  openai_compatible: 'Any OpenAI-compatible endpoint (vLLM, LM Studio, corporate gateway). Provide the base URL, for example http://host:8000/v1.',
}

export interface GatewayMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface GatewayTool {
  name: string
  description: string
  parameters: Record<string, unknown>
  perm: Perm
}

export interface ToolResult {
  tool: string
  ok: boolean
  result?: unknown
  error?: string
}

export interface GatewayReply {
  content: string
  actions: { type: string; [key: string]: unknown }[]
  toolsUsed: string[]
  provider: string
  providerKind: AiKind
  degraded?: string
}

interface ProviderRow {
  id: string
  name: string
  kind: string
  baseUrl: string | null
  model: string
  enabled: boolean
  priority: number
  apiKeyCipherText: string | null
  apiKeyIv: string | null
  apiKeyTag: string | null
}

export class AiGatewayError extends Error {
  status: number
  constructor(message: string, status = 502) {
    super(message)
    this.status = status
  }
}

export function isAiKind(value: unknown): value is AiKind {
  return typeof value === 'string' && (AI_KINDS as readonly string[]).includes(value)
}

// ---------- provider resolution ----------

export async function resolveProvider(): Promise<ProviderRow | null> {
  const rows = await db.aiProvider.findMany({ where: { enabled: true }, orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }] })
  for (const row of rows) {
    if (row.kind === 'zai') return row
    if (row.apiKeyCipherText && row.apiKeyIv && row.apiKeyTag) return row
    if (row.kind === 'openai_compatible' && row.baseUrl) return row // keyless local gateway allowed
  }
  return null
}

export function unsealApiKey(row: ProviderRow): string | null {
  try {
    if (!row.apiKeyCipherText || !row.apiKeyIv || !row.apiKeyTag) return null
    return openSecret({ cipherText: row.apiKeyCipherText, iv: row.apiKeyIv, tag: row.apiKeyTag })
  } catch {
    return null
  }
}

async function noteProviderCall(id: string, ok: boolean, error?: string) {
  try {
    await db.aiProvider.update({
      where: { id },
      data: {
        callsOk: ok ? { increment: 1 } : undefined,
        callsFailed: ok ? undefined : { increment: 1 },
        lastStatus: ok ? 'ok' : 'error',
        lastError: ok ? null : (error ?? '').slice(0, 300),
        lastCheckedAt: new Date(),
      },
    })
  } catch {
    // telemetry must never break the chat flow
  }
}

// ---------- OpenAI-compatible client (gemini / groq / openrouter / custom) ----------

interface OaiToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }
interface OaiResponse {
  choices?: { message?: { content?: string | null; tool_calls?: OaiToolCall[] } }[]
  error?: { message?: string }
}

async function chatOpenAiCompatible(
  row: ProviderRow,
  apiKey: string | null,
  messages: GatewayMessage[],
  tools: GatewayTool[],
): Promise<{ content: string | null; toolCalls: { name: string; args: unknown }[] }> {
  const base = (row.kind === 'openai_compatible' ? row.baseUrl : KIND_BASE_URLS[row.kind as Exclude<AiKind, 'zai'>])?.replace(/\/+$/, '')
  if (!base) throw new AiGatewayError('Provider has no base URL configured')
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 60_000)
  try {
    const body: Record<string, unknown> = {
      model: row.model,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      temperature: 0.2,
      max_tokens: 1500,
    }
    if (tools.length > 0) {
      body.tools = tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } }))
      body.tool_choice = 'auto'
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' }
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`
    const res = await fetch(`${base}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal })
    const json = (await res.json().catch(() => ({}))) as OaiResponse
    if (!res.ok) {
      const msg = json.error?.message || `provider returned HTTP ${res.status}`
      if (res.status === 401 || res.status === 403) throw new AiGatewayError('Provider rejected the API key (auth failed)')
      throw new AiGatewayError(msg.slice(0, 300))
    }
    const message = json.choices?.[0]?.message
    const toolCalls = (message?.tool_calls ?? []).map((c) => ({
      name: c.function?.name ?? '',
      args: safeParseArgs(c.function?.arguments ?? '{}'),
    })).filter((c) => c.name)
    return { content: message?.content ?? null, toolCalls }
  } catch (e) {
    if (e instanceof AiGatewayError) throw e
    throw new AiGatewayError(`Provider request failed: ${e instanceof Error ? e.message : String(e)}`)
  } finally {
    clearTimeout(timer)
  }
}

function safeParseArgs(raw: string): unknown {
  try {
    return JSON.parse(raw)
  } catch {
    return {}
  }
}

// ---------- Z.ai built-in client ----------
// The SDK has its own message shape and (currently) no native function
// calling, so the gateway uses an explicit JSON command protocol: the model
// either answers directly or asks for exactly one tool by name. The tool
// result is fed back in a second round so the final answer is still natural
// language. Same permission checks, same audit trail as the tool-call path.

interface ZaiClient {
  chat: { completions: { create: (args: Record<string, unknown>) => Promise<{ choices?: { message?: { content?: string } }[] }> } }
}

async function getZai(): Promise<ZaiClient> {
  try {
    const mod = (await import('z-ai-web-dev-sdk')) as unknown as { default?: unknown } & Record<string, unknown>
    const factory = (mod.default ?? mod) as { create?: () => Promise<unknown> }
    if (typeof factory?.create !== 'function') throw new Error('SDK entry point missing')
    return (await factory.create()) as ZaiClient
  } catch (e) {
    throw new AiGatewayError(`Built-in AI gateway is not available in this deployment: ${e instanceof Error ? e.message : String(e)}`)
  }
}

async function chatZai(messages: GatewayMessage[]): Promise<string> {
  const zai = await getZai()
  const res = await zai.chat.completions.create({
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    stream: false,
    thinking: { type: 'disabled' },
  })
  const content = res.choices?.[0]?.message?.content ?? null
  if (!content) throw new AiGatewayError('Built-in AI gateway returned an empty answer')
  return content
}

// Extract the first JSON object from a model reply (models like to wrap JSON
// in markdown fences or add prose around it).
function extractJson(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```json/gi, '```').split('```').filter((s) => s.trim().length > 0)
  for (const chunk of cleaned) {
    const start = chunk.indexOf('{')
    const end = chunk.lastIndexOf('}')
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(chunk.slice(start, end + 1))
        if (parsed && typeof parsed === 'object') return parsed as Record<string, unknown>
      } catch {
        // try the next fence chunk
      }
    }
  }
  return null
}

// ---------- tool execution with permission enforcement ----------

export type AiToolExecutor = (name: string, args: Record<string, unknown>) => Promise<unknown>

export async function executeToolWithPerm(
  session: Session,
  tools: GatewayTool[],
  executor: AiToolExecutor,
  name: string,
  args: Record<string, unknown>,
): Promise<ToolResult> {
  const tool = tools.find((t) => t.name === name)
  if (!tool) return { tool: name, ok: false, error: `Unknown tool "${name}"` }
  if (!hasPerm(session.user.role, tool.perm)) {
    return { tool: name, ok: false, error: `Your role (${session.user.role}) does not have the ${tool.perm} permission for this operation` }
  }
  try {
    const result = await executor(name, args)
    return { tool: name, ok: true, result }
  } catch (e) {
    return { tool: name, ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

const TOOL_LOOP_ROUNDS = 4

// ---------- the main chat entry ----------

export async function runAiChat(
  session: Session,
  userMessages: GatewayMessage[],
  tools: GatewayTool[],
  executor: AiToolExecutor,
  systemPrompt: string,
): Promise<GatewayReply> {
  const row = await resolveProvider()
  if (!row) {
    throw new AiGatewayError(
      'No AI provider is configured yet. An administrator can add one under System Administration > AI Providers (the built-in gateway is used automatically when available).',
      503,
    )
  }
  const apiKey = unsealApiKey(row)
  if (row.kind !== 'zai' && row.kind !== 'openai_compatible' && !apiKey) {
    throw new AiGatewayError('Provider API key could not be unsealed; re-enter the key in AI Providers', 503)
  }

  const messages: GatewayMessage[] = [{ role: 'system', content: systemPrompt }, ...userMessages]
  const actions: { type: string; [key: string]: unknown }[] = []
  const toolsUsed: string[] = []
  let content: string | null = null
  let degraded: string | undefined

  try {
    if (row.kind === 'zai') {
      // JSON command protocol (see comment above). Rounds: ask -> maybe tool -> ask.
      const protocol = [
        systemPrompt,
        '',
        'You can run exactly one tool per reply by answering ONLY with JSON:',
        '{"action":"tool","tool":"<tool_name>","args":{...}}',
        'When you have everything you need (or the request needs no tool), answer ONLY with JSON:',
        '{"action":"reply","reply":"<the answer for the user>","actions":[{"type":"<action_type>","...": "..."}]}',
        'Never wrap the JSON in anything else. No markdown.',
      ].join('\n')
      let convo: GatewayMessage[] = [{ role: 'system', content: protocol }, ...userMessages]
      for (let round = 0; round < TOOL_LOOP_ROUNDS; round++) {
        const raw = await chatZai(convo)
        const parsed = extractJson(raw)
        if (!parsed) {
          content = raw.trim()
          break
        }
        if (parsed.action === 'tool' && typeof parsed.tool === 'string') {
          const args = (parsed.args && typeof parsed.args === 'object' ? parsed.args : {}) as Record<string, unknown>
          const result = await executeToolWithPerm(session, tools, executor, parsed.tool, args)
          toolsUsed.push(parsed.tool)
          if (result.ok) {
            const act = result.result as { actions?: { type: string }[]; uiActions?: { type: string }[] }
            for (const a of [...(act?.actions ?? []), ...(act?.uiActions ?? [])]) {
              if (a && typeof a === 'object' && typeof (a as { type?: unknown }).type === 'string') actions.push(a as { type: string })
            }
          }
          convo = [
            ...convo,
            { role: 'assistant', content: JSON.stringify({ action: 'tool', tool: parsed.tool }) },
            { role: 'user', content: `TOOL_RESULT ${parsed.tool}: ${JSON.stringify(result).slice(0, 6000)}` },
          ]
          continue
        }
        if (typeof parsed.reply === 'string') {
          content = parsed.reply
          if (Array.isArray(parsed.actions)) {
            for (const a of parsed.actions) {
              if (a && typeof a === 'object' && typeof (a as { type?: unknown }).type === 'string') {
                actions.push(a as { type: string })
              }
            }
          }
          break
        }
        content = raw.trim()
        break
      }
      if (!content) content = 'I could not complete that request with the built-in AI gateway.'
    } else {
      // native function calling on the OpenAI-compatible surface
      for (let round = 0; round < TOOL_LOOP_ROUNDS; round++) {
        const r = await chatOpenAiCompatible(row, apiKey, messages, tools)
        if (r.toolCalls.length > 0) {
          messages.push({ role: 'assistant', content: '' })
          for (const call of r.toolCalls) {
            const result = await executeToolWithPerm(session, tools, executor, call.name, (call.args ?? {}) as Record<string, unknown>)
            toolsUsed.push(call.name)
            if (result.ok) {
              const act = result.result as { actions?: { type: string }[]; uiActions?: { type: string }[] }
              for (const a of [...(act?.actions ?? []), ...(act?.uiActions ?? [])]) {
                if (a && typeof a === 'object' && typeof (a as { type?: unknown }).type === 'string') actions.push(a as { type: string })
              }
            }
            messages.push({
              role: 'user',
              content: `TOOL ${call.name} RESULT: ${JSON.stringify(result).slice(0, 6000)}`,
            })
          }
          continue
        }
        content = r.content
        break
      }
      if (!content) content = 'The AI provider did not return a final answer.'
    }
    await noteProviderCall(row.id, true)
  } catch (e) {
    await noteProviderCall(row.id, false, e instanceof Error ? e.message : String(e))
    throw e
  }

  return {
    content,
    actions,
    toolsUsed,
    provider: row.name,
    providerKind: (isAiKind(row.kind) ? row.kind : 'openai_compatible') as AiKind,
    degraded,
  }
}

// ---------- provider connectivity test ----------

export async function testProvider(row: ProviderRow): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const started = Date.now()
  try {
    if (row.kind === 'zai') {
      const zai = await getZai()
      await zai.chat.completions.create({
        messages: [{ role: 'user', content: 'Reply with the single word OK.' }],
        stream: false,
        thinking: { type: 'disabled' },
      })
    } else {
      const r = await chatOpenAiCompatible(row, unsealApiKey(row), [{ role: 'user', content: 'Reply with the single word OK.' }], [])
      if (!r.content && r.toolCalls.length === 0) throw new AiGatewayError('Provider returned an empty response')
    }
    await noteProviderCall(row.id, true)
    return { ok: true, latencyMs: Date.now() - started }
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e)
    await noteProviderCall(row.id, false, error)
    return { ok: false, latencyMs: Date.now() - started, error }
  }
}

export { sealSecret }
