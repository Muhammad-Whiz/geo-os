import { db } from '@/lib/db'
import type { Session } from 'next-auth'
import { connectorOnline, nvrSlugFromName } from '@/lib/connector-playback'
import type { GatewayTool } from '@/lib/ai-gateway'

// The AI tool belt: every tool is a thin wrapper over the same data the normal
// API surface serves, and each declares the RBAC permission it requires. The
// gateway runs them under the signed-in user's role, so AI can never see more
// than the human behind the conversation. Outputs are metadata only: no camera
// IPs, no credentials, no footage frames, ever.

function activeConnectorRow() {
  return db.connector.findFirst({ where: { status: 'online' } }).then((c) => (c && connectorOnline(c) ? c : null))
}

async function tunnelFetch(path: string, timeoutMs = 8000): Promise<{ ok: boolean; data?: unknown; error?: string }> {
  const connector = await activeConnectorRow()
  if (!connector?.tunnelUrl) return { ok: false, error: 'The campus connector is not online right now, so the NVRs cannot be queried.' }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const base = connector.tunnelUrl.replace(/\/+$/, '')
    const res = await fetch(`${base}${path}${path.includes('?') ? '&' : '?'}k=${encodeURIComponent(connector.mediaKey ?? '')}`, { signal: controller.signal })
    if (!res.ok) return { ok: false, error: `Connector responded HTTP ${res.status}` }
    return { ok: true, data: (await res.json()) as unknown }
  } catch (e) {
    return { ok: false, error: `Connector unreachable: ${e instanceof Error ? e.message : String(e)}` }
  } finally {
    clearTimeout(timer)
  }
}

function parseWindow(args: Record<string, unknown>): { start: Date; end: Date; error?: string } {
  const now = new Date()
  const hours = Number(args.hours ?? 24)
  const startRaw = typeof args.start === 'string' ? args.start : null
  const endRaw = typeof args.end === 'string' ? args.end : null
  let end = endRaw ? new Date(endRaw) : now
  let start = startRaw ? new Date(startRaw) : new Date(end.getTime() - (isNaN(hours) ? 24 : hours) * 3600 * 1000)
  if (isNaN(start.getTime()) || isNaN(end.getTime())) return { start, end, error: 'Invalid date; use ISO 8601 timestamps' }
  if (end <= start) return { start, end, error: 'end must be after start' }
  return { start, end }
}

async function resolveCamera(args: Record<string, unknown>) {
  const name = typeof args.camera === 'string' ? args.camera.trim() : ''
  if (!name) return null
  const lowered = name.toLowerCase()
  const cameras = await db.camera.findMany({
    select: { id: true, code: true, name: true, channel: true, status: true, nvr: { select: { id: true, name: true, status: true } } },
  })
  return (
    cameras.find((c) => c.code.toLowerCase() === lowered || c.id === name) ??
    cameras.find((c) => c.name.toLowerCase() === lowered) ??
    cameras.find((c) => lowered.length >= 3 && c.name.toLowerCase().includes(lowered)) ??
    cameras.find((c) => lowered.length >= 3 && c.code.toLowerCase().includes(lowered)) ??
    null
  )
}

