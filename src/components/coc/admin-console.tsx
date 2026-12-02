'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { api } from '@/lib/api-client'
import { useUI } from '@/lib/store'
import { timeAgo } from '@/lib/wall-types'
import { hasPerm, permsFor, ROLES, ROLE_LABELS, type Perm, type Role } from '@/lib/rbac'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Switch } from '@/components/ui/switch'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Activity,
  Camera,
  CircleAlert,
  Cpu,
  HardDrive,
  KeyRound,
  PlugZap,
  Plus,
  RefreshCw,
  Server,
  Settings,
  Trash2,
  Users,
} from 'lucide-react'

// System Administration. Six tabs, each backed by its existing permission:
// NVRs (nvr.view/manage), Cameras (camera.view/manage), Users (user.view/manage),
// Audit (audit.view), AI Providers (ai.manage), Settings (settings.manage).
// The server remains the authority; the tabs only show what the role may use.

interface NvrRow {
  id: string
  name: string
  deviceType: string
  status: string
  model: string | null
  manufacturer: string | null
  channels: number | null
  hasCredentials: boolean
  cameras: { id: string; name: string; status: string }[]
}

interface NvrInfoPayload {
  info: {
    device: { model: string | null; firmware: string | null; serial: string | null; deviceName: string | null } | null
    time: { localTime: string | null; timeZone: string | null } | null
    storage: { disks: { name: string | null; status: string | null; capacityGB: number | null; freeGB: number | null }[] } | null
  } | null
  detail?: string
}

interface CameraRow {
  id: string
  code: string
  name: string
  status: string
  channel: number | null
  streamKey: string | null
  category: string
  lastSeenAt: string | null
  nvr: { name: string } | null
  building: { name: string } | null
}

interface UserRow {
  id: string
  email: string
  name: string
  role: string
  status: string
  lastLoginAt: string | null
  perms: Perm[]
}

interface AuditRow {
  id: string
  action: string
  actorEmail: string | null
  entityType: string | null
  entityId: string | null
  result: string
  ip: string | null
  createdAt: string
}

interface ProviderRow {
  id: string
  name: string
  kind: string
  baseUrl: string | null
  model: string
  enabled: boolean
  priority: number
  hasApiKey: boolean
  lastStatus: string | null
  lastError: string | null
  lastCheckedAt: string | null
  callsOk: number
  callsFailed: number
}

interface ProvidersPayload {
  kinds: string[]
  kindDocs: Record<string, string>
  providers: ProviderRow[]
}

const TAB_PERMS: { id: string; label: string; perm: Perm }[] = [
  { id: 'nvrs', label: 'NVR devices', perm: 'nvr.view' },
  { id: 'cameras', label: 'Cameras', perm: 'camera.view' },
  { id: 'users', label: 'Users', perm: 'user.view' },
  { id: 'audit', label: 'Audit log', perm: 'audit.view' },
  { id: 'ai', label: 'AI providers', perm: 'ai.manage' },
  { id: 'settings', label: 'Settings', perm: 'settings.manage' },
]

