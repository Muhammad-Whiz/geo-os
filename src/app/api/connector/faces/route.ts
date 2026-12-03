import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, route, readJson } from '@/lib/api'
import { requireConnector } from '@/lib/connector-auth'

// Face ingestion from the campus connector v3.0.0. Two honest sources:
// - connector_ai: the connector's local PICO detector found a face in a
//   periodic ISAPI snapshot (crop downscaled at the connector)
// - nvr_facesnap: the camera's own hardware face detection relayed a crop
// Each face also produces one DetectionEvent row (kind: face) so dashboards
// and the AI tools see face activity counts without touching image data.

interface FaceItem {
  camera?: string // streamKey from the connector
  source?: string
  boxX?: number
  boxY?: number
  boxW?: number
  boxH?: number
  score?: number | null
  jpeg?: string // base64 JPEG
  width?: number
  height?: number
  watchlistHit?: string | null
  at?: string
}

// Working buffer, not an archive: keep the newest rows only.
const FACE_CAP = 4000
const MAX_JPEG_B64 = 400000 // ~300 KB binary, crops are far smaller
const SOURCE_WHITELIST = new Set(['connector_ai', 'nvr_facesnap'])

export const POST = route(async (req: NextRequest) => {
  const connector = await requireConnector(req)
  if (!connector) return jsonOk({ error: 'invalid_connector_token' }, 401)

  const body = (await readJson<{ faces?: FaceItem[] }>(req).catch(() => ({}))) as { faces?: FaceItem[] }
  const items = Array.isArray(body.faces) ? body.faces.slice(0, 40) : []
  if (items.length === 0) return jsonOk({ stored: 0 })

  const streamKeys = [...new Set(items.map((i) => String(i.camera ?? '')).filter(Boolean))]
  const cameras = streamKeys.length
    ? await db.camera.findMany({ where: { streamKey: { in: streamKeys } }, select: { id: true, streamKey: true } })
    : []
  const byKey = new Map(cameras.map((c) => [c.streamKey ?? '', c.id]))

  const now = Date.now()
  const rows: {
    cameraId: string | null
    streamKey: string | null
    source: string
    boxX: number | null
    boxY: number | null
    boxW: number | null
    boxH: number | null
    score: number | null
    jpegData: string
    width: number | null
    height: number | null
    watchlistHit: string | null
    occurredAt: Date
  }[] = []
  const detectionByCamera = new Map<string, number>() // streamKey -> faces in this batch
  for (const i of items) {
    const jpeg = String(i.jpeg ?? '')
    if (!jpeg || jpeg.length < 200 || jpeg.length > MAX_JPEG_B64) continue
    if (!/^[A-Za-z0-9+/=\r\n]+$/.test(jpeg.slice(0, 64))) continue // base64 shape check
    const parsed = i.at ? new Date(String(i.at)) : new Date()
    const at = Number.isFinite(parsed.getTime()) ? parsed : new Date()
    if (Math.abs(now - at.getTime()) > 15 * 60 * 1000) continue // stale connector clock: reject
    const source = SOURCE_WHITELIST.has(String(i.source)) ? String(i.source) : 'connector_ai'
    const streamKey = String(i.camera ?? '') || null
    const pct = (v: unknown): number | null => {
      const n = Number(v)
      return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null
    }
    const scoreRaw = Number(i.score)
    rows.push({
      cameraId: (streamKey && byKey.get(streamKey)) || null,
      streamKey,
      source,
      boxX: pct(i.boxX),
      boxY: pct(i.boxY),
      boxW: pct(i.boxW),
      boxH: pct(i.boxH),
      score: Number.isFinite(scoreRaw) ? Math.min(1, Math.max(0, scoreRaw)) : null,
      jpegData: jpeg,
      width: Number.isFinite(Number(i.width)) ? Math.trunc(Number(i.width)) : null,
      height: Number.isFinite(Number(i.height)) ? Math.trunc(Number(i.height)) : null,
      watchlistHit: i.watchlistHit ? String(i.watchlistHit).slice(0, 120) : null,
      occurredAt: at,
    })
    if (streamKey) detectionByCamera.set(streamKey, (detectionByCamera.get(streamKey) ?? 0) + 1)
  }

  if (rows.length > 0) {
    await db.faceEvent.createMany({ data: rows })
    // unified timeline: one face detection event per camera per batch
    const detRows = [...detectionByCamera.entries()].map(([streamKey, count]) => ({
      cameraId: byKey.get(streamKey) || null,
      streamKey,
      kind: 'face',
      count: Math.min(count, 99),
      occurredAt: new Date(),
    }))
    if (detRows.length > 0) await db.detectionEvent.createMany({ data: detRows })
    await pruneFaces()
  }

  return jsonOk({ stored: rows.length })
})

// Housekeeping: delete the oldest rows beyond the cap so the table stays a
// live working buffer. Runs best-effort after every batch.
async function pruneFaces(): Promise<void> {
  try {
    const count = await db.faceEvent.count()
    if (count <= FACE_CAP) return
    const excess = count - FACE_CAP
    const victims = await db.faceEvent.findMany({
      orderBy: { occurredAt: 'asc' },
      take: excess,
      select: { id: true },
    })
    if (victims.length > 0) {
      await db.faceEvent.deleteMany({ where: { id: { in: victims.map((v) => v.id) } } })
    }
  } catch {
    // pruning must never break ingestion
  }
}
