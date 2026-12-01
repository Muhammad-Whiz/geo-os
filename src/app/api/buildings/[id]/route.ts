import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requireUser, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { BuildingPatchSchema } from '@/lib/validators'

export const GET = route(async (_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  await requireUser()
  const { id } = await ctx.params
  const building = await db.building.findUnique({
    where: { id },
    include: { floors: { orderBy: { level: 'asc' } }, cameras: { select: { id: true, code: true, name: true, status: true, category: true } } },
  })
  if (!building) throw new AuthError('Building not found', 404)
  return jsonOk({ ...building, footprint: JSON.parse(building.footprint) })
})

export const PATCH = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('map.edit')
  const { id } = await ctx.params
  const body = BuildingPatchSchema.parse(await readJson(req))
  const before = await db.building.findUnique({ where: { id } })
  if (!before) throw new AuthError('Building not found', 404)
  const building = await db.building.update({
    where: { id },
    data: {
      name: body.name,
      code: body.code ? body.code.toUpperCase() : undefined,
      description: body.description,
      footprint: body.footprint ? JSON.stringify(body.footprint) : undefined,
      heightM: body.heightM,
      color: body.color,
      baseRotation: body.baseRotation,
    },
  })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'building_update', entityType: 'building', entityId: id,
    detail: { code: building.code, fields: Object.keys(body) }, ip, userAgent,
  })
  return jsonOk(building)
})

export const DELETE = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('map.edit')
  const { id } = await ctx.params
  const building = await db.building.findUnique({ where: { id }, include: { _count: { select: { cameras: true } } } })
  if (!building) throw new AuthError('Building not found', 404)
  if (building._count.cameras > 0) {
    throw new AuthError(`Cannot delete: ${building._count.cameras} camera(s) still reference this building. Reassign or remove them first.`, 409)
  }
  await db.building.delete({ where: { id } })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'building_delete', entityType: 'building', entityId: id,
    detail: { code: building.code }, ip, userAgent,
  })
  return jsonOk({ deleted: id })
})
