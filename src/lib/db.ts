import { PrismaClient } from '@prisma/client'

// Lazy singleton. Importing this module must never throw, even when
// DATABASE_URL is missing (deploy before the owner provides the prod DB):
// the failure surfaces as an honest error at request time instead.
const globalForPrisma = globalThis as unknown as { prisma: PrismaClient | undefined }

function create(): PrismaClient {
  const url = process.env.DATABASE_URL
  if (!url) {
    throw new Error('DATABASE_URL is not configured. Set it in the environment (sandbox: file:./db/coc.db, production: a Postgres connection string).')
  }
  return new PrismaClient()
}

export function getDb(): PrismaClient {
  if (!globalForPrisma.prisma) globalForPrisma.prisma = create()
  return globalForPrisma.prisma
}

// Proxy so `db.camera.findMany()` style access works while keeping the
// connection strictly lazy, and so production DDL (db-bootstrap) runs before
// the first query of each cold instance.
import { ensureSchema } from '@/lib/db-bootstrap'

export const db = new Proxy({} as PrismaClient, {
  get(_t, prop) {
    const client = getDb() as unknown as Record<string | symbol, unknown>
    const value = client[prop]
    if (typeof value === 'function') {
      return (...args: unknown[]) => ensureSchema().then(() => value.apply(client, args))
    }
    return value
  },
})
