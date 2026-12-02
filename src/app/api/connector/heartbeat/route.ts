import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, route, readJson, clientMeta } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { requireConnector } from '@/lib/connector-auth'

// Connector heartbeat: every 15 seconds the connector reports its public
// tunnel URL and the live/offline state of every camera stream it serves.
// Camera liveness is measured by the connector itself (bytes flowing from the
// NVR), so the portal only mirrors what the hardware really does.

interface HeartbeatCamera {
  streamKey: string
  online: boolean
  error?: string
}

interface HeartbeatBody {
  tunnelUrl?: string
  lanUrl?: string
  version?: string
  mediaKey?: string
  lastError?: string
  cameras?: HeartbeatCamera[]
  diagnostics?: unknown
}

export const POST = route(async (req: NextRequest) => {
  const connector = await requireConnector(req)
  if (!connector) return jsonOk({ error: 'invalid_connector_token' }, 401)

  const body = (await readJson<HeartbeatBody>(req).catch(() => ({}))) as HeartbeatBody

  const isOnline = Array.isArray(body.cameras) || Boolean(body.tunnelUrl)

  // Diagnostics snapshot (connector v1.7.0+): keep the latest one. Bound the
  // size so a broken connector cannot abuse the column.
  let diagnosticsJson: string | undefined = undefined
  if (body.diagnostics !== undefined && body.diagnostics !== null) {
    try {
      const json = JSON.stringify(body.diagnostics)
      if (json.length <= 16384) diagnosticsJson = json
    } catch {
      diagnosticsJson = undefined
    }
  }

  await db.connector.update({
    where: { id: connector.id },
    data: {
      status: isOnline ? 'online' : 'offline',
      lastSeenAt: new Date(),
      tunnelUrl: body.tunnelUrl ?? undefined,
      lanUrl: body.lanUrl ?? undefined,
      version: body.version ?? undefined,
      mediaKey: body.mediaKey ?? undefined,
      diagnostics: diagnosticsJson,
      lastError: body.lastError ?? null,
    },
  })

  const cameras = Array.isArray(body.cameras) ? body.cameras : []
  let updated = 0
  for (const cam of cameras.slice(0, 512)) {
    if (!cam?.streamKey) continue
    try {
      await db.camera.updateMany({
        where: { streamKey: cam.streamKey },
        data: {
          status: cam.online ? 'connected' : 'offline',
          integrationStatus: cam.online ? 'live' : 'error',
          integrationError: cam.online ? null : (cam.error ?? 'Stream stopped'),
          lastSeenAt: cam.online ? new Date() : undefined,
        },
      })
      updated++
    } catch {
      // streamKey not registered yet (heartbeat raced registration); ignored
    }
  }

  if (body.lastError) {
    await writeAudit({
      userId: null,
      actorEmail: `connector:${connector.name}`,
      action: 'connector_error',
      entityType: 'Connector',
      entityId: connector.id,
      result: 'error',
      detail: { error: body.lastError.slice(0, 400) },
      ...clientMeta(req),
    })
  }

  return jsonOk({ ok: true, camerasUpdated: updated, serverTime: new Date().toISOString() })
})
