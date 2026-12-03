import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta } from '@/lib/api'
import { writeAudit } from '@/lib/audit'

// Watchlist management: enrolled reference faces used by hardware face
// libraries (Hikvision face capture, later the ZKTeco machines). Reference
// crops are small JPEGs resized in the browser and are never sent to any
// external AI provider.

const ROLES = new Set(['watchlist', 'staff', 'vip', 'restricted'])
const MAX_REF_B64 = 400000 // ~300 KB binary; the browser resizes to 200px before upload

export const GET = route(async () => {
  await requirePerm('camera.view')
  const people = await db.watchlistPerson.findMany({
    orderBy: { createdAt: 'desc' },
    select: {
      id: true, name: true, role: true, notes: true, active: true,
      createdAt: true, updatedAt: true,
      enrolledBy: { select: { name: true } },
    },
  })
  // width/height live on the crop rows of FaceEvent, not here; derive nothing
  // and simply report what is stored (WatchlistPerson has no pixel columns).
  return jsonOk({
    people: people.map((p) => ({
      id: p.id,
      name: p.name,
      role: p.role,
      notes: p.notes,
      active: p.active,
      enrolledBy: p.enrolledBy?.name ?? null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
      imageUrl: `/api/faces/watchlist/${p.id}/image`,
    })),
  })
})

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('nvr.manage')
  const body = await readJson<{ name?: string; role?: string; notes?: string; jpeg?: string }>(req)
  const name = (body.name ?? '').trim()
  if (name.length < 2) return jsonOk({ error: 'name must be at least 2 characters' }, 400)
  const role = ROLES.has(String(body.role)) ? String(body.role) : 'watchlist'
  const jpeg = String(body.jpeg ?? '')
  if (jpeg.length < 200 || jpeg.length > MAX_REF_B64) {
    return jsonOk({ error: 'reference photo missing or too large (resize to 200px before upload)' }, 400)
  }
  if (!/^[A-Za-z0-9+/=\r\n]+$/.test(jpeg.slice(0, 64))) {
    return jsonOk({ error: 'jpeg must be base64' }, 400)
  }

  const person = await db.watchlistPerson.create({
    data: {
      name: name.slice(0, 80),
      role,
      notes: (body.notes ?? '').trim().slice(0, 400) || null,
      refJpeg: jpeg,
      enrolledById: session.user.id,
    },
    select: { id: true, name: true },
  })

  await writeAudit({
    userId: session.user.id,
    actorEmail: session.user.email,
    action: 'watchlist_enroll',
    entityType: 'WatchlistPerson',
    entityId: person.id,
    result: 'ok',
    detail: { name: person.name, role },
    ...clientMeta(req),
  })

  return jsonOk({ created: true, id: person.id, name: person.name })
})
