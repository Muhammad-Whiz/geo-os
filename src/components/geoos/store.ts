"use client";

// GEO OS shared state: active app, basemap, layers, map intents, measure
// settings, session sketch, notes, and the open project.
import { create } from "zustand";
import type { Fc } from "./types";

export type AppId = "map" | "catalogue" | "data" | "analysis" | "converter" | "place" | "projects" | "departments" | "status" | "rasterlab" | "export" | "viewer3d" | "workflows" | "reports" | "search" | "table" | "console" | "help" | "layout" | "hydro" | "marine" | "network" | "cadastre" | "stats" | "playground" | "ag" | "coastal" | "energy" | "research" | "geohaz" | "built" | "drone" | "env" | "urban" | "disaster" | "intel" | "geoai" | "survey" | "governance" | "admin" | "utilities" | "surveying" | "field" | "topo" | "rs";

export type LayerItem = {
  key: string;
  name: string;
  kind: "dataset" | "sketch" | "result" | "route";
  color: string;
  visible: boolean;
  datasetId?: string;
  fc?: Fc;
  rasterPreview?: string; // data:image/png preview for raster layers
  rasterBounds?: [[number, number], [number, number]]; // Leaflet bounds [[south, west], [north, east]]
};

export type MapNote = {
  id: string;
  lat: number;
  lon: number;
  comment: string;
  status: "open" | "resolved";
  createdAt: string;
};

export type MapMode = "pan" | "drawPoint" | "drawLine" | "drawPolygon" | "measure" | "note";

type JumpIntent = { lat: number; lon: number; zoom?: number; nonce: number };
type FitIntent = { bbox: [number, number, number, number]; nonce: number };

interface GeoOsState {
  app: AppId;
  setApp: (a: AppId) => void;

  catalogueDept: string | null;
  setCatalogueDept: (d: string | null) => void;

  basemap: "osm" | "satellite" | "topo";
  customTileUrl: string;
  setBasemap: (b: "osm" | "satellite" | "topo") => void;
  setCustomTileUrl: (u: string) => void;
  useCustomTiles: boolean;
  setUseCustomTiles: (v: boolean) => void;

  graticuleOn: boolean;
  setGraticuleOn: (v: boolean) => void;

  mapMode: MapMode;
  setMapMode: (m: MapMode) => void;

  measureUnits: "m" | "km" | "ft" | "mi";
  setMeasureUnits: (u: "m" | "km" | "ft" | "mi") => void;

  layers: LayerItem[];
  addLayer: (l: LayerItem) => void;
  removeLayer: (key: string) => void;
  toggleVisible: (key: string) => void;
  setColor: (key: string, c: string) => void;
  moveLayer: (key: string, dir: "up" | "down") => void;

  sketch: Fc;
  addSketchFeature: (f: Fc["features"][number]) => void;
  clearSketch: () => void;

  notes: MapNote[];
  addNote: (n: MapNote) => void;
  setNoteStatus: (id: string, status: "open" | "resolved") => void;
  removeNote: (id: string) => void;
  setNotes: (n: MapNote[]) => void;

  jump: JumpIntent | null;
  requestJump: (lat: number, lon: number, zoom?: number) => void;
  fit: FitIntent | null;
  requestFit: (bbox: [number, number, number, number]) => void;

  lastClick: { lat: number; lon: number; nonce: number } | null;
  captureClicks: boolean;
  setCaptureClicks: (v: boolean) => void;

  mapView: { lat: number; lon: number; zoom: number } | null;
  setMapView: (v: { lat: number; lon: number; zoom: number }) => void;

  cursor: { lat: number; lon: number } | null;
  setCursor: (c: { lat: number; lon: number } | null) => void;

  project: { id: string; name: string } | null;
  setProject: (p: { id: string; name: string } | null) => void;

  dbOk: boolean | null;
  setDbOk: (v: boolean | null) => void;
}

const emptyFc: Fc = { type: "FeatureCollection", features: [] };

export const useGeoOs = create<GeoOsState>((set) => ({
  app: "map",
  setApp: (a) => set({ app: a }),

  catalogueDept: null,
  setCatalogueDept: (d) => set({ catalogueDept: d }),

  basemap: "osm",
  customTileUrl: "",
  setBasemap: (b) => set({ basemap: b, useCustomTiles: false }),
  setCustomTileUrl: (u) => set({ customTileUrl: u }),
  useCustomTiles: false,
  setUseCustomTiles: (v) => set({ useCustomTiles: v }),

  graticuleOn: false,
  setGraticuleOn: (v) => set({ graticuleOn: v }),

  mapMode: "pan",
  setMapMode: (m) => set({ mapMode: m }),

  measureUnits: "km",
  setMeasureUnits: (u) => set({ measureUnits: u }),

  layers: [],
  addLayer: (l) => set((s) => ({ layers: [l, ...s.layers] })),
  removeLayer: (key) => set((s) => ({ layers: s.layers.filter((x) => x.key !== key) })),
  toggleVisible: (key) => set((s) => ({ layers: s.layers.map((x) => (x.key === key ? { ...x, visible: !x.visible } : x)) })),
  setColor: (key, c) => set((s) => ({ layers: s.layers.map((x) => (x.key === key ? { ...x, color: c } : x)) })),
  moveLayer: (key, dir) =>
    set((s) => {
      const idx = s.layers.findIndex((x) => x.key === key);
      if (idx < 0) return s;
      const swap = idx + (dir === "up" ? -1 : 1);
      if (swap < 0 || swap >= s.layers.length) return s;
      const next = [...s.layers];
      [next[idx], next[swap]] = [next[swap], next[idx]];
      return { layers: next };
    }),

  sketch: emptyFc,
  addSketchFeature: (f) => set((s) => ({ sketch: { type: "FeatureCollection", features: [...s.sketch.features, f] } })),
  clearSketch: () => set({ sketch: emptyFc }),

  notes: [],
  addNote: (n) => set((s) => ({ notes: [...s.notes, n] })),
  setNoteStatus: (id, status) => set((s) => ({ notes: s.notes.map((x) => (x.id === id ? { ...x, status } : x)) })),
  removeNote: (id) => set((s) => ({ notes: s.notes.filter((x) => x.id !== id) })),
  setNotes: (n) => set({ notes: n }),

  jump: null,
  requestJump: (lat, lon, zoom) => set({ jump: { lat, lon, zoom, nonce: Date.now() + Math.random() } }),
  fit: null,
  requestFit: (bbox) => set({ fit: { bbox, nonce: Date.now() + Math.random() } }),

  lastClick: null,
  captureClicks: false,
  setCaptureClicks: (v) => set({ captureClicks: v }),

  mapView: null,
  setMapView: (v) => set({ mapView: v }),

  cursor: null,
  setCursor: (c) => set({ cursor: c }),

  project: null,
  setProject: (p) => set({ project: p }),

  dbOk: null,
  setDbOk: (v) => set({ dbOk: v }),
}));

export function layerKey(): string {
  return `L${Date.now()}${Math.floor(Math.random() * 1000)}`;
}
