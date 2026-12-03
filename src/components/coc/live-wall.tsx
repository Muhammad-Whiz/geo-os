'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/api-client'
import { useUI } from '@/lib/store'
import { hlsUrl, timeAgo, type SessionCamera, type WallData } from '@/lib/wall-types'
import { cn } from '@/lib/utils'
import { HlsPlayer } from './hls-player'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Cable, Camera, Crosshair, Download, Eye, HardDriveDownload, Maximize2, RefreshCw, Radio, Signal, VideoOff } from 'lucide-react'

// THE product surface: every camera, live, on one screen, phone to desktop.
// Design rules baked in here:
//   - one request feeds everything (/api/connector/session), polled 15s
//   - a stream only runs while its tile is on screen and a slot is free
//   - nothing is faked: no signal, no pretense, honest labels only

const MAX_SLOTS_DESKTOP = 9
const MAX_SLOTS_MOBILE = 4

interface ActivityPayload {
  window: string
  total: number
  targets: number
  byKind: { kind: string; events: number; targets: number }[]
  recent: { id: string; kind: string; count: number; at: string; cameraName: string | null }[]
}

export function LiveWall() {
  const [data, setData] = useState<WallData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [visibility, setVisibility] = useState<Record<string, boolean>>({})
  const [pageHidden, setPageHidden] = useState(false)
  const [maxSlots, setMaxSlots] = useState(MAX_SLOTS_DESKTOP)
  const { openTheater, setSection, openStudio, setWallData } = useUI()

  useEffect(() => {
    const onResize = () => setMaxSlots(window.innerWidth < 640 ? MAX_SLOTS_MOBILE : MAX_SLOTS_DESKTOP)
    const onVis = () => setPageHidden(document.hidden)
    onResize()
    onVis()
    window.addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [])

  const load = useCallback(
    async (showSpinner: boolean) => {
      if (showSpinner) setRefreshing(true)
      try {
        const d = await api.get<WallData>('/api/connector/session')
        setData(d)
        setWallData(d)
        setError(null)
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (showSpinner) setRefreshing(false)
      }
    },
    [setWallData],
  )

  useEffect(() => {
    load(true)
    const t = setInterval(() => {
      if (!document.hidden) load(false)
    }, 15000)
    return () => clearInterval(t)
  }, [load])

  const cameras = data?.cameras ?? []
  const connector = data?.connector ?? null

  const grouped = useMemo(() => {
    const live = cameras.filter((c) => c.status === 'connected' && c.streamKey)
    const rest = cameras.filter((c) => !(c.status === 'connected' && c.streamKey))
    return { live, rest }
  }, [cameras])

  // Concurrency control: a tile streams only when it is on screen, the tab is
  // visible, and it fits into one of the limited slots. Slots fill in wall
  // order, so the top-left of the wall always wins.
  const activeIds = useMemo(() => {
    if (pageHidden) return new Set<string>()
    const ids: string[] = []
    for (const c of grouped.live) {
      if (visibility[c.id]) ids.push(c.id)
    }
    return new Set(ids.slice(0, maxSlots))
  }, [grouped.live, visibility, maxSlots, pageHidden])

  const onVisibleChange = useCallback(
    (id: string, v: boolean) => {
      setVisibility((prev) => (prev[id] === v ? prev : { ...prev, [id]: v }))
    },
    [],
  )

  if (error && !data) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
        <Signal className="h-8 w-8 text-slate-600" />
        <p className="text-sm text-slate-400">Could not load the wall</p>
        <p className="max-w-md text-xs text-slate-500">{error}</p>
        <Button size="sm" variant="outline" onClick={() => load(true)}>
          <RefreshCw className="mr-2 h-3.5 w-3.5" /> Retry
        </Button>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="aspect-video rounded-xl" />
        ))}
      </div>
    )
  }

  // Nothing registered yet: the honest onboarding state.
  if (cameras.length === 0) {
    return <EmptyWall data={data} onGoConnector={() => setSection('connector')} onRefresh={() => load(true)} refreshing={refreshing} />
  }

  return (
    <div className="flex flex-col gap-4">
      <WallHeader data={data} refreshing={refreshing} onRefresh={() => load(true)} />
      <ActivityStrip />

      {grouped.live.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {grouped.live.map((c) => (
            <WallTile key={c.id} camera={c} connector={connector} active={activeIds.has(c.id)} onVisibleChange={onVisibleChange} onOpen={() => openTheater(c.id)} onExport={() => openStudio({ kind: 'liveclip', cameraId: c.id, cameraName: c.name })} />
          ))}
        </div>
      )}

      {grouped.live.length === 0 && (
        <div className="rounded-xl border border-amber-900/40 bg-amber-950/30 p-4 text-sm text-amber-200">
          No camera is streaming right now. The connector is {connector ? 'online' : 'not connected'}; offline channels
          are re-probed automatically every two minutes.
        </div>
      )}

      {grouped.rest.length > 0 && (
        <div>
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <VideoOff className="h-3.5 w-3.5" /> Not streaming ({grouped.rest.length})
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {grouped.rest.map((c) => (
              <WallTile key={c.id} camera={c} connector={connector} active={false} onVisibleChange={onVisibleChange} onOpen={() => openTheater(c.id)} onExport={() => openStudio({ kind: 'liveclip', cameraId: c.id, cameraName: c.name })} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function WallHeader({ data, refreshing, onRefresh }: { data: WallData; refreshing: boolean; onRefresh: () => void }) {
  const online = data.cameras.filter((c) => c.status === 'connected').length
  const total = data.cameras.length
  const conn = data.connector
  const connSeen = conn?.lastSeenAt ? Date.now() - new Date(conn.lastSeenAt).getTime() : Infinity
  const connState: 'online' | 'waiting' | 'offline' = !conn
    ? 'waiting'
    : conn.status === 'online' && connSeen < 90000
      ? 'online'
      : 'offline'
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0a1018] px-4 py-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-lg font-semibold tracking-tight text-slate-100">Live Wall</h1>
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <Eye className="h-3.5 w-3.5 text-slate-500" />
          <span className="font-semibold text-slate-200">{online}</span>
          <span>streaming</span>
          <span className="text-slate-600">/ {total} registered</span>
        </div>
        <div className="hidden items-center gap-1.5 text-[11px] text-slate-400 sm:flex">
          <Crosshair className="h-3.5 w-3.5 text-slate-500" />
          <span className="font-semibold text-slate-200">{data.nvrs.filter((n) => n.deviceType === 'nvr').length}</span>
          <span>NVR</span>
        </div>
        <div className="hidden items-center gap-1.5 text-[11px] text-slate-400 lg:flex" title="Since connector v2.0.0 permanent recordings stay on the NVRs; the bridge stores nothing.">
          <HardDriveDownload className="h-3.5 w-3.5 text-slate-500" />
          <span>recordings live on the NVRs</span>
        </div>
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
            connState === 'online'
              ? 'border-emerald-900/50 bg-emerald-950/40 text-emerald-300'
              : connState === 'waiting'
                ? 'border-slate-700 bg-slate-900/60 text-slate-400'
                : 'border-red-900/50 bg-red-950/40 text-red-300',
          )}
        >
          <span
            className={cn(
              'h-1.5 w-1.5 rounded-full',
              connState === 'online' ? 'animate-pulse bg-emerald-400' : connState === 'waiting' ? 'bg-slate-500' : 'animate-pulse bg-red-400',
            )}
          />
          connector {connState}
          {connState === 'online' && conn?.version ? ` v${conn.version}` : ''}
        </span>
      </div>
      <Button size="sm" variant="ghost" onClick={onRefresh} className="text-slate-400 hover:text-slate-200">
        <RefreshCw className={cn('mr-1.5 h-3.5 w-3.5', refreshing && 'animate-spin')} /> Refresh
      </Button>
    </div>
  )
}

const KIND_LABEL: Record<string, string> = {
  person: 'person',
  vehicle: 'vehicle',
  face: 'face',
  motion: 'motion',
  line_crossing: 'line crossing',
  region_intrusion: 'region intrusion',
  tamper: 'tamper',
  other: 'event',
}

function ActivityStrip() {
  const [activity, setActivity] = useState<ActivityPayload | null>(null)

  useEffect(() => {
    let alive = true
    const pull = () =>
      api
        .get<ActivityPayload>('/api/events?hours=24')
        .then((a) => {
          if (alive) setActivity(a)
        })
        .catch(() => {})
    pull()
    const t = setInterval(() => {
      if (!document.hidden) pull()
    }, 30000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-slate-800/70 bg-[#0a1018]/60 px-4 py-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        <Radio className="h-3.5 w-3.5 text-red-400" /> 24h activity
      </div>
      {activity ? (
        <>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="font-semibold text-slate-200">{activity.total}</span>
            <span>events</span>
            <span className="text-slate-600">/ {activity.targets} targets</span>
          </div>
          {activity.byKind.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {activity.byKind.map((k) => (
                <span key={k.kind} className="rounded-md border border-slate-800 bg-slate-900/70 px-1.5 py-0.5 text-[10px] text-slate-300">
                  {KIND_LABEL[k.kind] ?? k.kind} <span className="font-semibold text-slate-100">{k.targets}</span>
                </span>
              ))}
            </div>
          )}
          {activity.recent.length > 0 ? (
            <div className="hidden min-w-0 flex-1 items-center gap-2 overflow-hidden lg:flex">
              {activity.recent.slice(0, 3).map((e) => (
                <span key={e.id} className="truncate whitespace-nowrap text-[10px] text-slate-500">
                  <span className="text-slate-400">{timeAgo(e.at)}</span> {KIND_LABEL[e.kind] ?? e.kind}
                  {e.count > 1 ? ` x${e.count}` : ''}
                  {e.cameraName ? ` at ${e.cameraName}` : ''}
                </span>
              ))}
            </div>
          ) : (
            <span className="text-[10px] text-slate-600">
              no smart events reported yet; depends on camera model support once the connector is live
            </span>
          )}
        </>
      ) : (
        <span className="text-[11px] text-slate-600">activity feed loads once signed in</span>
      )}
    </div>
  )
}

function WallTile({
  camera,
  connector,
  active,
  onVisibleChange,
  onOpen,
  onExport,
}: {
  camera: SessionCamera
  connector: WallData['connector']
  active: boolean
  onVisibleChange: (id: string, v: boolean) => void
  onOpen: () => void
  onExport: () => void
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const isLive = camera.status === 'connected' && Boolean(camera.streamKey)
  const url = isLive ? hlsUrl(connector, camera) : null

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) onVisibleChange(camera.id, e.isIntersecting)
      },
      { rootMargin: '120px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [camera.id, onVisibleChange])

  return (
    <div
      ref={ref}
      className={cn(
        'group relative overflow-hidden rounded-xl border bg-[#0a1018] transition-colors',
        isLive ? 'border-slate-800 hover:border-slate-600' : 'border-slate-800/60',
      )}
    >
      <button type="button" onClick={onOpen} className="block w-full cursor-pointer text-left focus:outline-none" aria-label={`Open ${camera.name} in theater`} style={{ aspectRatio: '16 / 9' }}>
        {isLive ? (
          <HlsPlayer src={url} active={active} muted objectFit="cover" />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-[#0a0f16]">
            <VideoOff className="h-6 w-6 text-slate-700" />
            <span className="text-[10px] font-semibold tracking-widest text-slate-600">OFFLINE</span>
            {camera.integrationError && <span className="max-w-[85%] truncate text-[10px] text-slate-700">{camera.integrationError}</span>}
          </div>
        )}
      </button>

      {/* overlay: identity + actions */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 pb-2.5 pt-8">
        <div className="min-w-0">
          <div className="truncate text-[13px] font-semibold leading-tight text-slate-100">{camera.name}</div>
          <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
            <span className="font-mono">{camera.code}</span>
            {camera.channel && <span>CH {camera.channel}</span>}
            {camera.nvr && <span className="truncate">{camera.nvr.name}</span>}
          </div>
        </div>
        <div className="pointer-events-auto flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
          <button
            type="button"
            onClick={onExport}
            title="Export clip"
            className="rounded-md bg-black/60 p-1.5 text-slate-300 hover:bg-black/80 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onOpen}
            title="Open theater"
            className="rounded-md bg-black/60 p-1.5 text-slate-300 hover:bg-black/80 hover:text-white"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {camera.lastSeenAt && camera.status !== 'connected' && (
        <div className="pointer-events-none absolute right-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-slate-400">
          seen {timeAgo(camera.lastSeenAt)}
        </div>
      )}
    </div>
  )
}

function EmptyWall({
  data,
  onGoConnector,
  onRefresh,
  refreshing,
}: {
  data: WallData
  onGoConnector: () => void
  onRefresh: () => void
  refreshing: boolean
}) {
  const nvrWithIp = data.nvrs.filter((n) => n.ip)
  const connectorIssued = data.connectors.length > 0
  return (
    <div className="mx-auto flex max-w-2xl flex-col items-center gap-6 py-10 text-center sm:py-16">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/70">
        <Camera className="h-7 w-7 text-slate-400" />
      </div>
      <div className="space-y-2">
        <h1 className="text-xl font-semibold tracking-tight text-slate-100">No cameras registered yet</h1>
        <p className="mx-auto max-w-lg text-sm leading-relaxed text-slate-400">
          Your NVRs are saved and their logins are sealed. The campus connector discovers every camera channel on them
          automatically: run it once on the campus PC (the one that is on 24/7) and this wall fills up live.
        </p>
      </div>

      <div className="w-full space-y-3 rounded-xl border border-slate-800 bg-slate-900/50 p-5 text-left">
        {nvrWithIp.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
            <span className="font-medium text-slate-400">Registered devices:</span>
            {nvrWithIp.map((n) => (
              <span key={n.id} className="rounded-md border border-slate-700 bg-slate-800/60 px-2 py-1 font-mono text-[11px]">
                {n.name} {n.ip}
              </span>
            ))}
          </div>
        )}
        <ol className="space-y-2 text-sm text-slate-300">
          <li className="flex gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-950/60 text-[11px] font-bold text-red-400">1</span>
            Open the Connector page and download the package (admins).
          </li>
          <li className="flex gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-950/60 text-[11px] font-bold text-red-400">2</span>
            Unzip it on the campus PC and double-click start.bat (Node.js needed once from nodejs.org).
          </li>
          <li className="flex gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-950/60 text-[11px] font-bold text-red-400">3</span>
            Leave the window open. Cameras appear here within a couple of minutes, already registered.
          </li>
        </ol>
        {connectorIssued && (
          <p className="flex items-center gap-2 text-[11px] text-slate-500">
            <Cable className="h-3.5 w-3.5" /> A connector token already exists. Re-download the package to refresh it.
          </p>
        )}
      </div>

      <div className="flex gap-2">
        <Button size="sm" onClick={onGoConnector}>
          <Cable className="mr-1.5 h-3.5 w-3.5" /> Go to Connector
        </Button>
        <Button size="sm" variant="outline" onClick={onRefresh} className="border-slate-700 text-slate-300 hover:bg-slate-800">
          <RefreshCw className={cn('mr-1.5 h-3.5 w-3.5', refreshing && 'animate-spin')} /> Check again
        </Button>
      </div>
    </div>
  )
}