export function AdminConsole() {
  const { data: session } = useSession()
  const role = session?.user?.role
  const tabs = useMemo(() => TAB_PERMS.filter((t) => hasPerm(role, t.perm)), [role])
  const [tab, setTab] = useState(tabs[0]?.id ?? 'nvrs')

  if (tabs.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 py-20 text-center">
        <CircleAlert className="h-8 w-8 text-slate-600" />
        <p className="text-sm text-slate-400">Your role has no administration permissions.</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0a1018] px-4 py-3">
        <h1 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-100">
          <Settings className="h-5 w-5 text-red-400" /> System Administration
        </h1>
        {role && <span className="text-[11px] text-slate-500">{ROLE_LABELS[role as Role] ?? role}</span>}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto flex-wrap justify-start gap-1 border border-slate-800 bg-[#0a1018] p-1">
          {tabs.map((t) => (
            <TabsTrigger key={t.id} value={t.id} className="text-xs data-[state=active]:bg-red-950/50 data-[state=active]:text-red-300">
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>

        {tabs.some((t) => t.id === 'nvrs') && (
          <TabsContent value="nvrs">
            <NvrTab />
          </TabsContent>
        )}
        {tabs.some((t) => t.id === 'cameras') && (
          <TabsContent value="cameras">
            <CameraTab />
          </TabsContent>
        )}
        {tabs.some((t) => t.id === 'users') && (
          <TabsContent value="users">
            <UserTab role={role} />
          </TabsContent>
        )}
        {tabs.some((t) => t.id === 'audit') && (
          <TabsContent value="audit">
            <AuditTab />
          </TabsContent>
        )}
        {tabs.some((t) => t.id === 'ai') && (
          <TabsContent value="ai">
            <AiProviderTab />
          </TabsContent>
        )}
        {tabs.some((t) => t.id === 'settings') && (
          <TabsContent value="settings">
            <SettingsTab />
          </TabsContent>
        )}
      </Tabs>
    </div>
  )
}

// ---------- NVR tab ----------

function NvrTab() {
  const [rows, setRows] = useState<NvrRow[] | null>(null)
  const [info, setInfo] = useState<Record<string, NvrInfoPayload>>({})
  const [infoBusy, setInfoBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { setSection } = useUI()

  const load = useCallback(async () => {
    try {
      const nvrs = await api.get<{ id: string; name: string; deviceType: string; status: string; model: string | null; manufacturer: string | null; channels: number | null; hasCredentials?: boolean; cameras?: { id: string; name: string; status: string }[] }[]>('/api/nvrs')
      setRows(
        nvrs.map((n) => ({
          id: n.id,
          name: n.name,
          deviceType: n.deviceType,
          status: n.status,
          model: n.model,
          manufacturer: n.manufacturer,
          channels: n.channels,
          hasCredentials: Boolean(n.hasCredentials),
          cameras: n.cameras ?? [],
        })),
      )
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  const queryInfo = async (id: string) => {
    setInfoBusy(id)
    try {
      const res = await api.get<NvrInfoPayload>(`/api/recordings/nvr-info?nvrId=${encodeURIComponent(id)}`)
      setInfo((prev) => ({ ...prev, [id]: res }))
    } catch (e) {
      setInfo((prev) => ({ ...prev, [id]: { info: null, detail: e instanceof Error ? e.message : String(e) } }))
    } finally {
      setInfoBusy(null)
    }
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0a1018] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <Server className="h-3.5 w-3.5" /> Recording devices
        </h2>
        <Button size="sm" variant="ghost" onClick={load} className="text-slate-400">
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh
        </Button>
      </div>
      {error && <p className="mb-3 text-xs text-red-400">{error}</p>}
      {!rows ? (
        <Skeleton className="h-40 rounded-lg" />
      ) : rows.length === 0 ? (
        <p className="text-xs text-slate-500">No NVR devices registered yet. The first-run setup and connector registration fill this list.</p>
      ) : (
        <div className="space-y-3">
          {rows.map((n) => {
            const inf = info[n.id]
            const healthy = inf?.info?.storage?.disks.every((d) => d.status === 'Ok' || d.status === 'ok') ?? null
            return (
              <div key={n.id} className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
                      {n.name}
                      <span className={cn('rounded-full border px-1.5 py-0.5 text-[10px]', n.status === 'online' ? 'border-emerald-900/50 bg-emerald-950/40 text-emerald-300' : n.status === 'offline' ? 'border-red-900/50 bg-red-950/40 text-red-300' : 'border-slate-700 bg-slate-900 text-slate-400')}>
                        {n.status}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500">
                      {n.manufacturer ?? 'manufacturer unknown'} {n.model ?? ''} - {n.channels ?? '?'} channels - {n.cameras.length} cameras registered
                      {n.hasCredentials ? ' - credentials sealed' : ' - NO credentials saved'}
                    </div>
                  </div>
                  <Button size="sm" variant="outline" className="border-slate-700 text-xs text-slate-300" onClick={() => queryInfo(n.id)} disabled={infoBusy === n.id}>
                    <HardDrive className="mr-1.5 h-3.5 w-3.5" />
                    {infoBusy === n.id ? 'Querying NVR...' : 'Query live facts'}
                  </Button>
                </div>
                {inf && (
                  <div className="mt-2 rounded-md border border-slate-800 bg-black/20 p-2.5 text-[11px] text-slate-300">
                    {inf.info ? (
                      <div className="space-y-1.5">
                        <div>
                          <span className="text-slate-500">device: </span>
                          {inf.info.device ? `${inf.info.device.deviceName ?? ''} ${inf.info.device.model ?? ''} firmware ${inf.info.device.firmware ?? '?'}` : 'not reported'}
                        </div>
                        <div>
                          <span className="text-slate-500">clock: </span>
                          {inf.info.time?.localTime ?? 'not reported'} {inf.info.time?.timeZone ?? ''}
                        </div>
                        <div>
                          <span className="text-slate-500">HDD: </span>
                          {inf.info.storage?.disks.length
                            ? inf.info.storage.disks.map((d, i) => (
                                <span key={i} className="mr-2">
                                  {d.name ?? 'disk'}: {d.freeGB ?? '?'} GB free of {d.capacityGB ?? '?'} GB ({d.status ?? 'status?'})
                                </span>
                              ))
                            : 'not reported'}
                        </div>
                        {healthy === false && <div className="text-amber-300">At least one disk is not healthy: check the NVR web UI.</div>}
                      </div>
                    ) : (
                      <span className="text-amber-300">{inf.detail ?? 'The NVR could not be queried (bridge offline or NVR unreachable).'}</span>
                    )}
                  </div>
                )}
              </div>
            )
          })}
          <p className="text-[10px] text-slate-600">
            Credentials are sealed with AES-256-GCM and never returned by any API. Editing NVR records lives on the{' '}
            <button className="underline underline-offset-2" onClick={() => setSection('connector')}>
              Connector page
            </button>{' '}
            flow; device facts above are read live from the hardware.
          </p>
        </div>
      )}
    </div>
  )
}

// ---------- Cameras tab ----------

function CameraTab() {
  const [rows, setRows] = useState<CameraRow[] | null>(null)
  const [filter, setFilter] = useState('')
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const d = await api.get<{ cameras: CameraRow[] }>('/api/connector/session')
      setRows(d.cameras)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  const filtered = useMemo(() => {
    if (!rows) return []
    const f = filter.trim().toLowerCase()
    if (!f) return rows
    return rows.filter((c) => c.name.toLowerCase().includes(f) || c.code.toLowerCase().includes(f) || (c.nvr?.name ?? '').toLowerCase().includes(f))
  }, [rows, filter])

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0a1018] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <Camera className="h-3.5 w-3.5" /> Registered cameras ({rows?.length ?? 0})
        </h2>
        <div className="flex items-center gap-2">
          <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by name, code or NVR" className="h-8 w-56 border-slate-800 bg-slate-900/60 text-xs" />
          <Button size="sm" variant="ghost" onClick={load} className="text-slate-400">
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh
          </Button>
        </div>
      </div>
      {error && <p className="mb-3 text-xs text-red-400">{error}</p>}
      {!rows ? (
        <Skeleton className="h-40 rounded-lg" />
      ) : filtered.length === 0 ? (
        <p className="text-xs text-slate-500">{rows.length === 0 ? 'No cameras registered. The connector registers channels automatically as it discovers them.' : 'No cameras match the filter.'}</p>
      ) : (
        <ScrollArea className="h-[440px] pr-2">
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] uppercase tracking-wider text-slate-600">
              <tr>
                <th className="pb-2 pr-3 font-medium">Code</th>
                <th className="pb-2 pr-3 font-medium">Name</th>
                <th className="pb-2 pr-3 font-medium">NVR</th>
                <th className="pb-2 pr-3 font-medium">Ch</th>
                <th className="pb-2 pr-3 font-medium">Status</th>
                <th className="pb-2 pr-3 font-medium">Stream key</th>
                <th className="pb-2 font-medium">Last seen</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id} className="border-t border-slate-800/60">
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-400">{c.code}</td>
                  <td className="py-2 pr-3 text-slate-200">{c.name}</td>
                  <td className="py-2 pr-3 text-slate-400">{c.nvr?.name ?? '-'}</td>
                  <td className="py-2 pr-3 text-slate-400">{c.channel ?? '-'}</td>
                  <td className="py-2 pr-3">
                    <span className={cn('rounded-full border px-1.5 py-0.5 text-[10px]', c.status === 'connected' ? 'border-emerald-900/50 bg-emerald-950/40 text-emerald-300' : c.status === 'offline' ? 'border-red-900/50 bg-red-950/40 text-red-300' : 'border-slate-700 bg-slate-900 text-slate-400')}>
                      {c.status}
                    </span>
                  </td>
                  <td className="py-2 pr-3 font-mono text-[10px] text-slate-500">{c.streamKey ?? '-'}</td>
                  <td className="py-2 text-slate-500">{c.lastSeenAt ? timeAgo(c.lastSeenAt) : 'never'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollArea>
      )}
    </div>
  )
}

// ---------- Users tab ----------

function UserTab({ role }: { role?: string }) {
  const [rows, setRows] = useState<UserRow[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const canManage = hasPerm(role, 'user.manage')

  const load = useCallback(async () => {
    try {
      setRows(await api.get<UserRow[]>('/api/users'))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [load])

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0a1018] p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <Users className="h-3.5 w-3.5" /> Accounts ({rows?.length ?? 0})
        </h2>
        {canManage && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="mr-1.5 h-3.5 w-3.5" /> New account
          </Button>
        )}
      </div>
      {error && <p className="mb-3 text-xs text-red-400">{error}</p>}
      {!rows ? (
        <Skeleton className="h-40 rounded-lg" />
      ) : (
        <ScrollArea className="h-[440px] pr-2">
          <ul className="space-y-2">
            {rows.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2.5">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-200">
                    {u.name} <span className="text-[11px] text-slate-500">{u.email}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500">
                    {ROLE_LABELS[u.role as Role] ?? u.role} - {u.status} - last login {u.lastLoginAt ? timeAgo(u.lastLoginAt) : 'never'} - {u.perms.length} permissions
                  </div>
                </div>
                {canManage && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Select
                      value={u.role}
                      onValueChange={async (v) => {
                        try {
                          await api.patch(`/api/users?id=${encodeURIComponent(u.id)}`, { role: v })
                          await load()
                        } catch (e) {
                          setError(e instanceof Error ? e.message : String(e))
                        }
                      }}
                    >
                      <SelectTrigger className="h-7 w-[170px] border-slate-800 bg-slate-900/60 text-[11px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="border-slate-800 bg-[#0b1118] text-slate-300">
                        {ROLES.map((r) => (
                          <SelectItem key={r} value={r} className="text-[11px]">
                            {ROLE_LABELS[r]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 px-2 text-[11px] text-slate-400"
                      onClick={async () => {
                        try {
                          await api.patch(`/api/users?id=${encodeURIComponent(u.id)}`, { status: u.status === 'active' ? 'suspended' : 'active' })
                          await load()
                        } catch (e) {
                          setError(e instanceof Error ? e.message : String(e))
                        }
                      }}
                    >
                      {u.status === 'active' ? 'Suspend' : 'Re-enable'}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}
      {creating && <CreateUserDialog onClose={() => setCreating(false)} onDone={load} />}
    </div>
  )
}

function CreateUserDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState<Role>('security_officer')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.post('/api/users', { name, email, password, phone: phone || undefined, role })
      onDone()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="border-slate-800 bg-[#0b1118] text-slate-200 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base">Create account</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" className="border-slate-800 bg-slate-900/60 text-sm" />
          <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@campus.edu" type="email" className="border-slate-800 bg-slate-900/60 text-sm" />
          <Input value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Initial password (user must change it)" type="password" className="border-slate-800 bg-slate-900/60 text-sm" />
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone (optional)" className="border-slate-800 bg-slate-900/60 text-sm" />
          <Select value={role} onValueChange={(v) => setRole(v as Role)}>
            <SelectTrigger className="border-slate-800 bg-slate-900/60 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="border-slate-800 bg-[#0b1118] text-slate-300">
              {ROLES.map((r) => (
                <SelectItem key={r} value={r} className="text-sm">
                  {ROLE_LABELS[r]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-[10px] text-slate-500">{permsFor(role).length} permissions for this role.</p>
          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>
        <DialogFooter>
          <Button size="sm" variant="ghost" onClick={onClose} className="text-slate-400">
            Cancel
          </Button>
          <Button size="sm" onClick={submit} disabled={busy || !name.trim() || !email.trim() || password.length < 8}>
            {busy ? 'Creating...' : 'Create'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---------- Audit tab ----------

function AuditTab() {
  const [rows, setRows] = useState<AuditRow[] | null>(null)
  const [action, setAction] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const q = new URLSearchParams({ take: '200' })
      if (action.trim()) q.set('action', action.trim())
      const d = await api.get<{ logs: AuditRow[] }>(`/api/audit?${q.toString()}`)
      setRows(d.logs)
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [action])

  useEffect(() => {
    const t = setTimeout(load, 0)
    return () => clearTimeout(t)
  }, [])

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0a1018] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          <Activity className="h-3.5 w-3.5" /> Audit log (latest {rows?.length ?? 0})
        </h2>
        <div className="flex items-center gap-2">
          <Input value={action} onChange={(e) => setAction(e.target.value)} placeholder="Filter action substring" className="h-8 w-56 border-slate-800 bg-slate-900/60 text-xs" />
          <Button size="sm" onClick={load} disabled={loading} className="text-xs">
            <RefreshCw className={cn('mr-1.5 h-3.5 w-3.5', loading && 'animate-spin')} /> Apply
          </Button>
        </div>
      </div>
      {error && <p className="mb-3 text-xs text-red-400">{error}</p>}
      {!rows ? (
        <Skeleton className="h-40 rounded-lg" />
      ) : (
        <ScrollArea className="h-[440px] pr-2">
          <ul className="space-y-1">
            {rows.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800/60 bg-slate-900/30 px-3 py-1.5 text-[11px]">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="font-mono text-slate-300">{l.action}</span>
                  {l.actorEmail && <span className="truncate text-slate-500">{l.actorEmail}</span>}
                  {l.result !== 'ok' && <Badge variant="destructive" className="h-4 px-1 text-[9px]">{l.result}</Badge>}
                </span>
                <span className="shrink-0 text-slate-600">
                  {l.ip ? `${l.ip} - ` : ''}
                  {timeAgo(l.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}
    </div>
  )
}

// ---------- AI providers tab ----------

function AiProviderTab() {
  const [data, setData] = useState<ProvidersPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [testing, setTesting] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<Record<string, { ok: boolean; latencyMs?: number; error?: string }>>({})

  const load = useCallback(async () => {
    try {
      setData(await api.get<ProvidersPayload>('/api/ai/providers'))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const test = async (id: string) => {
    setTesting(id)
    try {
      const res = await api.post<{ ok: boolean; latencyMs: number; error?: string }>(`/api/ai/providers/${id}/test`)
      setTestResult((prev) => ({ ...prev, [id]: res }))
      await load()
    } catch (e) {
      setTestResult((prev) => ({ ...prev, [id]: { ok: false, error: e instanceof Error ? e.message : String(e) } }))
    } finally {
      setTesting(null)
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-800 bg-[#0a1018] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <Cpu className="h-3.5 w-3.5" /> AI gateway providers
          </h2>
          <Button size="sm" onClick={() => setAdding(true)}>
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Add provider
          </Button>
        </div>
        <p className="mb-3 text-[11px] leading-relaxed text-slate-500">
          Providers are tried in priority order (lowest number first). Keys are sealed with AES-256-GCM server-side and never returned to the browser.
          The built-in gateway (zai) needs no key. External keys are yours to add: Gemini, Groq and OpenRouter all expose OpenAI-compatible endpoints.
        </p>
        {error && <p className="mb-3 text-xs text-red-400">{error}</p>}
        {!data ? (
          <Skeleton className="h-40 rounded-lg" />
        ) : data.providers.length === 0 ? (
          <p className="text-xs text-slate-500">No providers configured. The platform will answer honestly that AI is not configured until one is added and reachable.</p>
        ) : (
          <ul className="space-y-2">
            {data.providers.map((p) => {
              const t = testResult[p.id]
              return (
                <li key={p.id} className="rounded-lg border border-slate-800 bg-slate-900/40 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm font-medium text-slate-200">
                        {p.name}
                        <span className="rounded-md border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">{p.kind}</span>
                        <span className="font-mono text-[10px] text-slate-500">{p.model}</span>
                        {!p.enabled && <span className="text-[10px] text-amber-300">disabled</span>}
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500">
                        priority {p.priority} - {p.hasApiKey ? 'key sealed' : 'no key'} - ok {p.callsOk} / failed {p.callsFailed} - {p.lastStatus ?? 'untested'}
                        {p.lastError ? ` (${p.lastError.slice(0, 120)})` : ''}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Switch checked={p.enabled} onCheckedChange={async (v) => { await api.patch(`/api/ai/providers/${p.id}`, { enabled: v }); await load() }} aria-label="Enable provider" />
                      <Button size="sm" variant="outline" className="border-slate-700 text-xs text-slate-300" onClick={() => test(p.id)} disabled={testing === p.id}>
                        <PlugZap className="mr-1.5 h-3.5 w-3.5" />
                        {testing === p.id ? 'Testing...' : 'Test'}
                      </Button>
                      <Button size="sm" variant="ghost" className="text-slate-500 hover:text-red-300" onClick={async () => { await api.delete(`/api/ai/providers/${p.id}`); await load() }} aria-label={`Delete ${p.name}`}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  {t && (
                    <p className={cn('mt-2 text-[11px]', t.ok ? 'text-emerald-300' : 'text-red-300')}>
                      {t.ok ? `Provider answered in ${t.latencyMs ?? '?'} ms.` : `Test failed: ${t.error}`}
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {data && (
        <div className="rounded-xl border border-slate-800 bg-[#0a1018] p-4">
          <h2 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            <KeyRound className="h-3.5 w-3.5" /> Provider reference (verify limits on the official pages)
          </h2>
          <ul className="space-y-2 text-[11px] leading-relaxed text-slate-400">
            {Object.entries(data.kindDocs).map(([kind, doc]) => (
              <li key={kind}>
                <span className="font-mono text-slate-300">{kind}</span> - {doc}
              </li>
            ))}
          </ul>
        </div>
      )}

      {adding && <AddProviderDialog kinds={data?.kinds ?? ['zai', 'gemini', 'groq', 'openrouter', 'openai_compatible']} kindDocs={data?.kindDocs ?? {}} onClose={() => setAdding(false)} onDone={load} />}
    </div>
  )
}

function AddProviderDialog({ kinds, kindDocs, onClose, onDone }: { kinds: string[]; kindDocs: Record<string, string>; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState('gemini')
  const [model, setModel] = useState('gemini-2.0-flash')
  const [baseUrl, setBaseUrl] = useState('')
  const [apiKey, setApiKey] = useState('')
  const [priority, setPriority] = useState('100')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.post('/api/ai/providers', {
        name,
        kind,
        model,
        baseUrl: kind === 'openai_compatible' ? baseUrl : undefined,
        apiKey: kind === 'zai' ? undefined : apiKey || undefined,
        priority: parseInt(priority, 10) || 100,
      })
      onDone()
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="border-slate-800 bg-[#0b1118] text-slate-200 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base">Add AI provider</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Display name, e.g. Groq primary" className="border-slate-800 bg-slate-900/60 text-sm" />
          <Select value={kind} onValueChange={(v) => { setKind(v); if (v === 'gemini') setModel('gemini-2.0-flash'); if (v === 'groq') setModel('llama-3.3-70b-versatile'); if (v === 'openrouter') setModel('meta-llama/llama-3.3-70b-instruct:free'); if (v === 'zai') setModel('built-in'); if (v === 'openai_compatible') setModel('') }}>
            <SelectTrigger className="border-slate-800 bg-slate-900/60 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="border-slate-800 bg-[#0b1118] text-slate-300">
              {kinds.map((k) => (
                <SelectItem key={k} value={k} className="text-sm">
                  {k}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {kindDocs[kind] && <p className="rounded-md border border-slate-800 bg-black/20 p-2 text-[10px] leading-relaxed text-slate-400">{kindDocs[kind]}</p>}
          <Input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Model id" className="border-slate-800 bg-slate-900/60 text-sm" />
          {kind === 'openai_compatible' && <Input value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="Base URL, e.g. http://host:8000/v1" className="border-slate-800 bg-slate-900/60 text-sm" />}
          {kind !== 'zai' && <Input value={apiKey} onChange={(e) => setApiKey(e.target.value)} placeholder="API key (sealed immediately)" type="password" className="border-slate-800 bg-slate-900/60 text-sm" />}
          <Input value={priority} onChange={(e) => setPriority(e.target.value)} placeholder="Priority (lower tried first)" type="number" min={1} max={999} className="border-slate-800 bg-slate-900/60 text-sm" />
          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>
        <DialogFooter>
          <Button size="sm" variant="ghost" onClick={onClose} className="text-slate-400">
            Cancel
          </Button>
          <Button size="sm" onClick={submit} disabled={busy || !name.trim() || !model.trim() || (kind === 'openai_compatible' && !baseUrl.trim())}>
            {busy ? 'Saving...' : 'Save provider'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ---------- Settings tab ----------

function SettingsTab() {
  const [institution, setInstitution] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.get<{ key: string; value: unknown }[]>('/api/settings')
      .then((rows) => {
        const row = rows.find((r) => r.key === 'institution_name')
        if (row && typeof row.value === 'string') setInstitution(row.value)
      })
      .catch(() => {})
  }, [])

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      await api.put('/api/settings', { settings: [{ key: 'institution_name', value: institution }] })
      setSaved('Saved.')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0a1018] p-4">
      <h2 className="mb-3 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        <Settings className="h-3.5 w-3.5" /> Platform settings
      </h2>
      <label className="mb-1 block text-[11px] font-medium text-slate-400" htmlFor="set-institution">
        Institution name (shown in the AI context and reports)
      </label>
      <div className="flex max-w-md items-center gap-2">
        <Input id="set-institution" value={institution} onChange={(e) => setInstitution(e.target.value)} className="border-slate-800 bg-slate-900/60 text-sm" placeholder="Pine Hills College" />
        <Button size="sm" onClick={save} disabled={busy}>
          {busy ? 'Saving...' : 'Save'}
        </Button>
      </div>
      {saved && <p className="mt-2 text-[11px] text-emerald-300">{saved}</p>}
      {error && <p className="mt-2 text-[11px] text-red-400">{error}</p>}
    </div>
  )
}
