import { z } from 'zod'

export const ExportCreateSchema = z.object({
  cameraId: z.string(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  reason: z.string().min(10).max(1000),
  incidentRef: z.string().max(80).optional().nullable(),
})

export const ExportPatchSchema = z.object({
  status: z.enum(['awaiting_recording_source', 'queued', 'processing', 'ready', 'failed', 'expired', 'cancelled']).optional(),
  approvalNotes: z.string().max(1000).optional().nullable(),
})

export const FootageRequestCreateSchema = z.object({
  cameraId: z.string(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime(),
  reason: z.string().min(10).max(1000),
  incidentRef: z.string().max(80).optional().nullable(),
})

export const FootageRequestPatchSchema = z.object({
  status: z.enum(['submitted', 'under_review', 'approved', 'rejected', 'processing', 'completed', 'expired']),
  approvalNotes: z.string().max(1000).optional().nullable(),
})
