import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { UserCreateSchema, UserPatchSchema } from '@/lib/validators'
import { hashPassword } from '@/lib/crypto-vault'
import { rateLimit } from '@/lib/rate-limit'
import { permsFor } from '@/lib/rbac'

export const GET = route(async () => {
  const session = await requirePerm('user.view')
  const users = await db.user.findMany({
    select: { id: true, email: true, name: true, role: true, status: true, phone: true, createdAt: true, lastLoginAt: true, mustChangePassword: true },
    orderBy: { createdAt: 'asc' },
  })
  return jsonOk(users.map((u) => ({ ...u, perms: permsFor(u.role) })))
})

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('user.manage')
  const body = UserCreateSchema.parse(await readJson(req))
  const limited = rateLimit(`user-create:${session.user.id}`, 20, 60 * 60 * 1000)
  if (!limited.ok) throw new AuthError('User creation rate limit reached. Try again later.', 429)
  const email = body.email.toLowerCase()
  const existing = await db.user.findUnique({ where: { email } })
  if (existing) throw new AuthError(`A user with email ${email} already exists`, 409)
  if (body.role === 'super_admin' && session.user.role !== 'super_admin') {
    throw new AuthError('Only a Super Administrator can create another Super Administrator', 403)
  }
  const user = await db.user.create({
    data: {
      email,
      name: body.name,
      passwordHash: hashPassword(body.password),
      role: body.role,
      phone: body.phone ?? null,
      status: 'active',
      mustChangePassword: true,
    },
  })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'user_create', entityType: 'user', entityId: user.id,
    detail: { email: user.email, role: user.role }, ip, userAgent,
  })
  return jsonOk({ id: user.id, email: user.email, name: user.name, role: user.role, status: user.status }, 201)
})

export const PATCH = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requirePerm('user.manage')
  void ctx
  const body = UserPatchSchema.parse(await readJson(req))
  const targetId = req.nextUrl.searchParams.get('id')
  if (!targetId) throw new AuthError('Query parameter id is required', 400)
  const target = await db.user.findUnique({ where: { id: targetId } })
  if (!target) throw new AuthError('User not found', 404)
  if (target.id === session.user.id && (body.status === 'suspended' || (body.role && body.role !== 'super_admin'))) {
    throw new AuthError('You cannot suspend or demote your own account', 400)
  }
  if (target.role === 'super_admin' && session.user.role !== 'super_admin') {
    throw new AuthError('Only a Super Administrator can modify a Super Administrator', 403)
  }
  const data: Record<string, unknown> = {}
  if (body.name) data.name = body.name
  if (body.role) data.role = body.role
  if (body.status) data.status = body.status
  if (body.phone !== undefined) data.phone = body.phone
  if (body.password) {
    data.passwordHash = hashPassword(body.password)
    data.mustChangePassword = true
  }
  const user = await db.user.update({ where: { id: targetId }, data })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: body.password ? 'user_password_reset' : 'user_update',
    entityType: 'user', entityId: targetId,
    detail: { email: target.email, fields: Object.keys(body).filter((k) => k !== 'password') }, ip, userAgent,
  })
  return jsonOk({ id: user.id, email: user.email, role: user.role, status: user.status })
})
