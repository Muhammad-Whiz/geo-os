'use client'

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api-client'
import { useUI } from '@/lib/store'
import { timeAgo, type WallData, type ConnectorDiagnostics } from '@/lib/wall-types'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Activity,
  Archive,
  Bell,
  Cable,
  CircleAlert,
  LayoutDashboard,
  MonitorPlay,
  RefreshCw,
  Server,
  ShieldAlert,
  Sparkles,
  Video,
} from 'lucide-react'

// Command Centre: the operational overview. Every number comes from a real API
// response; empty and offline states are stated plainly, never decorated away.

interface StatsPayload {
  cameras: { total: number; connected: number; offline: number; maintenance: number; awaiting: number }
  infrastructure: { nvrs: number; nvrAwaiting: number; nvrHealthy: number }
  security: { openIncidents: number; criticalIncidents: number; openRequests: number; scheduledMaintenance: number }
  institution: string | null
  recentIncidents: { id: string; code: string; title: string; severity: string; status: string; occurredAt: string; camera?: { name: string } | null }[]
  recentAudit: { id: string; action: string; actorEmail: string | null; createdAt: string }[]
  integrationNote: string | null
}

interface ActivityPayload {
  window: string
  total: number
  byKind: { kind: string; events: number; targets: number }[]
  recent: { id: string; kind: string; count: number; at: string; cameraName: string | null }[]
}

const KIND_LABEL: Record<string, string> = {
  person: 'person',
  vehicle: 'vehicle',
  motion: 'motion',
  line_crossing: 'line crossing',
  region_intrusion: 'region intrusion',
  tamper: 'tamper',
  other: 'event',
}

