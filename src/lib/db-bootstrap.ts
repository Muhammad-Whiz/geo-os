import { getDb } from '@/lib/db'
import type { PrismaClient } from '@prisma/client'

type TransactionClient = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0]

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
  `CREATE TABLE IF NOT EXISTS "DetectionEvent" (
    "id" TEXT PRIMARY KEY,
    "cameraId" TEXT REFERENCES "Camera"("id") ON DELETE SET NULL,
    "streamKey" TEXT,
    "kind" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 1,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "AiProvider" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL UNIQUE,
    "kind" TEXT NOT NULL,
    "baseUrl" TEXT,
    "model" TEXT NOT NULL,
    "apiKeyCipherText" TEXT,
    "apiKeyIv" TEXT,
    "apiKeyTag" TEXT,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "lastStatus" TEXT,
    "lastError" TEXT,
    "lastCheckedAt" TIMESTAMP(3),
    "callsOk" INTEGER NOT NULL DEFAULT 0,
    "callsFailed" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "FaceEvent" (
    "id" TEXT PRIMARY KEY,
    "cameraId" TEXT REFERENCES "Camera"("id") ON DELETE SET NULL,
    "streamKey" TEXT,
    "source" TEXT NOT NULL,
    "boxX" DOUBLE PRECISION,
    "boxY" DOUBLE PRECISION,
    "boxW" DOUBLE PRECISION,
    "boxH" DOUBLE PRECISION,
    "score" DOUBLE PRECISION,
    "jpegData" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "watchlistHit" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "WatchlistPerson" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'watchlist',
    "notes" TEXT,
    "refJpeg" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "enrolledById" TEXT REFERENCES "User"("id") ON DELETE SET NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "BiometricEvent" (
    "id" TEXT PRIMARY KEY,
    "deviceId" TEXT REFERENCES "NvrDevice"("id") ON DELETE SET NULL,
    "serial" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "personPin" TEXT,
    "detail" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
]

const COLUMN_ALTERS: string[] = [
  // Idempotent column additions for pre-existing installs (ADD COLUMN IF NOT
  // EXISTS is Postgres-only; the sqlite sandbox uses db push instead).
  `ALTER TABLE "Camera" ADD COLUMN IF NOT EXISTS "channel" INTEGER`,
  `ALTER TABLE "Camera" ADD COLUMN IF NOT EXISTS "streamKey" TEXT`,
  `ALTER TABLE "Connector" ADD COLUMN IF NOT EXISTS "mediaKey" TEXT`,
  `ALTER TABLE "Connector" ADD COLUMN IF NOT EXISTS "diagnostics" TEXT`,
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
  `CREATE INDEX IF NOT EXISTS "DetectionEvent_occurredAt_idx" ON "DetectionEvent"("occurredAt")`,
  `CREATE INDEX IF NOT EXISTS "DetectionEvent_cameraId_occurredAt_idx" ON "DetectionEvent"("cameraId", "occurredAt")`,
  `CREATE INDEX IF NOT EXISTS "DetectionEvent_kind_occurredAt_idx" ON "DetectionEvent"("kind", "occurredAt")`,
  `CREATE INDEX IF NOT EXISTS "FaceEvent_occurredAt_idx" ON "FaceEvent"("occurredAt")`,
  `CREATE INDEX IF NOT EXISTS "FaceEvent_cameraId_occurredAt_idx" ON "FaceEvent"("cameraId", "occurredAt")`,
  `CREATE INDEX IF NOT EXISTS "FaceEvent_source_occurredAt_idx" ON "FaceEvent"("source", "occurredAt")`,
  `CREATE INDEX IF NOT EXISTS "WatchlistPerson_active_idx" ON "WatchlistPerson"("active")`,
  `CREATE INDEX IF NOT EXISTS "BiometricEvent_occurredAt_idx" ON "BiometricEvent"("occurredAt")`,
  `CREATE INDEX IF NOT EXISTS "BiometricEvent_serial_occurredAt_idx" ON "BiometricEvent"("serial", "occurredAt")`,
  // GEO OS tables (professional geospatial operating system)
  `CREATE TABLE IF NOT EXISTS "geo_os_projects" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "centerLat" DOUBLE PRECISION NOT NULL DEFAULT 30.3753,
    "centerLon" DOUBLE PRECISION NOT NULL DEFAULT 69.3451,
    "zoom" DOUBLE PRECISION NOT NULL DEFAULT 6,
    "basemap" TEXT NOT NULL DEFAULT 'osm',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "geo_os_datasets" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "featureCount" INTEGER NOT NULL,
    "pointCount" INTEGER NOT NULL DEFAULT 0,
    "lineCount" INTEGER NOT NULL DEFAULT 0,
    "polygonCount" INTEGER NOT NULL DEFAULT 0,
    "sizeBytes" INTEGER NOT NULL,
    "bboxMinLon" DOUBLE PRECISION,
    "bboxMinLat" DOUBLE PRECISION,
    "bboxMaxLon" DOUBLE PRECISION,
    "bboxMaxLat" DOUBLE PRECISION,
    "metaJson" TEXT,
    "dataJson" TEXT NOT NULL,
    "previewDataUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "geo_os_layers" (
    "id" TEXT PRIMARY KEY,
    "projectId" TEXT NOT NULL REFERENCES "geo_os_projects"("id") ON DELETE CASCADE,
    "datasetId" TEXT REFERENCES "geo_os_datasets"("id") ON DELETE SET NULL,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'dataset',
    "styleColor" TEXT NOT NULL DEFAULT '#10b981',
    "visible" BOOLEAN NOT NULL DEFAULT true,
    "sketchJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE INDEX IF NOT EXISTS "geo_os_layers_projectId_idx" ON "geo_os_layers"("projectId")`,
  `CREATE INDEX IF NOT EXISTS "geo_os_layers_datasetId_idx" ON "geo_os_layers"("datasetId")`,
  `ALTER TABLE "geo_os_datasets" ADD COLUMN IF NOT EXISTS "previewDataUrl" TEXT`,
  `CREATE INDEX IF NOT EXISTS "geo_os_datasets_createdAt_idx" ON "geo_os_datasets"("createdAt")`,
  // GEO OS wave 6 tables (governance, enterprise, field ops)
  `CREATE TABLE IF NOT EXISTS "geo_os_metadata" (
    "id" TEXT PRIMARY KEY,
    "datasetId" TEXT NOT NULL,
    "standard" TEXT NOT NULL DEFAULT 'iso19115-core',
    "contentJson" TEXT NOT NULL,
    "valid" BOOLEAN NOT NULL DEFAULT false,
    "issueCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "geo_os_audit_events" (
    "id" TEXT PRIMARY KEY,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "detailJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "geo_os_role_grants" (
    "id" TEXT PRIMARY KEY,
    "role" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "actionsJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "geo_os_usage_counters" (
    "id" TEXT PRIMARY KEY,
    "route" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "geo_os_field_forms" (
    "id" TEXT PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "fieldsJson" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS "geo_os_field_submissions" (
    "id" TEXT PRIMARY KEY,
    "formId" TEXT NOT NULL REFERENCES "geo_os_field_forms"("id") ON DELETE CASCADE,
    "dataJson" TEXT NOT NULL,
    "geometryJson" TEXT,
    "collectedBy" TEXT,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "geo_os_metadata_datasetId_standard_key" ON "geo_os_metadata"("datasetId", "standard")`,
  `CREATE INDEX IF NOT EXISTS "geo_os_audit_events_createdAt_idx" ON "geo_os_audit_events"("createdAt")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "geo_os_role_grants_role_resource_key" ON "geo_os_role_grants"("role", "resource")`,
  `CREATE UNIQUE INDEX IF NOT EXISTS "geo_os_usage_counters_route_day_key" ON "geo_os_usage_counters"("route", "day")`,
  `CREATE INDEX IF NOT EXISTS "geo_os_field_submissions_formId_idx" ON "geo_os_field_submissions"("formId")`,
]

