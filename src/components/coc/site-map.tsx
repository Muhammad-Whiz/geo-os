'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '@/lib/api-client'
import { useUI } from '@/lib/store'
import type { SessionCamera, WallData } from '@/lib/wall-types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Camera, Crosshair, Hand, Loader2, MapPin, RefreshCw } from 'lucide-react'

// Site Map: the whole camera fleet on one tactical plan. Positions are real
// data (Camera.mapX/mapY, 0..1). Admins drag pins to arrange them; everyone
// clicks a pin to open the theater. No fake buildings: the plan is the
// campus canvas, cameras appear as the connector registers them.

interface Placed {
  camera: SessionCamera
  x: number
  y: number
}

function defaultPos(i: number): { x: number; y: number } {
  // deterministic scatter so first paint is ordered, not random
  const col = i % 4
  const row = Math.floor(i / 4) % 4
  return { x: 0.14 + col * 0.24, y: 0.18 + row * 0.22 }
}

export function SiteMap() {
  const [data, setData] = useState<WallData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({})
  const [saving, setSaving] = useState<string | null>(null)
  const [dirty, setDirty] = useState<Set<string>>(new Set())
  const { openTheater, setWallData, setSection } = useUI()
  const planeRef = useRef<HTMLDivElement | null>(null)
  const dragRef = useRef<{ id: string; moved: boolean } | null>(null)

  const load = useCallback(
    async (spinner: boolean) => {
      if (spinner) setLoading(true)
      try {
        const d = await api.get<WallData>('/api/connector/session')
        setData(d)
        setWallData(d)
        setError(null)
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        setLoading(false)
      }
    },
    [setWallData],
  )

  useEffect(() => {
    load(true)
    const t = setInterval(() => {
      if (!document.hidden) load(false)
    }, 30000)
    return () => clearInterval(t)
  }, [load])

  const cameras = useMemo(() => data?.cameras ?? [], [data])

  const placed: Placed[] = useMemo(
    () =>
      cameras.map((c, i) => {
        const p = positions[c.id] ?? {
          x: c.mapX != null && c.mapY != null ? Math.min(Math.max(c.mapX, 0.02), 0.98) : defaultPos(i).x,
          y: c.mapY != null && c.mapX != null ? Math.min(Math.max(c.mapY, 0.02), 0.98) : defaultPos(i).y,
        }
        return { camera: c, x: p.x, y: p.y }
      }),
    [cameras, positions],
  )

  const onPointerDown = useCallback((id: string, canDrag: boolean) => (e: React.PointerEvent) => {
    if (!canDrag) return
    e.preventDefault()
    ;(e.target as HTMLElement).setPointerCapture?.(e.pointerId)
    dragRef.current = { id, moved: false }
  }, [])

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    const drag = dragRef.current
    const plane = planeRef.current
    if (!drag || !plane) return
    const rect = plane.getBoundingClientRect()
    const x = Math.min(Math.max((e.clientX - rect.left) / rect.width, 0.02), 0.98)
    const y = Math.min(Math.max((e.clientY - rect.top) / rect.height, 0.02), 0.98)
    drag.moved = true
    setPositions((prev) => ({ ...prev, [drag.id]: { x, y } }))
  }, [])

  const onPointerUp = useCallback(() => {
    const drag = dragRef.current
    dragRef.current = null
    if (!drag || !drag.moved) return
    const pos = positions[drag.id]
    if (!pos) return
    setSaving(drag.id)
    api
      .patch(`/api/cameras/${drag.id}`, { mapX: Number(pos.x.toFixed(4)), mapY: Number(pos.y.toFixed(4)) })
      .then(() => {
        setDirty((prev) => {
          const next = new Set(prev)
          next.delete(drag.id)
          return next
        })
      })
      .catch(() => {
        setDirty((prev) => new Set(prev).add(drag.id))
      })
      .finally(() => setSaving(null))
  }, [positions])

  const connector = data?.connector ?? null
  const connOnline = connector?.status === 'online'
  const liveCount = cameras.filter((c) => c.status === 'connected' && c.streamKey).length
  const canManage = data?.user.canManageCameras ?? false

  if (loading && !data) {
    return (
      <div className="flex h-72 flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="h-6 w-6 animate-spin" />
        <p className="text-xs uppercase tracking-widest">loading site plan</p>
      </div>
    )
  }

  if (error && !data) {
    return (
      <div className="flex flex-col items-center gap-3 py-24 text-center">
        <Crosshair className="h-8 w-8 text-slate-600" />
        <p className="text-sm text-slate-400">Could not load the site plan</p>
        <p className="max-w-md text-xs text-slate-500">{error}</p>
        <Button size="sm" variant="outline" onClick={() => load(true)}>
          <RefreshCw className="mr-2 h-3.5 w-3.5" /> Retry
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h1 className="text-lg font-semibold tracking-tight text-slate-100">Site Map</h1>
          <span className="text-xs text-slate-500">
            {cameras.length} camera{cameras.length === 1 ? '' : 's'} positioned, {liveCount} live
          </span>
          {connector && (
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
                connOnline
                  ? 'border-emerald-900/50 bg-emerald-950/40 text-emerald-300'
                  : 'border-slate-800 bg-slate-900/60 text-slate-400',
              )}
            >
              <span className={cn('h-1.5 w-1.5 rounded-full', connOnline ? 'animate-pulse bg-emerald-400' : 'bg-slate-500')} />
              connector {connOnline ? 'online' : 'waiting'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {canManage && (
            <span className="hidden items-center gap-1.5 text-[11px] text-slate-500 sm:inline-flex">
              <Hand className="h-3.5 w-3.5" /> drag pins to arrange, click to open
            </span>
          )}
          <Button size="sm" variant="ghost" onClick={() => load(true)} className="text-slate-400 hover:text-slate-200">
            <RefreshCw className={cn('mr-1.5 h-3.5 w-3.5', loading && 'animate-spin')} /> Refresh
          </Button>
        </div>
      </div>

      {cameras.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-20 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900/70">
            <MapPin className="h-7 w-7 text-slate-500" />
          </div>
          <h2 className="text-lg font-semibold text-slate-200">Nothing to place yet</h2>
          <p className="max-w-md text-sm text-slate-400">
            Cameras appear on this plan the moment the campus connector registers them. Run the connector first, then
            arrange every camera exactly where it hangs.
          </p>
          <Button size="sm" onClick={() => setSection('connector')}>
            Open Connector page
          </Button>
        </div>
      ) : (
        <div
          ref={planeRef}
          className="relative aspect-[16/10] w-full select-none overflow-hidden rounded-xl border border-slate-800 bg-[#0a1018]"
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={onPointerUp}
          role="application"
          aria-label="Camera site plan"
        >
          {/* isometric ground grid */}
          <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="planeglow" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#111c28" />
                <stop offset="100%" stopColor="#0a1018" />
              </linearGradient>
              <pattern id="grid" width="60" height="34.6" patternUnits="userSpaceOnUse">
                <path d="M0 17.32 L30 0 L60 17.32 L30 34.6 Z" fill="none" stroke="#16222f" strokeWidth="1" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill="url(#planeglow)" />
            <rect width="100%" height="100%" fill="url(#grid)" />
            <line x1="0" y1="50%" x2="100%" y2="50%" stroke="#1e2d3d" strokeWidth="1" strokeDasharray="6 8" />
            <line x1="50%" y1="0" x2="50%" y2="100%" stroke="#1e2d3d" strokeWidth="1" strokeDasharray="6 8" />
            <text x="12" y="24" className="fill-slate-700" fontSize="13" fontFamily="monospace" letterSpacing="2">
              PINE HILLS CAMPUS PLAN
            </text>
          </svg>

          {/* camera pins */}
          {placed.map(({ camera, x, y }) => {
            const live = camera.status === 'connected' && Boolean(camera.streamKey)
            return (
              <div
                key={camera.id}
                className={cn(
                  'group absolute -translate-x-1/2 -translate-y-1/2 touch-none',
                  canManage ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
                )}
                style={{ left: `${x * 100}%`, top: `${y * 100}%` }}
                onPointerDown={onPointerDown(camera.id, canManage)}
                onClick={() => {
                  if (!dragRef.current) openTheater(camera.id)
                }}
              >
                <div
                  className={cn(
                    'flex items-center gap-2 rounded-lg border px-2 py-1.5 shadow-lg backdrop-blur transition-colors',
                    live
                      ? 'border-emerald-800/60 bg-emerald-950/70 hover:border-emerald-600'
                      : 'border-slate-700/70 bg-slate-900/80 hover:border-slate-500',
                  )}
                >
                  <Camera className={cn('h-3.5 w-3.5', live ? 'text-emerald-400' : 'text-slate-500')} />
                  <div className="min-w-0">
                    <div className="max-w-[150px] truncate text-[11px] font-semibold leading-tight text-slate-100">
                      {camera.name}
                    </div>
                    <div className="font-mono text-[9px] text-slate-400">
                      {camera.code}
                      {camera.channel ? ` CH${camera.channel}` : ''}
                    </div>
                  </div>
                  <span
                    className={cn(
                      'ml-0.5 h-1.5 w-1.5 shrink-0 rounded-full',
                      live ? 'animate-pulse bg-emerald-400' : 'bg-slate-600',
                    )}
                  />
                  {saving === camera.id && <Loader2 className="h-3 w-3 shrink-0 animate-spin text-slate-400" />}
                </div>
                {dirty.has(camera.id) && (
                  <div className="absolute -bottom-4 left-1/2 -translate-x-1/2 whitespace-nowrap text-[9px] text-amber-400">
                    position not saved, drag again
                  </div>
                )}
              </div>
            )
          })}

          <div className="pointer-events-none absolute bottom-2 left-3 flex items-center gap-3 text-[10px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> streaming
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-slate-600" /> offline
            </span>
            <span className="hidden sm:inline">positions persist server-side</span>
          </div>
        </div>
      )}
    </div>
  )
}
