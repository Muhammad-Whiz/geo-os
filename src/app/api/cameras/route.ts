import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requireUser, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { serializeCamera } from '@/lib/serialize'
import { CameraCreateSchema } from '@/lib/validators'

export const GET = route(async (req: NextRequest) => {
  const session = await requirePerm('camera.view')
  const sp = req.nextUrl.searchParams
  const status = sp.get('status') ?? undefined
  const buildingId = sp.get('buildingId') ?? undefined
  const floorId = sp.get('floorId') ?? undefined
  const nvrId = sp.get('nvrId') ?? undefined
  const category = sp.get('category') ?? undefined
  const q = sp.get('q') ?? undefined
  const where: Record<string, unknown> = {}
  if (status) where.status = status
  if (buildingId) where.buildingId = buildingId
  if (floorId) where.floorId = floorId
  if (nvrId) where.nvrId = nvrId
  if (category) where.category = category
  if (q) {
    where.OR = [
      { name: { contains: q } },
      { code: { contains: q } },
      { locationNote: { contains: q } },
      { manufacturer: { contains: q } },
      { model: { contains: q } },
    ]
  }
  const cameras = await db.camera.findMany({
    where,
    include: {
      building: { select: { id: true, name: true, code: true } },
      floor: { select: { id: true, name: true, level: true } },
      nvr: { select: { id: true, name: true, deviceType: true } },
    },
    orderBy: { code: 'asc' },
  })
  return jsonOk(cameras.map((c) => serializeCamera(c, session.user.role)))
})

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('camera.manage')
  const body = CameraCreateSchema.parse(await readJson(req))
  const existing = await db.camera.findUnique({ where: { code: body.code } })
  if (existing) throw new AuthError(`Camera code ${body.code} is already registered`, 409)
  const camera = await db.camera.create({
    data: {
      ...body,
      installedAt: body.installedAt ? new Date(body.installedAt) : null,
    },
  })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'camera_create', entityType: 'camera', entityId: camera.id,
    detail: { code: camera.code, name: camera.name }, ip, userAgent,
  })
  return jsonOk(serializeCamera(camera, session.user.role), 201)
})
