import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requireUser, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { FloorPatchSchema } from '@/lib/validators'

export const PATCH = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('map.edit')
  const { id } = await ctx.params
  const body = FloorPatchSchema.parse(await readJson(req))
  const before = await db.floor.findUnique({ where: { id } })
  if (!before) throw new AuthError('Floor not found', 404)
  const floor = await db.floor.update({ where: { id }, data: body })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'floor_update', entityType: 'floor', entityId: id,
    detail: { fields: Object.keys(body) }, ip, userAgent,
  })
  return jsonOk(floor)
})

export const DELETE = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('map.edit')
  const { id } = await ctx.params
  const floor = await db.floor.findUnique({ where: { id }, include: { _count: { select: { cameras: true } } } })
  if (!floor) throw new AuthError('Floor not found', 404)
  if (floor._count.cameras > 0) {
    throw new AuthError(`Cannot delete: ${floor._count.cameras} camera(s) are mapped to this floor.`, 409)
  }
  await db.floor.delete({ where: { id } })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'floor_delete', entityType: 'floor', entityId: id, ip, userAgent,
  })
  return jsonOk({ deleted: id })
})
