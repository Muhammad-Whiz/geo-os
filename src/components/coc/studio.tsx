'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api-client'
import { useUI, type StudioSource } from '@/lib/store'
import { formatBytes, liveClipUrl, recordingUrl, type RecordingFile, type SessionCamera, type WallData } from '@/lib/wall-types'
import { formatClock, safeFileName, triggerDownload } from '@/lib/download'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Download, Film, Image as ImageIcon, Loader2, Play, RefreshCw, Scissors, Upload } from 'lucide-react'

// EXPORT STUDIO: download video, trim it, pick frames, download them.
// Everything happens in the browser: recordings stream straight from the
// campus connector, trimming runs through ffmpeg.wasm loaded on demand, frame
// grabs use canvas. No upload to any server, ever.

const FFMPEG_VER = '0.12.10'
const CORE_VER = '0.12.6'

interface FFmpegLike {
  load: (opts: { coreURL: string; wasmURL: string }) => Promise<boolean>
  writeFile: (name: string, data: Uint8Array) => Promise<boolean>
  exec: (args: string[]) => Promise<number>
  readFile: (name: string) => Promise<Uint8Array | string>
  on: (event: string, cb: (data: { progress?: number; time?: number }) => void) => void
}

declare global {
  interface Window {
    FFmpegWASM?: { FFmpeg: new () => FFmpegLike }
    FFmpegUtil?: { fetchFile: (f: Blob | URL) => Promise<Uint8Array>; toBlobURL: (url: string, type: string) => Promise<string> }
  }
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = src
    s.onload = () => resolve()
    s.onerror = () => reject(new Error(`Failed to load ${src}`))
    document.head.appendChild(s)
  })
}

async function getFFmpeg(): Promise<FFmpegLike> {
  if (!window.FFmpegWASM) await loadScript(`https://unpkg.com/@ffmpeg/ffmpeg@${FFMPEG_VER}/dist/umd/ffmpeg.js`)
  if (!window.FFmpegUtil) await loadScript(`https://unpkg.com/@ffmpeg/util@0.12.1/dist/umd/index.js`)
  const FF = window.FFmpegWASM
  const U = window.FFmpegUtil
  if (!FF || !U) throw new Error('ffmpeg runtime unavailable (offline?)')
  const ffmpeg = new FF.FFmpeg()
  const coreURL = await U.toBlobURL(`https://unpkg.com/@ffmpeg/core@${CORE_VER}/dist/umd/ffmpeg-core.js`, 'text/javascript')
  const wasmURL = await U.toBlobURL(`https://unpkg.com/@ffmpeg/core@${CORE_VER}/dist/umd/ffmpeg-core.wasm`, 'application/wasm')
  await ffmpeg.load({ coreURL, wasmURL })
  return ffmpeg
}

