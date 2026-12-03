import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta } from '@/lib/api'
import { writeAudit } from '@/lib/audit'

// Watchlist person update (notes/active/name/role) and removal.

const ROLES = new Set(['watchlist', 'staff', 'vip', 'restricted'])

export const PATCH = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('nvr.manage')
  const { id } = await ctx.params
  const body = await readJson<{ name?: string; role?: string; notes?: string | null; active?: boolean }>(req)
  const data: { name?: string; role?: string; notes?: string | null; active?: boolean } = {}
  if (typeof body.name === 'string' && body.name.trim().length >= 2) data.name = body.name.trim().slice(0, 80)
  if (typeof body.role === 'string' && ROLES.has(body.role)) data.role = body.role
  if (body.notes !== undefined) data.notes = body.notes === null ? null : String(body.notes).slice(0, 400)
  if (typeof body.active === 'boolean') data.active = body.active
  if (Object.keys(data).length === 0) return jsonOk({ error: 'nothing to update' }, 400)

  const existing = await db.watchlistPerson.findUnique({ where: { id }, select: { id: true, name: true } })
  if (!existing) return jsonOk({ error: 'watchlist person not found' }, 404)
  await db.watchlistPerson.update({ where: { id }, data })
  await writeAudit({
    userId: session.user.id,
    actorEmail: session.user.email,
    action: 'watchlist_update',
    entityType: 'WatchlistPerson',
    entityId: id,
    result: 'ok',
    detail: { fields: Object.keys(data) },
    ...clientMeta(req),
  })
  return jsonOk({ updated: true, id })
})

export const DELETE = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('nvr.manage')
  const { id } = await ctx.params
  const existing = await db.watchlistPerson.findUnique({ where: { id }, select: { name: true } })
  if (!existing) return jsonOk({ error: 'watchlist person not found' }, 404)
  await db.watchlistPerson.delete({ where: { id } })
  await writeAudit({
    userId: session.user.id,
    actorEmail: session.user.email,
    action: 'watchlist_remove',
    entityType: 'WatchlistPerson',
    entityId: id,
    result: 'ok',
    detail: { name: existing.name },
    ...clientMeta(req),
  })
  return jsonOk({ deleted: true, id })
})
