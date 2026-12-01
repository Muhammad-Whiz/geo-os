import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta } from '@/lib/api'
import { writeAudit } from '@/lib/audit'

export const GET = route(async () => {
  await requirePerm('dashboard.view')
  const settings = await db.systemSetting.findMany({ orderBy: { key: 'asc' } })
  return jsonOk(settings.map((s) => ({ key: s.key, value: JSON.parse(s.value), updatedAt: s.updatedAt })))
})

const PutSchema = z.object({
  settings: z.array(z.object({ key: z.string().min(1).max(80), value: z.unknown() })).min(1).max(30),
})

export const PUT = route(async (req: NextRequest) => {
  const session = await requirePerm('settings.manage')
  const body = PutSchema.parse(await readJson(req))
  for (const s of body.settings) {
    await db.systemSetting.upsert({
      where: { key: s.key },
      update: { value: JSON.stringify(s.value), updatedBy: session.user.id },
      create: { key: s.key, value: JSON.stringify(s.value), updatedBy: session.user.id },
    })
  }
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'settings_update', entityType: 'system',
    detail: { keys: body.settings.map((s) => s.key) }, ip, userAgent,
  })
  const settings = await db.systemSetting.findMany({ orderBy: { key: 'asc' } })
  return jsonOk(settings.map((s) => ({ key: s.key, value: JSON.parse(s.value), updatedAt: s.updatedAt })))
})
