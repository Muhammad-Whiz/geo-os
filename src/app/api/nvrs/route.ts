import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requireUser, requirePerm, route, readJson, clientMeta } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { NvrCreateSchema } from '@/lib/validators'
import { serializeNvr } from '@/lib/serialize'

export const GET = route(async () => {
  const session = await requirePerm('nvr.view')
  const devices = await db.nvrDevice.findMany({
    include: { _count: { select: { cameras: true } } },
    orderBy: { name: 'asc' },
  })
  return jsonOk(devices.map((d) => serializeNvr(d, session.user.role)))
})

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('nvr.manage')
  const body = NvrCreateSchema.parse(await readJson(req))
  const device = await db.nvrDevice.create({ data: body })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'nvr_create', entityType: 'nvr', entityId: device.id,
    detail: { name: device.name, type: device.deviceType }, ip, userAgent,
  })
  return jsonOk(serializeNvr(device, session.user.role), 201)
})
