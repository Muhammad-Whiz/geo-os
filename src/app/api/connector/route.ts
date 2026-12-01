import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { randomToken } from '@/lib/crypto-vault'
import { hashToken } from '@/lib/connector-auth'

// Connector administration: status overview for admins, and token issuance.
// The token plaintext is returned exactly once (at issue time) and embedded
// into the downloadable connector package; only its sha256 hash is stored.

export const GET = route(async () => {
  await requirePerm('nvr.manage')
  const connectors = await db.connector.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, name: true, status: true, tunnelUrl: true, lanUrl: true,
      hostname: true, version: true, lastSeenAt: true, lastError: true, createdAt: true, updatedAt: true,
    },
  })
  return jsonOk({ connectors })
})

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('nvr.manage')
  const body = await readJson<{ name?: string; rotate?: boolean }>(req)
  const name = (body.name ?? 'pinehills-main').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 40) || 'pinehills-main'

  const existing = await db.connector.findUnique({ where: { name } })
  if (existing && !body.rotate) {
    // Token can never be re-read; an existing connector must be rotated.
    return jsonOk({ exists: true, name })
  }

  const token = randomToken(24)
  const connector = await db.connector.upsert({
    where: { name },
    create: { name, tokenHash: hashToken(token), status: 'pending' },
    update: { tokenHash: hashToken(token), status: 'pending', lastError: null },
  })

  await writeAudit({
    userId: session.user.id,
    actorEmail: session.user.email,
    action: 'connector_token_issue',
    entityType: 'Connector',
    entityId: connector.id,
    result: 'ok',
    detail: { name, rotate: Boolean(body.rotate) },
    ...clientMeta(req),
  })

  return jsonOk({ exists: false, name, connectorId: connector.id, token })
})
