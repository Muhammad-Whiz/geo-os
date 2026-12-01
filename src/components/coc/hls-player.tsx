'use client'

import Hls from 'hls.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'
import { AlertTriangle, VideoOff } from 'lucide-react'

// The video engine of the whole portal. One component, used by the live wall
// (grid), the theater (big view) and the studio preview. Player lifecycle is
// driven by the `active` prop so the wall can pause streams that scroll out
// of view: browsers throttle hidden tabs, not hidden elements, so we do it
// ourselves and keep many-camera walls fast.

export type PlayerState = 'idle' | 'loading' | 'playing' | 'error'

interface HlsPlayerProps {
  src?: string | null
  active: boolean
  controls?: boolean
  muted?: boolean
  className?: string
  onError?: (message: string) => void
  onState?: (state: PlayerState) => void
  posterDark?: boolean
  objectFit?: 'cover' | 'contain'
}

export function HlsPlayer({
  src,
  active,
  controls = false,
  muted = true,
  className,
  onError,
  onState,
  objectFit = 'cover',
}: HlsPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const hlsRef = useRef<Hls | null>(null)
  const [state, setState] = useState<PlayerState>('idle')
  const [errorDetail, setErrorDetail] = useState<string | null>(null)

  // Derived phase: while a source is requested but not yet playing, show the
  // connecting state; when the player is deactivated, show idle. Synchronous
  // setState calls in the effect body are avoided on purpose (react-hooks).
  const phase: PlayerState = !active || !src ? 'idle' : state === 'idle' ? 'loading' : state

  const setBoth = useCallback(
    (s: PlayerState, detail?: string) => {
      setState(s)
      setErrorDetail(detail ?? null)
      onState?.(s)
      if (s === 'error' && detail) onError?.(detail)
    },
    [onError, onState],
  )

  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    let cancelled = false
    let playingReported = false
    const onLoading = () => {
      if (!cancelled) setBoth('loading')
    }

    function cleanup(vid: HTMLVideoElement) {
      if (hlsRef.current) {
        try {
          hlsRef.current.destroy()
        } catch {
          /* already destroyed */
        }
        hlsRef.current = null
      }
      try {
        vid.pause()
        vid.removeAttribute('src')
        vid.load()
      } catch {
        /* detaching */
      }
    }

    if (!active || !src) {
      cleanup(video)
      return
    }

    const nativeHls = video.canPlayType('application/vnd.apple.mpegurl')
    if (Hls.isSupported()) {
      const hls = new Hls({
        enableWorker: true,
        lowLatencyMode: false,
        liveSyncDurationCount: 3,
        maxBufferLength: 6,
        maxMaxBufferLength: 20,
        backBufferLength: 5,
        manifestLoadingTimeOut: 12000,
        manifestLoadingMaxRetry: 3,
        fragLoadingTimeOut: 15000,
        fragLoadingMaxRetry: 4,
      })
      hlsRef.current = hls
      hls.attachMedia(video)
      hls.loadSource(src)
      hls.on(Hls.Events.MANIFEST_LOADING, () => {
        if (!cancelled) setBoth('loading')
      })
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled) return
        video.play().catch(() => {
          // Autoplay can be refused even when muted on some browsers; the
          // poster state stays and the user can tap the tile to retry.
        })
      })
      hls.on(Hls.Events.FRAG_BUFFERED, () => {
        if (!cancelled && !playingReported) {
          playingReported = true
          setBoth('playing')
        }
      })
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (cancelled) return
        if (!data.fatal) return
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          // 404 / timeout while the connector or camera bounces: retry once
          // after a short backoff instead of killing the tile.
          setTimeout(() => {
            if (!cancelled && hlsRef.current === hls) {
              try {
                hls.startLoad()
              } catch {
                setBoth('error', 'Stream unavailable')
              }
            }
          }, 2500)
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          try {
            hls.recoverMediaError()
          } catch {
            setBoth('error', 'Video decode error')
          }
        } else {
          setBoth('error', data.details || 'Stream error')
        }
      })
    } else if (nativeHls) {
      video.src = src
      video.play().catch(() => undefined)
      video.addEventListener('loadstart', onLoading, { once: true })
      video.addEventListener('playing', () => {
        if (!playingReported) {
          playingReported = true
          setBoth('playing')
        }
      }, { once: true })
      video.addEventListener('error', () => setBoth('error', 'Native playback failed'), { once: true })
    } else {
      queueMicrotask(() => setBoth('error', 'This browser cannot play HLS video'))
    }

    return () => {
      cancelled = true
      cleanup(video)
    }
  }, [active, src])

  return (
    <div className={cn('relative h-full w-full overflow-hidden bg-[#080d14]', className)}>
      <video
        ref={videoRef}
        muted={muted}
        controls={controls}
        playsInline
        autoPlay={active}
        preload="none"
        className={cn(
          'h-full w-full',
          objectFit === 'cover' ? 'object-cover' : 'object-contain',
          phase === 'playing' ? 'opacity-100' : 'opacity-0',
          'transition-opacity duration-500',
        )}
        data-testid="hls-video"
      />
      {phase === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="flex flex-col items-center gap-2">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-700 border-t-red-500" />
            <span className="text-[11px] font-medium tracking-wide text-slate-500">CONNECTING</span>
          </div>
        </div>
      )}
      {phase === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0a0f16]">
          <VideoOff className="h-7 w-7 text-slate-600" />
          <span className="text-[11px] font-medium tracking-wide text-slate-500">NO SIGNAL</span>
          {errorDetail && <span className="max-w-[90%] truncate text-[10px] text-slate-600">{errorDetail}</span>}
        </div>
      )}
      {phase === 'playing' && (
        <div className="pointer-events-none absolute left-2 top-2 flex items-center gap-1.5 rounded bg-black/55 px-1.5 py-0.5">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
          <span className="text-[10px] font-bold tracking-widest text-red-400">LIVE</span>
        </div>
      )}
    </div>
  )
}

// Convenience probe used by tiles that only need to know reachability.
export function isHlsSupported(): boolean {
  return Hls.isSupported() || typeof document !== 'undefined' && Boolean(document.createElement('video').canPlayType('application/vnd.apple.mpegurl'))
}

export function PlayerUnsupportedNote() {
  return (
    <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-500">
      <AlertTriangle className="h-4 w-4" /> HLS not supported here
    </div>
  )
}
