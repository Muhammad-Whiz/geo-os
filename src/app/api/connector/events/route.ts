import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, route, readJson } from '@/lib/api'
import { requireConnector } from '@/lib/connector-auth'

// Smart-event ingestion from the campus connector. The connector long-polls
// each NVR's Hikvision alertStream (digest auth), maps event types honestly
// (motion / person-class / line crossing / region intrusion / tamper),
// throttles repeats, and flushes batches here. The portal stores what the
// hardware actually reported and nothing more.

interface EventItem {
  camera?: string // streamKey from the connector, e.g. nvr-1-c3
  kind?: string
  count?: number
  at?: string
}

const KIND_WHITELIST = new Set([
  'motion', 'person', 'vehicle', 'face', 'line_crossing', 'region_intrusion', 'tamper', 'other',
])

export const POST = route(async (req: NextRequest) => {
  const connector = await requireConnector(req)
  if (!connector) return jsonOk({ error: 'invalid_connector_token' }, 401)

  const body = (await readJson<{ events?: EventItem[] }>(req).catch(() => ({}))) as { events?: EventItem[] }
  const items = Array.isArray(body.events) ? body.events.slice(0, 200) : []
  if (items.length === 0) return jsonOk({ stored: 0 })

  const streamKeys = [...new Set(items.map((i) => String(i.camera ?? '')).filter(Boolean))]
  const cameras = streamKeys.length
    ? await db.camera.findMany({ where: { streamKey: { in: streamKeys } }, select: { id: true, streamKey: true } })
    : []
  const byKey = new Map(cameras.map((c) => [c.streamKey ?? '', c.id]))

  const now = Date.now()
  const rows = items
    .map((i) => {
      const kind = KIND_WHITELIST.has(String(i.kind)) ? String(i.kind) : 'other'
      const parsed = i.at ? new Date(String(i.at)) : new Date()
      const at = Number.isFinite(parsed.getTime()) ? parsed : new Date()
      // reject events more than 10 minutes away from server time: the NVR
      // clock may drift, but nothing older belongs in a live feed
      if (Math.abs(now - at.getTime()) > 10 * 60 * 1000) return null
      const count = Math.min(Math.max(Math.floor(Number(i.count) || 1), 1), 99)
      const streamKey = String(i.camera ?? '') || null
      return {
        cameraId: (streamKey && byKey.get(streamKey)) || null,
        streamKey,
        kind,
        count,
        occurredAt: at,
      }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)

  if (rows.length > 0) await db.detectionEvent.createMany({ data: rows })
  return jsonOk({ stored: rows.length })
})
