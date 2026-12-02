'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api-client'
import { useUI } from '@/lib/store'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Mic, MicOff, RefreshCw, Send, Sparkles, Volume2, VolumeX, Wrench, CircleAlert } from 'lucide-react'

// AI Intelligence: command assistant with voice. The AI only interprets; every
// operation runs server-side under the signed-in user's permissions. No footage
// or biometric data ever reaches an AI provider: tools return metadata only.

interface ChatMsg {
  role: 'user' | 'assistant'
  content: string
  provider?: string
  toolsUsed?: string[]
  actions?: { type: string; cameraId?: string; cameraName?: string; start?: string; end?: string }[]
}

interface ChatReply {
  content: string
  actions: { type: string; [key: string]: unknown }[]
  toolsUsed: string[]
  provider: string
  providerKind: string
  error?: string
  detail?: string
}

const QUICK_COMMANDS = [
  'Which cameras are offline?',
  'Check the health of all NVRs',
  'How much HDD storage remains on each NVR?',
  'Show all cameras',
  'Find motion events in the last 24 hours',
  'Does the main entrance have recordings from this morning?',
]

export function AiIntelligence() {
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      content:
        'Operational assistant ready. Ask about cameras, NVR health, storage, recordings availability or detection events. I run commands through the platform with your permissions; nothing bypasses access control.',
    },
  ])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [speakEnabled, setSpeakEnabled] = useState(false)
  const [listening, setListening] = useState(false)
  const [micError, setMicError] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const { openTheater, openRecordings } = useUI()

  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, busy])

  const runActions = useCallback(
    (actions: ChatMsg['actions']) => {
      if (!actions) return
      for (const a of actions) {
        if (a.type === 'open_camera' && a.cameraId) {
          openTheater(a.cameraId)
        } else if (a.type === 'open_recordings' && a.cameraId) {
          openRecordings({
            cameraId: a.cameraId,
            cameraName: a.cameraName,
            start: a.start,
            end: a.end,
          })
        }
      }
    },
    [openTheater, openRecordings],
  )

  const speak = useCallback(async (text: string) => {
    try {
      const res = await fetch('/api/ai/speak', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.slice(0, 1200) }),
      })
      const ct = res.headers.get('content-type') ?? ''
      if (!res.ok || !ct.includes('audio')) return
      const buf = await res.arrayBuffer()
      const blob = new Blob([buf], { type: 'audio/wav' })
      const url = URL.createObjectURL(blob)
      if (!audioRef.current) audioRef.current = new Audio()
      audioRef.current.src = url
      audioRef.current.play().catch(() => {})
    } catch {
      // speech is best-effort; the text answer is the source of truth
    }
  }, [])

  const send = useCallback(
    async (text: string) => {
      const content = text.trim()
      if (!content || busy) return
      setError(null)
      setInput('')
      const nextMessages: ChatMsg[] = [...messages, { role: 'user', content }]
      setMessages(nextMessages)
      setBusy(true)
      try {
        const payload = nextMessages
          .filter((m) => m.role !== 'assistant' || m.content.length < 4000)
          .slice(-12)
          .map((m) => ({ role: m.role, content: m.content }))
        const reply = await api.post<ChatReply>('/api/ai/chat', { messages: payload })
        const msg: ChatMsg = { role: 'assistant', content: reply.content, provider: reply.provider, toolsUsed: reply.toolsUsed, actions: reply.actions as ChatMsg['actions'] }
        setMessages((prev) => [...prev, msg])
        runActions(msg.actions)
        if (speakEnabled) speak(reply.content)
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e)
        setError(message)
        setMessages((prev) => [...prev, { role: 'assistant', content: `The AI gateway reported a problem: ${message}` }])
      } finally {
        setBusy(false)
      }
    },
    [messages, busy, speakEnabled, speak, runActions],
  )

  const toggleMic = useCallback(async () => {
    if (listening) {
      recorderRef.current?.stop()
      return
    }
    setMicError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      const chunks: BlobPart[] = []
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data)
      }
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        setListening(false)
        const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
        if (blob.size < 2048) {
          setMicError('The recording was too short; hold the button and speak.')
          return
        }
        const reader = new FileReader()
        reader.onloadend = async () => {
          const base64 = (reader.result as string).split(',')[1] ?? ''
          setBusy(true)
          try {
            const res = await api.post<{ text?: string; error?: string; detail?: string }>('/api/ai/voice', { audio: base64, mime: blob.type })
            if (res.text) {
              await send(res.text)
            } else {
              setMicError(res.detail ?? 'Speech recognition returned nothing.')
            }
          } catch (e) {
            setMicError(e instanceof Error ? e.message : String(e))
          } finally {
            setBusy(false)
          }
        }
        reader.readAsDataURL(blob)
      }
      recorderRef.current = recorder
      recorder.start()
      setListening(true)
    } catch (e) {
      setMicError(`Microphone unavailable: ${e instanceof Error ? e.message : String(e)}`)
    }
  }, [listening, send])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0a1018] px-4 py-3">
        <h1 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-slate-100">
          <Sparkles className="h-5 w-5 text-red-400" /> AI Intelligence
        </h1>
        <div className="flex items-center gap-2">
          <Button size="sm" variant={speakEnabled ? 'default' : 'ghost'} onClick={() => setSpeakEnabled((v) => !v)} className="text-xs">
            {speakEnabled ? <Volume2 className="mr-1.5 h-3.5 w-3.5" /> : <VolumeX className="mr-1.5 h-3.5 w-3.5" />}
            {speakEnabled ? 'Spoken replies on' : 'Spoken replies off'}
          </Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        {/* Conversation */}
        <div className="flex min-h-[560px] flex-col rounded-xl border border-slate-800 bg-[#0a1018]">
          <div ref={scrollRef} className="max-h-[62vh] flex-1 space-y-4 overflow-y-auto p-4">
            {messages.map((m, i) => (
              <div key={i} className={cn('flex', m.role === 'user' ? 'justify-end' : 'justify-start')}>
                <div className={cn('max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed', m.role === 'user' ? 'bg-red-950/50 text-red-100' : 'border border-slate-800 bg-slate-900/60 text-slate-200')}>
                  <p className="whitespace-pre-wrap">{m.content}</p>
                  {m.toolsUsed && m.toolsUsed.length > 0 && (
                    <p className="mt-1.5 flex items-center gap-1 text-[10px] text-slate-500">
                      <Wrench className="h-3 w-3" /> ran: {m.toolsUsed.join(', ')}
                      {m.provider ? ` via ${m.provider}` : ''}
                    </p>
                  )}
                  {m.actions && m.actions.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.actions.map((a, j) => (
                        <button
                          key={j}
                          type="button"
                          onClick={() => runActions([a])}
                          className="rounded-md border border-slate-700 bg-slate-900/70 px-2 py-0.5 text-[10px] text-slate-300 hover:border-slate-500 hover:text-slate-100"
                        >
                          {a.type === 'open_camera' ? `Open ${a.cameraName ?? 'camera'}` : a.type === 'open_recordings' ? `Recordings ${a.cameraName ?? ''}` : a.type}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && (
              <div className="flex justify-start">
                <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/60 px-3.5 py-2.5 text-xs text-slate-400">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" /> working...
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="mx-4 mb-2 rounded-lg border border-amber-900/40 bg-amber-950/20 p-2.5 text-[11px] text-amber-200">
              {error.includes('No AI provider') || error.includes('503')
                ? 'No AI provider is answering yet. An administrator can configure one under System Administration > AI Providers (the built-in gateway is used automatically when this deployment provides one).'
                : error}
            </div>
          )}

          <div className="border-t border-slate-800 p-3">
            <div className="flex items-center gap-2">
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    send(input)
                  }
                }}
                placeholder={listening ? 'Listening... release to send' : 'Type a command, e.g. show all cameras'}
                disabled={busy || listening}
                className="border-slate-800 bg-slate-900/60 text-sm"
                aria-label="AI command input"
              />
              <Button size="sm" variant={listening ? 'destructive' : 'outline'} onClick={toggleMic} disabled={busy} className="shrink-0 border-slate-700 text-slate-300" aria-label={listening ? 'Stop recording' : 'Start voice command'}>
                {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              </Button>
              <Button size="sm" onClick={() => send(input)} disabled={busy || !input.trim()} className="shrink-0">
                <Send className="h-4 w-4" />
                <span className="sr-only">Send</span>
              </Button>
            </div>
            {micError && <p className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-300"><CircleAlert className="h-3 w-3" /> {micError}</p>}
          </div>
        </div>

        {/* Quick commands + privacy note */}
        <div className="flex flex-col gap-4">
          <div className="rounded-xl border border-slate-800 bg-[#0a1018] p-4">
            <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Quick commands</h2>
            <div className="flex flex-col gap-1.5">
              {QUICK_COMMANDS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => send(c)}
                  disabled={busy}
                  className="rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2 text-left text-xs text-slate-300 transition-colors hover:border-slate-600 hover:text-slate-100 disabled:opacity-40"
                >
                  {c}
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800 bg-[#0a1018] p-4">
            <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Privacy rules</h2>
            <ul className="space-y-1.5 text-[11px] leading-relaxed text-slate-400">
              <li>- No video frames or biometric data are sent to any AI provider. Tools return metadata only.</li>
              <li>- Every command runs with your role and its permissions; the AI cannot bypass access control.</li>
              <li>- No unknown-person identification or cross-camera identity dossiers: not implemented by design.</li>
              <li>- API keys for external providers are sealed server-side and never exposed to the browser.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
