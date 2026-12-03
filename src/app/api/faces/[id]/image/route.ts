import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requirePerm, route } from '@/lib/api'

// Serves one stored face crop as JPEG. Signed-in users with camera.view only;
// no caching in shared proxies because crops are biometric-adjacent data.

export const GET = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  await requirePerm('camera.view')
  const { id } = await ctx.params
  const face = await db.faceEvent.findUnique({ where: { id }, select: { jpegData: true, occurredAt: true } })
  if (!face) return NextResponse.json({ error: 'face_not_found' }, { status: 404 })
  const binary = Buffer.from(face.jpegData, 'base64')
  if (binary.length === 0) return NextResponse.json({ error: 'face_data_unreadable' }, { status: 404 })
  return new NextResponse(new Uint8Array(binary), {
    status: 200,
    headers: {
      'Content-Type': 'image/jpeg',
      'Content-Length': String(binary.length),
      'Cache-Control': 'private, max-age=86400',
    },
  })
})
