import { db } from '@/lib/db'
import { jsonOk, requireUser, route } from '@/lib/api'
import { permsFor } from '@/lib/rbac'

// Command center statistics: every number here comes from real database rows.
// When nothing is connected, connected/offline counts honestly read zero and
// the awaiting counts carry the truth.

export const GET = route(async () => {
  await requireUser()
  const [
    totalCameras,
    connected,
    offline,
    maintenance,
    awaitingIntegration,
    buildings,
    floors,
    nvrs,
    nvrAwaiting,
    openIncidents,
    criticalIncidents,
    openRequests,
    scheduledMaintenance,
    recentIncidents,
    recentMaintenance,
    recentAudit,
    recentCameras,
    users,
  ] = await Promise.all([
    db.camera.count(),
    db.camera.count({ where: { status: 'connected' } }),
    db.camera.count({ where: { status: 'offline' } }),
    db.camera.count({ where: { status: 'maintenance' } }),
    db.camera.count({ where: { status: 'awaiting_integration' } }),
    db.building.count(),
    db.floor.count(),
    db.nvrDevice.count(),
    db.nvrDevice.count({ where: { status: 'awaiting_config' } }),
    db.incident.count({ where: { status: { in: ['open', 'assigned', 'in_review'] } } }),
    db.incident.count({ where: { severity: 'critical', status: { in: ['open', 'assigned', 'in_review'] } } }),
    db.footageRequest.count({ where: { status: { in: ['submitted', 'under_review'] } } }),
    db.maintenanceRecord.count({ where: { status: { in: ['scheduled', 'in_progress'] } } }),
    db.incident.findMany({
      orderBy: { occurredAt: 'desc' },
      take: 5,
      include: { camera: { select: { code: true, name: true } }, assignee: { select: { name: true } } },
    }),
    db.maintenanceRecord.findMany({
      orderBy: { createdAt: 'desc' },
      take: 5,
      include: { camera: { select: { code: true, name: true } }, nvr: { select: { name: true } } },
    }),
    db.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 6 }),
    db.camera.findMany({
      orderBy: { updatedAt: 'desc' },
      take: 6,
      select: { id: true, code: true, name: true, status: true, updatedAt: true, building: { select: { name: true } } },
    }),
    db.user.count(),
  ])

  const sampleSetting = await db.systemSetting.findUnique({ where: { key: 'sample_data_installed' } })
  const institution = await db.systemSetting.findUnique({ where: { key: 'institution_name' } })

  return jsonOk({
    cameras: { total: totalCameras, connected, offline, maintenance, awaiting: awaitingIntegration },
    locations: { buildings, floors },
    infrastructure: { nvrs, nvrAwaiting, nvrHealthy: nvrs - nvrAwaiting },
    security: { openIncidents, criticalIncidents, openRequests, scheduledMaintenance },
    users,
    sampleInstalled: sampleSetting?.value === JSON.stringify(true),
    institution: institution ? (JSON.parse(institution.value) as string) : null,
    recentIncidents,
    recentMaintenance,
    recentAudit,
    recentCameras,
    integrationNote:
      connected === 0 && totalCameras > 0
        ? 'No cameras are connected yet. Registered cameras are awaiting hardware integration.'
        : null,
  })
})
