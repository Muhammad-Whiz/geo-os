import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { requirePerm, route } from '@/lib/api'

// Serves the enrolled reference crop of one watchlist person.

export const GET = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  await requirePerm('camera.view')
  const { id } = await ctx.params
  const person = await db.watchlistPerson.findUnique({ where: { id }, select: { refJpeg: true } })
  if (!person) return NextResponse.json({ error: 'person_not_found' }, { status: 404 })
  const binary = Buffer.from(person.refJpeg, 'base64')
  if (binary.length === 0) return NextResponse.json({ error: 'reference_data_unreadable' }, { status: 404 })
  return new NextResponse(new Uint8Array(binary), {
    status: 200,
    headers: {
      'Content-Type': 'image/jpeg',
      'Content-Length': String(binary.length),
      'Cache-Control': 'private, max-age=300',
    },
  })
})