export const AI_TOOLS: GatewayTool[] = [
  {
    name: 'list_cameras',
    description: 'List campus cameras with status. No video access, metadata only.',
    perm: 'camera.view',
    parameters: {
      type: 'object',
      properties: {
        filter: { type: 'string', description: 'Optional name/category substring filter, e.g. "entrance"' },
        status: { type: 'string', enum: ['connected', 'offline', 'awaiting_integration', 'maintenance'], description: 'Optional status filter' },
      },
    },
  },
  {
    name: 'nvr_status',
    description: 'Health of the NVR fleet and the campus connector: reachability, ISAPI auth, streaming state. No IPs in the output.',
    perm: 'nvr.view',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'nvr_storage',
    description: 'HDD capacity and free space per NVR, read live from the devices.',
    perm: 'nvr.view',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'search_recordings',
    description: 'Check which time windows of a camera the NVR actually has recordings for. Returns availability metadata, never video.',
    perm: 'live.view',
    parameters: {
      type: 'object',
      properties: {
        camera: { type: 'string', description: 'Camera name or code, e.g. "Main Entrance" or "CAM-0104"' },
        start: { type: 'string', description: 'Window start, ISO 8601' },
        end: { type: 'string', description: 'Window end, ISO 8601' },
        hours: { type: 'number', description: 'Alternative to start: look back N hours from now' },
      },
      required: ['camera'],
    },
  },
  {
    name: 'search_events',
    description: 'Search detection events (motion, person, vehicle, face, line crossing, region intrusion, tamper) in a time window.',
    perm: 'camera.view',
    parameters: {
      type: 'object',
      properties: {
        camera: { type: 'string', description: 'Optional camera name or code filter' },
        kind: { type: 'string', enum: ['motion', 'person', 'vehicle', 'face', 'line_crossing', 'region_intrusion', 'tamper', 'other'], description: 'Optional event kind filter' },
        hours: { type: 'number', description: 'Look back N hours from now (default 24)' },
        start: { type: 'string', description: 'Window start, ISO 8601 (overrides hours)' },
        end: { type: 'string', description: 'Window end, ISO 8601' },
      },
    },
  },
  {
    name: 'search_face_events',
    description: 'Summarize face detections in a time window: totals by source (camera hardware vs connector local AI), which cameras saw the most faces, and the most recent detections. Metadata only; never returns image data.',
    perm: 'camera.view',
    parameters: {
      type: 'object',
      properties: {
        camera: { type: 'string', description: 'Optional camera name or code filter' },
        hours: { type: 'number', description: 'Look back N hours from now (default 24)' },
        start: { type: 'string', description: 'Window start, ISO 8601 (overrides hours)' },
        end: { type: 'string', description: 'Window end, ISO 8601' },
      },
    },
  },
  {
    name: 'watchlist_summary',
    description: 'Count enrolled watchlist people and describe the face matching capability honestly (hardware face libraries and ZKTeco machines; no cloud recognition).',
    perm: 'camera.view',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'system_health',
    description: 'Overall platform health summary: cameras online/offline, connector state and version, open incidents.',
    perm: 'dashboard.view',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'open_camera_live',
    description: 'UI action: opens a camera in the live viewer for the human operator. Returns a confirm payload; the browser performs the navigation.',
    perm: 'live.view',
    parameters: { type: 'object', properties: { camera: { type: 'string', description: 'Camera name or code' } }, required: ['camera'] },
  },
  {
    name: 'show_recordings',
    description: 'UI action: opens the Recording Explorer preset for a camera and time window. The browser performs the navigation.',
    perm: 'live.view',
    parameters: {
      type: 'object',
      properties: {
        camera: { type: 'string', description: 'Camera name or code' },
        start: { type: 'string', description: 'Window start, ISO 8601' },
        end: { type: 'string', description: 'Window end, ISO 8601' },
        hours: { type: 'number', description: 'Alternative to start: look back N hours from now' },
      },
      required: ['camera'],
    },
  },
]

