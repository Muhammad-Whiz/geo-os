// Shared domain constants + label maps used by both the API layer and the UI.

export const CAMERA_CATEGORIES = [
  'entrance', 'exit', 'corridor', 'classroom', 'laboratory', 'office', 'library',
  'staircase', 'parking', 'exterior', 'hall', 'reception', 'other',
] as const
export type CameraCategory = (typeof CAMERA_CATEGORIES)[number]

export const CAMERA_CATEGORY_LABELS: Record<CameraCategory, string> = {
  entrance: 'Entrance', exit: 'Exit', corridor: 'Corridor', classroom: 'Classroom',
  laboratory: 'Laboratory', office: 'Office', library: 'Library', staircase: 'Staircase',
  parking: 'Parking', exterior: 'Exterior', hall: 'Hall', reception: 'Reception', other: 'Other',
}

export const CAMERA_STATUSES = ['awaiting_integration', 'connected', 'offline', 'maintenance', 'archived'] as const
export type CameraStatus = (typeof CAMERA_STATUSES)[number]
export const CAMERA_STATUS_LABELS: Record<CameraStatus, string> = {
  awaiting_integration: 'Awaiting integration',
  connected: 'Connected',
  offline: 'Offline',
  maintenance: 'Maintenance',
  archived: 'Archived',
}

export const INTEGRATION_STATUSES = ['not_configured', 'gateway_pending', 'testing', 'live', 'error'] as const
export type IntegrationStatus = (typeof INTEGRATION_STATUSES)[number]
export const INTEGRATION_STATUS_LABELS: Record<IntegrationStatus, string> = {
  not_configured: 'Connection not configured',
  gateway_pending: 'Gateway pending',
  testing: 'Testing',
  live: 'Live',
  error: 'Connection error',
}

export const STREAM_KINDS = ['unknown', 'rtsp', 'onvif', 'hls', 'webrtc', 'gateway'] as const
export type StreamKind = (typeof STREAM_KINDS)[number]
export const STREAM_KIND_LABELS: Record<StreamKind, string> = {
  unknown: 'Unknown', rtsp: 'RTSP', onvif: 'ONVIF', hls: 'HLS', webrtc: 'WebRTC', gateway: 'Local gateway',
}

export const INCIDENT_CATEGORIES = ['security', 'property_damage', 'unauthorized_access', 'accident', 'emergency', 'equipment', 'lost_property', 'other'] as const
export type IncidentCategory = (typeof INCIDENT_CATEGORIES)[number]
export const INCIDENT_CATEGORY_LABELS: Record<IncidentCategory, string> = {
  security: 'Security', property_damage: 'Property damage', unauthorized_access: 'Unauthorized access',
  accident: 'Accident', emergency: 'Emergency', equipment: 'Equipment issue',
  lost_property: 'Lost property', other: 'Other',
}

export const INCIDENT_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const
export type IncidentSeverity = (typeof INCIDENT_SEVERITIES)[number]
export const INCIDENT_SEVERITY_LABELS: Record<IncidentSeverity, string> = {
  low: 'Low', medium: 'Medium', high: 'High', critical: 'Critical',
}

export const INCIDENT_STATUSES = ['open', 'assigned', 'in_review', 'resolved', 'closed'] as const
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number]
export const INCIDENT_STATUS_LABELS: Record<IncidentStatus, string> = {
  open: 'Open', assigned: 'Assigned', in_review: 'Under review', resolved: 'Resolved', closed: 'Closed',
}

export const REQUEST_STATUSES = ['submitted', 'under_review', 'approved', 'rejected', 'processing', 'completed', 'expired'] as const
export type RequestStatus = (typeof REQUEST_STATUSES)[number]
export const REQUEST_STATUS_LABELS: Record<RequestStatus, string> = {
  submitted: 'Submitted', under_review: 'Under review', approved: 'Approved', rejected: 'Rejected',
  processing: 'Processing', completed: 'Completed', expired: 'Expired',
}

export const MAINTENANCE_TYPES = ['preventive', 'repair', 'replacement', 'inspection', 'network', 'storage', 'software'] as const
export type MaintenanceType = (typeof MAINTENANCE_TYPES)[number]
export const MAINTENANCE_TYPE_LABELS: Record<MaintenanceType, string> = {
  preventive: 'Preventive', repair: 'Repair', replacement: 'Replacement', inspection: 'Inspection',
  network: 'Network', storage: 'Storage', software: 'Software',
}

export const MAINTENANCE_STATUSES = ['scheduled', 'in_progress', 'completed', 'cancelled'] as const
export type MaintenanceStatus = (typeof MAINTENANCE_STATUSES)[number]
export const MAINTENANCE_STATUS_LABELS: Record<MaintenanceStatus, string> = {
  scheduled: 'Scheduled', in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled',
}

export const NVR_TYPES = ['nvr', 'dvr', 'vms', 'gateway', 'storage', 'server'] as const
export type NvrType = (typeof NVR_TYPES)[number]
export const NVR_TYPE_LABELS: Record<NvrType, string> = {
  nvr: 'NVR', dvr: 'DVR', vms: 'VMS', gateway: 'Gateway', storage: 'Storage', server: 'Server',
}

export const NVR_STATUSES = ['awaiting_config', 'online', 'offline', 'error', 'maintenance'] as const
export type NvrStatus = (typeof NVR_STATUSES)[number]
export const NVR_STATUS_LABELS: Record<NvrStatus, string> = {
  awaiting_config: 'Awaiting configuration', online: 'Online', offline: 'Offline',
  error: 'Error', maintenance: 'Maintenance',
}

export const PLAYBACK_SPEEDS = [0.25, 0.5, 1, 2, 4, 8] as const

export const GRID_LAYOUTS = [1, 2, 4, 6, 9, 16] as const
export type GridLayout = (typeof GRID_LAYOUTS)[number]
export const GRID_CLASS: Record<GridLayout, string> = {
  1: 'grid-cols-1',
  2: 'grid-cols-1 md:grid-cols-2',
  4: 'grid-cols-1 md:grid-cols-2',
  6: 'grid-cols-2 lg:grid-cols-3',
  9: 'grid-cols-2 lg:grid-cols-3',
  16: 'grid-cols-2 lg:grid-cols-4',
}
