import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requireUser, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { IncidentPatchSchema } from '@/lib/validators'

export const GET = route(async (_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  await requireUser()
  const { id } = await ctx.params
  const incident = await db.incident.findUnique({
    where: { id },
    include: {
      camera: { select: { id: true, code: true, name: true } },
      building: { select: { name: true, code: true } },
      floor: { select: { name: true, level: true } },
      reporter: { select: { name: true, email: true } },
      assignee: { select: { name: true, email: true } },
      notes: { include: { author: { select: { name: true } } }, orderBy: { createdAt: 'asc' } },
    },
  })
  if (!incident) throw new AuthError('Incident not found', 404)
  return jsonOk(incident)
})

export const PATCH = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('incident.manage')
  const { id } = await ctx.params
  const body = IncidentPatchSchema.parse(await readJson(req))
  const before = await db.incident.findUnique({ where: { id } })
  if (!before) throw new AuthError('Incident not found', 404)
  const incident = await db.incident.update({
    where: { id },
    data: {
      title: body.title,
      description: body.description,
      category: body.category,
      severity: body.severity,
      status: body.status,
      buildingId: body.buildingId,
      floorId: body.floorId,
      cameraId: body.cameraId,
      assigneeId: body.assigneeId,
      resolution: body.resolution,
      recordingRef: body.recordingRef,
      occurredAt: body.occurredAt ? new Date(body.occurredAt) : undefined,
    },
  })
  if (body.assigneeId && body.assigneeId !== before.assigneeId && body.assigneeId !== session.user.id) {
    await db.notification.create({
      data: {
        userId: body.assigneeId,
        type: 'incident_assigned',
        title: `Incident ${incident.code} assigned to you`,
        body: incident.title,
        refType: 'incident',
        refId: incident.id,
      },
    })
  }
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'incident_update', entityType: 'incident', entityId: id,
    detail: { code: incident.code, fields: Object.keys(body) }, ip, userAgent,
  })
  return jsonOk(incident)
})
