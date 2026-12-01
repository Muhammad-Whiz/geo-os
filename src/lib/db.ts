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
// connection strictly lazy, and so the production DDL guard (db-bootstrap)
// runs before the first query of each cold instance.
//
// CRITICAL (fixed after the Connector table never got created in prod):
// model access is `db.connector.findMany()`. `db.connector` is a delegate
// OBJECT, not a function, so wrapping only function properties silently
// skipped ensureSchema() for every model operation. Both layers are wrapped
// now: top-level functions ($queryRaw, $transaction, ...) and every method
// of every model delegate.
import { ensureSchema } from '@/lib/db-bootstrap'

type UnknownRecord = Record<string | symbol, unknown>

function wrapSchemaReady<T extends UnknownRecord>(target: T, thisArg: object): T {
  return new Proxy(target, {
    get(_t, method) {
      const fn = target[method]
      if (typeof fn === 'function') {
        return (...args: unknown[]) => ensureSchema().then(() => fn.apply(thisArg, args))
      }
      return fn
    },
  })
}

export const db = new Proxy({} as PrismaClient, {
  get(_t, prop) {
    const client = getDb() as unknown as UnknownRecord
    const value = client[prop]
    if (typeof value === 'function') {
      return (...args: unknown[]) => ensureSchema().then(() => (value as (...a: unknown[]) => unknown).apply(client, args))
    }
    if (value && typeof value === 'object') {
      return wrapSchemaReady(value as UnknownRecord, client)
    }
    return value
  },
})
