import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { sealSecret, openSecret } from '@/lib/crypto-vault'

// Credential vault endpoints. The plaintext secret is accepted once, sealed
// with AES-256-GCM, and never returned by any API. hasCredentials is surfaced
// on the camera record instead.

const PutSchema = z.object({ username: z.string().min(1).max(80), password: z.string().min(1).max(128) })

export const PUT = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('camera.manage')
  const { id } = await ctx.params
  const camera = await db.camera.findUnique({ where: { id } })
  if (!camera) throw new AuthError('Camera not found', 404)
  const body = PutSchema.parse(await readJson(req))
  const sealed = sealSecret(body.password)
  const existing = await db.credential.findUnique({ where: { cameraId: id } })
  if (existing) {
    await db.credential.update({ where: { id: existing.id }, data: { username: body.username, ...sealed } })
  } else {
    await db.credential.create({ data: { cameraId: id, username: body.username, ...sealed } })
  }
  await db.camera.update({ where: { id }, data: { hasCredentials: true } })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'credential_set', entityType: 'camera', entityId: id,
    detail: { code: camera.code, username: body.username }, ip, userAgent,
  })
  return jsonOk({ hasCredentials: true })
})

export const DELETE = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('camera.manage')
  const { id } = await ctx.params
  await db.credential.deleteMany({ where: { cameraId: id } })
  await db.camera.updateMany({ where: { id }, data: { hasCredentials: false } })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'credential_remove', entityType: 'camera', entityId: id, ip, userAgent,
  })
  return jsonOk({ hasCredentials: false })
})

// Verify endpoint: proves the stored secret can be unsealed with the current
// APP_ENCRYPTION_KEY without returning it. For the future gateway.
export const POST = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('camera.view_sensitive')
  const { id } = await ctx.params
  const cred = await db.credential.findUnique({ where: { cameraId: id } })
  if (!cred) throw new AuthError('No credentials stored for this camera', 404)
  try {
    const secret = openSecret(cred)
    return jsonOk({ unsealable: true, length: secret.length, username: cred.username })
  } catch (e) {
    return jsonOk({
      unsealable: false,
      error: e instanceof Error ? e.message : String(e),
    })
  }
})
