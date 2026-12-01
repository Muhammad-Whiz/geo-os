import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requireUser, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { NvrPatchSchema } from '@/lib/validators'
import { serializeNvr } from '@/lib/serialize'

export const GET = route(async (_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('nvr.view')
  const { id } = await ctx.params
  const device = await db.nvrDevice.findUnique({
    where: { id },
    include: { cameras: { select: { id: true, code: true, name: true, status: true } } },
  })
  if (!device) throw new AuthError('Device not found', 404)
  return jsonOk(serializeNvr(device, session.user.role))
})

export const PATCH = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('nvr.manage')
  const { id } = await ctx.params
  const body = NvrPatchSchema.parse(await readJson(req))
  const device = await db.nvrDevice.update({ where: { id }, data: body })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'nvr_update', entityType: 'nvr', entityId: id,
    detail: { name: device.name, fields: Object.keys(body) }, ip, userAgent,
  })
  return jsonOk(serializeNvr(device, session.user.role))
})

export const DELETE = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('nvr.manage')
  const { id } = await ctx.params
  const device = await db.nvrDevice.findUnique({ where: { id }, include: { _count: { select: { cameras: true } } } })
  if (!device) throw new AuthError('Device not found', 404)
  if (device._count.cameras > 0) {
    throw new AuthError(`Cannot delete: ${device._count.cameras} camera(s) are assigned to this device.`, 409)
  }
  await db.nvrDevice.delete({ where: { id } })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'nvr_delete', entityType: 'nvr', entityId: id,
    detail: { name: device.name }, ip, userAgent,
  })
  return jsonOk({ deleted: id })
})
