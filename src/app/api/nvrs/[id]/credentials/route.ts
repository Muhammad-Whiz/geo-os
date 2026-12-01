import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { sealSecret } from '@/lib/crypto-vault'

const PutSchema = z.object({ username: z.string().min(1).max(80), password: z.string().min(1).max(128) })

export const PUT = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('nvr.manage')
  const { id } = await ctx.params
  const device = await db.nvrDevice.findUnique({ where: { id } })
  if (!device) throw new AuthError('Device not found', 404)
  const body = PutSchema.parse(await readJson(req))
  const sealed = sealSecret(body.password)
  const existing = await db.credential.findUnique({ where: { nvrId: id } })
  if (existing) {
    await db.credential.update({ where: { id: existing.id }, data: { username: body.username, ...sealed } })
  } else {
    await db.credential.create({ data: { nvrId: id, username: body.username, ...sealed } })
  }
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'credential_set', entityType: 'nvr', entityId: id,
    detail: { name: device.name, username: body.username }, ip, userAgent,
  })
  return jsonOk({ hasCredentials: true })
})

export const DELETE = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('nvr.manage')
  const { id } = await ctx.params
  await db.credential.deleteMany({ where: { nvrId: id } })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'credential_remove', entityType: 'nvr', entityId: id, ip, userAgent,
  })
  return jsonOk({ hasCredentials: false })
})
