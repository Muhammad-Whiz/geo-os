import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { jsonOk, requirePerm, route, readJson } from '@/lib/api'
import { rateLimit } from '@/lib/rate-limit'

// Text-to-speech for the voice assistant: converts the assistant's answer into
// spoken audio (WAV) that the browser plays. Only AI-generated operational text
// is spoken; never CCTV evidence audio.

const SpeakSchema = z.object({ text: z.string().min(1).max(1200) })

const SPEAK_RATE = { limit: 30, windowMs: 5 * 60 * 1000 }

export const POST = route(async (req: NextRequest) => {
  await requirePerm('ai.use')
  const limited = rateLimit('ai-speak:global', SPEAK_RATE.limit, SPEAK_RATE.windowMs)
  if (!limited.ok) {
    return jsonOk({ error: 'rate_limited', detail: 'Speech limit reached; try again shortly.' }, 429)
  }
  const body = SpeakSchema.parse(await readJson(req))
  try {
    const mod = (await import('z-ai-web-dev-sdk')) as unknown as { default?: unknown }
    const factory = (mod.default ?? mod) as { create?: () => Promise<{ audio: { tts: { create: (args: { input: string; voice: string; speed: number; response_format: string; stream: boolean }) => Promise<{ arrayBuffer: () => Promise<ArrayBuffer> }> } } }> }
    if (typeof factory.create !== 'function') throw new Error('SDK entry point missing')
    const zai = await factory.create()
    const response = await zai.audio.tts.create({
      input: body.text,
      voice: 'tongtong',
      speed: 1.0,
      response_format: 'wav',
      stream: false,
    })
    const buf = Buffer.from(new Uint8Array(await response.arrayBuffer()))
    return new NextResponse(new Uint8Array(buf), {
      status: 200,
      headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' },
    })
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    return jsonOk({ error: 'tts_failed', detail: `Speech synthesis failed: ${message.slice(0, 200)}` }, 200)
  }
})
