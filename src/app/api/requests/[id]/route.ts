import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { FootageRequestPatchSchema } from '@/lib/validators-archive'

export const PATCH = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('archive.approve')
  const { id } = await ctx.params
  const body = FootageRequestPatchSchema.parse(await readJson(req))
  const request = await db.footageRequest.findUnique({ where: { id }, include: { camera: { select: { code: true, name: true } } } })
  if (!request) throw new AuthError('Request not found', 404)
  const updated = await db.footageRequest.update({
    where: { id },
    data: { status: body.status, approvalNotes: body.approvalNotes, approverId: session.user.id },
  })
  await db.notification.create({
    data: {
      userId: request.requesterId,
      type: 'request_decision',
      title: `Footage request ${body.status.replaceAll('_', ' ')}`,
      body: `Your request for ${request.camera.code} (${request.camera.name}) was ${body.status.replaceAll('_', ' ')} by ${session.user.name}.${body.approvalNotes ? ' Note: ' + body.approvalNotes : ''}`,
      refType: 'footage_request',
      refId: request.id,
    },
  })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'footage_request_decision', entityType: 'footage_request', entityId: id,
    detail: { camera: request.camera.code, status: body.status }, ip, userAgent,
  })
  return jsonOk(updated)
})
