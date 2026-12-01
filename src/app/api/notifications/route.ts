import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { jsonOk, requireUser, route, readJson } from '@/lib/api'

export const GET = route(async (req: NextRequest) => {
  const session = await requireUser()
  const unreadOnly = req.nextUrl.searchParams.get('unread') === '1'
  const notifications = await db.notification.findMany({
    where: { userId: session.user.id, ...(unreadOnly ? { readAt: null } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 50,
  })
  const unread = await db.notification.count({ where: { userId: session.user.id, readAt: null } })
  return jsonOk({ notifications, unread })
})

const MarkSchema = z.object({ ids: z.array(z.string()).min(1).max(100).optional(), all: z.boolean().default(false) })

export const POST = route(async (req: NextRequest) => {
  const session = await requireUser()
  const body = MarkSchema.parse(await readJson(req))
  if (body.all) {
    await db.notification.updateMany({ where: { userId: session.user.id, readAt: null }, data: { readAt: new Date() } })
  } else if (body.ids) {
    await db.notification.updateMany({ where: { userId: session.user.id, id: { in: body.ids }, readAt: null }, data: { readAt: new Date() } })
  }
  const unread = await db.notification.count({ where: { userId: session.user.id, readAt: null } })
  return jsonOk({ unread })
})
