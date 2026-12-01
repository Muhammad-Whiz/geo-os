import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, route, readJson, clientMeta } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { requireConnector } from '@/lib/connector-auth'

// Camera registration from the campus connector. After the connector probes an
// NVR it pushes every discovered channel here; cameras are upserted by their
// stable stream key (nvr slug + channel) so re-discovery never duplicates.

interface DiscoveredChannel {
  channel: number
  name?: string
  online?: boolean
  rtspPath?: string
}

function nvrSlug(name: string): string {
  const words = name
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .trim()
    .split(/\s+/)
  const num = words.filter((w) => /^\d+$/.test(w))
  const alpha = words.filter((w) => /^[a-z]{3,}$/.test(w)).slice(0, 1)
  return [...alpha, ...num].join('-') || 'nvr'
}

export const POST = route(async (req: NextRequest) => {
  const connector = await requireConnector(req)
  if (!connector) return jsonOk({ error: 'invalid_connector_token' }, 401)

  const body = await readJson<{
    nvrId: string
    channels: DiscoveredChannel[]
    maxChannelSeen?: number
  }>(req)

  const nvr = await db.nvrDevice.findUnique({ where: { id: body.nvrId }, include: { credential: true } })
  if (!nvr) return jsonOk({ error: 'unknown_nvr', detail: body.nvrId }, 404)

  const slug = nvrSlug(nvr.name)
  let created = 0
  let updated = 0
  const codes: string[] = []

  for (const ch of body.channels) {
    if (!Number.isInteger(ch.channel) || ch.channel < 1 || ch.channel > 256) continue
    const streamKey = `${slug}-c${ch.channel}`
    const code = `PH-${slug.replace(/-/g, '').toUpperCase()}-C${String(ch.channel).padStart(2, '0')}`
    const online = ch.online !== false
    const existing = await db.camera.findUnique({ where: { streamKey } })
    const data = {
      name: ch.name?.trim() || `NVR Channel ${ch.channel}`,
      nvrId: nvr.id,
      channel: ch.channel,
      streamKey,
      ip: nvr.ip,
      port: 554,
      protocol: 'rtsp',
      streamPath: ch.rtspPath ?? `/Streaming/Channels/${ch.channel}01`,
      manufacturer: nvr.manufacturer ?? 'Hikvision',
      streamKind: 'rtsp',
      status: online ? 'connected' : 'offline',
      integrationStatus: online ? 'live' : 'error',
      integrationError: online ? null : 'No video from this channel during discovery probe',
      lastSeenAt: online ? new Date() : undefined,
      hasCredentials: Boolean(nvr.credential),
    }
    if (existing) {
      await db.camera.update({ where: { id: existing.id }, data })
      updated++
    } else {
      // Unique code collision safety: append the channel again if taken.
      const codeTaken = await db.camera.findUnique({ where: { code } })
      const safeCode = codeTaken ? `${code}-${streamKey.slice(-4)}` : code
      await db.camera.create({
        data: { code: safeCode, ...data },
      })
      created++
    }
    codes.push(streamKey)
  }

  if (body.maxChannelSeen && (!nvr.channels || nvr.channels < body.maxChannelSeen)) {
    await db.nvrDevice.update({ where: { id: nvr.id }, data: { channels: body.maxChannelSeen } })
  }
  await db.nvrDevice.update({
    where: { id: nvr.id },
    data: { status: 'online' },
  })

  await writeAudit({
    userId: null,
    actorEmail: `connector:${connector.name}`,
    action: 'connector_register_cameras',
    entityType: 'NvrDevice',
    entityId: nvr.id,
    result: 'ok',
    detail: { nvr: nvr.name, created, updated, streams: codes.length },
    ...clientMeta(req),
  })

  return jsonOk({ ok: true, created, updated, streams: codes, nvrStatus: 'online' })
})
