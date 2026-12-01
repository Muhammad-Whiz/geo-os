import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requireUser, requirePerm, route, readJson, clientMeta } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { FloorCreateSchema } from '@/lib/validators'

export const GET = route(async (req: NextRequest) => {
  await requireUser()
  const buildingId = req.nextUrl.searchParams.get('buildingId') ?? undefined
  const floors = await db.floor.findMany({
    where: buildingId ? { buildingId } : undefined,
    include: { building: { select: { id: true, name: true, code: true } }, _count: { select: { cameras: true } } },
    orderBy: [{ buildingId: 'asc' }, { level: 'asc' }],
  })
  return jsonOk(floors)
})

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('map.edit')
  const body = FloorCreateSchema.parse(await readJson(req))
  const floor = await db.floor.create({ data: body })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'floor_create', entityType: 'floor', entityId: floor.id,
    detail: { buildingId: floor.buildingId, level: floor.level, name: floor.name }, ip, userAgent,
  })
  return jsonOk(floor, 201)
})
