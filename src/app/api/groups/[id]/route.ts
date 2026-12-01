import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { GroupPatchSchema } from '@/lib/validators'

export const PATCH = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('camera.manage')
  const { id } = await ctx.params
  const body = GroupPatchSchema.parse(await readJson(req))
  const group = await db.cameraGroup.update({ where: { id }, data: { name: body.name, description: body.description, color: body.color } })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'group_update', entityType: 'camera_group', entityId: id,
    detail: { fields: Object.keys(body) }, ip, userAgent,
  })
  return jsonOk(group)
})

export const DELETE = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('camera.manage')
  const { id } = await ctx.params
  const group = await db.cameraGroup.findUnique({ where: { id } })
  if (!group) throw new AuthError('Group not found', 404)
  await db.cameraGroup.delete({ where: { id } })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'group_delete', entityType: 'camera_group', entityId: id,
    detail: { name: group.name }, ip, userAgent,
  })
  return jsonOk({ deleted: id })
})
