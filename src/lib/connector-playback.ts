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

// Slug rules shared with the connector (src/lib/connector-package.ts):
// lowercase words, keep one 3+ letter word and all-numeric words, join with -.
// "Admin Office NVR 1" -> "office-1". The connector computes the same value on
// its side, so the portal can address NVRs through the bridge by name alone.
export function nvrSlugFromName(name: string | null | undefined): string {
  if (!name) return 'nvr'
  const words = name.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').trim().split(/\s+/).filter(Boolean)
  const num = words.filter((w) => /^\d+$/.test(w))
  const alpha = words.filter((w) => /^[a-z]{3,}$/.test(w)).slice(0, 1)
  return [...alpha, ...num].join('-') || 'nvr'
}

export interface NvrRecordingSegment {
  channel: number
  start: string // ISO timestamp from the NVR
  end: string
}

export interface NvrSearchResponse {
  ok: boolean
  error?: string
  nvr?: string
  host?: string
  segments?: NvrRecordingSegment[]
  source?: string
}

export interface NvrInfoResponse {
  ok: boolean
  error?: string
  info?: {
    host: string
    name: string
    device: { model: string | null; firmware: string | null; serial: string | null; deviceName: string | null } | null
    time: { localTime: string | null; timeZone: string | null } | null
    storage: { disks: { id: string | null; name: string | null; status: string | null; type: string | null; capacityGB: number | null; freeGB: number | null }[] } | null
  } | null
}

export interface PlaybackCreateResponse {
  ok: boolean
  error?: string
  stream?: string
  hls?: string
  mp4?: string
  source?: string
}

// Build a tunnel URL with the media key. The key is a capability shared only
// with signed-in users holding live.view, so their browsers reach the connector
// directly instead of relaying video through a serverless function.
function tunnelBase(connector: { tunnelUrl: string | null }): string | null {
  return connector.tunnelUrl ? connector.tunnelUrl.replace(/\/+$/, '') : null
}

// Search recordings ON the NVR through the connector bridge (no local copy).
export function nvrSearchUrl(
  connector: Pick<Connector, 'tunnelUrl' | 'mediaKey'>,
  nvrName: string,
  opts: { start: string; end: string; channel?: number },
): string | null {
  const base = tunnelBase(connector)
  if (!base || !connector.mediaKey) return null
  const params = new URLSearchParams({
    nvr: nvrSlugFromName(nvrName),
    start: opts.start,
    end: opts.end,
    k: connector.mediaKey,
  })
  if (opts.channel && opts.channel >= 1) params.set('channel', String(opts.channel))
  return `${base}/recapi/nvr-search?${params.toString()}`
}

// Ask the bridge to register a temporary go2rtc stream that plays back an NVR
// recording window over RTSP. The response carries the HLS/MP4 paths to open.
export function nvrPlaybackCreateUrl(
  connector: Pick<Connector, 'tunnelUrl' | 'mediaKey'>,
  nvrName: string,
  opts: { channel: number; start: string; end: string },
): string | null {
  const base = tunnelBase(connector)
  if (!base || !connector.mediaKey) return null
  const params = new URLSearchParams({
    nvr: nvrSlugFromName(nvrName),
    ch: String(opts.channel),
    start: opts.start,
    end: opts.end,
    k: connector.mediaKey,
  })
  return `${base}/playapi/create?${params.toString()}`
}

// NVR device facts (model / firmware / time / HDD) through the bridge.
export function nvrInfoUrl(connector: Pick<Connector, 'tunnelUrl' | 'mediaKey'>, nvrName: string): string | null {
  const base = tunnelBase(connector)
  if (!base || !connector.mediaKey) return null
  return `${base}/recapi/nvr-info?nvr=${encodeURIComponent(nvrSlugFromName(nvrName))}&k=${encodeURIComponent(connector.mediaKey)}`
}

// Legacy local segments recorded by connector v1.x (read-only). v2.0.0 never
// writes video files; this exists only so old data stays viewable.
export function legacyListUrl(connector: Pick<Connector, 'tunnelUrl' | 'mediaKey'>, streamKey: string): string | null {
  const base = tunnelBase(connector)
  if (!base || !connector.mediaKey) return null
  return `${base}/recapi/list?src=${encodeURIComponent(streamKey)}&k=${encodeURIComponent(connector.mediaKey)}`
}
