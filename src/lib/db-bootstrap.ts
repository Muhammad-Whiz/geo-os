import { getDb } from '@/lib/db'

// Runtime DDL guard for production Postgres: idempotent CREATE TABLE IF NOT
// EXISTS for every model in prisma/schema.prisma, so the very first request
// after a fresh deploy provisions the schema (the Supabase direct URL is
// IPv6-only and unreachable from build containers, so migrations cannot run
// at build time). The sandbox (SQLite) uses `bun run db:push` instead and
// skips this file entirely (provider check).

const globalForSchema = globalThis as unknown as { cocSchemaReady?: Promise<void> }

const TABLES: string[] = [
  `CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT PRIMARY KEY,
    "email" TEXT NOT NULL UNIQUE,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'security_officer',
    "status" TEXT NOT NULL DEFAULT 'active',
    "phone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastLoginAt" TIMESTAMP(3),
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false
  )`,
  `CREATE TABLE IF NOT EXISTS "LoginEvent" (
    "id" TEXT PRIMARY KEY,
    "userId" TEXT,
    "email" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "Campus" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL UNIQUE,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "Building" (
    "id" TEXT PRIMARY KEY,
    "campusId" TEXT NOT NULL REFERENCES "Campus"("id") ON DELETE CASCADE,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL UNIQUE,
    "description" TEXT,
    "footprint" TEXT NOT NULL,
    "heightM" DOUBLE PRECISION NOT NULL DEFAULT 12,
    "color" TEXT NOT NULL DEFAULT '#94a3b8',
    "baseRotation" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "Floor" (
    "id" TEXT PRIMARY KEY,
    "buildingId" TEXT NOT NULL REFERENCES "Building"("id") ON DELETE CASCADE,
    "level" INTEGER NOT NULL DEFAULT 0,
    "name" TEXT NOT NULL,
    "description" TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS "Camera" (
    "id" TEXT PRIMARY KEY,
    "code" TEXT NOT NULL UNIQUE,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "buildingId" TEXT REFERENCES "Building"("id") ON DELETE SET NULL,
    "floorId" TEXT REFERENCES "Floor"("id") ON DELETE SET NULL,
    "room" TEXT,
    "locationNote" TEXT,
    "category" TEXT NOT NULL DEFAULT 'other',
    "manufacturer" TEXT,
    "model" TEXT,
    "serialNumber" TEXT,
    "installedAt" TIMESTAMP(3),
    "technician" TEXT,
    "purpose" TEXT,
    "streamKind" TEXT NOT NULL DEFAULT 'unknown',
    "status" TEXT NOT NULL DEFAULT 'awaiting_integration',
    "integrationStatus" TEXT NOT NULL DEFAULT 'not_configured',
    "integrationError" TEXT,
    "lastSeenAt" TIMESTAMP(3),
    "nvrId" TEXT,
    "ip" TEXT,
    "port" INTEGER,
    "protocol" TEXT,
    "channel" INTEGER,
    "streamKey" TEXT,
    "streamPath" TEXT,
    "hasCredentials" BOOLEAN NOT NULL DEFAULT false,
    "mapX" DOUBLE PRECISION,
    "mapY" DOUBLE PRECISION,
    "heading" DOUBLE PRECISION,
    "fovDeg" DOUBLE PRECISION,
    "mountHeightM" DOUBLE PRECISION,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "CameraGroup" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL UNIQUE,
    "description" TEXT,
    "color" TEXT NOT NULL DEFAULT '#64748b',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "CameraGroupMember" (
    "id" TEXT PRIMARY KEY,
    "groupId" TEXT NOT NULL REFERENCES "CameraGroup"("id") ON DELETE CASCADE,
    "cameraId" TEXT NOT NULL REFERENCES "Camera"("id") ON DELETE CASCADE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "NvrDevice" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL,
    "deviceType" TEXT NOT NULL DEFAULT 'nvr',
    "manufacturer" TEXT,
    "model" TEXT,
    "serialNumber" TEXT,
    "location" TEXT,
    "ip" TEXT,
    "port" INTEGER,
    "protocol" TEXT,
    "status" TEXT NOT NULL DEFAULT 'awaiting_config',
    "storageSpec" TEXT,
    "channels" INTEGER,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "Credential" (
    "id" TEXT PRIMARY KEY,
    "cameraId" TEXT REFERENCES "Camera"("id") ON DELETE CASCADE,
    "nvrId" TEXT REFERENCES "NvrDevice"("id") ON DELETE CASCADE,
    "username" TEXT NOT NULL,
    "cipherText" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "Connector" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL UNIQUE,
    "tokenHash" TEXT NOT NULL UNIQUE,
    "hostname" TEXT,
    "version" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "tunnelUrl" TEXT,
    "lanUrl" TEXT,
    "mediaKey" TEXT,
    "lastSeenAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "IntegrationConfig" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL UNIQUE,
    "kind" TEXT NOT NULL,
    "baseUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'unconfigured',
    "lastCheckedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "Incident" (
    "id" TEXT PRIMARY KEY,
    "code" TEXT NOT NULL UNIQUE,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'other',
    "severity" TEXT NOT NULL DEFAULT 'medium',
    "status" TEXT NOT NULL DEFAULT 'open',
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "buildingId" TEXT REFERENCES "Building"("id") ON DELETE SET NULL,
    "floorId" TEXT REFERENCES "Floor"("id") ON DELETE SET NULL,
    "cameraId" TEXT REFERENCES "Camera"("id") ON DELETE SET NULL,
    "reporterId" TEXT NOT NULL REFERENCES "User"("id"),
    "assigneeId" TEXT REFERENCES "User"("id") ON DELETE SET NULL,
    "resolution" TEXT,
    "recordingRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "IncidentNote" (
    "id" TEXT PRIMARY KEY,
    "incidentId" TEXT NOT NULL REFERENCES "Incident"("id") ON DELETE CASCADE,
    "authorId" TEXT NOT NULL REFERENCES "User"("id"),
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "FootageRequest" (
    "id" TEXT PRIMARY KEY,
    "cameraId" TEXT NOT NULL REFERENCES "Camera"("id") ON DELETE CASCADE,
    "requesterId" TEXT NOT NULL REFERENCES "User"("id"),
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "incidentRef" TEXT,
    "status" TEXT NOT NULL DEFAULT 'submitted',
    "approverId" TEXT REFERENCES "User"("id") ON DELETE SET NULL,
    "approvalNotes" TEXT,
    "exportJobId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "ExportJob" (
    "id" TEXT PRIMARY KEY,
    "cameraId" TEXT NOT NULL REFERENCES "Camera"("id") ON DELETE CASCADE,
    "requestedById" TEXT NOT NULL REFERENCES "User"("id"),
    "approvedById" TEXT REFERENCES "User"("id") ON DELETE SET NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'awaiting_recording_source',
    "downloadToken" TEXT,
    "downloadExpiresAt" TIMESTAMP(3),
    "sizeBytes" INTEGER,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "MaintenanceRecord" (
    "id" TEXT PRIMARY KEY,
    "targetType" TEXT NOT NULL,
    "cameraId" TEXT REFERENCES "Camera"("id") ON DELETE CASCADE,
    "nvrId" TEXT REFERENCES "NvrDevice"("id") ON DELETE CASCADE,
    "type" TEXT NOT NULL DEFAULT 'preventive',
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "technician" TEXT,
    "scheduledAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "result" TEXT,
    "createdById" TEXT NOT NULL REFERENCES "User"("id"),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "AuditLog" (
    "id" TEXT PRIMARY KEY,
    "userId" TEXT,
    "actorEmail" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT,
    "entityId" TEXT,
    "result" TEXT NOT NULL DEFAULT 'ok',
    "detail" TEXT,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "Notification" (
    "id" TEXT PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "refType" TEXT,
    "refId" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "SystemSetting" (
    "id" TEXT PRIMARY KEY,
    "key" TEXT NOT NULL UNIQUE,
    "value" TEXT NOT NULL,
    "updatedBy" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
]

const COLUMN_ALTERS: string[] = [
  // Idempotent column additions for pre-existing installs (ADD COLUMN IF NOT
  // EXISTS is Postgres-only; the sqlite sandbox uses db push instead).
  `ALTER TABLE "Camera" ADD COLUMN IF NOT EXISTS "channel" INTEGER`,
  `ALTER TABLE "Camera" ADD COLUMN IF NOT EXISTS "streamKey" TEXT`,
  `ALTER TABLE "Connector" ADD COLUMN IF NOT EXISTS "mediaKey" TEXT`,
]

const INDEXES: string[] = [
  `CREATE INDEX IF NOT EXISTS "LoginEvent_createdAt_idx" ON "LoginEvent"("createdAt")`,
  `CREATE INDEX IF NOT EXISTS "LoginEvent_email_idx" ON "LoginEvent"("email")`,
  `CREATE INDEX IF NOT EXISTS "Building_campusId_idx" ON "Building"("campusId")`,
  `CREATE INDEX IF NOT EXISTS "Floor_buildingId_idx" ON "Floor"("buildingId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Floor_buildingId_level_key" ON "Floor"("buildingId", "level")`,
  `CREATE INDEX IF NOT EXISTS "Camera_status_idx" ON "Camera"("status")`,
  `CREATE INDEX IF NOT EXISTS "Camera_buildingId_idx" ON "Camera"("buildingId")`,
  `CREATE INDEX IF NOT EXISTS "Camera_floorId_idx" ON "Camera"("floorId")`,
  `CREATE INDEX IF NOT EXISTS "Camera_nvrId_idx" ON "Camera"("nvrId")`,
  `CREATE INDEX IF NOT EXISTS "CameraGroupMember_cameraId_idx" ON "CameraGroupMember"("cameraId")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "CameraGroupMember_groupId_cameraId_key" ON "CameraGroupMember"("groupId", "cameraId")`,
  `CREATE INDEX IF NOT EXISTS "NvrDevice_status_idx" ON "NvrDevice"("status")`,
  `CREATE INDEX IF NOT EXISTS "Incident_status_idx" ON "Incident"("status")`,
  `CREATE INDEX IF NOT EXISTS "Incident_category_idx" ON "Incident"("category")`,
  `CREATE INDEX IF NOT EXISTS "Incident_occurredAt_idx" ON "Incident"("occurredAt")`,
  `CREATE INDEX IF NOT EXISTS "IncidentNote_incidentId_idx" ON "IncidentNote"("incidentId")`,
  `CREATE INDEX IF NOT EXISTS "FootageRequest_status_idx" ON "FootageRequest"("status")`,
  `CREATE INDEX IF NOT EXISTS "FootageRequest_requesterId_idx" ON "FootageRequest"("requesterId")`,
  `CREATE INDEX IF NOT EXISTS "ExportJob_status_idx" ON "ExportJob"("status")`,
  `CREATE INDEX IF NOT EXISTS "ExportJob_cameraId_idx" ON "ExportJob"("cameraId")`,
  `CREATE INDEX IF NOT EXISTS "MaintenanceRecord_status_idx" ON "MaintenanceRecord"("status")`,
  `CREATE INDEX IF NOT EXISTS "MaintenanceRecord_targetType_idx" ON "MaintenanceRecord"("targetType")`,
  `CREATE INDEX IF NOT EXISTS "AuditLog_createdAt_idx" ON "AuditLog"("createdAt")`,
  `CREATE INDEX IF NOT EXISTS "AuditLog_action_idx" ON "AuditLog"("action")`,
  `CREATE INDEX IF NOT EXISTS "AuditLog_userId_idx" ON "AuditLog"("userId")`,
  `CREATE INDEX IF NOT EXISTS "Notification_userId_readAt_idx" ON "Notification"("userId", "readAt")`,
  `CREATE INDEX IF NOT EXISTS "Notification_createdAt_idx" ON "Notification"("createdAt")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "Camera_streamKey_key" ON "Camera"("streamKey")`,
]

async function runDdl(): Promise<void> {
  const url = process.env.DATABASE_URL ?? ''
  if (url.startsWith('file:')) return // sqlite sandbox: schema comes from db:push
  const db = getDb()
  for (const stmt of TABLES) await db.$queryRawUnsafe(stmt)
  for (const stmt of INDEXES) await db.$queryRawUnsafe(stmt)
  for (const stmt of COLUMN_ALTERS) {
    try { await db.$queryRawUnsafe(stmt) } catch { /* duplicate column on sqlite-flavored runs */ }
  }
}

export function ensureSchema(): Promise<void> {
  if (!globalForSchema.cocSchemaReady) {
    globalForSchema.cocSchemaReady = runDdl().catch((e) => {
      // allow a later request to retry; surface the real error now
      globalForSchema.cocSchemaReady = undefined
      throw e
    })
  }
  return globalForSchema.cocSchemaReady
}
