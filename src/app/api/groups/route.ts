import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requireUser, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { GroupCreateSchema } from '@/lib/validators'

export const GET = route(async () => {
  await requireUser()
  const groups = await db.cameraGroup.findMany({
    include: { members: { include: { camera: { select: { id: true, code: true, name: true, status: true } } } } },
    orderBy: { name: 'asc' },
  })
  return jsonOk(groups)
})

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('camera.manage')
  const body = GroupCreateSchema.parse(await readJson(req))
  const existing = await db.cameraGroup.findUnique({ where: { name: body.name } })
  if (existing) throw new AuthError(`Group "${body.name}" already exists`, 409)
  const group = await db.cameraGroup.create({ data: { name: body.name, description: body.description ?? null, color: body.color } })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'group_create', entityType: 'camera_group', entityId: group.id,
    detail: { name: group.name }, ip, userAgent,
  })
  return jsonOk(group, 201)
})
