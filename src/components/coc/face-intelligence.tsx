'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api-client'
import { useUI } from '@/lib/store'
import { timeAgo, type ConnectorDiagnostics, type WallData } from '@/lib/wall-types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  Activity, BadgeCheck, Camera, Cpu, Fingerprint, ImageOff, Loader2, Plus,
  RefreshCw, ScanFace, ShieldAlert, Trash2, UserRound, XCircle,
} from 'lucide-react'

// Face Intelligence: live feed of face detections from the campus connector.
// Two honest sources:
// - hardware (nvr_facesnap): the camera's own face engine, crop relayed by the
//   connector
// - connector AI (connector_ai): the connector's local PICO detector scanning
//   periodic snapshots on the campus PC
// Reference faces are enrolled into the watchlist for hardware matching; no
// biometric data is ever sent to an external AI provider.

interface FaceItem {
  id: string
  cameraId: string | null
  cameraName: string | null
  source: string
  box: { x: number; y: number; w: number; h: number } | null
  score: number | null
  width: number | null
  height: number | null
  watchlistHit: string | null
  at: string
  imageUrl: string
}

interface FacesPayload {
  window: string
  total: number
  watchlistSize: number
  bySource: { source: string; events: number }[]
  byCamera: { cameraId: string | null; events: number; cameraName: string | null }[]
  faces: FaceItem[]
  cameras: { id: string; name: string; code: string }[]
}

interface WatchlistPerson {
  id: string
  name: string
  role: string
  notes: string | null
  active: boolean
  enrolledBy: string | null
  createdAt: string
  updatedAt: string
  imageUrl: string
}

const ROLE_LABEL: Record<string, string> = {
  watchlist: 'Watchlist',
  staff: 'Staff',
  vip: 'VIP',
  restricted: 'Restricted',
}

const WINDOWS = [
  { id: '6', label: '6h' },
  { id: '24', label: '24h' },
  { id: '72', label: '72h' },
  { id: '168', label: '7d' },
]

export function FaceIntelligence() {
  const { openTheater } = useUI()
  const [data, setData] = useState<FacesPayload | null>(null)
  const [session, setSession] = useState<WallData | null>(null)
  const [hours, setHours] = useState('24')
  const [source, setSource] = useState('all')
  const [cameraId, setCameraId] = useState('')
  const [watchlist, setWatchlist] = useState<WatchlistPerson[] | null>(null)
  const [enrollOpen, setEnrollOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const sp = new URLSearchParams({ hours, take: '80' })
      if (source !== 'all') sp.set('source', source)
      if (cameraId) sp.set('cameraId', cameraId)
      setData(await api.get<FacesPayload>(`/api/faces?${sp.toString()}`))
      setErr(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [hours, source, cameraId])

  const loadWatchlist = useCallback(async () => {
    try {
      const res = await api.get<{ people: WatchlistPerson[] }>('/api/faces/watchlist')
      setWatchlist(res.people)
    } catch {
      setWatchlist(null)
    }
  }, [])

  useEffect(() => {
    setLoading(true)
    load()
  }, [load])
  useEffect(() => {
    loadWatchlist()
    api.get<WallData>('/api/connector/session').then(setSession).catch(() => {})
  }, [loadWatchlist])
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) load() }, 12000)
    return () => clearInterval(t)
  }, [load])

  const diag = session?.connector?.diagnostics ?? null
  const canManage = session?.user.canManage ?? false

  const hwCount = data?.bySource.find((s) => s.source === 'nvr_facesnap')?.events ?? 0
  const aiCount = data?.bySource.find((s) => s.source === 'connector_ai')?.events ?? 0

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight text-slate-100">Face Intelligence</h1>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Time window"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
            className="h-8 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-slate-200"
          >
            {WINDOWS.map((w) => <option key={w.id} value={w.id}>{w.label}</option>)}
          </select>
          <select
            aria-label="Detection source"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            className="h-8 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-slate-200"
          >
            <option value="all">All sources</option>
            <option value="connector_ai">Connector AI</option>
            <option value="nvr_facesnap">Camera hardware</option>
          </select>
          <select
            aria-label="Camera filter"
            value={cameraId}
            onChange={(e) => setCameraId(e.target.value)}
            className="h-8 max-w-52 rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-slate-200"
          >
            <option value="">All cameras</option>
            {(data?.cameras ?? []).map((c) => <option key={c.id} value={c.id}>{c.name} ({c.code})</option>)}
          </select>
          <Button size="sm" variant="ghost" onClick={load} className="text-slate-400 hover:text-slate-200">
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={ScanFace} label={`Faces in ${hours}h`} value={data ? String(data.total) : '-'} tone="neutral" />
        <StatCard icon={Cpu} label="Connector AI detections" value={String(aiCount)} tone="neutral" />
        <StatCard icon={Camera} label="Camera hardware detections" value={String(hwCount)} tone="neutral" />
        <StatCard icon={UserRound} label="Watchlist enrolled" value={data ? String(data.watchlistSize) : '-'} tone="neutral" />
      </div>

      <PipelineCard diag={diag} />

      <FaceFeed
        data={data}
        loading={loading}
        err={err}
        onOpenCamera={(id, name) => openTheater(id)}
      />

      <WatchlistCard
        people={watchlist}
        canManage={canManage}
        onEnroll={() => setEnrollOpen(true)}
        onChanged={loadWatchlist}
      />

      <EnrollDialog
        open={enrollOpen}
        onOpenChange={setEnrollOpen}
        onDone={async () => { await loadWatchlist(); await load() }}
      />
    </div>
  )
}

