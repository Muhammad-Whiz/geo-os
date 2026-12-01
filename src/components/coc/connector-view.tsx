'use client'

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api-client'
import { useUI } from '@/lib/store'
import { timeAgo, type SessionConnector, type SessionNvr, type WallData } from '@/lib/wall-types'
import { cn } from '@/lib/utils'
import { triggerDownload } from '@/lib/download'
import { Button } from '@/components/ui/button'
import { Cable, CheckCircle2, Clock, Download, HardDrive, KeyRound, Loader2, PackageOpen, Pencil, Plus, RefreshCw, Server, ShieldCheck, XCircle } from 'lucide-react'

// Connector: the bridge between the campus PC (24/7) and this portal. Shows
// live status, the NVR fleet, and hands the admin a one-download package with
// the token baked in. The browser zips the bundle client-side so the token
// never passes through a server-side archive.

interface PackageResponse {
  name: string
  token: string
  version: string
  files: Record<string, string>
  instructions: string[]
}

export function ConnectorView() {
  const [data, setData] = useState<WallData | null>(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const [rotating, setRotating] = useState(false)
  const { setSection } = useUI()

  const load = useCallback(async () => {
    try {
      setData(await api.get<WallData>('/api/connector/session'))
    } catch {
      /* polling */
    }
  }, [])

  useEffect(() => {
    load()
    const t = setInterval(() => {
      if (!document.hidden) load()
    }, 15000)
    return () => clearInterval(t)
  }, [load])

  async function downloadPackage() {
    setBusy(true)
    setNote(null)
    try {
      const res = await api.post<PackageResponse>('/api/connector/package', { rotate: true })
      const JSZip = (await import('jszip')).default
      const zip = new JSZip()
      for (const [name, content] of Object.entries(res.files)) {
        zip.file(name, content)
      }
      const blob = await zip.generateAsync({ type: 'blob' })
      triggerDownload(blob, `${res.name}-connector-${res.version}.zip`)
      setNote(
        `Package downloaded. The connector token was rotated: run the NEW package on the campus PC (the old one stops working).`,
      )
      load()
    } catch (e) {
      setNote(`Download failed: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setBusy(false)
      setRotating(false)
    }
  }

  const connector: SessionConnector | null = data?.connector ?? null
  const anyConnector = (data?.connectors ?? [])[0] ?? connector

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-lg font-semibold tracking-tight text-slate-100">Campus Connector</h1>
        <Button size="sm" variant="ghost" onClick={load} className="text-slate-400 hover:text-slate-200">
          <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Refresh
        </Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <StatusCard connector={connector ?? anyConnector} />
        <NvrCard nvrs={data?.nvrs ?? []} canManage={data?.user.canManage ?? false} onReload={load} />
      </div>

      <SetupCard
        canManage={data?.user.canManage ?? false}
        busy={busy}
        note={note}
        rotating={rotating}
        setRotating={setRotating}
        onDownload={downloadPackage}
        onGoLive={() => setSection('live')}
      />

      <SecurityNote />
    </div>
  )
}

function StatusCard({ connector }: { connector: SessionConnector | null }) {
  if (!connector) {
    return (
      <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-5">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Cable className="h-4 w-4 text-slate-400" /> Connector status
        </div>
        <div className="mt-4 flex items-center gap-2 text-sm text-slate-400">
          <XCircle className="h-4 w-4 text-slate-600" /> No connector exists yet. Download the package below.
        </div>
      </div>
    )
  }
  const online = connector.status === 'online' && connector.lastSeenAt && Date.now() - new Date(connector.lastSeenAt).getTime() < 90_000
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Cable className="h-4 w-4 text-slate-400" /> Connector status
        </div>
        <span
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium',
            online ? 'border-emerald-900/50 bg-emerald-950/40 text-emerald-300' : 'border-amber-900/50 bg-amber-950/30 text-amber-300',
          )}
        >
          {online ? (
            <>
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> ONLINE
            </>
          ) : (
            <>
              <Clock className="h-3 w-3" /> WAITING
            </>
          )}
        </span>
      </div>
      <dl className="mt-4 space-y-2 text-xs">
        <Row label="Name" value={connector.name} mono />
        <Row label="Machine" value={connector.hostname ?? '-'} mono />
        <Row label="Version" value={connector.version ?? '-'} mono />
        <Row label="Last seen" value={connector.lastSeenAt ? timeAgo(connector.lastSeenAt) : 'never'} />
        <Row label="Public tunnel" value={connector.tunnelUrl ?? 'not established yet'} mono />
        {connector.lanUrl && <Row label="LAN address" value={connector.lanUrl} mono />}
        {connector.lastError && <Row label="Last error" value={connector.lastError} />}
      </dl>
      {online ? (
        <p className="mt-3 flex items-center gap-1.5 text-[11px] text-emerald-300/80">
          <CheckCircle2 className="h-3.5 w-3.5" /> Streaming and recording are live. Check the wall.
        </p>
      ) : (
        <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
          Waiting for the campus PC to connect. Run the connector package there; this card flips to ONLINE within
          seconds of the first heartbeat.
        </p>
      )}
    </div>
  )
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className={cn('min-w-0 break-all text-right text-slate-300', mono && 'font-mono text-[11px]')}>{value}</dd>
    </div>
  )
}

function NvrCard({ nvrs, canManage, onReload }: { nvrs: SessionNvr[]; canManage: boolean; onReload: () => Promise<void> | void }) {
  const [adding, setAdding] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          <Server className="h-4 w-4 text-slate-400" /> Registered devices ({nvrs.length})
        </div>
        {canManage && (
          <Button size="sm" variant="outline" className="h-7 border-slate-700 px-2 text-[11px] text-slate-300" onClick={() => setAdding((v) => !v)}>
            <Plus className="mr-1 h-3 w-3" /> Add device
          </Button>
        )}
      </div>
      {nvrs.length === 0 && !adding && (
        <p className="mt-4 text-xs leading-relaxed text-slate-500">
          No NVR registered yet. Add both NVRs with their LAN IPs and admin logins; the connector uses these to discover
          every camera channel.
        </p>
      )}
      {adding && (
        <div className="mt-4">
          <NvrForm
            onSaved={async () => {
              setAdding(false)
              await onReload()
            }}
            onCancel={() => setAdding(false)}
          />
        </div>
      )}
      {nvrs.length > 0 && (
        <ul className="mt-4 space-y-2">
          {nvrs.map((n) =>
            editingId === n.id ? (
              <li key={n.id} className="rounded-lg border border-slate-700 bg-slate-900 p-3">
                <NvrForm
                  nvr={n}
                  onSaved={async () => {
                    setEditingId(null)
                    await onReload()
                  }}
                  onCancel={() => setEditingId(null)}
                />
              </li>
            ) : (
              <li key={n.id} className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-slate-200">{n.name}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                    <span className="font-mono">{n.ip ?? 'no ip'}</span>
                    {n.manufacturer && <span>{n.manufacturer}</span>}
                    {n.channels != null && <span>{n.channels} ch seen</span>}
                    <span className={n.hasCredentials ? 'text-emerald-500/80' : 'text-amber-500/80'}>
                      {n.hasCredentials ? 'login sealed' : 'no login'}
                    </span>
                  </div>
                </div>
                {canManage && (
                  <Button size="sm" variant="ghost" className="h-7 shrink-0 px-2 text-[11px] text-slate-400" onClick={() => setEditingId(n.id)}>
                    <Pencil className="mr-1 h-3 w-3" /> Edit
                  </Button>
                )}
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  )
}

function NvrForm({ nvr, onSaved, onCancel }: { nvr?: SessionNvr; onSaved: () => Promise<void> | void; onCancel: () => void }) {
  const [name, setName] = useState(nvr?.name ?? '')
  const [ip, setIp] = useState(nvr?.ip ?? '')
  const [username, setUsername] = useState('admin')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function save() {
    setBusy(true)
    setErr(null)
    try {
      let id = nvr?.id
      if (id) {
        await api.patch(`/api/nvrs/${id}`, { name, ip: ip || null })
      } else {
        const created = await api.post<{ id: string }>('/api/nvrs', {
          name,
          ip: ip || null,
          manufacturer: 'Hikvision',
          deviceType: 'nvr',
        })
        id = created.id
      }
      if (username && password) {
        await api.put(`/api/nvrs/${id}/credentials`, { username, password })
      }
      await onSaved()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          className="h-8 rounded-md border border-slate-700 bg-slate-800/70 px-2.5 text-xs text-slate-200 placeholder:text-slate-600"
          placeholder="Device name (NVR 1)"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          className="h-8 rounded-md border border-slate-700 bg-slate-800/70 px-2.5 font-mono text-xs text-slate-200 placeholder:text-slate-600"
          placeholder="192.168.100.101"
          value={ip}
          onChange={(e) => setIp(e.target.value)}
        />
        <input
          className="h-8 rounded-md border border-slate-700 bg-slate-800/70 px-2.5 text-xs text-slate-200 placeholder:text-slate-600"
          placeholder="Device username (admin)"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
        <input
          className="h-8 rounded-md border border-slate-700 bg-slate-800/70 px-2.5 text-xs text-slate-200 placeholder:text-slate-600"
          placeholder={nvr?.hasCredentials ? 'New password (leave empty to keep)' : 'Device password'}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {err && <p className="text-[11px] text-red-400">{err}</p>}
      <div className="flex items-center gap-2">
        <Button size="sm" onClick={save} disabled={busy || name.trim().length < 2}>
          {busy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <KeyRound className="mr-1.5 h-3.5 w-3.5" />}
          Save device
        </Button>
        <Button size="sm" variant="ghost" className="text-slate-500" onClick={onCancel}>
          Cancel
        </Button>
        <span className="text-[10px] text-slate-600">The password is sealed with AES-256-GCM before it is stored.</span>
      </div>
    </div>
  )
}

function SetupCard({
  canManage,
  busy,
  note,
  rotating,
  setRotating,
  onDownload,
  onGoLive,
}: {
  canManage: boolean
  busy: boolean
  note: string | null
  rotating: boolean
  setRotating: (v: boolean) => void
  onDownload: () => void
  onGoLive: () => void
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-5">
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
        <PackageOpen className="h-4 w-4 text-slate-400" /> One-time setup on the campus PC
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <ol className="space-y-2.5 text-xs leading-relaxed text-slate-300">
          <li className="flex gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-950/60 text-[11px] font-bold text-red-400">1</span>
            <span>Download the connector package (zip). It already contains the access token, API address and every script.</span>
          </li>
          <li className="flex gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-950/60 text-[11px] font-bold text-red-400">2</span>
            <span>Copy the folder to the campus PC and unzip it. Install Node.js once from nodejs.org if missing.</span>
          </li>
          <li className="flex gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-red-950/60 text-[11px] font-bold text-red-400">3</span>
            <span>
              Double-click <span className="rounded bg-slate-800 px-1 font-mono text-[10px]">start.bat</span> and leave the window open. First run downloads two
              helper programs (go2rtc, cloudflared), then it discovers every camera channel on both NVRs, registers them here, starts the live
              streams and 24/7 recording.
            </span>
          </li>
        </ol>
        <div className="flex flex-col justify-center gap-3">
          {canManage ? (
            <>
              <Button onClick={onDownload} disabled={busy}>
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                Download connector package
              </Button>
              {rotating && (
                <Button variant="destructive" onClick={onDownload} disabled={busy}>
                  <ShieldCheck className="mr-2 h-4 w-4" /> Confirm: rotate token and download
                </Button>
              )}
              {!rotating && (
                <Button variant="ghost" size="sm" className="text-slate-500" onClick={() => setRotating(true)}>
                  Rotate token
                </Button>
              )}
              <p className="text-[11px] leading-relaxed text-slate-500">
                Or use the direct link on any device (you stay signed in here, so the file is private):
                <a
                  href="/api/connector/bundle"
                  className="ml-1 break-all font-mono text-slate-400 underline underline-offset-2 hover:text-slate-200"
                >
                  /api/connector/bundle
                </a>
                . Every download issues a fresh token and silently retires the previous one.
              </p>
            </>
          ) : (
            <p className="text-xs leading-relaxed text-slate-500">
              Only administrators can download the connector package. Ask an administrator to run the setup once; it
              takes about two minutes on the campus PC.
            </p>
          )}
          {note && <p className="text-[11px] leading-relaxed text-amber-300/90">{note}</p>}
          <Button variant="outline" size="sm" className="self-start border-slate-700 text-slate-300 hover:bg-slate-800" onClick={onGoLive}>
            Go to Live Wall
          </Button>
        </div>
      </div>
    </div>
  )
}

function SecurityNote() {
  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/30 p-4 text-[11px] leading-relaxed text-slate-500">
      <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-slate-400">
        <HardDrive className="h-3.5 w-3.5" /> How the secure path works
      </div>
      The connector runs entirely on your side. It reaches out to this portal (outbound HTTPS only, no open ports on
      your network), opens one encrypted Cloudflare tunnel for video, and everything it serves requires the media key.
      NVR passwords stay sealed in this portal and are handed only to the connector over that authenticated channel.
      Recordings live on the campus PC disk and prune automatically after the retention window.
    </div>
  )
}
