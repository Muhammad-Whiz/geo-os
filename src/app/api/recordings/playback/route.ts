import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson } from '@/lib/api'
import { connectorOnline, nvrPlaybackCreateUrl, type PlaybackCreateResponse } from '@/lib/connector-playback'

// Playback session bootstrap: asks the connector bridge to register a
// temporary go2rtc stream that reads the requested NVR recording window over
// RTSP, then returns the HLS URL the browser plays directly from the bridge.
// Nothing is recorded or stored anywhere in this flow: it is a live relay of
// what the NVR already holds.

const PlaybackSchema = z.object({
  cameraId: z.string().min(1),
  start: z.string().min(10),
  end: z.string().min(10),
})

export const POST = route(async (req: NextRequest) => {
  await requirePerm('live.view')
  const body = PlaybackSchema.parse(await readJson(req))
  const startMs = Date.parse(body.start)
  const endMs = Date.parse(body.end)
  if (isNaN(startMs) || isNaN(endMs)) return jsonOk({ error: 'start and end must be ISO timestamps' }, 400)
  if (endMs <= startMs) return jsonOk({ error: 'end must be after start' }, 400)
  if (endMs - startMs > 120 * 60 * 1000) return jsonOk({ error: 'Playback window too large (max 120 minutes per session)' }, 400)

  const camera = await db.camera.findUnique({
    where: { id: body.cameraId },
    select: { id: true, code: true, name: true, channel: true, nvr: { select: { id: true, name: true } } },
  })
  if (!camera) return jsonOk({ error: 'Camera not found' }, 404)
  if (!camera.nvr) return jsonOk({ error: 'This camera is not assigned to an NVR' }, 400)
  if (!camera.channel) return jsonOk({ error: 'This camera has no NVR channel recorded yet; wait for the connector to register it' }, 400)

  const connector = (await db.connector.findMany()).find((c) => connectorOnline(c)) ?? null
  if (!connector?.tunnelUrl) return jsonOk({ error: 'The campus connector bridge is offline, so NVR playback is unavailable right now' }, 200)

  const createUrl = nvrPlaybackCreateUrl(connector, camera.nvr.name, { channel: camera.channel, start: body.start, end: body.end })
  if (!createUrl) return jsonOk({ error: 'Connector is online but has no media capability configured' }, 200)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 15_000)
  try {
    const res = await fetch(createUrl, { signal: controller.signal })
    const data = (await res.json().catch(() => null)) as PlaybackCreateResponse | null
    if (!data) return jsonOk({ error: `Connector returned HTTP ${res.status}` }, 200)
    if (!data.ok || !data.hls) return jsonOk({ error: data.error ?? 'The NVR could not open this playback window (window may have no recording, or the firmware refuses RTSP playback)' }, 200)
    const base = connector.tunnelUrl.replace(/\/+$/, '')
    return jsonOk({
      ok: true,
      hlsUrl: `${base}${data.hls}&k=${encodeURIComponent(connector.mediaKey ?? '')}`,
      mp4Url: `${base}${data.mp4}&k=${encodeURIComponent(connector.mediaKey ?? '')}`,
      camera: { id: camera.id, name: camera.name, code: camera.code, channel: camera.channel },
      nvr: camera.nvr,
      window: { start: body.start, end: body.end },
      source: 'nvr',
    })
  } catch (e) {
    return jsonOk({ error: `Could not reach the connector bridge: ${e instanceof Error ? e.message : String(e)}` }, 200)
  } finally {
    clearTimeout(timer)
  }
})
