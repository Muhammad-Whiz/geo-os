import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requireUser, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { hasPerm } from '@/lib/rbac'
import { ExportCreateSchema } from '@/lib/validators-archive'

export const GET = route(async (req: NextRequest) => {
  const session = await requirePerm('archive.view')
  const sp = req.nextUrl.searchParams
  const mine = sp.get('mine') === '1' || !hasPerm(session.user.role, 'archive.approve')
  const cameraId = sp.get('cameraId') ?? undefined
  const jobs = await db.exportJob.findMany({
    where: {
      ...(mine ? { requestedById: session.user.id } : {}),
      ...(cameraId ? { cameraId } : {}),
    },
    include: {
      camera: { select: { id: true, code: true, name: true } },
      requestedBy: { select: { name: true, email: true } },
      approvedBy: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })
  return jsonOk({ jobs })
})

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('archive.request')
  const body = ExportCreateSchema.parse(await readJson(req))
  if (new Date(body.endAt).getTime() <= new Date(body.startAt).getTime()) {
    throw new AuthError('End time must be after start time', 400)
  }
  if (new Date(body.endAt).getTime() - new Date(body.startAt).getTime() > 24 * 3600 * 1000) {
    throw new AuthError('Export period is capped at 24 hours per job', 400)
  }
  const camera = await db.camera.findUnique({ where: { id: body.cameraId } })
  if (!camera) throw new AuthError('Camera not found', 404)

  const canDirectExport = hasPerm(session.user.role, 'archive.export')
  const job = await db.exportJob.create({
    data: {
      cameraId: body.cameraId,
      requestedById: session.user.id,
      startAt: new Date(body.startAt),
      endAt: new Date(body.endAt),
      reason: body.reason,
      status: 'awaiting_recording_source',
    },
  })
  let requestId: string | null = null
  if (!canDirectExport) {
    const fr = await db.footageRequest.create({
      data: {
        cameraId: body.cameraId,
        requesterId: session.user.id,
        startAt: new Date(body.startAt),
        endAt: new Date(body.endAt),
        reason: body.reason,
        incidentRef: body.incidentRef ?? null,
        status: 'submitted',
        exportJobId: job.id,
      },
    })
    requestId = fr.id
    const approvers = await db.user.findMany({ where: { role: { in: ['super_admin', 'security_admin'] }, status: 'active' } })
    for (const a of approvers) {
      await db.notification.create({
        data: {
          userId: a.id,
          type: 'request_submitted',
          title: 'Footage access request submitted',
          body: `${session.user.name} requested footage from ${camera.code} (${camera.name}).`,
          refType: 'footage_request',
          refId: fr.id,
        },
      })
    }
  }
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'export_request', entityType: 'export_job', entityId: job.id,
    detail: { camera: camera.code, start: body.startAt, end: body.endAt, reason: body.reason, needsApproval: !canDirectExport }, ip, userAgent,
  })
  return jsonOk({ job, footageRequestId: requestId }, 201)
})
