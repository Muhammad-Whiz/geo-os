import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { IncidentCreateSchema } from '@/lib/validators'

async function nextIncidentCode(): Promise<string> {
  const year = new Date().getFullYear()
  const count = await db.incident.count()
  return `INC-${year}-${String(count + 1).padStart(4, '0')}`
}

export const GET = route(async (req: NextRequest) => {
  const session = await requirePerm('incident.view')
  const sp = req.nextUrl.searchParams
  const status = sp.get('status') ?? undefined
  const category = sp.get('category') ?? undefined
  const severity = sp.get('severity') ?? undefined
  const cameraId = sp.get('cameraId') ?? undefined
  const mine = sp.get('mine') === '1'
  const q = sp.get('q') ?? undefined
  const where: Record<string, unknown> = {}
  if (status) where.status = status
  if (category) where.category = category
  if (severity) where.severity = severity
  if (cameraId) where.cameraId = cameraId
  const ors: Record<string, unknown>[] = []
  if (mine) ors.push({ reporterId: session.user.id }, { assigneeId: session.user.id })
  if (q) ors.push({ title: { contains: q } }, { code: { contains: q } }, { description: { contains: q } })
  if (ors.length > 0) where.OR = ors
  const incidents = await db.incident.findMany({
    where,
    include: {
      camera: { select: { code: true, name: true } },
      building: { select: { name: true, code: true } },
      reporter: { select: { name: true } },
      assignee: { select: { name: true } },
      _count: { select: { notes: true } },
    },
    orderBy: { occurredAt: 'desc' },
    take: 100,
  })
  return jsonOk({ incidents })
})

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('incident.create')
  const body = IncidentCreateSchema.parse(await readJson(req))
  const incident = await db.incident.create({
    data: {
      code: await nextIncidentCode(),
      title: body.title,
      description: body.description,
      category: body.category,
      severity: body.severity,
      status: body.status ?? (body.assigneeId ? 'assigned' : 'open'),
      occurredAt: new Date(body.occurredAt),
      buildingId: body.buildingId ?? null,
      floorId: body.floorId ?? null,
      cameraId: body.cameraId ?? null,
      reporterId: session.user.id,
      assigneeId: body.assigneeId ?? null,
      resolution: body.resolution ?? null,
      recordingRef: body.recordingRef ?? null,
    },
  })
  if (incident.assigneeId && incident.assigneeId !== session.user.id) {
    await db.notification.create({
      data: {
        userId: incident.assigneeId,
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
    action: 'incident_create', entityType: 'incident', entityId: incident.id,
    detail: { code: incident.code, category: incident.category, severity: incident.severity }, ip, userAgent,
  })
  return jsonOk(incident, 201)
})
