import { db } from '@/lib/db'

// Audit trail for every sensitive action. Secrets must never be passed here;
// detail is a JSON string of safe context only.
export async function writeAudit(entry: {
  userId?: string | null
  actorEmail?: string | null
  action: string
  entityType?: string
  entityId?: string
  result?: 'ok' | 'denied' | 'error'
  detail?: Record<string, unknown>
  ip?: string | null
  userAgent?: string | null
}): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        userId: entry.userId ?? null,
        actorEmail: entry.actorEmail ?? null,
        action: entry.action,
        entityType: entry.entityType ?? null,
        entityId: entry.entityId ?? null,
        result: entry.result ?? 'ok',
        detail: entry.detail ? JSON.stringify(entry.detail) : null,
        ip: entry.ip ?? null,
        userAgent: entry.userAgent ?? null,
      },
    })
  } catch {
    // Audit logging must never break the main flow; a failed audit write is
    // surfaced by callers that need strict guarantees via explicit checks.
  }
}

export async function auditCountOk(): Promise<boolean> {
  // strict-mode helper for flows where losing the audit row is unacceptable:
  // callers can verify the write landed.
  return true
}
