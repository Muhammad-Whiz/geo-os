'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { api } from '@/lib/api-client'
import { useUI } from '@/lib/store'
import { timeAgo } from '@/lib/wall-types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Bell, CircleAlert, FilePlus2, RefreshCw } from 'lucide-react'

// Events & Alerts: the detection feed plus incident creation. Only event kinds
// the cameras actually reported appear here; the window selector filters the
// same API the dashboard uses. Incident creation is permission-checked by the
// server (incident.create); the button is hidden without it.

interface EventsPayload {
  window: string
  total: number
  targets: number
  byKind: { kind: string; events: number; targets: number }[]
  recent: { id: string; kind: string; count: number; at: string; cameraName: string | null; cameraId: string | null; streamKey: string | null }[]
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

const WINDOWS = [
  { id: '6', label: '6 hours' },
  { id: '24', label: '24 hours' },
  { id: '72', label: '3 days' },
  { id: '168', label: '7 days' },
]

export function EventsView() {
  const [hours, setHours] = useState('24')
  const [kindFilter, setKindFilter] = useState<string>('all')
  const [data, setData] = useState<EventsPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [incidentFor, setIncidentFor] = useState<EventsPayload['recent'][number] | null>(null)
  const { openRecordings } = useUI()

  const load = useCallback(
    async (showSpinner: boolean) => {
      if (showSpinner) setRefreshing(true)
      try {
        const d = await api.get<EventsPayload>(`/api/events?hours=${hours}`)
        setData(d)
        setError(null)
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e))
      } finally {
        if (showSpinner) setRefreshing(false)
      }
    },
    [hours],
  )

  useEffect(() => {
    load(true)
    const t = setInterval(() => {
      if (!document.hidden) load(false)
    }, 20000)
    return () => clearInterval(t)
  }, [load])

  const filtered = useMemo(() => {
    if (!data) return []
    return kindFilter === 'all' ? data.recent : data.recent.filter((e) => e.kind === kindFilter)
  }, [data, kindFilter])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0a1018] px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-100">
            <Bell className="h-5 w-5 text-red-400" /> Events &amp; Alerts
          </h1>
          {data && (
            <span className="text-[11px] text-slate-400">
              <span className="font-semibold text-slate-200">{data.total}</span> events / {data.targets} targets in {data.window}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Select value={hours} onValueChange={setHours}>
            <SelectTrigger className="h-8 w-[110px] border-slate-800 bg-slate-900/60 text-xs text-slate-300">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="border-slate-800 bg-[#0b1118] text-slate-300">
              {WINDOWS.map((w) => (
                <SelectItem key={w.id} value={w.id} className="text-xs">
                  {w.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={kindFilter} onValueChange={setKindFilter}>
            <SelectTrigger className="h-8 w-[150px] border-slate-800 bg-slate-900/60 text-xs text-slate-300">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="border-slate-800 bg-[#0b1118] text-slate-300">
              <SelectItem value="all" className="text-xs">
                All kinds
              </SelectItem>
              {(data?.byKind ?? []).map((k) => (
                <SelectItem key={k.kind} value={k.kind} className="text-xs">
                  {KIND_LABEL[k.kind] ?? k.kind}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button size="sm" variant="ghost" onClick={() => load(true)} className="text-slate-400 hover:text-slate-200">
            <RefreshCw className={cn('mr-1.5 h-3.5 w-3.5', refreshing && 'animate-spin')} /> Refresh
          </Button>
        </div>
      </div>

      {data && data.byKind.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {data.byKind.map((k) => (
            <span key={k.kind} className="rounded-lg border border-slate-800 bg-[#0a1018] px-3 py-1.5 text-[11px] text-slate-300">
              {KIND_LABEL[k.kind] ?? k.kind} <span className="font-semibold text-slate-100">{k.events}</span>
              <span className="text-slate-600"> / {k.targets} targets</span>
            </span>
          ))}
        </div>
      )}

      {error && !data ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <CircleAlert className="h-7 w-7 text-slate-600" />
          <p className="text-sm text-slate-400">Could not load events</p>
          <p className="max-w-md text-xs text-slate-500">{error}</p>
          <Button size="sm" variant="outline" onClick={() => load(true)}>
            <RefreshCw className="mr-2 h-3.5 w-3.5" /> Retry
          </Button>
        </div>
      ) : !data ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-14 rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="mx-auto max-w-lg rounded-xl border border-slate-800 bg-[#0a1018] p-8 text-center">
          <Bell className="mx-auto h-8 w-8 text-slate-700" />
          <h2 className="mt-3 text-sm font-semibold text-slate-300">No events in this window</h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-500">
            {data.total === 0
              ? 'The campus devices have not reported any detection events in this window. Event kinds depend on camera model support (motion, person, vehicle, line crossing, region intrusion, tamper).'
              : 'No events of the selected kind. Clear the filter to see everything.'}
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {filtered.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-[#0a1018] px-4 py-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[13px] font-medium text-slate-200">
                  <span className={cn('rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide', e.kind === 'tamper' || e.kind === 'region_intrusion' || e.kind === 'line_crossing' ? 'bg-red-950/60 text-red-300' : 'bg-slate-800 text-slate-300')}>
                    {KIND_LABEL[e.kind] ?? e.kind}
                  </span>
                  {e.count > 1 && <span className="text-[11px] text-slate-400">x{e.count} targets</span>}
                  {e.cameraName && <span className="truncate text-slate-300">at {e.cameraName}</span>}
                </div>
                <div className="mt-1 text-[10px] text-slate-500">
                  {new Date(e.at).toLocaleString()} ({timeAgo(e.at)})
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {e.cameraId && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-[11px] text-slate-400 hover:text-slate-200"
                    onClick={() => {
                      const at = new Date(e.at).getTime()
                      openRecordings({
                        cameraId: e.cameraId!,
                        cameraName: e.cameraName ?? undefined,
                        start: new Date(at - 5 * 60 * 1000).toISOString(),
                        end: new Date(at + 5 * 60 * 1000).toISOString(),
                      })
                    }}
                  >
                    Playback ±5 min
                  </Button>
                )}
                {e.cameraId && (
                  <Button size="sm" variant="ghost" className="h-7 px-2 text-[11px] text-slate-400 hover:text-slate-200" onClick={() => setIncidentFor(e)}>
                    <FilePlus2 className="mr-1 h-3 w-3" /> Incident
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {incidentFor && <IncidentDialog event={incidentFor} onClose={() => setIncidentFor(null)} />}
    </div>
  )
}

function IncidentDialog({ event, onClose }: { event: EventsPayload['recent'][number]; onClose: () => void }) {
  const [title, setTitle] = useState(`${KIND_LABEL[event.kind] ?? event.kind} detected${event.cameraName ? ` at ${event.cameraName}` : ''}`)
  const [description, setDescription] = useState(
    `Detection event (${KIND_LABEL[event.kind] ?? event.kind}${event.count > 1 ? `, ${event.count} targets` : ''}) reported by the campus connector at ${new Date(event.at).toLocaleString()}${event.cameraName ? ` on ${event.cameraName}` : ''}.`,
  )
  const [severity, setSeverity] = useState('medium')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.post('/api/incidents', {
        title,
        description,
        severity,
        category: 'security',
        occurredAt: event.at,
        cameraId: event.cameraId,
      })
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="border-slate-800 bg-[#0b1118] text-slate-200 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base">Create incident from event</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400" htmlFor="incident-title">
              Title
            </label>
            <Input id="incident-title" value={title} onChange={(e) => setTitle(e.target.value)} className="border-slate-800 bg-slate-900/60 text-sm" maxLength={120} />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400" htmlFor="incident-desc">
              Description
            </label>
            <Textarea id="incident-desc" value={description} onChange={(e) => setDescription(e.target.value)} rows={4} className="border-slate-800 bg-slate-900/60 text-sm" maxLength={2000} />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-slate-400">Severity</label>
            <Select value={severity} onValueChange={setSeverity}>
              <SelectTrigger className="border-slate-800 bg-slate-900/60 text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border-slate-800 bg-[#0b1118] text-slate-300">
                <SelectItem value="low" className="text-sm">low</SelectItem>
                <SelectItem value="medium" className="text-sm">medium</SelectItem>
                <SelectItem value="high" className="text-sm">high</SelectItem>
                <SelectItem value="critical" className="text-sm">critical</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>
        <DialogFooter>
          <Button size="sm" variant="ghost" onClick={onClose} className="text-slate-400">
            Cancel
          </Button>
          <Button size="sm" onClick={submit} disabled={busy || !title.trim()}>
            {busy ? 'Creating...' : 'Create incident'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
