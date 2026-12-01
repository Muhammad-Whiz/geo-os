import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requireUser, requirePerm, route, readJson, clientMeta } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { BuildingCreateSchema } from '@/lib/validators'

export const GET = route(async () => {
  await requireUser()
  const buildings = await db.building.findMany({
    include: { floors: { orderBy: { level: 'asc' } }, _count: { select: { cameras: true } } },
    orderBy: { name: 'asc' },
  })
  return jsonOk(buildings)
})

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('map.edit')
  const body = BuildingCreateSchema.parse(await readJson(req))
  let campusId = body.campusId
  if (!campusId) {
    const campus = await db.campus.findFirst()
    if (!campus) throw new Error('No campus exists. Create the campus first in Settings.')
    campusId = campus.id
  }
  const building = await db.building.create({
    data: {
      campusId,
      name: body.name,
      code: body.code.toUpperCase(),
      description: body.description ?? null,
      footprint: JSON.stringify(body.footprint),
      heightM: body.heightM,
      color: body.color,
      baseRotation: body.baseRotation ?? 0,
    },
  })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'building_create', entityType: 'building', entityId: building.id,
    detail: { code: building.code, name: building.name }, ip, userAgent,
  })
  return jsonOk(building, 201)
})
