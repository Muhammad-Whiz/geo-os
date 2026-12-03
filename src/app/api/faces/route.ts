import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route } from '@/lib/api'
import { writeAudit } from '@/lib/audit'

// Face Intelligence feed: recent face detections with metadata (the crops
// themselves are served one by one from /api/faces/[id]/image so a list call
// never moves megabytes). An empty result is a valid answer: it means no
// camera has detected a face in the window yet.

export const GET = route(async (req: NextRequest) => {
  await requirePerm('camera.view')
  const sp = new URL(req.url).searchParams
  const hours = Math.min(Math.max(Number(sp.get('hours') ?? '24'), 1), 168)
  const take = Math.min(Math.max(Number(sp.get('take') ?? '60'), 1), 200)
  const source = sp.get('source') ?? ''
  const cameraId = sp.get('cameraId') ?? ''
  const since = new Date(Date.now() - hours * 3600 * 1000)

  const where: {
    occurredAt: { gte: Date }
    source?: string
    cameraId?: string
  } = { occurredAt: { gte: since } }
  if (source === 'connector_ai' || source === 'nvr_facesnap') where.source = source
  if (cameraId) where.cameraId = cameraId

  const [recent, bySource, byCamera, watchlistSize, total] = await Promise.all([
    db.faceEvent.findMany({
      where,
      orderBy: { occurredAt: 'desc' },
      take,
      select: {
        id: true, cameraId: true, streamKey: true, source: true,
        boxX: true, boxY: true, boxW: true, boxH: true, score: true,
        width: true, height: true, watchlistHit: true, occurredAt: true,
        camera: { select: { id: true, name: true, code: true } },
      },
    }),
    db.faceEvent.groupBy({ by: ['source'], where: { occurredAt: { gte: since } }, _count: { _all: true } }),
    db.faceEvent.groupBy({ by: ['cameraId'], where: { occurredAt: { gte: since }, cameraId: { not: null } }, _count: { _all: true } }),
    db.watchlistPerson.count({ where: { active: true } }),
    db.faceEvent.count({ where }),
  ])

  // camera names for the counts (groupBy returns bare ids)
  const camIds = byCamera.map((b) => b.cameraId).filter((v): v is string => Boolean(v))
  const cams = camIds.length
    ? await db.camera.findMany({ where: { id: { in: camIds } }, select: { id: true, name: true, code: true } })
    : []
  const camName = new Map(cams.map((c) => [c.id, c.name + ' (' + c.code + ')']))

  return jsonOk({
    window: `${hours}h`,
    total,
    watchlistSize,
    bySource: bySource.map((s) => ({ source: s.source, events: s._count._all })),
    byCamera: byCamera.map((b) => ({ cameraId: b.cameraId, events: b._count._all, cameraName: b.cameraId ? camName.get(b.cameraId) ?? null : null })),
    faces: recent.map((f) => ({
      id: f.id,
      cameraId: f.cameraId,
      cameraName: f.camera ? f.camera.name + ' (' + f.camera.code + ')' : f.streamKey,
      source: f.source,
      box: f.boxX != null ? { x: f.boxX, y: f.boxY, w: f.boxW, h: f.boxH } : null,
      score: f.score,
      width: f.width,
      height: f.height,
      watchlistHit: f.watchlistHit,
      at: f.occurredAt.toISOString(),
      imageUrl: `/api/faces/${f.id}/image`,
    })),
    cameras: cams.map((c) => ({ id: c.id, name: c.name, code: c.code })),
  })
})

export const DELETE = route(async (req: NextRequest) => {
  const session = await requirePerm('nvr.manage')
  const sp = new URL(req.url).searchParams
  const hours = Math.min(Math.max(Number(sp.get('hours') ?? '24'), 1), 168)
  const since = new Date(Date.now() - hours * 3600 * 1000)
  const removed = await db.faceEvent.deleteMany({ where: { occurredAt: { gte: since } } })
  await writeAudit({
    userId: session.user.id,
    actorEmail: session.user.email,
    action: 'faces_purge',
    entityType: 'face_event',
    result: 'ok',
    detail: { removed: removed.count, hours },
  })
  return jsonOk({ removed: removed.count })
})