export async function executeAiTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  switch (name) {
    case 'list_cameras': {
      const filter = typeof args.filter === 'string' ? args.filter.toLowerCase() : null
      const status = typeof args.status === 'string' ? args.status : null
      const cameras = await db.camera.findMany({
        select: {
          code: true, name: true, status: true, category: true, channel: true,
          building: { select: { name: true } },
          nvr: { select: { name: true } },
        },
        orderBy: [{ code: 'asc' }],
      })
      const out = cameras
        .filter((c) => (!filter || c.name.toLowerCase().includes(filter) || c.code.toLowerCase().includes(filter) || c.category.includes(filter)))
        .filter((c) => (!status || c.status === status))
        .slice(0, 100)
        .map((c) => ({
          code: c.code,
          name: c.name,
          status: c.status,
          category: c.category,
          channel: c.channel,
          building: c.building?.name ?? null,
          nvr: c.nvr?.name ?? null,
        }))
      return { count: out.length, cameras: out }
    }
    case 'nvr_status': {
      const [nvrs, connectors] = await Promise.all([
        db.nvrDevice.findMany({ select: { id: true, name: true, status: true, channels: true, model: true }, orderBy: { createdAt: 'asc' } }),
        db.connector.findMany({ orderBy: { createdAt: 'asc' } }),
      ])
      const active = connectors.find((c) => connectorOnline(c))
      let diagnostics: unknown = null
      if (active?.diagnostics) {
        try {
          diagnostics = JSON.parse(active.diagnostics)
        } catch {
          diagnostics = null
        }
      }
      return {
        connector: active
          ? { name: active.name, online: true, version: active.version, lastSeenAt: active.lastSeenAt, tunnel: Boolean(active.tunnelUrl) }
          : { online: false, detail: 'No connector has heartbeated recently. Cameras will report offline until the campus PC connector runs.' },
        nvrs: nvrs.map((n) => ({ name: n.name, status: n.status, channels: n.channels, model: n.model })),
        diagnostics,
      }
    }
    case 'nvr_storage': {
      const nvrs = await db.nvrDevice.findMany({ select: { name: true }, orderBy: { createdAt: 'asc' } })
      const results: Array<Record<string, unknown>> = []
      for (const nvr of nvrs) {
        const slug = nvrSlugFromName(nvr.name)
        const res = await tunnelFetch(`/recapi/nvr-info?nvr=${encodeURIComponent(slug)}`)
        if (res.ok && res.data && typeof res.data === 'object' && 'info' in (res.data as Record<string, unknown>)) {
          const info = (res.data as { info: { device?: unknown; storage?: { disks?: { name?: string; status?: string; capacityGB?: number; freeGB?: number }[] } } | null }).info
          results.push({ nvr: nvr.name, reachable: true, device: info?.device ?? null, disks: info?.storage?.disks ?? [] })
        } else {
          results.push({ nvr: nvr.name, reachable: false, error: res.error })
        }
      }
      return { nvrs: results }
    }
    case 'search_recordings': {
      const camera = await resolveCamera(args)
      if (!camera?.nvr) return { error: 'Camera not found or not assigned to an NVR. Use list_cameras to see valid names.' }
      const { start, end, error } = parseWindow(args)
      if (error) return { error }
      const slug = nvrSlugFromName(camera.nvr.name)
      const res = await tunnelFetch(`/recapi/nvr-search?nvr=${encodeURIComponent(slug)}&channel=${camera.channel ?? 0}&start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`, 20000)
      if (!res.ok) return { error: res.error }
      const data = res.data as { ok?: boolean; error?: string; segments?: { channel: number; start: string; end: string }[] }
      if (!data?.ok) return { error: data?.error ?? 'NVR search failed' }
      const segments = data.segments ?? []
      const totalMs = segments.reduce((sum, s) => sum + Math.max(0, Date.parse(s.end) - Date.parse(s.start)), 0)
      return {
        camera: camera.name,
        nvr: camera.nvr.name,
        window: { start: start.toISOString(), end: end.toISOString() },
        segmentCount: segments.length,
        recordedMs: totalMs,
        coveragePercent: Math.round((totalMs / Math.max(1, end.getTime() - start.getTime())) * 100),
        firstSegment: segments[0] ?? null,
        lastSegment: segments[segments.length - 1] ?? null,
        uiActions: [{ type: 'open_recordings', cameraId: camera.id, cameraName: camera.name, start: start.toISOString(), end: end.toISOString() }],
      }
    }
    case 'search_events': {
      const { start, end } = parseWindow(args)
      const where: { occurredAt: { gte: Date; lte: Date }; kind?: string; cameraId?: string } = { occurredAt: { gte: start, lte: end } }
      if (typeof args.kind === 'string') where.kind = args.kind
      if (typeof args.camera === 'string') {
        const camera = await resolveCamera(args)
        if (!camera) return { error: `Camera "${args.camera}" not found` }
        where.cameraId = camera.id
      }
      const [total, byKind, recent] = await Promise.all([
        db.detectionEvent.count({ where }),
        db.detectionEvent.groupBy({ by: ['kind'], where, _count: { _all: true } }),
        db.detectionEvent.findMany({
          where,
          orderBy: { occurredAt: 'desc' },
          take: 20,
          include: { camera: { select: { name: true, code: true } } },
        }),
      ])
      return {
        window: { start: start.toISOString(), end: end.toISOString() },
        total,
        byKind: byKind.map((k) => ({ kind: k.kind, events: k._count._all })),
        recent: recent.map((e) => ({ kind: e.kind, count: e.count, at: e.occurredAt.toISOString(), camera: e.camera ? `${e.camera.name} (${e.camera.code})` : (e.streamKey ?? null) })),
      }
    }
    case 'search_face_events': {
      const { start, end, error } = parseWindow(args)
      if (error) return { error }
      const where: { occurredAt: { gte: Date; lte: Date }; cameraId?: string } = { occurredAt: { gte: start, lte: end } }
      if (typeof args.camera === 'string') {
        const camera = await resolveCamera(args)
        if (!camera) return { error: `Camera "${args.camera}" not found` }
        where.cameraId = camera.id
      }
      const [total, bySource, byCamera, recent] = await Promise.all([
        db.faceEvent.count({ where }),
        db.faceEvent.groupBy({ by: ['source'], where, _count: { _all: true } }),
        db.faceEvent.groupBy({ by: ['cameraId'], where: { ...where, cameraId: { not: null } }, _count: { _all: true }, orderBy: { _count: { cameraId: 'desc' } }, take: 8 }),
        db.faceEvent.findMany({
          where,
          orderBy: { occurredAt: 'desc' },
          take: 10,
          select: { id: true, source: true, score: true, occurredAt: true, watchlistHit: true, camera: { select: { name: true, code: true } } },
        }),
      ])
      const camIds = byCamera.map((b) => b.cameraId).filter((v): v is string => Boolean(v))
      const cams = camIds.length ? await db.camera.findMany({ where: { id: { in: camIds } }, select: { id: true, name: true, code: true } }) : []
      const camName = new Map(cams.map((c) => [c.id, `${c.name} (${c.code})`]))
      return {
        window: { start: start.toISOString(), end: end.toISOString() },
        total,
        bySource: bySource.map((s) => ({ source: s.source, detections: s._count._all })),
        topCameras: byCamera.map((b) => ({ camera: b.cameraId ? camName.get(b.cameraId) ?? null : null, detections: b._count._all })),
        recent: recent.map((f) => ({
          source: f.source,
          at: f.occurredAt.toISOString(),
          camera: f.camera ? `${f.camera.name} (${f.camera.code})` : null,
          watchlistHit: f.watchlistHit,
        })),
        note: 'Face crops are stored on this platform only; the detector runs locally on the campus connector and no image data reaches an AI provider.',
      }
    }
    case 'watchlist_summary': {
      const [total, active, byRole] = await Promise.all([
        db.watchlistPerson.count(),
        db.watchlistPerson.count({ where: { active: true } }),
        db.watchlistPerson.groupBy({ by: ['role'], where: { active: true }, _count: { _all: true } }),
      ])
      return {
        enrolled: total,
        active,
        byRole: byRole.map((r) => ({ role: r.role, people: r._count._all })),
        matching: 'Face matching runs on device hardware: camera face libraries and ZKTeco biometric machines. The portal stores reference crops and detection results; it never sends images to an external AI provider.',
      }
    }
    case 'system_health': {
      const [camTotal, camOnline, camOffline, nvrTotal, openIncidents, connector] = await Promise.all([
        db.camera.count(),
        db.camera.count({ where: { status: 'connected' } }),
        db.camera.count({ where: { status: 'offline' } }),
        db.nvrDevice.count(),
        db.incident.count({ where: { status: { in: ['open', 'assigned', 'in_review'] } } }),
        activeConnectorRow(),
      ])
      return {
        cameras: { total: camTotal, online: camOnline, offline: camOffline },
        nvrs: { total: nvrTotal },
        openIncidents,
        connector: connector
          ? { name: connector.name, version: connector.version, lastSeenAt: connector.lastSeenAt, tunnel: Boolean(connector.tunnelUrl) }
          : null,
        note: connector ? null : 'The campus connector is offline: the platform can show records but no live video or NVR queries until it reconnects.',
      }
    }
    case 'open_camera_live': {
      const camera = await resolveCamera(args)
      if (!camera) return { error: `Camera "${String(args.camera ?? '')}" not found` }
      return {
        camera: camera.name,
        code: camera.code,
        status: camera.status,
        uiActions: [{ type: 'open_camera', cameraId: camera.id, cameraName: camera.name }],
      }
    }
    case 'show_recordings': {
      const camera = await resolveCamera(args)
      if (!camera) return { error: `Camera "${String(args.camera ?? '')}" not found` }
      const { start, end } = parseWindow(args)
      return {
        camera: camera.name,
        window: { start: start.toISOString(), end: end.toISOString() },
        uiActions: [{ type: 'open_recordings', cameraId: camera.id, cameraName: camera.name, start: start.toISOString(), end: end.toISOString() }],
      }
    }
    default:
      return { error: `Unknown tool "${name}"` }
  }
}

export function aiSystemPrompt(institution: string | null, role: string): string {
  return [
    `You are the AI assistant of Caught on Camera, an enterprise CCTV management platform${institution ? ` for ${institution}` : ''}.`,
    `The operator you are talking to has the role "${role}". Tools are permission-checked server-side; if a tool reports a permission error, tell the operator honestly.`,
    'Facts you must respect:',
    '- Permanent CCTV recordings live ONLY on three Hikvision NVRs (192.168.100.101, .102, .103 in the Admin Office network, reachable via the campus connector bridge PC).',
    '- The Windows bridge PC never archives video. You never claim footage exists when the NVR cannot supply it.',
    '- You never reveal camera IPs, credentials, or internal network details beyond what tools return.',
    '- You help with camera status, NVR health, recording availability, detection events and operational guidance.',
    '- Face detection runs locally on the campus connector (PICO detector) plus camera hardware face libraries; face crops stay on this platform and are never sent to any AI provider. The ZKTeco biometric machines report punches through the connector.',
    '- If a tool fails because the connector is offline or the NVR is unreachable, say exactly that and suggest checking the Connector workspace.',
    '- Keep answers short, factual and operational. Use plain language for control-room operators.',
  ].join(' ')
}
