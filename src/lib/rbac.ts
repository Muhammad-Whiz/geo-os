// Role-based access control for Caught on Camera.
// Every server-side check goes through hasPerm / requirePerm. The client uses
// the same matrix for UI affordances only; the server is the authority.

export const ROLES = ['super_admin', 'security_admin', 'security_officer', 'technician', 'management', 'auditor'] as const
export type Role = (typeof ROLES)[number]

export const ROLE_LABELS: Record<Role, string> = {
  super_admin: 'Super Administrator',
  security_admin: 'Security Administrator',
  security_officer: 'Security Officer',
  technician: 'CCTV Technician',
  management: 'College Management',
  auditor: 'Auditor',
}

export const PERMS = [
  'dashboard.view',
  'map.view',
  'map.edit',
  'camera.view',
  'camera.view_sensitive',
  'camera.manage',
  'camera.delete',
  'live.view',
  'archive.view',
  'archive.request',
  'archive.approve',
  'archive.export',
  'incident.view',
  'incident.create',
  'incident.manage',
  'maintenance.view',
  'maintenance.manage',
  'nvr.view',
  'nvr.manage',
  'user.view',
  'user.manage',
  'audit.view',
  'report.view',
  'settings.manage',
  'ai.use', // AI assistant chat + voice
  'ai.manage', // configure AI providers (API keys) - super_admin only
] as const
export type Perm = (typeof PERMS)[number]

const MATRIX: Record<Role, Perm[]> = {
  super_admin: [...PERMS],
  security_admin: [
    'dashboard.view', 'map.view', 'map.edit',
    'camera.view', 'camera.view_sensitive', 'camera.manage', 'camera.delete',
    'live.view', 'archive.view', 'archive.request', 'archive.approve', 'archive.export',
    'incident.view', 'incident.create', 'incident.manage',
    'maintenance.view', 'maintenance.manage',
    'nvr.view', 'nvr.manage',
    'user.view', 'audit.view', 'report.view',
    'ai.use',
  ],
  security_officer: [
    'dashboard.view', 'map.view',
    'camera.view', 'camera.view_sensitive',
    'live.view', 'archive.view', 'archive.request',
    'incident.view', 'incident.create', 'incident.manage',
    'maintenance.view', 'nvr.view',
    'ai.use',
  ],
  technician: [
    'dashboard.view', 'map.view', 'map.edit',
    'camera.view', 'camera.view_sensitive', 'camera.manage',
    'live.view', 'archive.view',
    'incident.view', 'incident.create',
    'maintenance.view', 'maintenance.manage',
    'nvr.view', 'nvr.manage',
    'ai.use',
  ],
  management: [
    'dashboard.view', 'map.view',
    'camera.view',
    'live.view', 'archive.view', 'archive.request',
    'incident.view',
    'maintenance.view', 'nvr.view',
    'report.view',
    'ai.use',
  ],
  auditor: [
    'dashboard.view', 'map.view',
    'camera.view',
    'incident.view',
    'maintenance.view', 'nvr.view',
    'audit.view', 'report.view',
  ],
}

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value)
}

export function hasPerm(role: string | undefined | null, perm: Perm): boolean {
  if (!isRole(role)) return false
  return MATRIX[role].includes(perm)
}

export function permsFor(role: string | undefined | null): Perm[] {
  if (!isRole(role)) return []
  return [...MATRIX[role]]
}
