import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { MaintenancePatchSchema } from '@/lib/validators'

export const PATCH = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('maintenance.manage')
  const { id } = await ctx.params
  const body = MaintenancePatchSchema.parse(await readJson(req))
  const before = await db.maintenanceRecord.findUnique({ where: { id } })
  if (!before) throw new AuthError('Record not found', 404)
  const record = await db.maintenanceRecord.update({
    where: { id },
    data: {
      type: body.type,
      status: body.status,
      title: body.title,
      detail: body.detail,
      technician: body.technician,
      scheduledAt: body.scheduledAt ? new Date(body.scheduledAt) : undefined,
      startedAt: body.startedAt ? new Date(body.startedAt) : undefined,
      completedAt: body.completedAt ? new Date(body.completedAt) : undefined,
      result: body.result,
    },
  })
  // sync honest camera status on maintenance lifecycle transitions
  if (before.cameraId) {
    if (body.status === 'in_progress' && before.status !== 'in_progress') {
      await db.camera.update({ where: { id: before.cameraId }, data: { status: 'maintenance' } })
    }
    if (body.status === 'completed' || body.status === 'cancelled') {
      // restore the honest default: no connectivity is known until the
      // integration gateway reports it, so the camera returns to awaiting_integration
      await db.camera.updateMany({ where: { id: before.cameraId, status: 'maintenance' }, data: { status: 'awaiting_integration' } })
    }
  }
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'maintenance_update', entityType: 'maintenance', entityId: id,
    detail: { title: record.title, fields: Object.keys(body) }, ip, userAgent,
  })
  return jsonOk(record)
})
