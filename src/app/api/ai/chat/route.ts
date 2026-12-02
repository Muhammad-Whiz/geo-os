import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { rateLimit } from '@/lib/rate-limit'
import { runAiChat, GatewayMessage, GatewayTool } from '@/lib/ai-gateway'
import { AI_TOOLS, executeAiTool, aiSystemPrompt } from '@/lib/ai-tools'

// The AI command endpoint. The model only interprets; every operation is
// executed server-side under the signed-in user's permissions, with rate
// limiting and audit. Conversation content is not written to the audit log.

const ChatSchema = z.object({
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(8000) }))
    .min(1)
    .max(30),
})

const CHAT_RATE = { limit: 20, windowMs: 5 * 60 * 1000 }

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('ai.use')
  const limited = rateLimit(`ai:${session.user.id}`, CHAT_RATE.limit, CHAT_RATE.windowMs)
  if (!limited.ok) {
    return jsonOk({ error: 'rate_limited', detail: `AI assistant limit reached (${CHAT_RATE.limit} requests per 5 minutes). Try again in ${limited.retryAfterSec}s.` }, 429)
  }
  const body = ChatSchema.parse(await readJson(req))
  const messages: GatewayMessage[] = body.messages.map((m) => ({ role: m.role, content: m.content }))
  const tools: GatewayTool[] = AI_TOOLS

  const institutionRow = await db.systemSetting.findUnique({ where: { key: 'institution_name' } })
  let institution: string | null = null
  try {
    institution = institutionRow ? (JSON.parse(institutionRow.value) as string) : null
  } catch {
    institution = null
  }

  const reply = await runAiChat(
    session,
    messages,
    tools,
    executeAiTool,
    aiSystemPrompt(institution, session.user.role),
  )

  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id,
    actorEmail: session.user.email,
    action: 'ai_chat',
    entityType: 'system',
    detail: { provider: reply.provider, toolsUsed: reply.toolsUsed },
    ip,
    userAgent,
  })

  return jsonOk(reply)
})
