import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route } from '@/lib/api'
import { connectorOnline, nvrInfoUrl, type NvrInfoResponse } from '@/lib/connector-playback'

// NVR device facts (model, firmware, clock, HDD health) read live from the
// device through the connector bridge. Powers the NVR health cards and the
// AI storage questions. No data is cached: what the NVR reports is what the
// user sees.

export const GET = route(async (req: NextRequest) => {
  await requirePerm('nvr.view')
  const nvrId = req.nextUrl.searchParams.get('nvrId') ?? ''
  if (!nvrId) return jsonOk({ error: 'nvrId is required' }, 400)
  const nvr = await db.nvrDevice.findUnique({ where: { id: nvrId }, select: { id: true, name: true, status: true, model: true, manufacturer: true, channels: true } })
  if (!nvr) return jsonOk({ error: 'NVR not found' }, 404)

  const connector = (await db.connector.findMany()).find((c) => connectorOnline(c)) ?? null
  if (!connector?.tunnelUrl) {
    return jsonOk({ nvr, connector: null, info: null, detail: 'The campus connector bridge is offline, so this NVR cannot be queried right now.' })
  }
  const url = nvrInfoUrl(connector, nvr.name)
  if (!url) return jsonOk({ nvr, connector: { name: connector.name }, info: null, detail: 'Connector is online but has no media capability configured.' })

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12_000)
  try {
    const res = await fetch(url, { signal: controller.signal })
    const data = (await res.json().catch(() => null)) as NvrInfoResponse | null
    if (!data) return jsonOk({ nvr, connector: { name: connector.name }, info: null, detail: `Connector returned HTTP ${res.status}` })
    if (!data.ok) return jsonOk({ nvr, connector: { name: connector.name }, info: null, detail: data.error ?? 'NVR info failed' })
    return jsonOk({ nvr, connector: { name: connector.name }, info: data.info })
  } catch (e) {
    return jsonOk({ nvr, connector: { name: connector.name }, info: null, detail: `Could not reach the connector bridge: ${e instanceof Error ? e.message : String(e)}` })
  } finally {
    clearTimeout(timer)
  }
})