// Application-specific advisory lock key (arbitrary constant, stable across
// deploys). Serializes schema provisioning between concurrent serverless
// instances so their CREATE TABLE/INDEX statements cannot dead-lock against
// each other on the Postgres catalog.
const SCHEMA_LOCK_KEY = 726101

type SchemaProbe = { tables_ok: boolean; cam_cols_ok: boolean; conn_cols_ok: boolean; conn_diag_ok: boolean; geo_preview_ok: boolean }

async function schemaComplete(client: PrismaClient | TransactionClient): Promise<boolean> {
  // Single catalog round trip, no locks taken: present means present.
  const rows = await client.$queryRawUnsafe<SchemaProbe[]>(`SELECT
    (to_regclass('public."User"') IS NOT NULL
     AND to_regclass('public."LoginEvent"') IS NOT NULL
     AND to_regclass('public."Campus"') IS NOT NULL
     AND to_regclass('public."Building"') IS NOT NULL
     AND to_regclass('public."Floor"') IS NOT NULL
     AND to_regclass('public."Camera"') IS NOT NULL
     AND to_regclass('public."CameraGroup"') IS NOT NULL
     AND to_regclass('public."CameraGroupMember"') IS NOT NULL
     AND to_regclass('public."NvrDevice"') IS NOT NULL
     AND to_regclass('public."Credential"') IS NOT NULL
     AND to_regclass('public."Connector"') IS NOT NULL
     AND to_regclass('public."IntegrationConfig"') IS NOT NULL
     AND to_regclass('public."Incident"') IS NOT NULL
     AND to_regclass('public."IncidentNote"') IS NOT NULL
     AND to_regclass('public."FootageRequest"') IS NOT NULL
     AND to_regclass('public."ExportJob"') IS NOT NULL
     AND to_regclass('public."MaintenanceRecord"') IS NOT NULL
     AND to_regclass('public."AuditLog"') IS NOT NULL
     AND to_regclass('public."Notification"') IS NOT NULL
     AND to_regclass('public."SystemSetting"') IS NOT NULL
     AND to_regclass('public."DetectionEvent"') IS NOT NULL
     AND to_regclass('public."AiProvider"') IS NOT NULL
     AND to_regclass('public."FaceEvent"') IS NOT NULL
     AND to_regclass('public."WatchlistPerson"') IS NOT NULL
     AND to_regclass('public."BiometricEvent"') IS NOT NULL
     AND to_regclass('public."geo_os_projects"') IS NOT NULL
     AND to_regclass('public."geo_os_datasets"') IS NOT NULL
     AND to_regclass('public."geo_os_layers"') IS NOT NULL
     AND to_regclass('public."geo_os_metadata"') IS NOT NULL
     AND to_regclass('public."geo_os_audit_events"') IS NOT NULL
     AND to_regclass('public."geo_os_role_grants"') IS NOT NULL
     AND to_regclass('public."geo_os_usage_counters"') IS NOT NULL
     AND to_regclass('public."geo_os_field_forms"') IS NOT NULL
     AND to_regclass('public."geo_os_field_submissions"') IS NOT NULL
    ) AS tables_ok,
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'Camera' AND column_name = 'streamKey') AS cam_cols_ok,
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'Connector' AND column_name = 'mediaKey') AS conn_cols_ok,
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'Connector' AND column_name = 'diagnostics') AS conn_diag_ok,
    EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'geo_os_datasets' AND column_name = 'previewDataUrl') AS geo_preview_ok`)
  const probe = rows[0]
  if (!probe) return false
  return Boolean(probe.tables_ok && probe.cam_cols_ok && probe.conn_cols_ok && probe.conn_diag_ok && probe.geo_preview_ok)
}