function StatCard({ icon: Icon, label, value, tone }: { icon: typeof ScanFace; label: string; value: string; tone: 'neutral' | 'warn' | 'bad' }) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-4">
      <div className="flex items-center gap-2 text-[11px] text-slate-500">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className={cn(
        'mt-1.5 text-xl font-semibold tabular-nums',
        tone === 'bad' ? 'text-red-300' : tone === 'warn' ? 'text-amber-300' : 'text-slate-100',
      )}>
        {value}
      </div>
    </div>
  )
}

function PipelineCard({ diag }: { diag: ConnectorDiagnostics | null }) {
  const face = diag?.face ?? null
  const zk = diag?.zk ?? null
  if (!diag) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Cpu className="h-4 w-4 text-slate-400" /> Detection pipeline
        </div>
        <p className="mt-3 text-xs leading-relaxed text-slate-500">
          The campus connector is not reporting right now, so the pipeline state is unknown.
          Connector v3.0.0 reports face detection and the ZKTeco listener here once it heartbeats.
        </p>
      </div>
    )
  }
  const rows: { label: string; status: string; tone: 'ok' | 'warn' | 'bad' | 'idle' }[] = []
  if (face) {
    rows.push({
      label: 'Face detector (local PICO, on campus PC)',
      status: face.libs === 'loaded' ? 'loaded' : face.libs,
      tone: face.libs === 'loaded' ? 'ok' : face.enabled ? 'warn' : 'idle',
    })
    if (face.libs === 'loaded') {
      rows.push({
        label: 'Snapshot scan',
        status: `${face.snapshots} scanned${face.snapErrors > 0 ? `, ${face.snapErrors} failed` : ''} - last ${face.lastSnapshotAt ? timeAgo(face.lastSnapshotAt) : 'never'}`,
        tone: face.snapErrors > 0 && face.snapshots === 0 ? 'warn' : 'ok',
      })
    }
    if (face.lastError) rows.push({ label: 'Face pipeline error', status: face.lastError, tone: 'bad' })
  }
  if (zk) {
    rows.push({
      label: 'ZKTeco PUSH listener',
      status: zk.listening ? `listening on port ${zk.port}, ${zk.devices.length} device(s) seen` : 'not running',
      tone: zk.listening ? 'ok' : 'idle',
    })
    for (const d of zk.devices.slice(0, 6)) {
      rows.push({ label: `Machine SN ${d.serial}`, status: `${d.punches} punch(es), last seen ${d.lastSeen ? timeAgo(d.lastSeen) : 'never'}`, tone: 'ok' })
    }
    if (zk.lastError) rows.push({ label: 'Biometric listener error', status: zk.lastError, tone: 'bad' })
  }
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-5">
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
        <Cpu className="h-4 w-4 text-slate-400" /> Detection pipeline (connector v3)
      </div>
      <ul className="mt-3 space-y-2">
        {rows.map((r) => (
          <li key={r.label} className="flex items-start justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2">
            <span className="text-xs font-medium text-slate-300">{r.label}</span>
            <span className={cn(
              'shrink-0 text-right text-[11px]',
              r.tone === 'ok' ? 'text-emerald-300' : r.tone === 'warn' ? 'text-amber-300' : r.tone === 'bad' ? 'text-red-300' : 'text-slate-400',
            )}>{r.status}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function FaceFeed({
  data, loading, err, onOpenCamera,
}: {
  data: FacesPayload | null
  loading: boolean
  err: string | null
  onOpenCamera: (id: string, name: string) => void
}) {
  const faces = data?.faces ?? []
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Activity className="h-4 w-4 text-slate-400" /> Recent detections
        </div>
        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-500" />}
      </div>
      {err && <p className="mt-3 text-xs text-red-400">{err}</p>}
      {!err && !loading && faces.length === 0 && (
        <p className="mt-4 text-xs leading-relaxed text-slate-500">
          No face detections in this window yet. The connector needs to be online with cameras
          streaming; every online camera is then scanned locally on the campus PC and hardware
          FaceSnap events are relayed as they happen.
        </p>
      )}
      {faces.length > 0 && (
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {faces.map((f) => <FaceTile key={f.id} face={f} onOpenCamera={onOpenCamera} />)}
        </div>
      )}
    </div>
  )
}

function FaceTile({ face, onOpenCamera }: { face: FaceItem; onOpenCamera: (id: string, name: string) => void }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className="overflow-hidden rounded-lg border border-slate-800 bg-[#0a1018]">
      <div className="relative aspect-square bg-slate-950">
        {failed ? (
          <div className="flex h-full items-center justify-center text-slate-700"><ImageOff className="h-6 w-6" /></div>
        ) : (
          <img
            src={face.imageUrl}
            alt={`Face detected on ${face.cameraName ?? 'unknown camera'}`}
            className="h-full w-full object-cover"
            loading="lazy"
            onError={() => setFailed(true)}
          />
        )}
        <span
          className={cn(
            'absolute left-1.5 top-1.5 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide',
            face.source === 'nvr_facesnap' ? 'bg-violet-950/80 text-violet-300' : 'bg-sky-950/80 text-sky-300',
          )}
        >
          {face.source === 'nvr_facesnap' ? 'hardware' : 'connector ai'}
        </span>
        {face.watchlistHit && (
          <span className="absolute right-1.5 top-1.5 flex items-center gap-1 rounded bg-red-950/90 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-red-300">
            <ShieldAlert className="h-2.5 w-2.5" /> {face.watchlistHit}
          </span>
        )}
      </div>
      <div className="px-2 py-1.5">
        <button
          type="button"
          className="block w-full truncate text-left text-[11px] font-medium text-slate-300 hover:text-slate-100"
          onClick={() => face.cameraId && onOpenCamera(face.cameraId, face.cameraName ?? '')}
          title={face.cameraName ?? undefined}
        >
          {face.cameraName ?? 'unmatched camera'}
        </button>
        <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-500">
          <span>{timeAgo(face.at)}</span>
          {face.score != null && <span className="tabular-nums">score {(face.score * 100).toFixed(0)}</span>}
        </div>
      </div>
    </div>
  )
}

function WatchlistCard({
  people, canManage, onEnroll, onChanged,
}: {
  people: WatchlistPerson[] | null
  canManage: boolean
  onEnroll: () => void
  onChanged: () => void
}) {
  const [busyId, setBusyId] = useState<string | null>(null)

  async function toggleActive(p: WatchlistPerson) {
    setBusyId(p.id)
    try {
      await api.patch(`/api/faces/watchlist/${p.id}`, { active: !p.active })
      onChanged()
    } catch (e) {
      console.error(e)
    } finally {
      setBusyId(null)
    }
  }

  async function remove(p: WatchlistPerson) {
    setBusyId(p.id)
    try {
      await api.delete(`/api/faces/watchlist/${p.id}`)
      onChanged()
    } catch (e) {
      console.error(e)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <BadgeCheck className="h-4 w-4 text-slate-400" /> Watchlist ({people?.length ?? 0})
        </div>
        {canManage && (
          <Button size="sm" variant="outline" className="h-7 border-slate-700 px-2 text-[11px] text-slate-300" onClick={onEnroll}>
            <Plus className="mr-1 h-3 w-3" /> Enroll person
          </Button>
        )}
      </div>
      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
        Reference faces for hardware matching (camera face libraries and the ZKTeco machines).
        Reference photos are stored like camera data and are never sent to an external AI provider.
      </p>
      {people && people.length === 0 && (
        <p className="mt-3 text-xs text-slate-500">Nobody enrolled yet.</p>
      )}
      {people && people.length > 0 && (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {people.map((p) => (
            <li key={p.id} className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2">
              <img
                src={p.imageUrl}
                alt={`Reference face of ${p.name}`}
                className="h-10 w-10 shrink-0 rounded-full border border-slate-700 object-cover"
                loading="lazy"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-xs font-medium text-slate-200">{p.name}</span>
                  <span className={cn(
                    'shrink-0 rounded px-1 py-0.5 text-[9px] font-bold uppercase',
                    p.role === 'restricted' ? 'bg-red-950/70 text-red-300' : p.role === 'vip' ? 'bg-emerald-950/70 text-emerald-300' : 'bg-slate-800 text-slate-400',
                  )}>{ROLE_LABEL[p.role] ?? p.role}</span>
                  {!p.active && <span className="shrink-0 text-[9px] uppercase text-slate-600">inactive</span>}
                </div>
                <div className="mt-0.5 truncate text-[10px] text-slate-500" title={p.notes ?? undefined}>
                  {p.notes || `enrolled by ${p.enrolledBy ?? 'unknown'}`}
                </div>
              </div>
              {canManage && (
                <div className="flex shrink-0 items-center gap-1">
                  <Button size="sm" variant="ghost" disabled={busyId === p.id} className="h-7 px-1.5 text-[10px] text-slate-400" onClick={() => toggleActive(p)}>
                    {busyId === p.id ? <Loader2 className="h-3 w-3 animate-spin" /> : p.active ? 'Disable' : 'Enable'}
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busyId === p.id} className="h-7 px-1.5 text-red-400" onClick={() => remove(p)} aria-label={`Remove ${p.name} from watchlist`}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Enroll: photo chosen in the browser is resized to 200px via canvas before
// upload, so even a multi-megabyte source photo becomes a small reference.
function EnrollDialog({ open, onOpenChange, onDone }: { open: boolean; onOpenChange: (v: boolean) => void; onDone: () => void }) {
  const [name, setName] = useState('')
  const [role, setRole] = useState('watchlist')
  const [notes, setNotes] = useState('')
  const [photo, setPhoto] = useState<{ dataUrl: string; b64: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)

  function reset() {
    setName('')
    setRole('watchlist')
    setNotes('')
    setPhoto(null)
    setErr(null)
  }

  function pickPhoto(file: File) {
    setErr(null)
    const reader = new FileReader()
    reader.onload = () => {
      const img = new Image()
      img.onload = () => {
        const side = Math.min(img.width, img.height)
        const out = 200
        const canvas = document.createElement('canvas')
        canvas.width = out
        canvas.height = out
        const ctx = canvas.getContext('2d')
        if (!ctx) { setErr('Canvas is not available in this browser'); return }
        // center-crop square then downscale
        const sx = (img.width - side) / 2
        const sy = (img.height - side) / 2
        ctx.drawImage(img, sx, sy, side, side, 0, 0, out, out)
        const dataUrl = canvas.toDataURL('image/jpeg', 0.72)
        const b64 = dataUrl.split(',')[1] ?? ''
        setPhoto({ dataUrl, b64 })
      }
      img.onerror = () => setErr('That file could not be read as an image')
      img.src = String(reader.result)
    }
    reader.onerror = () => setErr('The file could not be read')
    reader.readAsDataURL(file)
  }

  async function save() {
    if (!photo) { setErr('Choose a reference photo first'); return }
    setBusy(true)
    setErr(null)
    try {
      await api.post('/api/faces/watchlist', { name, role, notes: notes || undefined, jpeg: photo.b64 })
      reset()
      onOpenChange(false)
      onDone()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="border-slate-800 bg-[#0b1118] text-slate-200">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base"><Fingerprint className="h-4 w-4" /> Enroll watchlist person</DialogTitle>
          <DialogDescription className="text-xs leading-relaxed text-slate-400">
            The photo is center-cropped and resized to 200 pixels in this browser before upload.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
          <button
            type="button"
            className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-lg border border-dashed border-slate-700 bg-slate-900 text-slate-500 hover:border-slate-500"
            onClick={() => fileRef.current?.click()}
            aria-label="Choose reference photo"
          >
            {photo ? <img src={photo.dataUrl} alt="Reference preview" className="h-full w-full object-cover" /> : <Plus className="h-5 w-5" />}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) pickPhoto(f) }}
          />
          <div className="space-y-2">
            <input
              className="h-9 w-full rounded-md border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200 placeholder:text-slate-600"
              placeholder="Full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <select
              aria-label="Role"
              className="h-9 w-full rounded-md border border-slate-700 bg-slate-900 px-2 text-xs text-slate-200"
              value={role}
              onChange={(e) => setRole(e.target.value)}
            >
              {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <input
              className="h-9 w-full rounded-md border border-slate-700 bg-slate-900 px-3 text-xs text-slate-200 placeholder:text-slate-600"
              placeholder="Notes (optional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>
        {err && <p className="mt-1 flex items-center gap-1.5 text-[11px] text-red-400"><XCircle className="h-3 w-3" /> {err}</p>}
        <DialogFooter>
          <Button variant="ghost" size="sm" className="text-slate-400" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button size="sm" disabled={busy || name.trim().length < 2 || !photo} onClick={save}>
            {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Plus className="mr-1.5 h-3.5 w-3.5" />}
            Enroll
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
