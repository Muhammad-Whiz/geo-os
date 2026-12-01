import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { ExportPatchSchema } from '@/lib/validators-archive'

export const PATCH = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('archive.approve')
  const { id } = await ctx.params
  const body = ExportPatchSchema.parse(await readJson(req))
  const job = await db.exportJob.findUnique({ where: { id }, include: { camera: { select: { code: true } } } })
  if (!job) throw new AuthError('Export job not found', 404)
  if (body.status === 'ready') {
    throw new AuthError('Only the recording gateway can mark an export ready with a real file. No download token is issued while no recording source is connected.', 409)
  }
  const updated = await db.exportJob.update({
    where: { id },
    data: { status: body.status, approvedById: session.user.id },
  })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'export_status_update', entityType: 'export_job', entityId: id,
    detail: { camera: job.camera.code, status: body.status }, ip, userAgent,
  })
  return jsonOk(updated)
})