export function Studio() {
  const { studioSource, openStudio } = useUI()
  const [data, setData] = useState<WallData | null>(null)
  const [cameraId, setCameraId] = useState<string | null>(studioSource?.cameraId ?? null)
  const [recordings, setRecordings] = useState<RecordingFile[] | null>(null)
  const [recDetail, setRecDetail] = useState<string | null>(null)
  const [source, setSource] = useState<StudioSource | null>(studioSource)
  const [clipBusy, setClipBusy] = useState(false)
  const [clipNote, setClipNote] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const d = await api.get<WallData>('/api/connector/session')
      setData(d)
      return d
    } catch {
      return null
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const cameras = (data?.cameras ?? []).filter((c) => c.streamKey)

  useEffect(() => {
    if (!cameraId) {
      setRecordings(null)
      return
    }
    setRecordings(null)
    api
      .get<{ files: RecordingFile[]; detail?: string }>(`/api/connector/recordings?cameraId=${cameraId}`)
      .then((r) => {
        setRecordings(r.files)
        setRecDetail(r.detail ?? null)
      })
      .catch((e) => {
        setRecordings([])
        setRecDetail(e instanceof Error ? e.message : String(e))
      })
  }, [cameraId])

  async function captureLiveClip(seconds: number) {
    const d = data ?? (await load())
    const cam = d?.cameras.find((c) => c.id === cameraId)
    const connector = d?.connector ?? null
    if (!cam || !connector) return
    const url = liveClipUrl(connector, cam, seconds)
    if (!url) return
    setClipBusy(true)
    setClipNote(null)
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`connector responded ${res.status}`)
      const blob = await res.blob()
      const objUrl = URL.createObjectURL(blob)
      setSource({ kind: 'upload', url: objUrl, fileName: `${cam.code}-live-${seconds}s.mp4`, cameraId: cam.id, cameraName: cam.name })
      setClipNote(`Captured ${seconds}s (${formatBytes(blob.size)}). Set the trim points below and export.`)
    } catch (e) {
      setClipNote(`Capture failed: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setClipBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-lg font-semibold tracking-tight text-slate-100">Export Studio</h1>
        <span className="text-[11px] text-slate-500">trim clips and save frames, all inside your browser</span>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/40 p-3">
        <Film className="h-4 w-4 shrink-0 text-slate-500" />
        <Select
          value={cameraId ?? undefined}
          onValueChange={(v) => {
            setCameraId(v)
            setSource(null)
          }}
        >
          <SelectTrigger className="h-8 w-56 border-slate-700 bg-slate-900 text-xs text-slate-200">
            <SelectValue placeholder={cameras.length ? 'Pick a camera' : 'No cameras registered yet'} />
          </SelectTrigger>
          <SelectContent className="border-slate-700 bg-[#0d1420] text-slate-200">
            {cameras.map((c) => (
              <SelectItem key={c.id} value={c.id} className="text-xs">
                {c.name} ({c.code})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button size="sm" variant="outline" className="border-slate-700 text-slate-300 hover:bg-slate-800" disabled={!cameraId || clipBusy || data?.connector == null} onClick={() => captureLiveClip(60)}>
          {clipBusy ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1.5 h-3.5 w-3.5" />}
          Capture 60s live clip
        </Button>

        <label className={cn('inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-slate-700 px-3 text-xs text-slate-300 hover:bg-slate-800', !cameraId && 'pointer-events-none opacity-50')}>
          <Upload className="mr-1.5 h-3.5 w-3.5" />
          Upload a video file
          <input
            type="file"
            accept="video/*,.mp4,.mkv,.mov,.avi,.webm"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (!f) return
              setSource({ kind: 'upload', url: URL.createObjectURL(f), fileName: f.name, cameraId: cameraId ?? undefined })
            }}
          />
        </label>
        {clipNote && <span className="text-[11px] text-slate-400">{clipNote}</span>}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <TrimEditor source={source} connector={data?.connector ?? null} cameras={data?.cameras ?? []} onClearSource={() => setSource(null)} />

        <div className="space-y-3">
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3">
            <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Recordings</div>
            {recordings === null ? (
              <div className="py-4 text-center text-xs text-slate-600">{cameraId ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : 'Pick a camera first'}</div>
            ) : recordings.length === 0 ? (
              <div className="py-4 text-center text-[11px] leading-relaxed text-slate-600">
                No recordings{recDetail ? ` - ${recDetail}` : ' yet. The connector writes one segment per minute once it runs.'}
              </div>
            ) : (
              <ul className="max-h-72 space-y-1 overflow-y-auto scroll-thin pr-1">
                {recordings.map((f) => {
                  const cam = cameras.find((c) => c.id === cameraId)
                  return (
                    <li key={f.url}>
                      <button
                        type="button"
                        onClick={() => {
                          if (!cam) return
                          openStudio({ kind: 'recording', url: recordingUrl(data?.connector ?? null, cam, f) ?? undefined, fileName: f.name, cameraId: cam.id, cameraName: cam.name })
                        }}
                        className="w-full rounded-md px-2 py-1.5 text-left text-[11px] text-slate-300 hover:bg-slate-800/70"
                      >
                        <span className="block font-mono">{f.name}</span>
                        <span className="text-[10px] text-slate-500">{formatBytes(f.size)}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3 text-[11px] leading-relaxed text-slate-500">
            <span className="font-semibold text-slate-400">How export works:</span> trimming cuts between keyframes without
            re-encoding, so it is instant but can start a second or two earlier than your in-point. Frames are captured
            exactly from the paused preview.
          </div>
        </div>
      </div>
    </div>
  )
}

function TrimEditor({
  source,
  connector,
  cameras,
  onClearSource,
}: {
  source: StudioSource | null
  connector: WallData['connector']
  cameras: SessionCamera[]
  onClearSource: () => void
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [duration, setDuration] = useState(0)
  const [inPoint, setInPoint] = useState(0)
  const [outPoint, setOutPoint] = useState(0)
  const [exporting, setExporting] = useState(false)
  const [progress, setProgress] = useState(0)
  const [note, setNote] = useState<string | null>(null)

  // keep outPoint ahead of inPoint whenever duration becomes known
  useEffect(() => {
    if (duration > 0 && outPoint === 0) setOutPoint(duration)
  }, [duration])

  useEffect(() => {
    setDuration(0)
    setInPoint(0)
    setOutPoint(0)
    setNote(null)
    setProgress(0)
  }, [source?.url])

  async function exportTrim() {
    const video = videoRef.current
    if (!source?.url || !video || duration <= 0) return
    const len = Math.max(0.2, outPoint - inPoint)
    setExporting(true)
    setProgress(0)
    setNote('Loading the ffmpeg engine (first time only)')
    try {
      const ffmpeg = await getFFmpeg()
      ffmpeg.on('progress', ({ progress: p }) => {
        if (typeof p === 'number') setProgress(Math.max(0, Math.min(100, Math.round(p * 100))))
      })
      setNote('Reading video into the editor')
      const resp = await fetch(source.url)
      const buf = new Uint8Array(await resp.arrayBuffer())
      const inName = safeFileName(source.fileName ?? 'input.mp4') || 'input.mp4'
      const base = inName.replace(/\.[^.]+$/, '')
      await ffmpeg.writeFile(inName, buf)
      setNote('Cutting the clip (stream copy, fast)')
      const outName = `${base}-trim.mp4`
      await ffmpeg.exec(['-ss', inPoint.toFixed(2), '-t', len.toFixed(2), '-i', inName, '-c', 'copy', '-movflags', 'faststart', outName])
      const data = await ffmpeg.readFile(outName)
      const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
      triggerDownload(new Blob([new Uint8Array(bytes)], { type: 'video/mp4' }), outName)
      setNote(`Trimmed clip saved (${formatBytes(bytes.byteLength)})`)
    } catch (e) {
      setNote(`Export failed: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setExporting(false)
    }
  }

  function grabFrame(format: 'png' | 'jpeg') {
    const video = videoRef.current
    if (!video || !video.videoWidth) {
      setNote('Play or seek first: nothing to capture yet')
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
        if (blob) triggerDownload(blob, `${safeFileName(source?.fileName ?? 'frame')}-frame-${Math.round(video.currentTime * 1000)}ms.${format}`)
        setNote(`Frame saved as ${format.toUpperCase()} at ${formatClock(video.currentTime)}`)
      },
      format === 'png' ? 'image/png' : 'image/jpeg',
      0.95,
    )
  }

  function setPoint(which: 'in' | 'out') {
    const video = videoRef.current
    if (!video) return
    const t = video.currentTime
    if (which === 'in') {
      setInPoint(Math.min(t, outPoint - 0.2 >= 0 ? outPoint - 0.2 : t))
    } else {
      setOutPoint(Math.max(t, inPoint + 0.2))
    }
  }

  if (!source || !source.url) {
    return (
      <div className="flex min-h-[340px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-800 bg-slate-900/30 p-8 text-center">
        <Scissors className="h-7 w-7 text-slate-600" />
        <p className="text-sm text-slate-400">Pick a source above</p>
        <p className="max-w-md text-xs leading-relaxed text-slate-500">
          Choose a recording from a camera, capture a fresh live clip, or upload any video file. Then set the in and out
          points and export the trimmed clip, or grab exact frames.
        </p>
      </div>
    )
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-900/40">
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
        <span className="truncate font-mono text-[11px] text-slate-400">{source.fileName ?? 'video'}</span>
        <Button size="sm" variant="ghost" className="h-6 px-2 text-[11px] text-slate-500" onClick={onClearSource}>
          Change source
        </Button>
      </div>

      <div className="bg-black">
        <video
          ref={videoRef}
          src={source.url}
          controls
          playsInline
          className="max-h-[52vh] w-full"
          onLoadedMetadata={(e) => {
            const v = e.currentTarget
            setDuration(v.duration)
            setInPoint(0)
            setOutPoint(v.duration)
          }}
        />
      </div>

      <div className="space-y-3 p-3">
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono">in {formatClock(inPoint)}</span>
          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono">out {formatClock(outPoint)}</span>
          <span className="text-slate-500">length {formatClock(Math.max(0, outPoint - inPoint))}</span>
          <span className="ml-auto text-slate-600">{formatClock(duration)} total</span>
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-2 text-[11px] text-slate-500">
            <span className="w-7">IN</span>
            <input type="range" min={0} max={Math.max(duration, 0.1)} step={0.1} value={inPoint} onChange={(e) => setInPoint(Math.min(Number(e.target.value), outPoint - 0.2))} className="h-1.5 w-full accent-emerald-500" aria-label="Trim in point" />
          </label>
          <label className="flex items-center gap-2 text-[11px] text-slate-500">
            <span className="w-7">OUT</span>
            <input type="range" min={0} max={Math.max(duration, 0.1)} step={0.1} value={outPoint} onChange={(e) => setOutPoint(Math.max(Number(e.target.value), inPoint + 0.2))} className="h-1.5 w-full accent-red-500" aria-label="Trim out point" />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={exportTrim} disabled={exporting || duration <= 0 || outPoint - inPoint < 0.2}>
            {exporting ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Scissors className="mr-1.5 h-3.5 w-3.5" />}
            Export trimmed clip
          </Button>
          <Button size="sm" variant="outline" className="border-slate-700 text-slate-300 hover:bg-slate-800" onClick={() => setPoint('in')} disabled={!duration}>
            <Play className="mr-1.5 h-3 w-3" /> Set IN at playhead
          </Button>
          <Button size="sm" variant="outline" className="border-slate-700 text-slate-300 hover:bg-slate-800" onClick={() => setPoint('out')} disabled={!duration}>
            <Play className="mr-1.5 h-3 w-3" /> Set OUT at playhead
          </Button>
          <span className="mx-1 h-4 w-px bg-slate-800" />
          <Button size="sm" variant="outline" className="border-slate-700 text-slate-300 hover:bg-slate-800" onClick={() => grabFrame('png')} disabled={!duration}>
            <ImageIcon className="mr-1.5 h-3.5 w-3.5" /> Frame PNG
          </Button>
          <Button size="sm" variant="outline" className="border-slate-700 text-slate-300 hover:bg-slate-800" onClick={() => grabFrame('jpeg')} disabled={!duration}>
            <ImageIcon className="mr-1.5 h-3.5 w-3.5" /> Frame JPG
          </Button>
        </div>

        {exporting && progress > 0 && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div className="h-full bg-red-500 transition-all" style={{ width: `${progress}%` }} />
          </div>
        )}
        {note && <div className="text-[11px] text-slate-400">{note}</div>}
      </div>
    </div>
  )
}
