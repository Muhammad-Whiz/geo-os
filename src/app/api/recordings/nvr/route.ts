import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route } from '@/lib/api'
import { connectorOnline, nvrSearchUrl, nvrSlugFromName, type NvrSearchResponse } from '@/lib/connector-playback'

// Recording Explorer: search what the NVR actually has on disk for one camera
// in one window. The request is relayed to the campus connector bridge, which
// asks the NVR via ISAPI. The portal stores no recordings; everything returned
// here is a live answer from the NVR, or an honest error.

export const GET = route(async (req: NextRequest) => {
  await requirePerm('live.view')
  const sp = req.nextUrl.searchParams
  const cameraId = sp.get('cameraId') ?? ''
  const start = sp.get('start') ?? ''
  const end = sp.get('end') ?? ''
  if (!cameraId || !start || !end) return jsonOk({ error: 'cameraId, start and end are required' }, 400)
  const startMs = Date.parse(start)
  const endMs = Date.parse(end)
  if (isNaN(startMs) || isNaN(endMs)) return jsonOk({ error: 'start and end must be ISO timestamps' }, 400)
  if (endMs <= startMs) return jsonOk({ error: 'end must be after start' }, 400)
  if (endMs - startMs > 24 * 3600 * 1000) return jsonOk({ error: 'Window too large: search at most 24 hours at a time' }, 400)

  const camera = await db.camera.findUnique({
    where: { id: cameraId },
    select: { id: true, code: true, name: true, channel: true, status: true, nvr: { select: { id: true, name: true, status: true } } },
  })
  if (!camera) return jsonOk({ error: 'Camera not found' }, 404)
  if (!camera.nvr) {
    return jsonOk({ camera, connector: null, segments: [], detail: 'This camera is not assigned to an NVR, so no NVR recordings can be searched.' })
  }

  const connector = (await db.connector.findMany()).find((c) => connectorOnline(c)) ?? null
  if (!connector?.tunnelUrl) {
    return jsonOk({ camera, connector: null, segments: [], detail: 'The campus connector bridge is offline, so the NVRs cannot be queried right now.' })
  }

  const url = nvrSearchUrl(connector, camera.nvr.name, { start, end, channel: camera.channel ?? undefined })
  if (!url) return jsonOk({ camera, connector: { name: connector.name }, segments: [], detail: 'Connector is online but has no media capability configured.' })

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 20_000)
  try {
    const res = await fetch(url, { signal: controller.signal })
    const data = (await res.json().catch(() => null)) as NvrSearchResponse | null
    if (!data) return jsonOk({ camera, connector: { name: connector.name }, segments: [], detail: `Connector returned HTTP ${res.status}` })
    if (!data.ok) return jsonOk({ camera, connector: { name: connector.name }, segments: [], detail: data.error ?? 'NVR search failed' })
    return jsonOk({
      camera,
      connector: { name: connector.name },
      nvr: camera.nvr,
      segments: data.segments ?? [],
      source: 'nvr',
      slug: nvrSlugFromName(camera.nvr.name),
    })
  } catch (e) {
    return jsonOk({
      camera,
      connector: { name: connector.name },
      segments: [],
      detail: `Could not reach the connector bridge: ${e instanceof Error ? e.message : String(e)}`,
    })
  } finally {
    clearTimeout(timer)
  }
})
