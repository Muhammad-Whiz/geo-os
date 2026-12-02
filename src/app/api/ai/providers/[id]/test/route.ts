import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { testProvider } from '@/lib/ai-gateway'

// Connectivity test: sends a minimal completion to the provider and reports
// the real latency or the real error. Nothing is faked.

export const POST = route(async (_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('ai.manage')
  const { id } = await ctx.params
  const row = await db.aiProvider.findUnique({ where: { id } })
  if (!row) throw new AuthError('Provider not found', 404)
  const result = await testProvider(row)
  await writeAudit({
    userId: session.user.id,
    actorEmail: session.user.email,
    action: 'ai_provider_test',
    entityType: 'AiProvider',
    entityId: id,
    result: result.ok ? 'ok' : 'error',
    detail: { name: row.name, latencyMs: result.latencyMs, error: result.error?.slice(0, 200) },
  })
  return jsonOk(result)
})
