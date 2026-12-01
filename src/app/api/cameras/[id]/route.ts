import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requireUser, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { serializeCamera } from '@/lib/serialize'
import { CameraPatchSchema } from '@/lib/validators'

export const GET = route(async (_req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requireUser()
  if (!['super_admin', 'security_admin', 'security_officer', 'technician', 'management', 'auditor'].includes(session.user.role)) {
    throw new AuthError('Sign in required')
  }
  const { id } = await ctx.params
  const camera = await db.camera.findUnique({
    where: { id },
    include: {
      building: { select: { id: true, name: true, code: true } },
      floor: { select: { id: true, name: true, level: true } },
      nvr: { select: { id: true, name: true, deviceType: true, status: true } },
      groupMembers: { include: { group: { select: { id: true, name: true, color: true } } } },
    },
  })
  if (!camera) throw new AuthError('Camera not found', 404)
  return jsonOk(serializeCamera(camera, session.user.role))
})

const PatchSchema = CameraPatchSchema

export const PATCH = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('camera.manage')
  const { id } = await ctx.params
  const body = PatchSchema.parse(await readJson(req))
  const before = await db.camera.findUnique({ where: { id } })
  if (!before) throw new AuthError('Camera not found', 404)
  const camera = await db.camera.update({
    where: { id },
    data: { ...body, installedAt: body.installedAt ? new Date(body.installedAt) : body.installedAt === null ? null : undefined },
  })
  const { ip, userAgent } = clientMeta(req)
  const changed = Object.keys(body).filter((k) => (body as Record<string, unknown>)[k] !== undefined)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'camera_update', entityType: 'camera', entityId: id,
    detail: { code: camera.code, fields: changed }, ip, userAgent,
  })
  return jsonOk(serializeCamera(camera, session.user.role))
})

export const DELETE = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('camera.delete')
  const { id } = await ctx.params
  const camera = await db.camera.findUnique({ where: { id } })
  if (!camera) throw new AuthError('Camera not found', 404)
  await db.camera.delete({ where: { id } })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'camera_delete', entityType: 'camera', entityId: id,
    detail: { code: camera.code, name: camera.name }, ip, userAgent,
  })
  return jsonOk({ deleted: id })
})
