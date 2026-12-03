import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, route, readJson } from '@/lib/api'
import { requireConnector } from '@/lib/connector-auth'

// Biometric machine ingest from the campus connector v3.0.0. The connector
// speaks the real ZKTeco /iclock/cdata PUSH protocol on the campus LAN and
// forwards parsed rows here. Rows are stored honestly: what the machine
// reported, nothing more. kind: register | heartbeat | punch | enroll |
// userinfo | other. No credentials, no raw biometric templates.

interface BioItem {
  serial?: string
  kind?: string
  personPin?: string | null
  pin?: string | null // legacy field name accepted for compatibility
  detail?: Record<string, unknown> | null
  at?: string
}

const KIND_WHITELIST = new Set(['register', 'heartbeat', 'punch', 'enroll', 'userinfo', 'error', 'other'])
const MAX_EVENTS = 100

export const POST = route(async (req: NextRequest) => {
  const connector = await requireConnector(req)
  if (!connector) return jsonOk({ error: 'invalid_connector_token' }, 401)

  const body = (await readJson<{ events?: BioItem[] }>(req).catch(() => ({}))) as { events?: BioItem[] }
  const items = Array.isArray(body.events) ? body.events.slice(0, MAX_EVENTS) : []
  if (items.length === 0) return jsonOk({ stored: 0 })

  // Heartbeats from known serials do not need a row each: they only update the
  // device liveness. register/punch/enroll/userinfo/error rows are stored.
  const serials = [...new Set(items.map((i) => String(i.serial ?? '').trim()).filter(Boolean))]
  const devices = serials.length
    ? await db.nvrDevice.findMany({
        where: { OR: [{ serialNumber: { in: serials } }, { deviceType: { in: ['biometric', 'facial'] } }] },
        select: { id: true, serialNumber: true, name: true, deviceType: true },
      })
    : []
  // match by serial first; biometric-typed rows without a serial stay unmatched
  const bySerial = new Map(devices.filter((d) => d.serialNumber).map((d) => [d.serialNumber as string, d]))

  const now = Date.now()
  const rows: {
    deviceId: string | null
    serial: string
    kind: string
    personPin: string | null
    detail: string | null
    occurredAt: Date
  }[] = []
  for (const i of items) {
    const serial = String(i.serial ?? '').trim().slice(0, 64)
    if (!serial) continue
    const kind = KIND_WHITELIST.has(String(i.kind)) ? String(i.kind) : 'other'
    const parsed = i.at ? new Date(String(i.at)) : new Date()
    const at = Number.isFinite(parsed.getTime()) ? parsed : new Date()
    if (kind === 'heartbeat') continue // liveness only, not stored per row
    if (Math.abs(now - at.getTime()) > 7 * 24 * 3600 * 1000) continue // reject ancient/replay rows
    const device = bySerial.get(serial) ?? null
    const pin = i.personPin ? String(i.personPin).trim().slice(0, 32) : (i.pin ? String(i.pin).trim().slice(0, 32) : null)
    let detailJson: string | null = null
    if (i.detail && typeof i.detail === 'object') {
      try {
        detailJson = JSON.stringify(i.detail).slice(0, 1000)
      } catch {
        detailJson = null
      }
    }
    rows.push({ deviceId: device?.id ?? null, serial, kind, personPin: pin, detail: detailJson, occurredAt: at })
  }

  if (rows.length > 0) {
    await db.biometricEvent.createMany({ data: rows })
    // keep the working buffer bounded like the face table
    const count = await db.biometricEvent.count()
    if (count > 10000) {
      const victims = await db.biometricEvent.findMany({ orderBy: { occurredAt: 'asc' }, take: count - 10000, select: { id: true } })
      if (victims.length > 0) await db.biometricEvent.deleteMany({ where: { id: { in: victims.map((v) => v.id) } } })
    }
  }

  return jsonOk({ stored: rows.length })
})
