import { db } from '@/lib/db'
import { jsonOk, requirePerm, route } from '@/lib/api'

// Demo seed for the archive + requests workflow: one sample footage request
// and one sample export job, clearly marked in their reason text. Guarded:
// re-running returns the existing rows instead of duplicating.

export const POST = route(async () => {
  await requirePerm('settings.manage')
  const existing = await db.footageRequest.findFirst({ where: { reason: { contains: 'Sample request for workflow demonstration' } } })
  const camera = await db.camera.findFirst({ orderBy: { code: 'asc' } })
  if (!camera) return jsonOk({ error: 'No cameras exist; install the sample campus first' }, 400)
  if (existing) {
    const job = await db.exportJob.findFirst({ where: { reason: { contains: 'Sample export request demonstration' } } })
    return jsonOk({ footageRequest: existing, exportJob: job, seeded: false })
  }
  const dayAgo = new Date(Date.now() - 24 * 3600 * 1000)
  const fr = await db.footageRequest.create({
    data: {
      cameraId: camera.id,
      requesterId: (await db.user.findFirst({ where: { role: 'super_admin' } }))?.id ?? (await db.user.findFirst())!.id,
      startAt: new Date(dayAgo.getTime() - 8 * 3600 * 1000),
      endAt: new Date(dayAgo.getTime() - 8 * 3600 * 1000 + 30 * 60 * 1000),
      reason: 'Sample request for workflow demonstration',
      status: 'submitted',
    },
  })
  const job = await db.exportJob.create({
    data: {
      cameraId: camera.id,
      requestedById: fr.requesterId,
      startAt: fr.startAt,
      endAt: fr.endAt,
      reason: 'Sample export request demonstration',
      status: 'awaiting_recording_source',
    },
  })
  return jsonOk({ footageRequest: fr, exportJob: job, seeded: true }, 201)
})
