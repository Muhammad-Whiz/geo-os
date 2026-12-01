import type { NextAuthOptions } from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { getServerSession } from 'next-auth'
import { db } from '@/lib/db'
import { verifyPassword } from '@/lib/crypto-vault'
import { isRole } from '@/lib/rbac'
import { rateLimit } from '@/lib/rate-limit'
import { writeAudit } from '@/lib/audit'
import type { Role } from '@/lib/rbac'

export const AUTH_RATE = { limit: 8, windowMs: 5 * 60 * 1000 }

export const authOptions: NextAuthOptions = {
  session: { strategy: 'jwt', maxAge: 12 * 60 * 60 },
  secret: process.env.NEXTAUTH_SECRET,
  providers: [
    Credentials({
      name: 'credentials',
      credentials: { email: {}, password: {} },
      async authorize(credentials, ctx) {
        const email = (credentials?.email ?? '').trim().toLowerCase()
        const password = credentials?.password ?? ''
        if (!email || !password) return null

        const limited = rateLimit(`login:${email}`, AUTH_RATE.limit, AUTH_RATE.windowMs)
        if (!limited.ok) return null

        const meta = (ctx as { req?: { headers?: Record<string, string | undefined> } })?.req?.headers
        const ip = meta?.['x-forwarded-for']?.split(',')[0]?.trim() ?? null
        const userAgent = meta?.['user-agent'] ?? null

        const user = await db.user.findUnique({ where: { email } })
        if (!user) {
          await db.loginEvent.create({ data: { email, result: 'failed_unknown_user', ip, userAgent } })
          await writeAudit({ actorEmail: email, action: 'login_failed', result: 'error', detail: { reason: 'unknown_user' }, ip, userAgent })
          return null
        }
        if (user.status === 'suspended') {
          await db.loginEvent.create({ data: { userId: user.id, email, result: 'failed_suspended', ip, userAgent } })
          await writeAudit({ userId: user.id, actorEmail: email, action: 'login_failed', result: 'denied', detail: { reason: 'suspended' }, ip, userAgent })
          return null
        }
        if (!verifyPassword(password, user.passwordHash)) {
          await db.loginEvent.create({ data: { userId: user.id, email, result: 'failed_invalid_password', ip, userAgent } })
          await writeAudit({ userId: user.id, actorEmail: email, action: 'login_failed', result: 'denied', detail: { reason: 'invalid_password' }, ip, userAgent })
          return null
        }

        await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } })
        await db.loginEvent.create({ data: { userId: user.id, email, result: 'success', ip, userAgent } })
        await writeAudit({ userId: user.id, actorEmail: email, action: 'login_success', ip, userAgent })

        return { id: user.id, name: user.name, email: user.email, role: user.role, status: user.status }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.uid = (user as { id: string }).id
        token.role = (user as { role: string }).role
        token.status = (user as { status: string }).status
      }
      // Re-check suspension on each token refresh so a suspended account
      // loses access without waiting for the JWT to expire.
      if (token.uid && typeof token.uid === 'string') {
        const fresh = await db.user.findUnique({ where: { id: token.uid }, select: { status: true, role: true } })
        if (!fresh) {
          token.status = 'deleted'
        } else {
          token.status = fresh.status
          token.role = fresh.role
        }
      }
      return token
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = (token.uid as string) ?? ''
        session.user.role = (isRole(token.role) ? token.role : 'auditor') as Role
        session.user.status = (token.status as string) ?? 'active'
      }
      return session
    },
  },
  pages: { signIn: '/', error: '/' },
}

export async function serverSession() {
  return getServerSession(authOptions)
}
