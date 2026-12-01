import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requireUser, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { hasPerm } from '@/lib/rbac'
import { FootageRequestCreateSchema } from '@/lib/validators-archive'

export const GET = route(async (req: NextRequest) => {
  const session = await requirePerm('archive.request')
  const canApprove = hasPerm(session.user.role, 'archive.approve')
  const scope = req.nextUrl.searchParams.get('scope') // all | mine
  const status = req.nextUrl.searchParams.get('status') ?? undefined
  const requests = await db.footageRequest.findMany({
    where: {
      ...(!canApprove || scope === 'mine' ? { requesterId: session.user.id } : {}),
      ...(status ? { status } : {}),
    },
    include: {
      camera: { select: { code: true, name: true } },
      requester: { select: { name: true, email: true } },
      approver: { select: { name: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 100,
  })
  return jsonOk({ requests })
})

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('archive.request')
  const body = FootageRequestCreateSchema.parse(await readJson(req))
  if (new Date(body.endAt).getTime() <= new Date(body.startAt).getTime()) {
    throw new AuthError('End time must be after start time', 400)
  }
  const camera = await db.camera.findUnique({ where: { id: body.cameraId } })
  if (!camera) throw new AuthError('Camera not found', 404)
  const request = await db.footageRequest.create({
    data: {
      cameraId: body.cameraId,
      requesterId: session.user.id,
      startAt: new Date(body.startAt),
      endAt: new Date(body.endAt),
      reason: body.reason,
      incidentRef: body.incidentRef ?? null,
      status: 'submitted',
    },
  })
  const approvers = await db.user.findMany({ where: { role: { in: ['super_admin', 'security_admin'] }, status: 'active' } })
  for (const a of approvers) {
    await db.notification.create({
      data: {
        userId: a.id,
        type: 'request_submitted',
        title: 'Footage access request submitted',
        body: `${session.user.name} requested footage from ${camera.code} (${camera.name}).`,
        refType: 'footage_request',
        refId: request.id,
      },
    })
  }
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'footage_request_create', entityType: 'footage_request', entityId: request.id,
    detail: { camera: camera.code, start: body.startAt, end: body.endAt }, ip, userAgent,
  })
  return jsonOk(request, 201)
})
