import { NextRequest } from 'next/server'
import { z } from 'zod'
import { jsonOk, requirePerm, route, readJson } from '@/lib/api'
import { rateLimit } from '@/lib/rate-limit'

// Speech-to-text for the voice assistant. Audio is recorded in the browser,
// sent once as base64, transcribed, and discarded. Nothing is stored. The
// built-in gateway performs the transcription; metadata only (this is voice
// commands, never CCTV audio evidence).

const VoiceSchema = z.object({
  audio: z.string().min(64).max(16_000_000), // ~12 MB of base64
  mime: z.string().max(80).optional(),
})

const VOICE_RATE = { limit: 20, windowMs: 5 * 60 * 1000 }

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('ai.use')
  const limited = rateLimit(`ai-voice:${session.user.id}`, VOICE_RATE.limit, VOICE_RATE.windowMs)
  if (!limited.ok) {
    return jsonOk({ error: 'rate_limited', detail: `Voice limit reached. Try again in ${limited.retryAfterSec}s.` }, 429)
  }
  const body = VoiceSchema.parse(await readJson(req))
  try {
    const mod = (await import('z-ai-web-dev-sdk')) as unknown as { default?: unknown }
    const factory = (mod.default ?? mod) as { create?: () => Promise<{ audio: { asr: { create: (args: { file_base64: string }) => Promise<{ text?: string }> } } }> }
    if (typeof factory.create !== 'function') throw new Error('SDK entry point missing')
    const zai = await factory.create()
    const result = await zai.audio.asr.create({ file_base64: body.audio })
    const text = (result.text ?? '').trim()
    if (!text) {
      return jsonOk({ error: 'no_speech', detail: 'The recognizer heard no clear speech. Try again closer to the microphone.' }, 200)
    }
    return jsonOk({ text })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    return jsonOk({ error: 'asr_failed', detail: `Speech recognition failed: ${message.slice(0, 200)}` }, 200)
  }
})
