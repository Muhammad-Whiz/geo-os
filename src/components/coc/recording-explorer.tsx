'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/api-client'
import { useUI } from '@/lib/store'
import { formatBytes, timeAgo, type WallData, type RecordingFile } from '@/lib/wall-types'
import { cn } from '@/lib/utils'
import { HlsPlayer } from './hls-player'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Archive, ArchiveX, CircleAlert, Film, HardDrive, Play, RefreshCw, Search } from 'lucide-react'

// Recording Explorer. Storage rule made visible:
//  - NVR search: the connector asks the Hikvision NVR via ISAPI what it really
//    has on disk for the chosen camera and window. Results are drawn as a
//    timeline; playback streams straight from the NVR (RTSP relay) and is
//    never stored by the portal or the bridge.
//  - Legacy: read-only listing of local segments connector v1.x happened to
//    write before the storage rule. Clearly labelled, never added to.

interface NvrSearchResult {
  camera: { id: string; code: string; name: string; channel: number | null }
  connector: { name: string } | null
  nvr?: { id: string; name: string } | null
  segments: { channel: number; start: string; end: string }[]
  detail?: string
}

interface PlaybackResult {
  ok?: boolean
  error?: string
  hlsUrl?: string
  camera?: { id: string; name: string; code: string; channel: number }
  nvr?: { name: string }
  window: { start: string; end: string }
  source?: string
}

interface LegacyResult {
  camera: { id: string; name: string } | null
  connector: { name: string } | null
  files: RecordingFile[]
  legacy?: boolean
  note?: string | null
  detail?: string
}

function toLocalInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function RecordingExplorer() {
  const [wall, setWall] = useState<WallData | null>(null)
  const [cameraId, setCameraId] = useState<string>('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [searching, setSearching] = useState(false)
  const [search, setSearch] = useState<NvrSearchResult | null>(null)
  const [playback, setPlayback] = useState<PlaybackResult | null>(null)
  const [playingSegment, setPlayingSegment] = useState<{ start: string; end: string } | null>(null)
  const [playbackError, setPlaybackError] = useState<string | null>(null)
  const [legacy, setLegacy] = useState<LegacyResult | null>(null)
  const [legacyLoading, setLegacyLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { wallData, setWallData, recordingPreset, openTheater } = useUI()
  const presetApplied = useRef<string | null>(null)

  useEffect(() => {
    if (wallData) {
      setWall(wallData)
      return
    }
    api.get<WallData>('/api/connector/session').then((d) => {
      setWall(d)
      setWallData(d)
    }).catch((e) => setError(e instanceof Error ? e.message : String(e)))
  }, [wallData, setWallData])

  // Initialize the default window (last 2 hours) once
  useEffect(() => {
    if (start || end) return
    const now = new Date()
    setEnd(toLocalInput(now))
    setStart(toLocalInput(new Date(now.getTime() - 2 * 3600 * 1000)))
  }, [start, end])

  // Apply an incoming preset (AI actions, event playback buttons)
  useEffect(() => {
    if (!recordingPreset || !wall) return
    const stamp = `${recordingPreset.cameraId}|${recordingPreset.start ?? ''}|${recordingPreset.end ?? ''}`
    if (presetApplied.current === stamp) return
    presetApplied.current = stamp
    setCameraId(recordingPreset.cameraId)
    if (recordingPreset.start) setStart(toLocalInput(new Date(recordingPreset.start)))
    if (recordingPreset.end) setEnd(toLocalInput(new Date(recordingPreset.end)))
  }, [recordingPreset, wall])

  const cameras = wall?.cameras ?? []
  const camera = cameras.find((c) => c.id === cameraId) ?? null
  const connector = wall?.connector ?? null

  const doSearch = useCallback(async () => {
    if (!cameraId || !start || !end) return
    setSearching(true)
    setPlayback(null)
    setPlayingSegment(null)
    setPlaybackError(null)
    try {
      const body = new URLSearchParams({ cameraId, start: new Date(start).toISOString(), end: new Date(end).toISOString() })
      const res = await api.get<NvrSearchResult>(`/api/recordings/nvr?${body.toString()}`)
      setSearch(res)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSearching(false)
    }
  }, [cameraId, start, end])

  const playSegment = useCallback(
    async (segStart: string, segEnd: string) => {
      if (!cameraId) return
      setPlayingSegment({ start: segStart, end: segEnd })
      setPlaybackError(null)
      setPlayback(null)
      try {
        const res = await api.post<PlaybackResult>('/api/recordings/playback', {
          cameraId,
          start: segStart,
          end: segEnd,
        })
        if (res.error) setPlaybackError(res.error)
        else setPlayback(res)
      } catch (e) {
        setPlaybackError(e instanceof Error ? e.message : String(e))
      }
    },
    [cameraId],
  )

  const loadLegacy = useCallback(async () => {
    if (!cameraId) return
    setLegacyLoading(true)
    try {
      const res = await api.get<LegacyResult>(`/api/connector/recordings?cameraId=${encodeURIComponent(cameraId)}`)
      setLegacy(res)
    } catch (e) {
      setLegacy({ camera: null, connector: null, files: [], detail: e instanceof Error ? e.message : String(e) })
    } finally {
      setLegacyLoading(false)
    }
  }, [cameraId])

  const windowMs = useMemo(() => {
    const s = start ? new Date(start).getTime() : NaN
    const e = end ? new Date(end).getTime() : NaN
    return isNaN(s) || isNaN(e) ? 0 : Math.max(1, e - s)
  }, [start, end])

  const totalRecordedMs = useMemo(() => {
    if (!search?.segments) return 0
    return search.segments.reduce((sum, s) => sum + Math.max(0, new Date(s.end).getTime() - new Date(s.start).getTime()), 0)
  }, [search])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0a1018] px-4 py-3">
        <h1 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-100">
          <Archive className="h-5 w-5 text-red-400" /> Recording Explorer
          <span className="rounded-md border border-slate-700 bg-slate-900/70 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">recordings live on the NVRs</span>
        </h1>
        {connector && (
          <span className="text-[11px] text-slate-500">
            bridge {connector.status === 'online' ? 'online' : connector.status}
            {connector.version ? ` v${connector.version}` : ''}
          </span>
        )}
      </div>

      {/* Search form */}
      <div className="rounded-xl border border-slate-800 bg-[#0a1018] p-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,180px)_minmax(0,180px)_auto]">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400" htmlFor="re-camera">
              Camera
            </label>
            <Select value={cameraId} onValueChange={setCameraId}>
              <SelectTrigger id="re-camera" className="border-slate-800 bg-slate-900/60 text-sm">
                <SelectValue placeholder="Choose a camera" />
              </SelectTrigger>
              <SelectContent className="max-h-72 border-slate-800 bg-[#0b1118] text-slate-300">
                {cameras.length === 0 && <div className="px-3 py-2 text-xs text-slate-500">No cameras registered yet</div>}
                {cameras.map((c) => (
                  <SelectItem key={c.id} value={c.id} className="text-sm">
                    {c.name} ({c.code}){c.nvr ? ` - ${c.nvr.name}` : ''}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400" htmlFor="re-start">
              From (local)
            </label>
            <Input id="re-start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} className="border-slate-800 bg-slate-900/60 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400" htmlFor="re-end">
              To (local)
            </label>
            <Input id="re-end" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} className="border-slate-800 bg-slate-900/60 text-sm" />
          </div>
          <div className="flex items-end">
            <Button onClick={doSearch} disabled={!cameraId || !start || !end || searching || windowMs > 24 * 3600 * 1000} className="w-full md:w-auto">
              {searching ? <RefreshCw className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Search className="mr-2 h-3.5 w-3.5" />}
              Search NVR
            </Button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <QuickRange label="Last hour" hours={1} onPick={(s, e) => { setStart(toLocalInput(s)); setEnd(toLocalInput(e)) }} />
          <QuickRange label="Last 4 hours" hours={4} onPick={(s, e) => { setStart(toLocalInput(s)); setEnd(toLocalInput(e)) }} />
          <QuickRange label="Today" hours={null} onPick={(s, e) => { setStart(toLocalInput(s)); setEnd(toLocalInput(e)) }} />
          <QuickRange label="Yesterday" hours={null} yesterday onPick={(s, e) => { setStart(toLocalInput(s)); setEnd(toLocalInput(e)) }} />
          {windowMs > 24 * 3600 * 1000 && <span className="text-[11px] text-amber-400">Windows above 24 hours must be searched in parts.</span>}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-900/50 bg-red-950/30 p-4 text-sm text-red-300">{error}</div>
      )}

      {!connector && wall && (
        <div className="rounded-xl border border-amber-900/40 bg-amber-950/20 p-4 text-sm text-amber-200">
          The campus connector bridge is not online. NVR searches need the bridge: start the connector on the campus PC, then search again.
        </div>
      )}

      {/* Timeline + results */}
      {search && (
        <div className="rounded-xl border border-slate-800 bg-[#0a1018] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <Film className="h-3.5 w-3.5" /> NVR timeline
            </h2>
            {search.segments.length > 0 && (
              <span className="text-[11px] text-slate-400">
                <span className="font-semibold text-slate-200">{search.segments.length}</span> segments on {search.nvr?.name ?? 'NVR'} - {Math.round(totalRecordedMs / 60000)} min recorded
              </span>
            )}
          </div>

          {search.detail && (
            <div className="mb-3 rounded-lg border border-amber-900/40 bg-amber-950/20 p-3 text-xs text-amber-200">
              {search.detail}
            </div>
          )}

          {search.segments.length > 0 && windowMs > 0 && (
            <>
              <TimelineBar windowStart={new Date(start).getTime()} windowEnd={new Date(end).getTime()} segments={search.segments} onPick={(s, e) => playSegment(s, e)} />
              <p className="mt-2 text-[10px] text-slate-600">
                Click a segment to play it straight from the NVR. Nothing is downloaded or stored: the bridge relays RTSP playback while you watch.
              </p>
            </>
          )}

          {search.segments.length === 0 && !search.detail && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/40 p-3 text-xs text-slate-400">
              <ArchiveX className="h-4 w-4 shrink-0 text-slate-600" />
              The NVR returned no recordings for this camera and window. Either nothing was recorded then, the camera is not recording on this NVR, or the window is older than the NVR retention.
            </div>
          )}
        </div>
      )}

      {/* Playback player */}
      {playingSegment && (
        <div className="rounded-xl border border-slate-800 bg-[#0a1018] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <Play className="h-3.5 w-3.5" /> NVR playback
              <span className="font-mono text-[10px] normal-case text-slate-600">
                {new Date(playingSegment.start).toLocaleTimeString()} - {new Date(playingSegment.end).toLocaleTimeString()}
              </span>
            </h2>
            <Button size="sm" variant="ghost" onClick={() => { setPlayingSegment(null); setPlayback(null); setPlaybackError(null) }} className="text-slate-400 hover:text-slate-200">
              Close
            </Button>
          </div>
          {playbackError ? (
            <div className="rounded-lg border border-red-900/50 bg-red-950/30 p-3 text-xs text-red-300">{playbackError}</div>
          ) : !playback ? (
            <div className="flex h-64 items-center justify-center rounded-lg bg-black/40">
              <div className="flex flex-col items-center gap-2">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-red-500" />
                <span className="text-[11px] text-slate-500">Opening playback session on the NVR...</span>
              </div>
            </div>
          ) : (
            <>
              <div className="aspect-video w-full overflow-hidden rounded-lg border border-slate-800 bg-black">
                <HlsPlayer src={playback.hlsUrl ?? null} active controls muted={false} objectFit="contain" />
              </div>
              <p className="mt-2 text-[10px] text-slate-600">
                Streaming from {playback.nvr?.name ?? 'NVR'} (channel {playback.camera?.channel}). When the NVR reaches the end of this window the stream ends; pick another segment to continue.
              </p>
            </>
          )}
        </div>
      )}

      {/* Legacy local segments */}
      {cameraId && (
        <div className="rounded-xl border border-slate-800/70 bg-[#0a1018]/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <HardDrive className="h-3.5 w-3.5" /> Legacy local segments (read-only)
            </h2>
            <Button size="sm" variant="ghost" onClick={loadLegacy} disabled={legacyLoading} className="text-slate-400 hover:text-slate-200">
              <RefreshCw className={cn('mr-1.5 h-3.5 w-3.5', legacyLoading && 'animate-spin')} /> List
            </Button>
          </div>
          {legacy && (
            <>
              {legacy.note && (
                <p className="mt-2 rounded-lg border border-slate-800 bg-slate-900/40 p-2.5 text-[11px] text-slate-400">{legacy.note}</p>
              )}
              {legacy.detail && <p className="mt-2 text-[11px] text-slate-500">{legacy.detail}</p>}
              {legacy.files.length === 0 && !legacy.detail && (
                <p className="mt-2 text-[11px] text-slate-600">
                  No legacy segments for this camera on the bridge PC. Since connector v2.0.0 nothing is written locally.
                </p>
              )}
              {legacy.files.length > 0 && (
                <ul className="mt-2 max-h-96 space-y-1.5 overflow-y-auto pr-1">
                  {legacy.files.slice(0, 60).map((f) => {
                    const url = connector?.tunnelUrl && connector.mediaKey ? `${connector.tunnelUrl.replace(/\/+$/, '')}${f.url}?k=${encodeURIComponent(connector.mediaKey)}` : null
                    return (
                      <li key={f.name} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2 text-[11px]">
                        <span className="truncate font-mono text-slate-300">{f.name}</span>
                        <span className="shrink-0 text-slate-500">
                          {formatBytes(f.size)} - {timeAgo(new Date(f.mtime).toISOString())}
                        </span>
                        {url && (
                          <a href={url} target="_blank" rel="noreferrer" className="shrink-0 text-slate-400 underline-offset-2 hover:text-slate-200 hover:underline">
                            open
                          </a>
                        )}
                      </li>
                    )
                  })}
                </ul>
              )}
            </>
          )}
          {!legacy && !legacyLoading && (
            <p className="mt-2 text-[11px] text-slate-600">
              Connector v1.x once kept rolling local copies on the bridge PC. List them here if that data still exists; v2.0.0 never writes video files.
            </p>
          )}
        </div>
      )}

      {camera && camera.status !== 'connected' && (
        <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-[#0a1018] p-4 text-xs text-slate-400">
          <CircleAlert className="h-4 w-4 shrink-0 text-amber-400" />
          This camera is currently {camera.status}. NVR recordings can still exist from earlier; the live stream is what is unavailable.
          <Button size="sm" variant="ghost" className="ml-auto text-slate-400" onClick={() => openTheater(camera.id)}>
            Open live view
          </Button>
        </div>
      )}

      {cameras.length === 0 && (
        <Skeleton className="h-40 rounded-xl" />
      )}
    </div>
  )
}

