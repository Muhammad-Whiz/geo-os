import crypto from 'node:crypto'
import { db } from '@/lib/db'

// Campus connector bearer authentication. The connector runs on a campus PC
// and presents a token issued from the Connector page (admin only). Tokens are
// stored only as sha256 hashes; the plaintext is shown once at issue time and
// embedded into the connector download package.

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export type ConnectorContext = { id: string; name: string }

export async function requireConnector(req: Request): Promise<ConnectorContext | null> {
  const header = req.headers.get('authorization') ?? ''
  const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
  const queryToken = new URL(req.url).searchParams.get('token') ?? ''
  const token = bearer || queryToken
  if (!token || token.length < 16) return null
  const tokenHash = hashToken(token)
  const connector = await db.connector.findUnique({ where: { tokenHash } })
  if (!connector) return null
  return { id: connector.id, name: connector.name }
}
