import type { Camera, NvrDevice } from '@prisma/client'
import { hasPerm } from '@/lib/rbac'

// Server-side field-level redaction. Sensitive network fields are stripped
// unless the viewer holds camera.view_sensitive / nvr.view + manage rights.
// This is the single choke point: routes must never return raw models.

export type PublicCamera = Omit<Camera, 'ip' | 'port' | 'protocol' | 'streamPath'> & {
  ip: string | null
  port: number | null
  protocol: string | null
  streamPath: string | null
  redacted: boolean
}

export function serializeCamera<T extends Camera>(camera: T, role: string | undefined | null): PublicCamera {
  const sensitive = hasPerm(role, 'camera.view_sensitive')
  if (sensitive) {
    return { ...camera, redacted: false }
  }
  return {
    ...camera,
    ip: camera.ip ? '10.x.x.x' : null,
    port: null,
    protocol: camera.protocol,
    streamPath: null,
    serialNumber: null,
    redacted: true,
  }
}

export function serializeNvr<T extends NvrDevice>(nvr: T, role: string | undefined | null) {
  const sensitive = hasPerm(role, 'nvr.manage')
  if (sensitive) return { ...nvr, redacted: false }
  return { ...nvr, ip: nvr.ip ? '10.x.x.x' : null, port: null, serialNumber: null, redacted: true }
}
