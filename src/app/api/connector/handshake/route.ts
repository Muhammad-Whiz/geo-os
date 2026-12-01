import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, route, readJson, clientMeta } from '@/lib/api'
import { openSecret } from '@/lib/crypto-vault'
import { requireConnector } from '@/lib/connector-auth'

// Connector handshake: the campus connector authenticates with its bearer
// token and receives the registered NVR fleet with decrypted device logins so
// it can reach the hardware over the campus LAN. Device credentials are only
// ever exposed on this authenticated machine-to-machine endpoint.

export const POST = route(async (req: NextRequest) => {
  const connector = await requireConnector(req)
  if (!connector) return jsonOk({ error: 'invalid_connector_token' }, 401)

  const body = await readJson<{ hostname?: string; version?: string; lanUrl?: string; mediaKey?: string }>(req).catch(() => ({}) as { hostname?: string; version?: string; lanUrl?: string; mediaKey?: string })

  await db.connector.update({
    where: { id: connector.id },
    data: {
      status: 'online',
      lastSeenAt: new Date(),
      hostname: body.hostname ?? undefined,
      version: body.version ?? undefined,
      lanUrl: body.lanUrl ?? undefined,
      mediaKey: body.mediaKey ?? undefined,
      lastError: null,
    },
  })

  const nvrs = await db.nvrDevice.findMany({
    include: { credential: true },
    orderBy: { createdAt: 'asc' },
  })

  const fleet = nvrs.map((nvr) => {
    let username: string | null = null
    let password: string | null = null
    if (nvr.credential) {
      try {
        username = nvr.credential.username
        password = openSecret(nvr.credential)
      } catch {
        password = null
      }
    }
    return {
      id: nvr.id,
      name: nvr.name,
      deviceType: nvr.deviceType,
      manufacturer: nvr.manufacturer,
      host: nvr.ip,
      rtspPort: 554,
      httpPort: 80,
      storedPort: nvr.port ?? null,
      channels: nvr.channels ?? null,
      username,
      password,
      hasCredential: Boolean(nvr.credential) && password !== null,
    }
  })

  return jsonOk({
    connectorId: connector.id,
    connectorName: connector.name,
    heartbeatIntervalSec: 15,
    rtspProbeTimeoutSec: 8,
    nvrs: fleet,
    serverTime: new Date().toISOString(),
  })
})
