import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requireUser, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { MaintenanceCreateSchema } from '@/lib/validators'

export const GET = route(async (req: NextRequest) => {
  const session = await requirePerm('maintenance.view')
  const sp = req.nextUrl.searchParams
  const status = sp.get('status') ?? undefined
  const targetType = sp.get('targetType') ?? undefined
  const mine = sp.get('mine') === '1'
  const records = await db.maintenanceRecord.findMany({
    where: {
      ...(status ? { status } : {}),
      ...(targetType ? { targetType } : {}),
      ...(mine ? { createdById: session.user.id } : {}),
    },
    include: {
      camera: { select: { code: true, name: true } },
      nvr: { select: { name: true, deviceType: true } },
      createdBy: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })
  return jsonOk({ records })
})

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('maintenance.manage')
  const body = MaintenanceCreateSchema.parse(await readJson(req))
  if (body.targetType === 'camera' && !body.cameraId) throw new AuthError('Camera maintenance requires a camera', 400)
  if (body.targetType === 'nvr' && !body.nvrId) throw new AuthError('Device maintenance requires an NVR/DVR device', 400)
  const record = await db.maintenanceRecord.create({
    data: {
      targetType: body.targetType,
      cameraId: body.cameraId ?? null,
      nvrId: body.nvrId ?? null,
      type: body.type,
      status: body.status,
      title: body.title,
      detail: body.detail ?? null,
      technician: body.technician ?? null,
      scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : null,
      startedAt: body.startedAt ? new Date(body.startedAt) : null,
      completedAt: body.completedAt ? new Date(body.completedAt) : null,
      result: body.result ?? null,
      createdById: session.user.id,
    },
  })
  // camera entering maintenance updates the honest camera status
  if (body.targetType === 'camera' && body.cameraId && body.status === 'in_progress') {
    await db.camera.update({ where: { id: body.cameraId }, data: { status: 'maintenance' } })
  }
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'maintenance_create', entityType: 'maintenance', entityId: record.id,
    detail: { title: record.title, type: record.type, status: record.status }, ip, userAgent,
  })
  return jsonOk(record, 201)
})