export function CommandCentre() {
  const [stats, setStats] = useState<StatsPayload | null>(null)
  const [wall, setWallLocal] = useState<WallData | null>(null)
  const [activity, setActivity] = useState<ActivityPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const { setSection, openTheater, openRecordings, setWallData } = useUI()

  const load = useCallback(
    async (showSpinner: boolean) => {
      if (showSpinner) setRefreshing(true)
      try {
        const [s, w, a] = await Promise.all([
          api.get<StatsPayload>('/api/stats'),
          api.get<WallData>('/api/connector/session'),
          api.get<ActivityPayload>('/api/events?hours=24').catch(() => null),
        ])
        setStats(s)
        setWallLocal(w)
        setWallData(w)
        setActivity(a)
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
    }, 20000)
    return () => clearInterval(t)
  }, [load])

  if (error && !stats) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
        <CircleAlert className="h-8 w-8 text-slate-600" />
        <p className="text-sm text-slate-400">Could not load the command centre</p>
        <p className="max-w-md text-xs text-slate-500">{error}</p>
        <Button size="sm" variant="outline" onClick={() => load(true)}>
          <RefreshCw className="mr-2 h-3.5 w-3.5" /> Retry
        </Button>
      </div>
    )
  }

  if (!stats || !wall) {
    return (
      <div className="space-y-4 py-2">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-xl" />
          ))}
        </div>
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-56 rounded-xl" />
      </div>
    )
  }

  const connector = wall.connector
  const connectorSeen = connector?.lastSeenAt ? Date.now() - new Date(connector.lastSeenAt).getTime() : Infinity
  const connectorState: 'online' | 'waiting' | 'offline' = !connector
    ? 'waiting'
    : connector.status === 'online' && connectorSeen < 90000
      ? 'online'
      : 'offline'
  const diagnostics = (connector?.diagnostics ?? null) as ConnectorDiagnostics | null
  const canGoLive = wall.cameras.length > 0

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0a1018] px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-100">
            <LayoutDashboard className="h-5 w-5 text-red-400" /> Command Centre
          </h1>
          {stats.institution && <span className="text-xs text-slate-500">{stats.institution}</span>}
        </div>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
              connectorState === 'online'
                ? 'border-emerald-900/50 bg-emerald-950/40 text-emerald-300'
                : connectorState === 'waiting'
                  ? 'border-slate-700 bg-slate-900/60 text-slate-400'
                  : 'border-red-900/50 bg-red-950/40 text-red-300',
            )}
          >
            <span className={cn('h-1.5 w-1.5 rounded-full', connectorState === 'online' ? 'animate-pulse bg-emerald-400' : connectorState === 'waiting' ? 'bg-slate-500' : 'animate-pulse bg-red-400')} />
            connector {connectorState}
            {connectorState === 'online' && connector?.version ? ` v${connector.version}` : ''}
          </span>
          <Button size="sm" variant="ghost" onClick={() => load(true)} className="text-slate-400 hover:text-slate-200">
            <RefreshCw className={cn('mr-1.5 h-3.5 w-3.5', refreshing && 'animate-spin')} /> Refresh
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard icon={Video} label="Cameras live" value={stats.cameras.connected} sub={`${stats.cameras.total} registered`} onClick={() => setSection('live')} />
        <StatCard icon={Server} label="NVR devices" value={stats.infrastructure.nvrs} sub={`${stats.infrastructure.nvrAwaiting} awaiting config`} onClick={() => setSection('admin')} />
        <StatCard
          icon={Cable}
          label="Bridge"
          value={connectorState === 'online' ? 'ONLINE' : connectorState === 'waiting' ? 'WAITING' : 'OFFLINE'}
          sub={connector?.hostname ? `on ${connector.hostname}` : 'no heartbeat yet'}
          muted={connectorState !== 'online'}
          onClick={() => setSection('connector')}
        />
        <StatCard icon={ShieldAlert} label="Open incidents" value={stats.security.openIncidents} sub={`${stats.security.criticalIncidents} critical`} onClick={() => setSection('events')} />
        <StatCard icon={Activity} label="Events 24h" value={activity?.total ?? 0} sub={activity ? `${activity.byKind.length} kinds` : 'no feed yet'} onClick={() => setSection('events')} />
        <StatCard icon={Archive} label="Storage" value="NVR" sub="recordings stay on the NVRs" muted onClick={() => setSection('recordings')} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <NvrFleetCard wall={wall} diagnostics={diagnostics} onOpenAdmin={() => setSection('admin')} />
        <ActivityCard activity={activity} onOpenEvents={() => setSection('events')} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Recent incidents" icon={ShieldAlert}>
          {stats.recentIncidents.length === 0 ? (
            <p className="text-xs text-slate-500">No incidents recorded yet. Incidents are created from Events &amp; Alerts or by officers.</p>
          ) : (
            <ul className="space-y-2">
              {stats.recentIncidents.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-slate-200">
                      <span className="font-mono text-[11px] text-slate-500">{i.code}</span> {i.title}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {timeAgo(i.occurredAt)}
                      {i.camera ? ` at ${i.camera.name}` : ''}
                    </div>
                  </div>
                  <span className={cn('shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium', i.severity === 'critical' || i.severity === 'high' ? 'border-red-900/50 bg-red-950/40 text-red-300' : 'border-slate-700 bg-slate-900 text-slate-300')}>
                    {i.severity}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card title="Quick actions" icon={Sparkles}>
          <div className="grid grid-cols-2 gap-2">
            <ActionButton icon={MonitorPlay} label="Open live wall" detail={canGoLive ? `${wall.cameras.filter((c) => c.status === 'connected').length} streaming` : 'no cameras yet'} onClick={() => setSection('live')} disabled={!canGoLive} />
            <ActionButton icon={Archive} label="Search recordings" detail="read straight from the NVRs" onClick={() => openRecordings(null)} />
            <ActionButton icon={Sparkles} label="Ask the AI" detail="commands and voice" onClick={() => setSection('ai')} />
            <ActionButton icon={Bell} label="Events & alerts" detail={`${activity?.total ?? 0} in 24h`} onClick={() => setSection('events')} />
          </div>
        </Card>
      </div>

      <Card title="Latest platform activity" icon={Activity}>
        {stats.recentAudit.length === 0 ? (
          <p className="text-xs text-slate-500">No audited activity yet.</p>
        ) : (
          <ul className="space-y-1.5">
            {stats.recentAudit.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 text-[11px] text-slate-400">
                <span className="truncate">
                  <span className="font-mono text-slate-500">{a.action}</span>
                  {a.actorEmail ? <span className="text-slate-500"> by {a.actorEmail}</span> : null}
                </span>
                <span className="shrink-0 text-slate-600">{timeAgo(a.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

function StatCard({
  icon: Icon,
  label,
  value,
  sub,
  muted,
  onClick,
}: {
  icon: typeof Video
  label: string
  value: number | string
  sub: string
  muted?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-xl border border-slate-800 bg-[#0a1018] p-4 text-left transition-colors hover:border-slate-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/50"
    >
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className={cn('mt-2 text-2xl font-bold tracking-tight', muted ? 'text-slate-300' : 'text-slate-100')}>{value}</div>
      <div className="mt-0.5 truncate text-[10px] text-slate-500">{sub}</div>
    </button>
  )
}

function Card({ title, icon: Icon, children }: { title: string; icon: typeof Video; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-800 bg-[#0a1018] p-4">
      <h2 className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        <Icon className="h-3.5 w-3.5" /> {title}
      </h2>
      {children}
    </section>
  )
}

function ActionButton({ icon: Icon, label, detail, onClick, disabled }: { icon: typeof Video; label: string; detail: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="flex flex-col gap-1 rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2.5 text-left transition-colors hover:border-slate-600 hover:bg-slate-900/70 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <span className="flex items-center gap-1.5 text-[13px] font-medium text-slate-200">
        <Icon className="h-3.5 w-3.5 text-red-400" /> {label}
      </span>
      <span className="text-[10px] text-slate-500">{detail}</span>
    </button>
  )
}

const DIAG_STATUS_OK = new Set(['open', 'ok'])
const NVR_ROW_STATUS: Record<string, string> = {
  open: 'open',
  ok: 'ok',
  'no-answer': 'no answer',
  auth_failed: 'auth failed',
  http_error: 'http error',
  unreachable: 'unreachable',
  not_checked: 'not checked',
  ok_stream: 'streaming',
  no_data: 'no stream',
}

function NvrFleetCard({ wall, diagnostics, onOpenAdmin }: { wall: WallData; diagnostics: ConnectorDiagnostics | null; onOpenAdmin: () => void }) {
  const diagByNvrId = new Map((diagnostics?.nvrs ?? []).map((n) => [n.id, n]))
  const nvrs = wall.nvrs
  return (
    <Card title="NVR fleet health" icon={Server}>
      {nvrs.length === 0 ? (
        <p className="text-xs text-slate-500">No NVR devices registered yet. Add them under System Administration.</p>
      ) : (
        <ul className="space-y-2">
          {nvrs.map((nvr) => {
            const d = diagByNvrId.get(nvr.id)
            const streaming = d?.stream === 'ok'
            return (
              <li key={nvr.id} className="rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-medium text-slate-200">{nvr.name}</div>
                    <div className="text-[10px] text-slate-500">
                      {nvr.channels ? `${nvr.channels} channels` : 'channels unknown'}
                      {d?.detail ? ` - ${d.detail}` : ''}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <StatusChip label={`http ${NVR_ROW_STATUS[d?.http ?? 'not_checked'] ?? d?.http}`} ok={DIAG_STATUS_OK.has(d?.http ?? '')} />
                    <StatusChip label={`isapi ${NVR_ROW_STATUS[d?.isapi ?? 'not_checked'] ?? d?.isapi}`} ok={d?.isapi === 'ok'} />
                    <StatusChip label={streaming ? 'streaming' : 'no stream'} ok={streaming} />
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {diagnostics && diagnostics.storageMode === 'nvr-native' && (
        <p className="mt-3 flex items-center gap-1.5 text-[10px] text-slate-500">
          <Archive className="h-3 w-3" /> Bridge v{diagnostics.version ?? '2.0.0'} stores nothing locally: all recordings stay on the NVRs.
        </p>
      )}
      <Button size="sm" variant="ghost" onClick={onOpenAdmin} className="mt-2 px-2 text-slate-500 hover:text-slate-300">
        Manage devices →
      </Button>
    </Card>
  )
}

function StatusChip({ label, ok }: { label: string; ok: boolean }) {
  return (
    <span
      className={cn(
        'rounded-md border px-1.5 py-0.5 text-[10px] font-medium whitespace-nowrap',
        ok ? 'border-emerald-900/50 bg-emerald-950/40 text-emerald-300' : 'border-slate-700 bg-slate-900/60 text-slate-400',
      )}
    >
      {label}
    </span>
  )
}

function ActivityCard({ activity, onOpenEvents }: { activity: ActivityPayload | null; onOpenEvents: () => void }) {
  return (
    <Card title="Detection activity (24h)" icon={Activity}>
      {!activity ? (
        <p className="text-xs text-slate-500">The activity feed needs the camera feed API; it will appear when the connector reports events.</p>
      ) : activity.total === 0 ? (
        <p className="text-xs text-slate-500">
          No smart events in the last 24 hours. Event kinds depend on what the camera models actually support; motion and person events appear here once devices report them.
        </p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-1.5">
            {activity.byKind.map((k) => (
              <span key={k.kind} className="rounded-md border border-slate-800 bg-slate-900/70 px-2 py-0.5 text-[10px] text-slate-300">
                {KIND_LABEL[k.kind] ?? k.kind} <span className="font-semibold text-slate-100">{k.events}</span>
              </span>
            ))}
          </div>
          <ul className="space-y-1.5">
            {activity.recent.slice(0, 6).map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-3 text-[11px] text-slate-400">
                <span className="truncate">
                  <span className="text-slate-200">{KIND_LABEL[e.kind] ?? e.kind}</span>
                  {e.count > 1 ? ` x${e.count}` : ''}
                  {e.cameraName ? ` at ${e.cameraName}` : ''}
                </span>
                <span className="shrink-0 text-slate-600">{timeAgo(e.at)}</span>
              </li>
            ))}
          </ul>
          <Button size="sm" variant="ghost" onClick={onOpenEvents} className="mt-2 px-2 text-slate-500 hover:text-slate-300">
            Open Events &amp; Alerts →
          </Button>
        </>
      )}
    </Card>
  )
}
