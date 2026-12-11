"use client";

// Shared client types and module-cached loaders for GEO OS static assets.

export type CatFeature = {
  id: string;
  dept: string;
  name: string;
  description: string;
  user_problem: string;
  target_user: string;
  dependencies: string[];
  components: string[];
  provenance: string;
  complexity: string;
  priority: string;
  commercial: string;
  testing: string;
};

export type DeptCounts = { target: number; actual: number };

export type Catalogue = CatFeature[];

export type LiveMap = {
  live: Record<string, { tool: string; gaps: string[]; note?: string }>;
  partial: Record<string, { tool: string; gaps: string[] }>;
};

export type Fc = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    geometry: { type: string; coordinates: unknown } | null;
    properties: Record<string, unknown> | null;
  }[];
};

let catPromise: Promise<Catalogue> | null = null;
let livePromise: Promise<LiveMap> | null = null;

export function loadCatalogue(): Promise<Catalogue> {
  catPromise ??= fetch("/geoos/catalogue.json")
    .then((r) => {
      if (!r.ok) throw new Error(`catalogue load failed: HTTP ${r.status}`);
      return r.json() as Promise<Catalogue>;
    })
    .catch((e) => {
      catPromise = null;
      throw e;
    });
  return catPromise;
}

export function loadLiveMap(): Promise<LiveMap> {
  livePromise ??= fetch("/geoos/live-map.json")
    .then((r) => {
      if (!r.ok) throw new Error(`live map load failed: HTTP ${r.status}`);
      return r.json() as Promise<LiveMap>;
    })
    .catch((e) => {
      livePromise = null;
      throw e;
    });
  return livePromise;
}

export const DEPARTMENTS: { code: string; name: string }[] = [
  { code: "A", name: "Geographic Information Systems (GIS)" },
  { code: "B", name: "Land Surveying" },
  { code: "C", name: "Topographic Surveying" },
  { code: "D", name: "Cartography" },
  { code: "E", name: "Remote Sensing" },
  { code: "F", name: "Drone Mapping and Photogrammetry" },
  { code: "G", name: "3D Geospatial Computing" },
  { code: "H", name: "Geology and Earth Sciences" },
  { code: "I", name: "Hydrology and Water Resources" },
  { code: "J", name: "Environmental Intelligence" },
  { code: "K", name: "Agriculture and Forestry" },
  { code: "L", name: "Civil Engineering and Infrastructure" },
  { code: "M", name: "Urban and Regional Planning" },
  { code: "N", name: "Oceanography and Coastal Geography" },
  { code: "O", name: "GIS Field Operations" },
  { code: "P", name: "Geospatial AI" },
  { code: "Q", name: "Geospatial Data Infrastructure" },
  { code: "R", name: "Research and Scientific Analysis" },
  { code: "S", name: "Enterprise Management" },
  { code: "T", name: "Reporting and Automation" },
  { code: "U", name: "Platform and Extensibility" },
  { code: "V", name: "Disaster Management and Emergency Response" },
  { code: "W", name: "Geospatial Intelligence and Public Safety" },
  { code: "X", name: "Land Administration and Real Estate" },
  { code: "Y", name: "Transportation and Logistics" },
  { code: "Z", name: "Energy and Utilities" },
];

export type FeatureStatus = "live" | "partial" | "planned";

export function statusFor(liveMap: LiveMap, id: string): FeatureStatus {
  if (liveMap.live[id]) return "live";
  if (liveMap.partial[id]) return "partial";
  return "planned";
}
