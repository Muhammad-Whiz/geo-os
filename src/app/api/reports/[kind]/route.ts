import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requirePerm, route, AuthError } from '@/lib/api'

function csvEscape(v: unknown): string {
  const s = v == null ? '' : String(v)
  if (/[",\n]/.test(s)) return `"${s.replaceAll('"', '""')}"`
  return s
}

function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers.join(','), ...rows.map((r) => r.map(csvEscape).join(','))].join('\n')
}

export const GET = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const { kind } = await ctx.params
  let csv = ''
  if (kind === 'camera-inventory') {
    await requirePerm('report.view')
    const cameras = await db.camera.findMany({
      include: { building: { select: { name: true, code: true } }, floor: { select: { name: true, level: true } }, nvr: { select: { name: true } } },
      orderBy: { code: 'asc' },
    })
    csv = toCsv(
      ['code', 'name', 'building', 'floor', 'room', 'category', 'manufacturer', 'model', 'status', 'integration', 'stream_kind', 'nvr', 'map_x', 'map_y', 'heading', 'installed_at'],
      cameras.map((c) => [c.code, c.name, c.building?.name ?? '', c.floor?.name ?? '', c.room ?? '', c.category, c.manufacturer ?? '', c.model ?? '', c.status, c.integrationStatus, c.streamKind, c.nvr?.name ?? '', c.mapX ?? '', c.mapY ?? '', c.heading ?? '', c.installedAt?.toISOString() ?? ''])
    )
  } else if (kind === 'building-distribution') {
    await requirePerm('report.view')
    const buildings = await db.building.findMany({
      include: { floors: { include: { _count: { select: { cameras: true } } } }, _count: { select: { cameras: true } } },
      orderBy: { code: 'asc' },
    })
    const rows: unknown[][] = []
    for (const b of buildings) {
      rows.push([b.code, b.name, 'whole building', b._count.cameras])
      for (const f of b.floors) rows.push([b.code, b.name, f.name, f._count.cameras])
    }
    csv = toCsv(['building_code', 'building', 'floor', 'cameras'], rows)
  } else if (kind === 'incidents') {
    await requirePerm('report.view')
    const incidents = await db.incident.findMany({
      include: { camera: { select: { code: true } }, reporter: { select: { name: true } }, assignee: { select: { name: true } } },
      orderBy: { occurredAt: 'desc' },
    })
    csv = toCsv(
      ['code', 'title', 'category', 'severity', 'status', 'occurred_at', 'camera', 'reporter', 'assignee', 'resolution'],
      incidents.map((i) => [i.code, i.title, i.category, i.severity, i.status, i.occurredAt.toISOString(), i.camera?.code ?? '', i.reporter.name, i.assignee?.name ?? '', i.resolution ?? ''])
    )
  } else if (kind === 'maintenance') {
    await requirePerm('report.view')
    const records = await db.maintenanceRecord.findMany({
      include: { camera: { select: { code: true } }, nvr: { select: { name: true } }, createdBy: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    })
    csv = toCsv(
      ['title', 'target', 'camera', 'device', 'type', 'status', 'technician', 'scheduled_at', 'completed_at', 'result', 'created_by'],
      records.map((m) => [m.title, m.targetType, m.camera?.code ?? '', m.nvr?.name ?? '', m.type, m.status, m.technician ?? '', m.scheduledAt?.toISOString() ?? '', m.completedAt?.toISOString() ?? '', m.result ?? '', m.createdBy.name])
    )
  } else if (kind === 'export-audit') {
    await requirePerm('audit.view')
    const logs = await db.auditLog.findMany({ where: { action: { contains: 'export' } }, orderBy: { createdAt: 'desc' } })
    csv = toCsv(
      ['time', 'action', 'actor', 'result', 'detail'],
      logs.map((l) => [l.createdAt.toISOString(), l.action, l.actorEmail ?? '', l.result, l.detail ?? ''])
    )
  } else if (kind === 'access-requests') {
    await requirePerm('report.view')
    const requests = await db.footageRequest.findMany({
      include: { camera: { select: { code: true } }, requester: { select: { name: true } }, approver: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    })
    csv = toCsv(
      ['camera', 'requester', 'start', 'end', 'reason', 'incident_ref', 'status', 'approver', 'created_at'],
      requests.map((r) => [r.camera.code, r.requester.name, r.startAt.toISOString(), r.endAt.toISOString(), r.reason, r.incidentRef ?? '', r.status, r.approver?.name ?? '', r.createdAt.toISOString()])
    )
  } else if (kind === 'user-activity') {
    await requirePerm('audit.view')
    const events = await db.loginEvent.findMany({ orderBy: { createdAt: 'desc' }, take: 2000 })
    csv = toCsv(
      ['time', 'email', 'result', 'ip'],
      events.map((e) => [e.createdAt.toISOString(), e.email, e.result, e.ip ?? ''])
    )
  } else {
    throw new AuthError(`Unknown report kind: ${kind}`, 404)
  }
  return new NextResponse(csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${kind}-${new Date().toISOString().slice(0, 10)}.csv"`,
    },
  })
})

