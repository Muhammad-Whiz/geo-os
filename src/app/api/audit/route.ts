import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route } from '@/lib/api'

export const GET = route(async (req: NextRequest) => {
  await requirePerm('audit.view')
  const sp = req.nextUrl.searchParams
  const action = sp.get('action') ?? undefined
  const userId = sp.get('userId') ?? undefined
  const result = sp.get('result') ?? undefined
  const take = Math.min(parseInt(sp.get('take') ?? '100', 10) || 100, 500)
  const cursor = sp.get('cursor') ?? undefined
  const where: Record<string, unknown> = {}
  if (action) where.action = { contains: action }
  if (userId) where.userId = userId
  if (result) where.result = result
  const logs = await db.auditLog.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take,
    ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
  })
  return jsonOk({
    logs,
    nextCursor: logs.length === take ? logs[logs.length - 1].id : null,
  })
})
