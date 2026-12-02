import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { sealSecret } from '@/lib/crypto-vault'

// Update / remove an AI provider. Key updates re-seal; the key stays untouched
// when the field is omitted. No endpoint ever returns the key material.

const ProviderPatch = z.object({
  model: z.string().min(1).max(120).optional(),
  baseUrl: z.string().url().max(300).optional().nullable(),
  apiKey: z.string().max(400).optional().nullable(),
  enabled: z.boolean().optional(),
  priority: z.number().int().min(1).max(999).optional(),
})

export const PATCH = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('ai.manage')
  const { id } = await ctx.params
  const body = ProviderPatch.parse(await readJson(req))
  const existing = await db.aiProvider.findUnique({ where: { id } })
  if (!existing) throw new AuthError('Provider not found', 404)

  const data: Record<string, unknown> = {}
  if (body.model !== undefined) data.model = body.model
  if (body.baseUrl !== undefined) data.baseUrl = body.baseUrl
  if (body.enabled !== undefined) data.enabled = body.enabled
  if (body.priority !== undefined) data.priority = body.priority
  if (body.apiKey !== undefined) {
    if (existing.kind === 'zai') throw new AuthError('The built-in gateway does not take an API key', 400)
    if (body.apiKey === null || body.apiKey === '') {
      if (existing.kind !== 'openai_compatible') {
        data.apiKeyCipherText = null
        data.apiKeyIv = null
        data.apiKeyTag = null
      }
    } else {
      const sealed = sealSecret(body.apiKey)
      data.apiKeyCipherText = sealed.cipherText
      data.apiKeyIv = sealed.iv
      data.apiKeyTag = sealed.tag
    }
    data.lastStatus = 'untested'
    data.lastError = null
  }
  const provider = await db.aiProvider.update({ where: { id }, data })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id,
    actorEmail: session.user.email,
    action: 'ai_provider_update',
    entityType: 'AiProvider',
    entityId: id,
    detail: { fields: Object.keys(data) },
    ip,
    userAgent,
  })
  return jsonOk({ ok: true, id: provider.id })
})

export const DELETE = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('ai.manage')
  const { id } = await ctx.params
  const existing = await db.aiProvider.findUnique({ where: { id } })
  if (!existing) throw new AuthError('Provider not found', 404)
  await db.aiProvider.delete({ where: { id } })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id,
    actorEmail: session.user.email,
    action: 'ai_provider_delete',
    entityType: 'AiProvider',
    entityId: id,
    detail: { name: existing.name },
    ip,
    userAgent,
  })
  return jsonOk({ ok: true })
})
