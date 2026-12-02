import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route } from '@/lib/api'
import { TOKEN_PARAM } from '@/lib/connector-playback'

// Recordings listing proxy: asks the campus connector (over its public tunnel,
// authenticated) for the recorded segment list of one camera. Falls through
// with an honest empty list when the connector is not online; nothing is
// faked. Playback of the files themselves streams directly from the connector,
// not through this serverless function.

export const GET = route(async (req: NextRequest) => {
  await requirePerm('live.view')
  const cameraId = req.nextUrl.searchParams.get('cameraId') ?? ''
  if (!cameraId) return jsonOk({ error: 'cameraId_required' }, 400)

  const camera = await db.camera.findUnique({
    where: { id: cameraId },
    select: { id: true, streamKey: true, code: true, name: true },
  })
  if (!camera?.streamKey) return jsonOk({ camera: null, connector: null, files: [] })

  const connector = await db.connector.findFirst({ where: { status: 'online' } })
  if (!connector?.tunnelUrl) {
    return jsonOk({ camera, connector: null, files: [], detail: 'Connector is not online right now' })
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 4000)
  try {
    const base = connector.tunnelUrl.replace(/\/+$/, '')
    const res = await fetch(`${base}/recapi/list?src=${encodeURIComponent(camera.streamKey)}&k=${TOKEN_PARAM(connector)}`, {
      signal: controller.signal,
    })
    if (!res.ok) throw new Error(`connector responded ${res.status}`)
    const data = (await res.json()) as { files?: { name: string; size: number; mtime: number; url: string }[]; legacy?: boolean; note?: string | null }
    return jsonOk({
      camera,
      connector: { name: connector.name },
      files: data.files ?? [],
      legacy: Boolean(data.legacy),
      note: data.note ?? (data.files?.length ? 'Legacy local segments from connector v1.x (read-only). Permanent recordings are on the NVR.' : null),
    })
  } catch (e) {
    return jsonOk({
      camera,
      connector: { name: connector.name },
      files: [],
      detail: `Could not reach the connector recordings API: ${e instanceof Error ? e.message : String(e)}`,
    })
  } finally {
    clearTimeout(timer)
  }
})