function QuickRange({ label, hours, yesterday, onPick }: { label: string; hours: number | null; yesterday?: boolean; onPick: (start: Date, end: Date) => void }) {
  const make = () => {
    const now = new Date()
    if (hours !== null) return onPick(new Date(now.getTime() - hours * 3600 * 1000), now)
    if (yesterday) {
      const y = new Date(now)
      y.setDate(y.getDate() - 1)
      const start = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 0, 0, 0)
      const end = new Date(y.getFullYear(), y.getMonth(), y.getDate(), 23, 59, 59)
      return onPick(start, end)
    }
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0)
    onPick(start, now)
  }
  return (
    <button type="button" onClick={make} className="rounded-md border border-slate-800 bg-slate-900/50 px-2 py-1 text-[11px] text-slate-400 transition-colors hover:border-slate-600 hover:text-slate-200">
      {label}
    </button>
  )
}

function TimelineBar({
  windowStart,
  windowEnd,
  segments,
  onPick,
}: {
  windowStart: number
  windowEnd: number
  segments: { channel: number; start: string; end: string }[]
  onPick: (start: string, end: string) => void
}) {
  const span = Math.max(1, windowEnd - windowStart)
  return (
    <div>
      <div className="relative h-10 w-full overflow-hidden rounded-md border border-slate-800 bg-slate-900/60">
        {segments.map((s, i) => {
          const sMs = new Date(s.start).getTime()
          const eMs = new Date(s.end).getTime()
          const left = Math.max(0, ((sMs - windowStart) / span) * 100)
          const right = Math.min(100, ((eMs - windowStart) / span) * 100)
          const width = Math.max(0.4, right - left)
          if (right <= 0 || left >= 100) return null
          return (
            <button
              key={`${s.start}-${i}`}
              type="button"
              onClick={() => onPick(s.start, s.end)}
              title={`${new Date(s.start).toLocaleTimeString()} to ${new Date(s.end).toLocaleTimeString()} (ch ${s.channel})`}
              className="absolute top-1.5 h-7 rounded-sm bg-red-900/60 transition-colors hover:bg-red-800/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
              style={{ left: `${left}%`, width: `${width}%` }}
              aria-label={`Play segment from ${new Date(s.start).toLocaleTimeString()}`}
            />
          )
        })}
        <div className="pointer-events-none absolute inset-0 flex justify-between px-1 text-[9px] text-slate-600">
          <span className="self-end">{new Date(windowStart).toLocaleTimeString()}</span>
          <span className="self-end">{new Date(windowEnd).toLocaleTimeString()}</span>
        </div>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {segments.slice(0, 12).map((s, i) => (
          <button
            key={`chip-${i}`}
            type="button"
            onClick={() => onPick(s.start, s.end)}
            className="rounded-md border border-slate-800 bg-slate-900/50 px-2 py-1 font-mono text-[10px] text-slate-400 transition-colors hover:border-slate-600 hover:text-slate-200"
          >
            {new Date(s.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            {' → '}
            {new Date(s.end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </button>
        ))}
        {segments.length > 12 && <span className="self-center text-[10px] text-slate-600">+{segments.length - 12} more on the bar</span>}
      </div>
    </div>
  )
}
