import { z } from 'zod'

// Shared zod schemas for every write path. API routes import from here so
// client forms and server validation never drift.

export const CameraCreateSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(120),
  description: z.string().max(600).optional().nullable(),
  buildingId: z.string().optional().nullable(),
  floorId: z.string().optional().nullable(),
  room: z.string().max(80).optional().nullable(),
  locationNote: z.string().max(160).optional().nullable(),
  category: z.string().default('other'),
  manufacturer: z.string().max(80).optional().nullable(),
  model: z.string().max(80).optional().nullable(),
  serialNumber: z.string().max(80).optional().nullable(),
  installedAt: z.string().datetime().optional().nullable(),
  technician: z.string().max(80).optional().nullable(),
  purpose: z.string().max(160).optional().nullable(),
  streamKind: z.string().default('unknown'),
  status: z.string().default('awaiting_integration'),
  integrationStatus: z.string().default('not_configured'),
  nvrId: z.string().optional().nullable(),
  ip: z.string().max(64).optional().nullable(),
  port: z.number().int().min(1).max(65535).optional().nullable(),
  protocol: z.string().max(30).optional().nullable(),
  streamPath: z.string().max(200).optional().nullable(),
  mapX: z.number().optional().nullable(),
  mapY: z.number().optional().nullable(),
  heading: z.number().min(0).max(360).optional().nullable(),
  fovDeg: z.number().min(10).max(360).optional().nullable(),
  mountHeightM: z.number().min(0).max(60).optional().nullable(),
  notes: z.string().max(600).optional().nullable(),
})
export const CameraPatchSchema = CameraCreateSchema.partial()

export const BuildingCreateSchema = z.object({
  campusId: z.string().optional(),
  name: z.string().min(2).max(120),
  code: z.string().min(2).max(12),
  description: z.string().max(400).optional().nullable(),
  footprint: z.array(z.tuple([z.number(), z.number()])).min(3).max(64),
  heightM: z.number().min(0).max(120).default(12),
  color: z.string().max(20).default('#94a3b8'),
  baseRotation: z.number().optional().default(0),
})
export const BuildingPatchSchema = BuildingCreateSchema.partial()

export const FloorCreateSchema = z.object({
  buildingId: z.string(),
  level: z.number().int().min(-4).max(30),
  name: z.string().min(1).max(80),
  description: z.string().max(200).optional().nullable(),
})
export const FloorPatchSchema = FloorCreateSchema.partial().omit({ buildingId: true })

export const GroupCreateSchema = z.object({
  name: z.string().min(2).max(80),
  description: z.string().max(200).optional().nullable(),
  color: z.string().max(20).default('#64748b'),
})
export const GroupPatchSchema = GroupCreateSchema.partial()

export const NvrCreateSchema = z.object({
  name: z.string().min(2).max(120),
  deviceType: z.string().default('nvr'),
  manufacturer: z.string().max(80).optional().nullable(),
  model: z.string().max(80).optional().nullable(),
  serialNumber: z.string().max(80).optional().nullable(),
  location: z.string().max(120).optional().nullable(),
  ip: z.string().max(64).optional().nullable(),
  port: z.number().int().min(1).max(65535).optional().nullable(),
  protocol: z.string().max(30).optional().nullable(),
  status: z.string().default('awaiting_config'),
  storageSpec: z.string().max(120).optional().nullable(),
  channels: z.number().int().min(0).max(256).optional().nullable(),
  notes: z.string().max(400).optional().nullable(),
})
export const NvrPatchSchema = NvrCreateSchema.partial()

export const UserCreateSchema = z.object({
  email: z.string().email(),
  name: z.string().min(2).max(80),
  password: z.string().min(10).max(128),
  role: z.enum(['super_admin', 'security_admin', 'security_officer', 'technician', 'management', 'auditor']),
  phone: z.string().max(40).optional().nullable(),
})
export const UserPatchSchema = z.object({
  name: z.string().min(2).max(80).optional(),
  role: z.enum(['super_admin', 'security_admin', 'security_officer', 'technician', 'management', 'auditor']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  password: z.string().min(10).max(128).optional(),
  phone: z.string().max(40).optional().nullable(),
})

export const IncidentCreateSchema = z.object({
  title: z.string().min(4).max(160),
  description: z.string().min(10).max(4000),
  category: z.string().default('other'),
  severity: z.string().default('medium'),
  status: z.string().optional(),
  occurredAt: z.string().datetime(),
  buildingId: z.string().optional().nullable(),
  floorId: z.string().optional().nullable(),
  cameraId: z.string().optional().nullable(),
  assigneeId: z.string().optional().nullable(),
  resolution: z.string().max(2000).optional().nullable(),
  recordingRef: z.string().max(200).optional().nullable(),
})
export const IncidentPatchSchema = IncidentCreateSchema.partial()

export const IncidentNoteCreateSchema = z.object({
  body: z.string().min(2).max(2000),
})

export const MaintenanceCreateSchema = z.object({
  targetType: z.enum(['camera', 'nvr']),
  cameraId: z.string().optional().nullable(),
  nvrId: z.string().optional().nullable(),
  type: z.string().default('preventive'),
  status: z.string().default('scheduled'),
  title: z.string().min(4).max(160),
  detail: z.string().max(2000).optional().nullable(),
  technician: z.string().max(80).optional().nullable(),
  scheduledAt: z.string().datetime().optional().nullable(),
  startedAt: z.string().datetime().optional().nullable(),
  completedAt: z.string().datetime().optional().nullable(),
  result: z.string().max(1000).optional().nullable(),
})
export const MaintenancePatchSchema = MaintenanceCreateSchema.partial()

export const FootageRequestCreateSchema = z.object({
  cameraId: z.string(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  reason: z.string().min(10).max(1000),
  incidentRef: z.string().max(80).optional().nullable(),
})
export const FootageRequestPatchSchema = z.object({
  status: z.enum(['submitted', 'under_review', 'approved', 'rejected', 'processing', 'completed', 'expired']).optional(),
  approvalNotes: z.string().max(1000).optional().nullable(),
})

export const ExportCreateSchema = z.object({
  cameraId: z.string(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  reason: z.string().min(10).max(1000),
})
export const ExportPatchSchema = z.object({
  status: z.enum(['queued', 'processing', 'ready', 'failed', 'expired', 'cancelled']).optional(),
  error: z.string().max(500).optional().nullable(),
})
