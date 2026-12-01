import { NextRequest, NextResponse } from 'next/server'
import { ZodError } from 'zod'
import { serverSession } from '@/lib/auth'
import { hasPerm, type Perm, type Role } from '@/lib/rbac'
import type { Session } from 'next-auth'

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data as unknown as Record<string, unknown>, { status })
}

export function jsonError(status: number, error: string, detail?: string): NextResponse {
  return NextResponse.json({ error, detail }, { status })
}

export async function requireUser(): Promise<Session> {
  const session = await serverSession()
  if (!session?.user?.id) throw new AuthError('Sign in required')
  if (session.user.status === 'suspended') throw new AuthError('This account is suspended', 403)
  if (session.user.status === 'deleted') throw new AuthError('This account no longer exists', 403)
  return session
}

export async function requirePerm(perm: Perm): Promise<Session> {
  const session = await requireUser()
  if (!hasPerm(session.user.role, perm)) {
    throw new AuthError(`Your role (${session.user.role}) does not have the ${perm} permission`, 403)
  }
  return session
}

export class AuthError extends Error {
  status: number
  constructor(message: string, status = 401) {
    super(message)
    this.status = status
  }
}

// Wrap a route handler with uniform error surfacing. Real errors go out
// verbatim (never swallowed, never faked as success).
export function route(handler: (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<NextResponse>) {
  return async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
    try {
      return await handler(req, ctx)
    } catch (e) {
      if (e instanceof AuthError) return jsonError(e.status, e.message)
      if (e instanceof ZodError) {
        return jsonError(400, 'Validation failed', e.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '))
      }
      const message = e instanceof Error ? e.message : String(e)
      console.error('[api]', req.method, req.nextUrl.pathname, message)
      return jsonError(500, message)
    }
  }
}

export function clientMeta(req: NextRequest): { ip: string | null; userAgent: string | null } {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null
  const userAgent = req.headers.get('user-agent')
  return { ip, userAgent }
}

export function roleLabel(role: Role): string {
  return role
}

export async function readJson<T>(req: NextRequest): Promise<T> {
  try {
    return (await req.json()) as T
  } catch {
    throw new AuthError('Request body must be valid JSON', 400)
  }
}
