import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route } from '@/lib/api'
import { writeAudit } from '@/lib/audit'

// Detection activity for the dashboard: honest counts of what campus devices
// reported over the chosen window, plus the most recent events. Depends on
// camera smart-event support; an empty result is a valid answer.
// DELETE purges the window (admins), used for test data or noise cleanup.

function windowStart(req: NextRequest): Date {
  const hours = Math.min(Math.max(Number(new URL(req.url).searchParams.get('hours') ?? '24'), 1), 168)
  return new Date(Date.now() - hours * 3600 * 1000)
}

export const GET = route(async (req: NextRequest) => {
  await requirePerm('camera.view')
  const hours = Math.min(Math.max(Number(new URL(req.url).searchParams.get('hours') ?? '24'), 1), 168)
  const since = windowStart(req)

  const [byKind, recent, total] = await Promise.all([
    db.detectionEvent.groupBy({
      by: ['kind'],
      where: { occurredAt: { gte: since } },
      _sum: { count: true },
      _count: { _all: true },
    }),
    db.detectionEvent.findMany({
      where: { occurredAt: { gte: since } },
      orderBy: { occurredAt: 'desc' },
      take: 12,
      include: { camera: { select: { name: true, code: true } } },
    }),
    db.detectionEvent.count({ where: { occurredAt: { gte: since } } }),
  ])

  return jsonOk({
    window: `${hours}h`,
    total,
    targets: byKind.reduce((sum, k) => sum + (k._sum.count ?? 0), 0),
    byKind: byKind.map((k) => ({ kind: k.kind, events: k._count._all, targets: k._sum.count ?? 0 })),
    recent: recent.map((e) => ({
      id: e.id,
      kind: e.kind,
      count: e.count,
      at: e.occurredAt.toISOString(),
      cameraName: e.camera?.name ?? null,
      cameraId: e.cameraId,
      streamKey: e.streamKey,
    })),
  })
})

export const DELETE = route(async (req: NextRequest) => {
  const session = await requirePerm('nvr.manage')
  const since = windowStart(req)
  const removed = await db.detectionEvent.deleteMany({ where: { occurredAt: { gte: since } } })
  await writeAudit({
    userId: session.user.id,
    actorEmail: session.user.email,
    action: 'events_purge',
    entityType: 'detection_event',
    result: 'ok',
    detail: { removed: removed.count },
  })
  return jsonOk({ removed: removed.count })
})
