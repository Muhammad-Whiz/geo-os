'use client'

// SPA section routing for the single-route app. The whole portal lives at /
// (sandbox preview + deployment constraint). Slim set on purpose: the live
// wall is the product, the studio handles export, the connector page links
// the campus PC to this portal.

import { create } from 'zustand'
import type { WallData } from '@/lib/wall-types'

export type SectionId = 'live' | 'map' | 'studio' | 'connector'

export const SECTIONS: { id: SectionId; label: string; icon: string }[] = [
  { id: 'live', label: 'Live Wall', icon: 'MonitorPlay' },
  { id: 'map', label: 'Site Map', icon: 'Map' },
  { id: 'studio', label: 'Export Studio', icon: 'Scissors' },
  { id: 'connector', label: 'Connector', icon: 'Cable' },
]

export interface StudioSource {
  kind: 'recording' | 'upload' | 'liveclip'
  url?: string
  fileName?: string
  cameraId?: string
  cameraName?: string
}

interface UIState {
  section: SectionId
  setSection: (s: SectionId) => void
  theaterCameraId: string | null
  openTheater: (id: string | null) => void
  studioSource: StudioSource | null
  openStudio: (source: StudioSource | null) => void
  wallData: WallData | null
  setWallData: (d: WallData | null) => void
  renameCamera: (id: string, name: string) => void
}

export const useUI = create<UIState>((set) => ({
  section: 'live',
  setSection: (s) => set({ section: s }),
  theaterCameraId: null,
  openTheater: (id) => set({ theaterCameraId: id }),
  studioSource: null,
  openStudio: (source) => set({ studioSource: source, section: 'studio', theaterCameraId: null }),
  wallData: null,
  setWallData: (d) => set({ wallData: d }),
  renameCamera: (id, name) =>
    set((state) => ({
      wallData: state.wallData
        ? {
            ...state.wallData,
            cameras: state.wallData.cameras.map((c) => (c.id === id ? { ...c, name } : c)),
          }
        : null,
    })),
}))
