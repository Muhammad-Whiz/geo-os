import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'

const MemberSchema = z.object({ cameraIds: z.array(z.string()).min(1).max(64), remove: z.boolean().default(false) })

export const POST = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('camera.manage')
  const { id } = await ctx.params
  const body = MemberSchema.parse(await readJson(req))
  const group = await db.cameraGroup.findUnique({ where: { id } })
  if (!group) throw new AuthError('Group not found', 404)
  let added = 0
  let removed = 0
  for (const cameraId of body.cameraIds) {
    if (body.remove) {
      const res = await db.cameraGroupMember.deleteMany({ where: { groupId: id, cameraId } })
      removed += res.count
    } else {
      const exists = await db.cameraGroupMember.findUnique({ where: { groupId_cameraId: { groupId: id, cameraId } } })
      if (!exists) {
        await db.cameraGroupMember.create({ data: { groupId: id, cameraId } })
        added += 1
      }
    }
  }
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: body.remove ? 'group_members_remove' : 'group_members_add',
    entityType: 'camera_group', entityId: id,
    detail: { group: group.name, added, removed }, ip, userAgent,
  })
  return jsonOk({ added, removed })
})
