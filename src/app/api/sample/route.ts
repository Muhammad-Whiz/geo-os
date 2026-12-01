import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { installSampleCampus, purgeSampleCampus } from '@/lib/sample-campus'

const ActionSchema = z.object({ action: z.enum(['install', 'purge']) })

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('settings.manage')
  const body = ActionSchema.parse(await readJson(req))
  let result: { action: string; affected: number }
  if (body.action === 'install') {
    await installSampleCampus(session.user.id)
    result = { action: 'install', affected: await db.camera.count() }
  } else {
    const removed = await purgeSampleCampus()
    result = { action: 'purge', affected: removed }
  }
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: `sample_data_${body.action}`, entityType: 'system',
    detail: { affected: result.affected }, ip, userAgent,
  })
  return jsonOk(result)
})
