'use client'

// SPA section routing for the single-route app. The whole portal lives at /
// (sandbox preview + deployment constraint). Nine workspaces map the directive:
// Command Centre, Live Surveillance, Site Map, Recording Explorer,
// Events & Alerts, AI Intelligence, Export Studio, Connector, System Admin.

import { create } from 'zustand'
import type { WallData } from '@/lib/wall-types'

export type SectionId = 'command' | 'live' | 'map' | 'recordings' | 'events' | 'faces' | 'ai' | 'studio' | 'connector' | 'admin'

export const SECTIONS: { id: SectionId; label: string; icon: string }[] = [
  { id: 'command', label: 'Command Centre', icon: 'LayoutDashboard' },
  { id: 'live', label: 'Live Surveillance', icon: 'MonitorPlay' },
  { id: 'map', label: 'Site Map', icon: 'Map' },
  { id: 'recordings', label: 'Recording Explorer', icon: 'Archive' },
  { id: 'events', label: 'Events & Alerts', icon: 'Bell' },
  { id: 'faces', label: 'Face Intelligence', icon: 'ScanFace' },
  { id: 'ai', label: 'AI Intelligence', icon: 'Sparkles' },
  { id: 'studio', label: 'Export Studio', icon: 'Scissors' },
  { id: 'connector', label: 'Connector', icon: 'Cable' },
  { id: 'admin', label: 'System Administration', icon: 'Settings' },
]

export interface StudioSource {
  kind: 'recording' | 'upload' | 'liveclip'
  url?: string
  fileName?: string
  cameraId?: string
  cameraName?: string
}

export interface RecordingPreset {
  cameraId: string
  cameraName?: string
  start?: string
  end?: string
}

interface UIState {
  section: SectionId
  setSection: (s: SectionId) => void
  theaterCameraId: string | null
  openTheater: (id: string | null) => void
  studioSource: StudioSource | null
  openStudio: (source: StudioSource | null) => void
  recordingPreset: RecordingPreset | null
  openRecordings: (preset: RecordingPreset | null) => void
  wallData: WallData | null
  setWallData: (d: WallData | null) => void
  renameCamera: (id: string, name: string) => void
}

export const useUI = create<UIState>((set) => ({
  section: 'command',
  setSection: (s) => set({ section: s }),
  theaterCameraId: null,
  openTheater: (id) => set({ theaterCameraId: id }),
  studioSource: null,
  openStudio: (source) => set({ studioSource: source, section: 'studio', theaterCameraId: null }),
  recordingPreset: null,
  openRecordings: (preset) => set({ recordingPreset: preset, section: 'recordings', theaterCameraId: null }),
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
