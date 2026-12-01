import type { Connector } from '@prisma/client'

// Playback capability helpers. The mediaKey is the capability key that guards
// the connector's public tunnel; it is shared with signed-in users holding
// live.view so their browsers can reach the video directly (fast path, no
// serverless relay). The connector API token never leaves the server.

export function connectorOnline(c: Pick<Connector, 'status' | 'tunnelUrl' | 'lastSeenAt'>): boolean {
  if (c.status !== 'online' || !c.tunnelUrl) return false
  if (!c.lastSeenAt) return false
  return Date.now() - new Date(c.lastSeenAt).getTime() < 90_000
}

export function MEDIA_PARAM(c: Pick<Connector, 'mediaKey'>): string {
  return c.mediaKey ?? ''
}

export const TOKEN_PARAM = MEDIA_PARAM
