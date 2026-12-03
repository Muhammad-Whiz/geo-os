// Shared client types for the connector session payload returned by
// GET /api/connector/session. One request feeds the whole UI.

export interface SessionCamera {
  id: string
  code: string
  name: string
  status: string
  integrationStatus: string
  integrationError: string | null
  lastSeenAt: string | null
  channel: number | null
  streamKey: string | null
  category: string
  locationNote: string | null
  room: string | null
  mapX: number | null
  mapY: number | null
  nvr: { id: string; name: string; status: string } | null
  building: { id: string; name: string; code: string } | null
  playable: boolean
}

// Network health snapshot produced by connector v1.7.0+ every heartbeat.
// Statuses are plain strings so older snapshots stay compatible.
export interface ConnectorDiagnosticsNvr {
  id: string
  name: string
  host: string
  http: string   // open | no-answer | not_checked
  rtsp: string   // open | no-answer | not_checked
  isapi: string  // ok | auth_failed | http_error | unreachable | not_checked
  detail: string
  stream: string // ok | no_data | unreachable
}

export interface ConnectorDiagnostics {
  checkedAt: string
  connector: string
  version?: string          // connector v2.0.0+
  storageMode?: string      // 'nvr-native' since v2.0.0
  localArchive?: string     // 'disabled' since v2.0.0
  face?: ConnectorFaceDiagnostics   // connector v3.0.0+
  zk?: ConnectorZkDiagnostics       // connector v3.0.0+
  tailscale: string        // connected | installed_not_connected | not_installed
  tailscaleIp: string | null
  tunnel: string           // connected | starting | down
  tunnelUrl: string | null
  nvrs: ConnectorDiagnosticsNvr[]
}

// Face AI pipeline status, reported by connector v3.0.0 heartbeats.
export interface ConnectorFaceDiagnostics {
  enabled: boolean
  libs: string              // loaded | loading | disabled | missing
  snapshotSec: number
  threshold: number
  snapshots: number
  snapErrors: number
  lastSnapshotAt: string | null
  lastError: string | null
}

// ZKTeco PUSH listener status, reported by connector v3.0.0 heartbeats.
export interface ConnectorZkDiagnostics {
  listening: boolean
  port: number
  devices: { serial: string; ip: string; lastSeen: string | null; punches: number; registered: boolean }[]
  queued: number
  lastError: string | null
}

export interface SessionConnector {
  id: string
  name: string
  status: string
  tunnelUrl: string | null
  lanUrl: string | null
  mediaKey?: string
  hostname: string | null
  version: string | null
  lastSeenAt: string | null
  lastError: string | null
  diagnostics?: ConnectorDiagnostics | null
}

export interface SessionNvr {
  id: string
  name: string
  status: string
  ip: string | null
  channels: number | null
  manufacturer: string | null
  deviceType: string
  hasCredentials: boolean
}

export interface WallData {
  user: { id: string; name: string; email: string; role: string; canManage: boolean; canManageCameras: boolean }
  connector: SessionConnector | null
  connectors: SessionConnector[]
  nvrs: SessionNvr[]
  cameras: SessionCamera[]
  serverTime: string
}

export interface RecordingFile {
  name: string
  size: number
  mtime: number
  url: string
}

// Build a playable HLS URL for a camera through the connector tunnel.
export function hlsUrl(connector: SessionConnector | null, camera: SessionCamera): string | null {
  if (!connector?.tunnelUrl || !connector.mediaKey || !camera.streamKey) return null
  const base = connector.tunnelUrl.replace(/\/+$/, '')
  return `${base}/api/stream.m3u8?src=${encodeURIComponent(camera.streamKey)}&k=${encodeURIComponent(connector.mediaKey)}`
}

export function recordingUrl(connector: SessionConnector | null, camera: SessionCamera, file: RecordingFile): string | null {
  if (!connector?.tunnelUrl || !connector.mediaKey) return null
  const base = connector.tunnelUrl.replace(/\/+$/, '')
  return `${base}${file.url}?k=${encodeURIComponent(connector.mediaKey)}`
}

export function liveClipUrl(connector: SessionConnector | null, camera: SessionCamera, seconds: number): string | null {
  if (!connector?.tunnelUrl || !connector.mediaKey || !camera.streamKey) return null
  const base = connector.tunnelUrl.replace(/\/+$/, '')
  return `${base}/api/stream.mp4?src=${encodeURIComponent(camera.streamKey)}&duration=${seconds}&k=${encodeURIComponent(connector.mediaKey)}`
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function timeAgo(iso: string | null): string {
  if (!iso) return 'never'
  const diff = Date.now() - new Date(iso).getTime()
  const s = Math.floor(diff / 1000)
  if (s < 10) return 'just now'
  if (s < 60) return `${s}s ago`
  const m = Math.floor(s / 60)
  if (m < 60) return `${m}m ago`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h}h ago`
  return `${Math.floor(h / 24)}d ago`
}
