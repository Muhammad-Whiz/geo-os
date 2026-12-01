import 'next-auth'
import type { DefaultSession } from 'next-auth'
import type { Role } from '@/lib/rbac'

declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      role: Role
      status: string
    } & DefaultSession['user']
  }
  interface User {
    role?: string
    status?: string
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    uid?: string
    role?: string
    status?: string
  }
}
