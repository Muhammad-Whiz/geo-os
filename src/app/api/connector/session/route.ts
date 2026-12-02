import { db } from '@/lib/db'
import { jsonOk, requirePerm, route } from '@/lib/api'
import { connectorOnline } from '@/lib/connector-playback'

// One request that feeds the whole live wall: every camera the signed-in user
// may see plus connector playback info. Designed for speed: a single round
// trip, no N+1 queries, sensitive fields still redacted per role.

export const GET = route(async () => {
  const session = await requirePerm('live.view')
  const canSensitive = await requirePerm('camera.view_sensitive').then(() => true).catch(() => false)
  const canManageCameras = await requirePerm('camera.manage').then(() => true).catch(() => false)

  const [cameras, connectors, nvrs] = await Promise.all([
    db.camera.findMany({
      select: {
        id: true, code: true, name: true, status: true, integrationStatus: true,
        integrationError: true, lastSeenAt: true, channel: true, streamKey: true,
        category: true, locationNote: true, room: true, mapX: true, mapY: true,
        nvr: { select: { id: true, name: true, status: true } },
        building: { select: { id: true, name: true, code: true } },
      },
      orderBy: [{ channel: 'asc' }, { code: 'asc' }],
    }),
    db.connector.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true, name: true, status: true, tunnelUrl: true, lanUrl: true, mediaKey: true,
        hostname: true, version: true, lastSeenAt: true, lastError: true, diagnostics: true,
      },
    }),
    db.nvrDevice.findMany({
      select: {
        id: true, name: true, status: true, ip: canSensitive, channels: true, manufacturer: true, deviceType: true,
        credential: { select: { id: true } },
      },
      orderBy: { createdAt: 'asc' },
    }),
  ])

  const active = connectors.find((c) => connectorOnline(c)) ?? null
  const activeAny = connectors.find((c) => c.status === 'online' && c.tunnelUrl) ?? active

  // Parse the stored diagnostics JSON defensively: a corrupt snapshot must
  // never break the live wall payload.
  function parseDiagnostics(raw: string | null): unknown {
    if (!raw) return null
    try {
      const parsed = JSON.parse(raw) as unknown
      if (parsed && typeof parsed === 'object') return parsed
      return null
    } catch {
      return null
    }
  }

  return jsonOk({
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      role: session.user.role,
      canManage: canSensitive,
      canManageCameras,
    },
    connector: active
      ? { ...active, mediaKey: active.mediaKey ?? undefined, diagnostics: parseDiagnostics(active.diagnostics) }
      : null,
    connectors: connectors.map((c) => ({ ...c, mediaKey: undefined, diagnostics: parseDiagnostics(c.diagnostics) })),
    nvrs: nvrs.map((n) => ({
      id: n.id,
      name: n.name,
      status: n.status,
      ip: n.ip ?? null,
      channels: n.channels ?? null,
      manufacturer: n.manufacturer ?? null,
      deviceType: n.deviceType,
      hasCredentials: Boolean(n.credential),
    })),
    cameras: cameras.map((c) => ({
      ...c,
      playable: Boolean(c.streamKey) && c.status === 'connected' && Boolean(activeAny),
    })),
    serverTime: new Date().toISOString(),
  })
})
