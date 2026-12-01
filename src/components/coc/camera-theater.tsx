'use client'

import { useCallback, useEffect, useState } from 'react'
import { api } from '@/lib/api-client'
import { useUI } from '@/lib/store'
import { formatBytes, hlsUrl, liveClipUrl, recordingUrl, timeAgo, type RecordingFile, type SessionCamera, type SessionConnector, type WallData } from '@/lib/wall-types'
import { cn } from '@/lib/utils'
import { HlsPlayer } from './hls-player'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Camera as CameraIcon, Check, Download, Film, Image as ImageIcon, Loader2, Pencil, Scissors, X } from 'lucide-react'

// Theater: one camera, big and honest. Live stream, quick exports, the
// recordings list served by the campus connector, and inline rename for
// users who hold camera.manage.

export function CameraTheater({ cameraId, data, onClose, onRenamed }: { cameraId: string; data: WallData | null; onClose: () => void; onRenamed?: (id: string, name: string) => void }) {
  const { openStudio, openTheater } = useUI()
  const camera = data?.cameras.find((c) => c.id === cameraId) ?? null
  const connector = data?.connector ?? null

  const [recordings, setRecordings] = useState<RecordingFile[] | null>(null)
  const [recDetail, setRecDetail] = useState<string | null>(null)
  const [clipBusy, setClipBusy] = useState<number | null>(null)
  const [clipNote, setClipNote] = useState<string | null>(null)

  const loadRecordings = useCallback(async () => {
    if (!camera) return
    setRecordings(null)
    setRecDetail(null)
    try {
      const res = await api.get<{ files: RecordingFile[]; detail?: string }>(`/api/connector/recordings?cameraId=${camera.id}`)
      setRecordings(res.files)
      setRecDetail(res.detail ?? null)
    } catch (e) {
      setRecordings([])
      setRecDetail(e instanceof Error ? e.message : String(e))
    }
  }, [camera])

  useEffect(() => {
    if (cameraId) loadRecordings()
  }, [cameraId, loadRecordings])

  async function saveLiveClip(seconds: number) {
    if (!camera || !connector) return
    const url = liveClipUrl(connector, camera, seconds)
    if (!url) return
    setClipBusy(seconds)
    setClipNote(null)
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`connector responded ${res.status}`)
      const blob = await res.blob()
      triggerDownload(blob, `${camera.code}-live-${seconds}s.mp4`)
      setClipNote(`Saved ${seconds}s clip (${formatBytes(blob.size)})`)
    } catch (e) {
      setClipNote(`Clip capture failed: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setClipBusy(null)
    }
  }

  function grabFrame(format: 'png' | 'jpeg') {
    const video = document.querySelector<HTMLVideoElement>('[data-testid="hls-video"]')
    if (!video || !video.videoWidth) {
      setClipNote('No frame available yet: wait for the stream to start')
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.drawImage(video, 0, 0)
    canvas.toBlob(
      (blob) => {
        if (blob) triggerDownload(blob, `${camera?.code ?? 'frame'}-frame.${format}`)
        setClipNote(`Frame saved as ${format.toUpperCase()}`)
      },
      format === 'png' ? 'image/png' : 'image/jpeg',
      0.95,
    )
  }

  const streamUrl = camera ? hlsUrl(connector, camera) : null

  return (
    <Dialog open onOpenChange={(v) => { if (!v) { onClose(); openTheater(null) } }}>
      <DialogContent className="max-h-[94vh] overflow-y-auto border-slate-800 bg-[#0b1118] text-slate-200 sm:max-w-4xl scroll-thin">
        <DialogHeader className="sr-only">
          <DialogTitle>Camera theater</DialogTitle>
          <DialogDescription>Live view and exports for one camera</DialogDescription>
        </DialogHeader>
        {camera ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold tracking-tight text-slate-100">{camera.name}</h2>
                  {data?.user.canManageCameras && <RenameControl camera={camera} onSaved={(name) => onRenamed?.(camera.id, name)} />}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                  <span className="font-mono text-slate-400">{camera.code}</span>
                  {camera.channel != null && <span>Channel {camera.channel}</span>}
                  {camera.nvr && <span>{camera.nvr.name}</span>}
                  <span className={cn(camera.status === 'connected' ? 'text-emerald-400' : 'text-slate-500')}>{camera.status === 'connected' ? 'streaming' : camera.status.replace('_', ' ')}</span>
                  <span>seen {timeAgo(camera.lastSeenAt)}</span>
                </div>
              </div>
              <Button size="sm" variant="ghost" onClick={onClose} className="text-slate-400">
                <X className="h-4 w-4" /> Close
              </Button>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-800 bg-black" style={{ aspectRatio: '16 / 9' }}>
              {camera.status === 'connected' && streamUrl ? (
                <HlsPlayer src={streamUrl} active controls muted={false} objectFit="contain" className="[&_video]:h-full" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 text-slate-600">
                  <CameraIcon className="h-8 w-8" />
                  <span className="text-xs">This camera is not streaming right now</span>
                  {camera.integrationError && <span className="text-[11px] text-slate-700">{camera.integrationError}</span>}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Capture</span>
              {[10, 30, 60].map((s) => (
                <Button key={s} size="sm" variant="outline" disabled={camera.status !== 'connected' || clipBusy !== null} onClick={() => saveLiveClip(s)} className="border-slate-700 text-slate-300 hover:bg-slate-800">
                  {clipBusy === s ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1.5 h-3.5 w-3.5" />}
                  {s}s clip
                </Button>
              ))}
              <span className="mx-1 h-4 w-px bg-slate-800" />
              <Button size="sm" variant="outline" disabled={camera.status !== 'connected'} onClick={() => grabFrame('png')} className="border-slate-700 text-slate-300 hover:bg-slate-800">
                <ImageIcon className="mr-1.5 h-3.5 w-3.5" /> Frame PNG
              </Button>
              <Button size="sm" variant="outline" disabled={camera.status !== 'connected'} onClick={() => grabFrame('jpeg')} className="border-slate-700 text-slate-300 hover:bg-slate-800">
                <ImageIcon className="mr-1.5 h-3.5 w-3.5" /> Frame JPG
              </Button>
              <Button size="sm" variant="outline" onClick={() => openStudio({ kind: 'liveclip', cameraId: camera.id, cameraName: camera.name })} className="border-slate-700 text-slate-300 hover:bg-slate-800">
                <Scissors className="mr-1.5 h-3.5 w-3.5" /> Open in Studio
              </Button>
              {clipNote && <span className="text-[11px] text-slate-400">{clipNote}</span>}
            </div>

            <div className="rounded-xl border border-slate-800 bg-slate-900/40">
              <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                  <Film className="h-3.5 w-3.5" /> Recordings
                </div>
                <Button size="sm" variant="ghost" onClick={loadRecordings} className="h-7 px-2 text-[11px] text-slate-400">
                  Reload
                </Button>
              </div>
              <div className="max-h-56 overflow-y-auto scroll-thin">
                {recordings === null ? (
                  <div className="flex items-center gap-2 px-4 py-6 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading recordings from the connector
                  </div>
                ) : recordings.length === 0 ? (
                  <div className="px-4 py-6 text-xs text-slate-500">
                    No recordings yet{recDetail ? ` - ${recDetail}` : '. Segments appear here about a minute after the connector starts recording.'}
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-800/70">
                    {recordings.slice(0, 50).map((f) => (
                      <li key={f.url} className="flex items-center justify-between gap-3 px-4 py-2 text-xs">
                        <div className="min-w-0">
                          <div className="font-mono text-slate-300">{f.name}</div>
                          <div className="text-[10px] text-slate-500">
                            {formatBytes(f.size)} - {new Date(f.mtime).toLocaleString()}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-[11px] text-slate-300"
                            onClick={() => {
                              if (!camera) return
                              openStudio({ kind: 'recording', url: recordingUrl(data?.connector ?? null, camera, f) ?? undefined, fileName: f.name, cameraId: camera.id, cameraName: camera.name })
                            }}
                          >
                            <Scissors className="mr-1 h-3 w-3" /> Trim
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-[11px] text-slate-300"
                            onClick={() => {
                              const url = recordingUrl(data?.connector ?? null, camera, f)
                              if (!url) return
                              fetch(url)
                                .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`status ${r.status}`))))
                                .then((b) => triggerDownload(b, f.name))
                                .catch((e) => setClipNote(`Download failed: ${e instanceof Error ? e.message : String(e)}`))
                            }}
                          >
                            <Download className="mr-1 h-3 w-3" /> Download
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="py-12 text-center text-sm text-slate-500">This camera no longer exists.</div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function RenameControl({ camera, onSaved }: { camera: SessionCamera; onSaved: (name: string) => void }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(camera.name)
  const [busy, setBusy] = useState(false)

  async function save() {
    setBusy(true)
    try {
      await api.patch(`/api/cameras/${camera.id}`, { name: name.trim() })
      onSaved(name.trim())
      setEditing(false)
    } catch {
      setEditing(false)
    } finally {
      setBusy(false)
    }
  }

  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="rounded p-1 text-slate-500 hover:text-slate-300" title="Rename camera">
        <Pencil className="h-3.5 w-3.5" />
      </button>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5">
      <Input value={name} onChange={(e) => setName(e.target.value)} className="h-7 w-44 border-slate-700 bg-slate-900 text-xs" autoFocus />
      <Button size="sm" variant="ghost" className="h-7 px-2" onClick={save} disabled={busy || name.trim().length < 2}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
      </Button>
      <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setEditing(false)}>
        <X className="h-3.5 w-3.5" />
      </Button>
    </span>
  )
}

export function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