async function runDdl(): Promise<void> {
  const url = process.env.DATABASE_URL ?? ''
  if (url.startsWith('file:')) return // sqlite sandbox: schema comes from db:push
  const db = getDb()
  // Fast path: steady-state cold starts pay one catalog query, zero DDL.
  if (await schemaComplete(db)) return
  // Slow path (fresh or upgraded schema): take a transaction-scoped advisory
  // lock so only ONE instance provisions at a time; every statement below is
  // IF NOT EXISTS idempotent, so late runners are cheap no-ops. lock_timeout
  // plus the transaction timeout bound the wait: no request can wedge forever
  // on catalog locks (this exact hang took down the first 2026-12-02 deploy).
  await db.$transaction(
    async (tx) => {
      // pg_advisory_xact_lock() itself returns void, which Prisma's raw query
      // deserializer cannot handle ("column of type 'void'"), so the call is
      // wrapped in a CTE and reduced to a countable bigint here.
      await tx.$queryRawUnsafe(`WITH lock_gate AS (SELECT pg_advisory_xact_lock(${SCHEMA_LOCK_KEY})) SELECT count(*) AS locked FROM lock_gate`)
      await tx.$queryRawUnsafe(`SET LOCAL lock_timeout = '20s'`)
      if (!(await schemaComplete(tx))) {
        // Order matters: column additions must land BEFORE indexes that
        // reference those columns (Camera_streamKey_key needs
        // Camera."streamKey"), otherwise the guard fails with 42703.
        for (const stmt of TABLES) await tx.$queryRawUnsafe(stmt)
        for (const stmt of COLUMN_ALTERS) await tx.$queryRawUnsafe(stmt)
        for (const stmt of INDEXES) await tx.$queryRawUnsafe(stmt)
      }
    },
    { timeout: 45000, maxWait: 15000 },
  )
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
