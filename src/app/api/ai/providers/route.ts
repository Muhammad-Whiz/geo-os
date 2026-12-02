import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { sealSecret } from '@/lib/crypto-vault'
import { AI_KINDS, KIND_DOCS } from '@/lib/ai-gateway'

// AI provider management. API keys arrive as plaintext over the authenticated
// admin session, are sealed with AES-256-GCM immediately, and are NEVER
// returned by any API. This endpoint is super_admin only (ai.manage).

export const GET = route(async () => {
  await requirePerm('ai.manage')
  const providers = await db.aiProvider.findMany({ orderBy: [{ priority: 'asc' }, { createdAt: 'asc' }] })
  return jsonOk({
    kinds: AI_KINDS,
    kindDocs: KIND_DOCS,
    providers: providers.map((p) => ({
      id: p.id,
      name: p.name,
      kind: p.kind,
      baseUrl: p.baseUrl,
      model: p.model,
      enabled: p.enabled,
      priority: p.priority,
      hasApiKey: Boolean(p.apiKeyCipherText),
      lastStatus: p.lastStatus,
      lastError: p.lastError,
      lastCheckedAt: p.lastCheckedAt,
      callsOk: p.callsOk,
      callsFailed: p.callsFailed,
      createdAt: p.createdAt,
    })),
  })
})

const ProviderCreate = z.object({
  name: z.string().min(2).max(60),
  kind: z.enum(AI_KINDS),
  model: z.string().min(1).max(120),
  baseUrl: z.string().url().max(300).optional().nullable(),
  apiKey: z.string().max(400).optional().nullable(),
  enabled: z.boolean().optional().default(true),
  priority: z.number().int().min(1).max(999).optional().default(100),
})

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('ai.manage')
  const body = ProviderCreate.parse(await readJson(req))
  if (body.kind === 'openai_compatible' && !body.baseUrl) {
    throw new AuthError('An OpenAI-compatible provider needs a base URL', 400)
  }
  if (body.kind === 'zai' && body.apiKey) {
    throw new AuthError('The built-in gateway does not take an API key', 400)
  }
  const sealed = body.apiKey ? sealSecret(body.apiKey) : null
  const provider = await db.aiProvider.upsert({
    where: { name: body.name },
    update: {
      kind: body.kind,
      model: body.model,
      baseUrl: body.baseUrl ?? null,
      ...(sealed ? { apiKeyCipherText: sealed.cipherText, apiKeyIv: sealed.iv, apiKeyTag: sealed.tag } : {}),
      enabled: body.enabled,
      priority: body.priority,
      lastStatus: 'untested',
      lastError: null,
    },
    create: {
      name: body.name,
      kind: body.kind,
      model: body.model,
      baseUrl: body.baseUrl ?? null,
      apiKeyCipherText: sealed?.cipherText ?? null,
      apiKeyIv: sealed?.iv ?? null,
      apiKeyTag: sealed?.tag ?? null,
      enabled: body.enabled,
      priority: body.priority,
      lastStatus: 'untested',
    },
  })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id,
    actorEmail: session.user.email,
    action: 'ai_provider_upsert',
    entityType: 'AiProvider',
    entityId: provider.id,
    detail: { name: provider.name, kind: provider.kind, model: provider.model, keyProvided: Boolean(sealed) },
    ip,
    userAgent,
  })
  return jsonOk({ ok: true, id: provider.id })
})
