"use client";

// GEO OS urban and regional planning app: department M tools with local state
// only (no store). Zoning capacity, Hansen gravity potential, weighted overlay
// suitability, circular-equivalent transit catchments and parcel subdivision
// are deterministic math computed by the /api/geoos/urban route over the
// entered data; failures surface verbatim, never blanked. All presets are
// editable illustrations, not ordinance lookups, and no capability fetches
// external data.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Slider } from "@/components/ui/slider";
import { useToast } from "@/hooks/use-toast";
import { fmtNumber, Panel, Stat } from "./shared-ui";

type LatLon = { lat: number; lon: number };

type CapacityResp = {
  action: string;
  parcelName?: string;
  areaMethod: string;
  siteAreaM2: number;
  zoning: Required<{
    farMax: number;
    coveragePctMax: number;
    maxHeightM: number;
    floorHeightM: number;
    minUnitAreaM2: number;
    parkingPerUnit: number;
    openSpacePct: number;
  }>;
  footprintM2: number;
  floorsMax: number;
  floorAreaFarM2: number;
  floorAreaEnvelopeM2: number;
  maxFloorAreaM2: number;
  bindingConstraint: "far" | "coverage_height" | "both" | "none";
  bindingDetail: string;
  floorsEffective: number;
  unitsMax: number;
  unitsIfFarOnly: number;
  unitsIfEnvelopeOnly: number;
  requiredParkingSpaces: number;
  requiredOpenSpaceM2: number;
  notes: string[];
  methodNote: string;
};

type GravityResp = {
  action: string;
  alpha: number;
  sites: { name: string; lat: number; lon: number; potential: number; sharePct: number; rank: number; nearestDestination: { name: string; distanceM: number } }[];
  totalPotential: number;
  destinations: { name: string; lat: number; lon: number; mass: number }[];
  methodNote: string;
};

type SuitabilityParcel = {
  name: string;
  areaM2: number;
  values: Record<string, number>;
  scores: Record<string, number>;
  weightedSum: number;
  weightedProduct: number | null;
  rank: number;
  productRank: number | null;
};

type SuitabilityResp = {
  action: string;
  parcels: SuitabilityParcel[];
  criteria: { attribute: string; weight: number; normalizedWeight: number; scoring: { type: string; direction?: string; cutoff?: number; points?: [number, number][] } }[];
  sensitivity: {
    swapped: [string, string];
    topBefore: string;
    topAfter: string;
    changed: boolean;
    maxRankShift: number;
    ranksAfter: Record<string, number>;
  } | null;
  notes: string[];
  methodNote: string;
};

type CatchmentResp = {
  action: string;
  params: { walkSpeedMs: number; minutesBands: number[]; networkFactor: number; radiiPerBandM: number[] };
  stations: {
    name: string;
    lat: number;
    lon: number;
    radiiM: number[];
    idealBandAreasM2: number[];
    bandAreasM2: number[];
    bandPopulations: (number | null)[];
    totalAreaM2: number;
  }[];
  parcels: {
    name: string;
    ring: LatLon[];
    areaM2: number;
    convex: boolean;
    popPerHa: number | null;
    perStation: { station: string; bandAreasM2: number[]; bandPopulations: (number | null)[] | null }[];
    nearestStation: string;
    nearestStationDistM: number;
  }[];
  totals: {
    bandAreasM2: number[];
    bandPopulations: (number | null)[];
    dedupBandPopulations: (number | null)[];
    dedupPopulationTotal: number;
    populationParcelCount: number;
  };
  notes: string[];
  methodNote: string;
};

type SubdivideResp = {
  action: string;
  parcelName?: string;
  parcelAreaM2: number;
  bearingDeg: number;
  extentsM: { alongBearingM: number; acrossBearingM: number };
  count: number;
  widthPerLotM: number;
  requestedFrontageM: number | null;
  deviationFromRequestedM: number | null;
  withinFrontageTolerance: boolean | null;
  minFrontageM: number | null;
  minLotAreaM2: number | null;
  lots: {
    index: number;
    frontageM: number;
    depthM: number | null;
    areaM2: number;
    xRangeM: [number, number];
    frontageOk: boolean;
    areaOk: boolean;
    passesMinima: boolean;
    polygon: LatLon[];
  }[];
  lotsPassingMinima: number;
  optimizer: { targetLotAreaM2: number; bestCount: number; bestAreasM2: number[] } | null;
  notes: string[];
  methodNote: string;
};

const TABS = ["capacity", "gravity", "suitability", "catchment", "subdivide"] as const;
type Tab = (typeof TABS)[number];

const M_PER_DEG = (6371008.8 * Math.PI) / 180;

// Editable sample parcel: approximate block outline digitized near Clifton
// Block 5, Karachi (about 180 x 120 m). A demonstration sample, not a
// cadastral survey record.
const CLIFTON_PARCEL_SAMPLE = JSON.stringify(
  {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { name: "Clifton block sample" },
        geometry: {
          type: "Polygon",
          coordinates: [
            [
              [67.02560831, 24.81046041],
              [67.02739169, 24.81046041],
              [67.02739169, 24.81153959],
              [67.02560831, 24.81153959],
              [67.02560831, 24.81046041],
            ],
          ],
        },
      },
    ],
  },
  null,
  1
);

const ZONING_PRESETS = [
  { name: "Residential mid-rise", farMax: "2", coveragePctMax: "40", maxHeightM: "15", floorHeightM: "3", minUnitAreaM2: "80", parkingPerUnit: "1", openSpacePct: "20" },
  { name: "Commercial core", farMax: "5", coveragePctMax: "70", maxHeightM: "40", floorHeightM: "4", minUnitAreaM2: "50", parkingPerUnit: "0.5", openSpacePct: "10" },
  { name: "Industrial light", farMax: "1", coveragePctMax: "60", maxHeightM: "12", floorHeightM: "6", minUnitAreaM2: "200", parkingPerUnit: "0.3", openSpacePct: "15" },
];

const GRAVITY_DESTINATIONS_SAMPLE =
  "Saddar CBD jobs, 24.8426, 67.0099, 120000\n" +
  "Clifton commercial jobs, 24.8120, 67.0290, 65000\n" +
  "Korangi industrial jobs, 24.8407, 67.1288, 95000\n" +
  "SITE industrial jobs, 24.8950, 66.9930, 110000";
const GRAVITY_SITES_SAMPLE =
  "Site A waterfront, 24.8090, 67.0230\n" +
  "Site B saddar edge, 24.8480, 67.0180\n" +
  "Site C korangi edge, 24.8520, 67.1150";

// Editable sample suitability parcels: attributes are illustrative scores and
// sample costs, not survey data.
const SUITABILITY_FC_SAMPLE = JSON.stringify(
  {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { name: "Block A riverside", transit: 72, cost: 180, floodPct: 12 },
        geometry: { type: "Polygon", coordinates: [[[67.0235, 24.8095], [67.0255, 24.8095], [67.0255, 24.8115], [67.0235, 24.8115], [67.0235, 24.8095]]] },
      },
      {
        type: "Feature",
        properties: { name: "Block B clifton core", transit: 88, cost: 260, floodPct: 4 },
        geometry: { type: "Polygon", coordinates: [[[67.0275, 24.8095], [67.0295, 24.8095], [67.0295, 24.8115], [67.0275, 24.8115], [67.0275, 24.8095]]] },
      },
      {
        type: "Feature",
        properties: { name: "Block C inland", transit: 45, cost: 120, floodPct: 30 },
        geometry: { type: "Polygon", coordinates: [[[67.0235, 24.8130], [67.0255, 24.8130], [67.0255, 24.8150], [67.0235, 24.8150], [67.0235, 24.8130]]] },
      },
      {
        type: "Feature",
        properties: { name: "Block D coastal", transit: 61, cost: 210, floodPct: 18 },
        geometry: { type: "Polygon", coordinates: [[[67.0275, 24.8130], [67.0295, 24.8130], [67.0295, 24.8150], [67.0275, 24.8150], [67.0275, 24.8130]]] },
      },
    ],
  },
  null,
  1
);

const CATCHMENT_STATIONS_SAMPLE = "BRT Station A, 24.8115, 67.0260\nBRT Station B, 24.8090, 67.0295";

// Editable sample catchment parcels with sample population densities (persons
// per hectare), not census counts.
const CATCHMENT_PARCELS_SAMPLE = JSON.stringify(
  {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { name: "Clifton block sample", popPerHa: 420 },
        geometry: { type: "Polygon", coordinates: [[[67.0256, 24.8105], [67.0274, 24.8105], [67.0274, 24.8115], [67.0256, 24.8115], [67.0256, 24.8105]]] },
      },
      {
        type: "Feature",
        properties: { name: "Neighbour block sample", popPerHa: 380 },
        geometry: { type: "Polygon", coordinates: [[[67.0290, 24.8080], [67.0310, 24.8080], [67.0310, 24.8095], [67.0290, 24.8095], [67.0290, 24.8080]]] },
      },
    ],
  },
  null,
  1
);

const LOT_FILLS = ["fill-sky-500/25 stroke-sky-400", "fill-emerald-500/25 stroke-emerald-400", "fill-amber-500/25 stroke-amber-400", "fill-fuchsia-500/25 stroke-fuchsia-400", "fill-rose-500/25 stroke-rose-400", "fill-teal-500/25 stroke-teal-400"];

function val(v: number | null | undefined, digits: number, unit: string, nullLabel = "no value"): string {
  if (v === null || v === undefined) return nullLabel;
  return `${fmtNumber(v, digits)}${unit ? ` ${unit}` : ""}`;
}

function ErrorBox({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div role="alert" aria-live="assertive" className="mt-3 rounded-md border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-200">
      <p className="font-medium">Request failure (verbatim)</p>
      <p className="mt-1 break-words font-mono text-xs text-red-300">{error}</p>
      <Button size="sm" variant="outline" className="mt-2" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

type CriterionUi = {
  attribute: string;
  weight: number;
  type: "minmax" | "threshold" | "breakpoints";
  direction: string;
  cutoff: string;
  breakpoints: string;
};

const DEFAULT_CRITERIA: CriterionUi[] = [
  { attribute: "transit", weight: 0.5, type: "minmax", direction: "higher", cutoff: "", breakpoints: "" },
  { attribute: "cost", weight: 0.3, type: "minmax", direction: "lower", cutoff: "", breakpoints: "" },
  { attribute: "floodPct", weight: 0.2, type: "threshold", direction: "below", cutoff: "25", breakpoints: "" },
];

export function UrbanApp() {
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>("capacity");
  const [busy, setBusy] = useState(false);

  // shared parcel GeoJSON (capacity, catchment, subdivide)
  const [parcelText, setParcelText] = useState(CLIFTON_PARCEL_SAMPLE);

  // capacity state
  const [zFar, setZFar] = useState("2");
  const [zCov, setZCov] = useState("40");
  const [zHeight, setZHeight] = useState("15");
  const [zFloorH, setZFloorH] = useState("3");
  const [zUnit, setZUnit] = useState("80");
  const [zParking, setZParking] = useState("1");
  const [zOpen, setZOpen] = useState("20");
  const [areaMethod, setAreaMethod] = useState<"geodesic" | "planar">("geodesic");
  const [capacity, setCapacity] = useState<CapacityResp | null>(null);
  const [capacityErr, setCapacityErr] = useState<string | null>(null);

  // gravity state
  const [gravityDests, setGravityDests] = useState(GRAVITY_DESTINATIONS_SAMPLE);
  const [gravitySites, setGravitySites] = useState(GRAVITY_SITES_SAMPLE);
  const [gravityAlpha, setGravityAlpha] = useState("2");
  const [gravity, setGravity] = useState<GravityResp | null>(null);
  const [gravityErr, setGravityErr] = useState<string | null>(null);

  // suitability state
  const [suitFcText, setSuitFcText] = useState(SUITABILITY_FC_SAMPLE);
  const [criteria, setCriteria] = useState<CriterionUi[]>(DEFAULT_CRITERIA);
  const [suitability, setSuitability] = useState<SuitabilityResp | null>(null);
  const [suitabilityErr, setSuitabilityErr] = useState<string | null>(null);

  // catchment state
  const [stationsText, setStationsText] = useState(CATCHMENT_STATIONS_SAMPLE);
  const [catchParcelsText, setCatchParcelsText] = useState(CATCHMENT_PARCELS_SAMPLE);
  const [walkSpeed, setWalkSpeed] = useState("1.2");
  const [bandsText, setBandsText] = useState("5, 10, 15");
  const [netFactor, setNetFactor] = useState("0.75");
  const [catchment, setCatchment] = useState<CatchmentResp | null>(null);
  const [catchmentErr, setCatchmentErr] = useState<string | null>(null);

  // subdivide state
  const [subBearing, setSubBearing] = useState("90");
  const [subMode, setSubMode] = useState<"count" | "frontage" | "target">("count");
  const [subCount, setSubCount] = useState("6");
  const [subFrontage, setSubFrontage] = useState("30");
  const [subTarget, setSubTarget] = useState("5000");
  const [subMinFrontage, setSubMinFrontage] = useState("18");
  const [subMinArea, setSubMinArea] = useState("3000");
  const [subdivide, setSubdivide] = useState<SubdivideResp | null>(null);
  const [subdivideErr, setSubdivideErr] = useState<string | null>(null);

  function parseNum(raw: string, label: string): number {
    const v = Number(raw.trim());
    if (!Number.isFinite(v)) throw new Error(`${label} is not a number: "${raw.trim()}"`);
    return v;
  }

  function parseJson(raw: string, label: string): Record<string, unknown> {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed === null || typeof parsed !== "object") throw new Error("not a JSON object");
      return parsed as Record<string, unknown>;
    } catch (e) {
      throw new Error(`${label} is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  function parseRows(text: string, parts: number, kind: "coord" | "named" | "mass"): Record<string, unknown>[] {
    const lines = text.split("\n").map((s) => s.trim()).filter((s) => s.length > 0);
    if (lines.length === 0) throw new Error("enter at least one row");
    return lines.map((line, i) => {
      const cells = line.split(",").map((s) => s.trim());
      if (cells.length !== parts) {
        throw new Error(
          kind === "mass"
            ? `line ${i + 1} must be "name, lat, lon, mass": "${line}"`
            : kind === "named"
              ? `line ${i + 1} must be "name, lat, lon": "${line}"`
              : `line ${i + 1} must be "lat, lon": "${line}"`
        );
      }
      const lat = parseNum(cells[kind === "coord" ? 0 : 1], `line ${i + 1} lat`);
      const lon = parseNum(cells[kind === "coord" ? 1 : 2], `line ${i + 1} lon`);
      const row: Record<string, unknown> = { lat, lon };
      if (kind !== "coord") {
        if (cells[0] === "") throw new Error(`line ${i + 1} name is empty`);
        row.name = cells[0];
      }
      if (kind === "mass") {
        row.mass = parseNum(cells[3], `line ${i + 1} mass`);
        if ((row.mass as number) <= 0) throw new Error(`line ${i + 1} mass must be positive`);
      }
      return row;
    });
  }

  async function postJson(payload: Record<string, unknown>): Promise<Record<string, unknown>> {
    const res = await fetch("/api/geoos/urban", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const body = await res.json();
    if (!res.ok) {
      throw new Error(typeof body?.error === "string" ? body.error : `HTTP ${res.status}`);
    }
    return body as Record<string, unknown>;
  }

  function runCapacity() {
    let payload: Record<string, unknown>;
    try {
      payload = {
        action: "capacity",
        parcel: parseJson(parcelText, "parcel GeoJSON"),
        zoning: {
          farMax: parseNum(zFar, "FAR max"),
          coveragePctMax: parseNum(zCov, "coverage percent"),
          maxHeightM: parseNum(zHeight, "max height"),
          floorHeightM: parseNum(zFloorH, "floor height"),
          minUnitAreaM2: parseNum(zUnit, "min unit area"),
          parkingPerUnit: parseNum(zParking, "parking per unit"),
          openSpacePct: parseNum(zOpen, "open space percent"),
        },
        areaMethod,
      };
    } catch (e) {
      toast({ title: "Input error", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      return;
    }
    setBusy(true);
    setCapacityErr(null);
    postJson(payload)
      .then((b) => setCapacity(b as unknown as CapacityResp))
      .catch((e) => {
        setCapacity(null);
        setCapacityErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  function applyPreset(p: (typeof ZONING_PRESETS)[number]) {
    setZFar(p.farMax);
    setZCov(p.coveragePctMax);
    setZHeight(p.maxHeightM);
    setZFloorH(p.floorHeightM);
    setZUnit(p.minUnitAreaM2);
    setZParking(p.parkingPerUnit);
    setZOpen(p.openSpacePct);
    setCapacity(null);
    setCapacityErr(null);
  }

  function runGravity() {
    let payload: Record<string, unknown>;
    try {
      payload = {
        action: "gravity",
        destinations: parseRows(gravityDests, 4, "mass"),
        sites: parseRows(gravitySites, 3, "named"),
        alpha: parseNum(gravityAlpha, "alpha"),
      };
    } catch (e) {
      toast({ title: "Input error", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      return;
    }
    setBusy(true);
    setGravityErr(null);
    postJson(payload)
      .then((b) => setGravity(b as unknown as GravityResp))
      .catch((e) => {
        setGravity(null);
        setGravityErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  function buildCriteriaPayload(): Record<string, unknown>[] {
    return criteria.map((c, i) => {
      if (c.attribute.trim() === "") throw new Error(`criterion ${i + 1}: attribute name is empty`);
      const base: Record<string, unknown> = { attribute: c.attribute.trim(), weight: c.weight };
      if (c.type === "minmax") {
        base.scoring = { type: "minmax", direction: c.direction === "lower" ? "lower" : "higher" };
      } else if (c.type === "threshold") {
        base.scoring = { type: "threshold", direction: c.direction === "above" ? "above" : "below", cutoff: parseNum(c.cutoff, `criterion ${i + 1} cutoff`) };
      } else {
        let points: unknown;
        try {
          points = JSON.parse(c.breakpoints);
        } catch {
          throw new Error(`criterion ${i + 1} breakpoints are not valid JSON (expected [[value, score], ...])`);
        }
        base.scoring = { type: "breakpoints", points };
      }
      return base;
    });
  }

  function runSuitability() {
    let payload: Record<string, unknown>;
    try {
      payload = { action: "suitability", geojson: parseJson(suitFcText, "suitability GeoJSON"), criteria: buildCriteriaPayload() };
    } catch (e) {
      toast({ title: "Input error", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      return;
    }
    setBusy(true);
    setSuitabilityErr(null);
    postJson(payload)
      .then((b) => setSuitability(b as unknown as SuitabilityResp))
      .catch((e) => {
        setSuitability(null);
        setSuitabilityErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  function runCatchment() {
    let payload: Record<string, unknown>;
    try {
      payload = {
        action: "catchment",
        stations: parseRows(stationsText, 3, "named"),
        parcelsGeojson: parseJson(catchParcelsText, "catchment parcels GeoJSON"),
        walkSpeedMs: parseNum(walkSpeed, "walk speed"),
        minutesBands: bandsText.split(",").map((s, i) => parseNum(s, `band ${i + 1}`)),
        networkFactor: parseNum(netFactor, "network factor"),
      };
    } catch (e) {
      toast({ title: "Input error", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      return;
    }
    setBusy(true);
    setCatchmentErr(null);
    postJson(payload)
      .then((b) => setCatchment(b as unknown as CatchmentResp))
      .catch((e) => {
        setCatchment(null);
        setCatchmentErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  function runSubdivide() {
    let payload: Record<string, unknown>;
    try {
      payload = {
        action: "subdivide",
        parcel: parseJson(parcelText, "parcel GeoJSON"),
        bearingDeg: parseNum(subBearing, "bearing"),
        minFrontageM: parseNum(subMinFrontage, "min frontage"),
        minLotAreaM2: parseNum(subMinArea, "min lot area"),
      };
      if (subMode === "count") payload.count = parseNum(subCount, "count");
      if (subMode === "frontage") payload.requestedFrontageM = parseNum(subFrontage, "requested frontage");
      if (subMode === "target") payload.targetLotAreaM2 = parseNum(subTarget, "target lot area");
    } catch (e) {
      toast({ title: "Input error", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      return;
    }
    setBusy(true);
    setSubdivideErr(null);
    postJson(payload)
      .then((b) => setSubdivide(b as unknown as SubdivideResp))
      .catch((e) => {
        setSubdivide(null);
        setSubdivideErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setBusy(false));
  }

  // --- schematic projection helpers (local equirectangular meters) ---
  function projectLocal(lat: number, lon: number, lat0: number, lon0: number): [number, number] {
    return [(lon - lon0) * M_PER_DEG * Math.cos((lat0 * Math.PI) / 180), (lat - lat0) * M_PER_DEG];
  }

  const BINDING_COLORS: Record<string, string> = {
    far: "border-sky-700 bg-sky-950/40 text-sky-200",
    coverage_height: "border-amber-700 bg-amber-950/40 text-amber-200",
    both: "border-violet-700 bg-violet-950/40 text-violet-200",
    none: "border-zinc-700 bg-zinc-900/60 text-zinc-300",
  };
  const BINDING_LABELS: Record<string, string> = {
    far: "FAR binds",
    coverage_height: "coverage x height envelope binds",
    both: "FAR and coverage x height bind equally",
    none: "no buildable floor area",
  };

  const maxSum = suitability ? Math.max(...suitability.parcels.map((p) => p.weightedSum), 1e-12) : 1;

  // catchment schematic frame: station circles plus only the parcels the
  // circles can actually reach (a far parcel would shrink the rings to slivers)
  let cFrame: { lat0: number; lon0: number; minX: number; minY: number; maxX: number; maxY: number; rMax: number; drawnParcels: { name: string; areaM2: number; ring: LatLon[] }[] } | null = null;
  if (catchment && catchment.stations.length > 0) {
    const s0 = catchment.stations[0];
    const rMax = Math.max(...catchment.params.radiiPerBandM);
    const stationXY = catchment.stations.map((s) => projectLocal(s.lat, s.lon, s0.lat, s0.lon));
    const drawnParcels = catchment.parcels
      .filter((p) =>
        p.ring.some((v) => stationXY.some(([sx, sy]) => {
          const [vx, vy] = projectLocal(v.lat, v.lon, s0.lat, s0.lon);
          return Math.hypot(vx - sx, vy - sy) <= rMax;
        }))
      )
      .map((p) => ({ name: p.name, areaM2: p.areaM2, ring: p.ring }));
    const pts: [number, number][] = [...stationXY];
    for (const p of drawnParcels) {
      for (const v of p.ring) pts.push(projectLocal(v.lat, v.lon, s0.lat, s0.lon));
    }
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    cFrame = {
      lat0: s0.lat,
      lon0: s0.lon,
      minX: Math.min(...xs) - rMax,
      minY: Math.min(...ys) - rMax,
      maxX: Math.max(...xs) + rMax,
      maxY: Math.max(...ys) + rMax,
      rMax,
      drawnParcels,
    };
  }

  function catchScale(): number {
    if (!cFrame) return 1;
    const w = Math.max(1e-9, cFrame.maxX - cFrame.minX);
    const h = Math.max(1e-9, cFrame.maxY - cFrame.minY);
    return Math.min(300 / w, 210 / h);
  }

  function catchSvg(x: number, y: number): [number, number] {
    if (!cFrame) return [0, 0];
    const scale = catchScale();
    return [12 + (x - cFrame.minX) * scale, 222 - (y - cFrame.minY) * scale];
  }

  // subdivide schematic frame over lot polygons and parcel extent
  let sFrame: { minX: number; minY: number; maxX: number; maxY: number } | null = null;
  if (subdivide && subdivide.lots.length > 0) {
    const all = subdivide.lots.flatMap((l) => l.polygon);
    const proj0 = all[0] ?? null;
    if (proj0) {
      const pts = all.map((p) => projectLocal(p.lat, p.lon, proj0.lat, proj0.lon));
      sFrame = {
        minX: Math.min(...pts.map((p) => p[0])),
        maxX: Math.max(...pts.map((p) => p[0])),
        minY: Math.min(...pts.map((p) => p[1])),
        maxY: Math.max(...pts.map((p) => p[1])),
      };
    }
  }

  function subSvg(lat: number, lon: number): [number, number] {
    if (!sFrame) return [0, 0];
    const proj0 = subdivide!.lots[0].polygon[0];
    const [x, y] = projectLocal(lat, lon, proj0.lat, proj0.lon);
    const w = Math.max(1e-9, sFrame.maxX - sFrame.minX);
    const h = Math.max(1e-9, sFrame.maxY - sFrame.minY);
    const scale = Math.min(290 / w, 200 / h);
    return [15 + (x - sFrame.minX) * scale, 210 - (y - sFrame.minY) * scale];
  }

  const parcelPanel = (
    <div className="grid gap-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs text-zinc-400" htmlFor="urban-parcel">
          Parcel GeoJSON (FeatureCollection, Feature or Polygon; first polygon exterior ring is used)
        </label>
        <Button size="sm" variant="ghost" className="h-7 border border-zinc-800 px-2 text-xs" onClick={() => setParcelText(CLIFTON_PARCEL_SAMPLE)} aria-label="load sample Clifton parcel">
          Load Clifton sample
        </Button>
      </div>
      <Textarea
        id="urban-parcel"
        className="mt-1 min-h-32 font-mono text-xs"
        aria-label="parcel GeoJSON"
        value={parcelText}
        onChange={(e) => setParcelText(e.target.value)}
      />
      <p className="text-xs text-zinc-600">Editable sample: approximate block outline near Clifton Block 5, Karachi (about 180 x 120 m), not a cadastral record.</p>
    </div>
  );

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="urban planning tool tabs">
        {TABS.map((t) => (
          <Button
            key={t}
            size="sm"
            variant={tab === t ? "default" : "outline"}
            role="tab"
            aria-selected={tab === t}
            aria-label={`${t} tool tab`}
            onClick={() => setTab(t)}
          >
            {t}
          </Button>
        ))}
      </div>

      {tab === "capacity" ? (
        <Panel title="Zoning capacity model (FAR vs coverage x height envelope, binding constraint identified)">
          <div className="grid gap-3">{parcelPanel}</div>
          <div className="mt-3 flex flex-wrap gap-2" aria-label="zoning presets">
            {ZONING_PRESETS.map((p) => (
              <Button key={p.name} size="sm" variant="ghost" className="h-7 border border-zinc-800 px-2 text-xs" onClick={() => applyPreset(p)} aria-label={`apply ${p.name}`}>
                {p.name}
              </Button>
            ))}
            <span className="self-center text-xs text-zinc-600">Editable preset values common in ordinances; not a claim about any jurisdiction.</span>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            {(
              [
                ["FAR max", zFar, setZFar, "w-20"],
                ["Coverage max %", zCov, setZCov, "w-20"],
                ["Max height m", zHeight, setZHeight, "w-20"],
                ["Floor height m", zFloorH, setZFloorH, "w-20"],
                ["Min unit m2", zUnit, setZUnit, "w-20"],
                ["Parking / unit", zParking, setZParking, "w-24"],
                ["Open space %", zOpen, setZOpen, "w-20"],
              ] as [string, string, (v: string) => void, string][]
            ).map(([label, value, setter, width]) => (
              <div key={label} className="grid gap-1">
                <label className="text-xs text-zinc-400" aria-label={label}>
                  {label}
                </label>
                <Input className={`h-9 ${width}`} inputMode="decimal" value={value} onChange={(e) => setter(e.target.value)} aria-label={label} />
              </div>
            ))}
            <div className="flex items-center gap-1 pb-0.5" role="group" aria-label="area method">
              <Button size="sm" variant={areaMethod === "geodesic" ? "default" : "outline"} onClick={() => setAreaMethod("geodesic")} aria-label="geodesic area">
                geodesic area
              </Button>
              <Button size="sm" variant={areaMethod === "planar" ? "default" : "outline"} onClick={() => setAreaMethod("planar")} aria-label="planar area">
                planar area
              </Button>
            </div>
            <Button size="sm" onClick={runCapacity} disabled={busy} aria-label="compute zoning capacity">
              {busy ? "Computing..." : "Compute"}
            </Button>
          </div>
          {capacityErr ? <ErrorBox error={capacityErr} onRetry={runCapacity} /> : null}
          {!capacity && !capacityErr ? (
            <p className="mt-3 text-sm text-zinc-500">
              Max buildable floor area is the smaller of site area x FAR and footprint x floors (floors = max height / floor height, partial top floors not counted).
              The verdict card names the binding constraint honestly.
            </p>
          ) : null}
          {capacity ? (
            <div className="mt-3 grid gap-3">
              <div className={`rounded-lg border px-4 py-3 ${BINDING_COLORS[capacity.bindingConstraint]}`} role="status" aria-label={`binding constraint: ${BINDING_LABELS[capacity.bindingConstraint]}`}>
                <p className="text-xs uppercase tracking-wider opacity-70">Binding constraint</p>
                <p className="mt-1 text-lg font-semibold">{BINDING_LABELS[capacity.bindingConstraint]}</p>
                <p className="mt-1 text-xs opacity-80">{capacity.bindingDetail}</p>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                <Stat label="Site area" value={val(capacity.siteAreaM2, 1, "m2")} sub={`${capacity.areaMethod} method`} />
                <Stat label="Max floor area" value={val(capacity.maxFloorAreaM2, 0, "m2")} sub={`FAR ${val(capacity.floorAreaFarM2, 0, "m2")} vs envelope ${val(capacity.floorAreaEnvelopeM2, 0, "m2")}`} />
                <Stat label="Max units" value={`${capacity.unitsMax} units`} sub={`at min ${capacity.zoning.minUnitAreaM2} m2/unit`} />
                <Stat label="Footprint" value={val(capacity.footprintM2, 0, "m2")} sub={`coverage ${capacity.zoning.coveragePctMax}% of site`} />
                <Stat label="Floors" value={`${capacity.floorsMax} floors`} sub={`effective ${capacity.floorsEffective}; ${capacity.zoning.maxHeightM} m at ${capacity.zoning.floorHeightM} m/floor`} />
                <Stat label="Required parking" value={`${capacity.requiredParkingSpaces} spaces`} sub={`${capacity.zoning.parkingPerUnit} per unit, whole spaces`} />
                <Stat label="Required open space" value={val(capacity.requiredOpenSpaceM2, 0, "m2")} sub={`${capacity.zoning.openSpacePct}% of site area`} />
                <Stat label="Units if FAR only" value={`${capacity.unitsIfFarOnly} units`} sub="envelope ignored" />
                <Stat label="Units if envelope only" value={`${capacity.unitsIfEnvelopeOnly} units`} sub="FAR ignored" />
                <Stat label="Parcel" value={capacity.parcelName ?? "unnamed parcel"} sub="first polygon exterior ring" />
              </div>
              {capacity.notes.map((n, i) => (
                <p key={i} className="text-xs text-amber-300/80">{n}</p>
              ))}
              <p className="text-xs text-zinc-600">{capacity.methodNote}</p>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {tab === "gravity" ? (
        <Panel title="Gravity population potential (Hansen 1959, P = sum mass / distance^alpha)">
          <div className="grid gap-2 lg:grid-cols-2">
            <div>
              <label className="text-xs text-zinc-400" htmlFor="g-dests">Destinations, one per line: name, lat, lon, mass (jobs, residents or any activity count)</label>
              <Textarea id="g-dests" className="mt-1 min-h-32 font-mono text-xs" aria-label="gravity destinations" value={gravityDests} onChange={(e) => setGravityDests(e.target.value)} />
              <p className="mt-1 text-xs text-zinc-600">Sample masses are editable placeholders for Karachi activity centers, not survey data.</p>
            </div>
            <div>
              <label className="text-xs text-zinc-400" htmlFor="g-sites">Candidate sites, one per line: name, lat, lon</label>
              <Textarea id="g-sites" className="mt-1 min-h-32 font-mono text-xs" aria-label="gravity candidate sites" value={gravitySites} onChange={(e) => setGravitySites(e.target.value)} />
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <div className="grid gap-1">
              <label className="text-xs text-zinc-400" aria-label="alpha exponent">alpha (impedance exponent)</label>
              <Input className="h-9 w-20" inputMode="decimal" aria-label="alpha exponent" value={gravityAlpha} onChange={(e) => setGravityAlpha(e.target.value)} />
            </div>
            <Button size="sm" onClick={runGravity} disabled={busy} aria-label="compute gravity potential">
              {busy ? "Computing..." : "Compute"}
            </Button>
          </div>
          {gravityErr ? <ErrorBox error={gravityErr} onRetry={runGravity} /> : null}
          {!gravity && !gravityErr ? (
            <p className="mt-3 text-sm text-zinc-500">Hansen potential: P_i = sum_j M_j / d_ij^alpha (alpha default 2.0), haversine distances; share is P_i over the sum of site potentials.</p>
          ) : null}
          {gravity ? (
            <div className="mt-3 grid gap-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <Stat label="Alpha" value={fmtNumber(gravity.alpha, 2)} sub="inverse-power impedance" />
                <Stat label="Total potential" value={fmtNumber(gravity.totalPotential, 4)} sub={`sum over ${gravity.sites.length} sites`} />
                <Stat label="Destinations" value={`${gravity.destinations.length} points`} sub={`total mass ${fmtNumber(gravity.destinations.reduce((a, d) => a + d.mass, 0), 0)}`} />
              </div>
              <div className="grid gap-1" aria-label="site potential shares">
                {gravity.sites.slice().sort((a, b) => a.rank - b.rank).map((s) => (
                  <div key={s.name} className="flex items-center gap-2 text-xs">
                    <span className="w-40 shrink-0 truncate text-zinc-300">{s.rank}. {s.name}</span>
                    <div className="h-4 min-w-0 flex-1 rounded-sm bg-zinc-950/60" aria-hidden="true">
                      <div
                        className="h-4 rounded-sm bg-sky-400/80"
                        style={{ width: `${Math.min(100, Math.max(0, s.sharePct))}%` }}
                        title={`${s.name} | potential ${fmtNumber(s.potential, 6)} | share ${fmtNumber(s.sharePct, 2)}%`}
                      />
                    </div>
                    <span className="w-14 shrink-0 text-zinc-400">{fmtNumber(s.sharePct, 1)}%</span>
                    <span className="w-56 shrink-0 text-zinc-500">
                      P {fmtNumber(s.potential, 6)}; nearest {s.nearestDestination.name} {fmtNumber(s.nearestDestination.distanceM, 0)} m
                    </span>
                  </div>
                ))}
              </div>
              <div className="rounded-md border border-zinc-800 bg-zinc-900/60 p-3" aria-label="destination table">
                <p className="text-xs font-semibold text-zinc-300">Destinations (mass units as entered)</p>
                {gravity.destinations.map((d, i) => (
                  <div key={i} className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-zinc-400">
                    <span className="text-zinc-300">{d.name}</span>
                    <span>{d.lat.toFixed(5)}, {d.lon.toFixed(5)}</span>
                    <span>mass {fmtNumber(d.mass, 0)}</span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-zinc-600">{gravity.methodNote}</p>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {tab === "suitability" ? (
        <Panel title="Weighted overlay suitability (min-max, threshold or breakpoint scoring; weighted sum and product)">
          <div className="grid gap-1">
            <label className="text-xs text-zinc-400" htmlFor="suit-fc">Parcels GeoJSON FeatureCollection: each feature needs the criterion attributes as numbers and a name property</label>
            <Textarea id="suit-fc" className="min-h-40 font-mono text-xs" aria-label="suitability parcels GeoJSON" value={suitFcText} onChange={(e) => setSuitFcText(e.target.value)} />
            <p className="text-xs text-zinc-600">Editable sample: four hypothetical Clifton-area blocks; attribute values are illustrative, not survey data.</p>
          </div>
          <div className="mt-3 grid gap-2" aria-label="criteria editor">
            {criteria.map((c, i) => (
              <div key={i} className="rounded-md border border-zinc-800 bg-zinc-900/60 p-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Input className="h-8 w-36" aria-label={`criterion ${i + 1} attribute`} placeholder="attribute" value={c.attribute} onChange={(e) => setCriteria(criteria.map((x, xi) => (xi === i ? { ...x, attribute: e.target.value } : x)))} />
                  <div className="flex w-56 items-center gap-2" aria-label={`criterion ${i + 1} weight slider`}>
                    <Slider
                      min={0}
                      max={1}
                      step={0.01}
                      value={[c.weight]}
                      onValueChange={(v: number[]) => setCriteria(criteria.map((x, xi) => (xi === i ? { ...x, weight: v[0] ?? 0 } : x)))}
                      aria-label={`criterion ${i + 1} weight`}
                    />
                    <span className="w-10 text-right text-xs text-zinc-300">{fmtNumber(c.weight, 2)}</span>
                  </div>
                  <select
                    className="h-8 rounded-md border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-200"
                    aria-label={`criterion ${i + 1} scoring type`}
                    value={c.type}
                    onChange={(e) => setCriteria(criteria.map((x, xi) => (xi === i ? { ...x, type: e.target.value as CriterionUi["type"] } : x)))}
                  >
                    <option value="minmax">min-max</option>
                    <option value="threshold">threshold</option>
                    <option value="breakpoints">breakpoints</option>
                  </select>
                  {c.type === "minmax" || c.type === "threshold" ? (
                    <select
                      className="h-8 rounded-md border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-200"
                      aria-label={`criterion ${i + 1} direction`}
                      value={c.direction}
                      onChange={(e) => setCriteria(criteria.map((x, xi) => (xi === i ? { ...x, direction: e.target.value } : x)))}
                    >
                      {c.type === "minmax" ? (
                        <>
                          <option value="higher">higher is better</option>
                          <option value="lower">lower is better</option>
                        </>
                      ) : (
                        <>
                          <option value="above">score 1 at or above cutoff</option>
                          <option value="below">score 1 at or below cutoff</option>
                        </>
                      )}
                    </select>
                  ) : null}
                  {c.type === "threshold" ? (
                    <Input className="h-8 w-24" inputMode="decimal" aria-label={`criterion ${i + 1} cutoff`} placeholder="cutoff" value={c.cutoff} onChange={(e) => setCriteria(criteria.map((x, xi) => (xi === i ? { ...x, cutoff: e.target.value } : x)))} />
                  ) : null}
                  {c.type === "breakpoints" ? (
                    <Input className="h-8 w-64 font-mono text-xs" aria-label={`criterion ${i + 1} breakpoints JSON`} placeholder="[[0,0],[50,0.5],[100,1]]" value={c.breakpoints} onChange={(e) => setCriteria(criteria.map((x, xi) => (xi === i ? { ...x, breakpoints: e.target.value } : x)))} />
                  ) : null}
                  <Button size="sm" variant="ghost" className="h-8 border border-zinc-800 px-2 text-xs" onClick={() => setCriteria(criteria.filter((_, xi) => xi !== i))} aria-label={`remove criterion ${i + 1}`} disabled={criteria.length <= 1}>
                    remove
                  </Button>
                </div>
              </div>
            ))}
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setCriteria([...criteria, { attribute: "attribute", weight: 0.2, type: "minmax", direction: "higher", cutoff: "", breakpoints: "" }])} aria-label="add criterion">
                add criterion
              </Button>
              <Button size="sm" onClick={runSuitability} disabled={busy} aria-label="compute suitability">
                {busy ? "Computing..." : "Compute"}
              </Button>
            </div>
          </div>
          {suitabilityErr ? <ErrorBox error={suitabilityErr} onRetry={runSuitability} /> : null}
          {suitability ? (
            <div className="mt-3 grid gap-3">
              <svg viewBox={`0 0 320 ${suitability.parcels.length * 22 + 10}`} className="w-full rounded-md border border-zinc-800 bg-zinc-950/60" role="img" aria-label="suitability weighted sum ranking bars">
                {suitability.parcels.slice().sort((a, b) => a.rank - b.rank).map((p, i) => (
                  <g key={p.name}>
                    <text x="6" y={i * 22 + 15} className="fill-zinc-300 text-[9px]">
                      {p.rank}. {p.name}
                    </text>
                    <rect x="150" y={i * 22 + 6} width={Math.max(2, (p.weightedSum / maxSum) * 160)} height="12" className={LOT_FILLS[i % LOT_FILLS.length].split(" ")[0]} stroke="none">
                      <title>{`${p.name}: weighted sum ${fmtNumber(p.weightedSum, 4)}, product ${p.weightedProduct === null ? "n/a" : fmtNumber(p.weightedProduct, 4)}, rank ${p.rank}`}</title>
                    </rect>
                    <text x="316" textAnchor="end" y={i * 22 + 15} className="fill-zinc-500 text-[9px]">
                      {fmtNumber(p.weightedSum, 3)}
                    </text>
                  </g>
                ))}
              </svg>
              <div className="overflow-x-auto">
                <div className="grid gap-1 text-xs" aria-label="per parcel scores">
                  <div className="flex flex-wrap gap-2 text-zinc-500">
                    <span className="w-36">parcel</span>
                    {suitability.criteria.map((c) => (
                      <span key={c.attribute} className="w-28 truncate">{`${c.attribute} (${fmtNumber(c.normalizedWeight, 2)})`}</span>
                    ))}
                    <span className="w-20">sum</span>
                    <span className="w-20">product</span>
                    <span className="w-14">rank</span>
                  </div>
                  {suitability.parcels.slice().sort((a, b) => a.rank - b.rank).map((p) => (
                    <div key={p.name} className="flex flex-wrap gap-2 text-zinc-300">
                      <span className="w-36 truncate">{p.name}</span>
                      {suitability.criteria.map((c) => (
                        <span key={c.attribute} className="w-28">{fmtNumber(p.scores[c.attribute] ?? 0, 3)}</span>
                      ))}
                      <span className="w-20">{fmtNumber(p.weightedSum, 4)}</span>
                      <span className="w-20">{p.weightedProduct === null ? "n/a" : fmtNumber(p.weightedProduct, 4)}</span>
                      <span className="w-14">{p.rank}</span>
                    </div>
                  ))}
                </div>
              </div>
              {suitability.sensitivity ? (
                <div className="rounded-lg border border-violet-800 bg-violet-950/30 px-4 py-3 text-violet-200" role="status" aria-label="weight sensitivity check">
                  <p className="text-xs uppercase tracking-wider opacity-70">Weight sensitivity (top two weights swapped)</p>
                  <p className="mt-1 text-sm font-semibold">
                    {suitability.sensitivity.changed
                      ? `Top parcel changes: ${suitability.sensitivity.topBefore} becomes ${suitability.sensitivity.topAfter}; max rank shift ${suitability.sensitivity.maxRankShift}`
                      : `Rank stable: ${suitability.sensitivity.topBefore} stays first; max rank shift ${suitability.sensitivity.maxRankShift}`}
                  </p>
                  <p className="mt-1 text-xs opacity-80">Swapped weights of &quot;{suitability.sensitivity.swapped[0]}&quot; and &quot;{suitability.sensitivity.swapped[1]}&quot;. Ranks after swap: {Object.entries(suitability.sensitivity.ranksAfter).map(([n, r]) => `${n} ${r}`).join(", ")}</p>
                </div>
              ) : null}
              {suitability.notes.map((n, i) => (
                <p key={i} className="text-xs text-amber-300/80">{n}</p>
              ))}
              <p className="text-xs text-zinc-600">{suitability.methodNote}</p>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {tab === "catchment" ? (
        <Panel title="Transit catchment (circular-equivalent walk bands with street network correction)">
          <div className="grid gap-2 lg:grid-cols-2">
            <div>
              <label className="text-xs text-zinc-400" htmlFor="c-stations">Stations, one per line: name, lat, lon</label>
              <Textarea id="c-stations" className="mt-1 min-h-24 font-mono text-xs" aria-label="transit stations" value={stationsText} onChange={(e) => setStationsText(e.target.value)} />
            </div>
            <div>
              <label className="text-xs text-zinc-400" htmlFor="c-parcels">Catchment parcels GeoJSON (properties.name, properties.popPerHa persons per hectare)</label>
              <Textarea id="c-parcels" className="mt-1 min-h-24 font-mono text-xs" aria-label="catchment parcels GeoJSON" value={catchParcelsText} onChange={(e) => setCatchParcelsText(e.target.value)} />
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            {(
              [
                ["Walk speed m/s", walkSpeed, setWalkSpeed, "w-24"],
                ["Bands (min, comma list)", bandsText, setBandsText, "w-36"],
                ["Network factor (0, 1]", netFactor, setNetFactor, "w-24"],
              ] as [string, string, (v: string) => void, string][]
            ).map(([label, value, setter, width]) => (
              <div key={label} className="grid gap-1">
                <label className="text-xs text-zinc-400" aria-label={label}>
                  {label}
                </label>
                <Input className={`h-9 ${width}`} inputMode="decimal" value={value} onChange={(e) => setter(e.target.value)} aria-label={label} />
              </div>
            ))}
            <Button size="sm" onClick={runCatchment} disabled={busy} aria-label="compute catchment">
              {busy ? "Computing..." : "Compute"}
            </Button>
          </div>
          {catchmentErr ? <ErrorBox error={catchmentErr} onRetry={runCatchment} /> : null}
          {!catchment && !catchmentErr ? (
            <p className="mt-3 text-sm text-zinc-500">
              Band radius = walk speed x minutes x 60 x network factor (defaults 1.2 m/s, 5/10/15 min, 0.75 circuity heuristic). Parcel areas inside each band come from
              Sutherland-Hodgman clipping against a 72-gon circle approximation; this is not a street-network routing analysis.
            </p>
          ) : null}
          {catchment && cFrame ? (
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <svg viewBox="0 0 324 234" className="w-full rounded-md border border-zinc-800 bg-zinc-950/60" role="img" aria-label="catchment rings schematic with reachable parcels">
                {[...catchment.params.radiiPerBandM].reverse().map((r, ri) => {
                  const [cx, cy] = catchSvg(0, 0);
                  return (
                    <circle key={ri} cx={cx} cy={cy} r={Math.max(1, r * catchScale())} className="fill-none stroke-sky-500/60" strokeDasharray="4 3">
                      <title>{`band radius ${fmtNumber(r, 0)} m from ${catchment.stations[0].name}`}</title>
                    </circle>
                  );
                })}
                {cFrame.drawnParcels.map((p, pi) => (
                  <polygon key={pi} points={p.ring.map((v) => catchSvg(...projectLocal(v.lat, v.lon, cFrame!.lat0, cFrame!.lon0)).join(",")).join(" ")} className="fill-emerald-500/20 stroke-emerald-400 stroke-1">
                    <title>{p.name}: {fmtNumber(p.areaM2, 0)} m2</title>
                  </polygon>
                ))}
                {catchment.stations.map((s, si) => {
                  const [x, y] = catchSvg(...projectLocal(s.lat, s.lon, cFrame.lat0, cFrame.lon0));
                  return (
                    <g key={si}>
                      <circle cx={x} cy={y} r="4" className="fill-zinc-100" />
                      <text x={x + 6} y={y + 3} className="fill-zinc-100 text-[9px]">{s.name}</text>
                    </g>
                  );
                })}
              </svg>
              <div className="grid gap-2">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Stat label="Walk speed" value={val(catchment.params.walkSpeedMs, 2, "m/s")} sub="planning default 1.2" />
                  <Stat label="Network factor" value={fmtNumber(catchment.params.networkFactor, 2)} sub="circuity heuristic" />
                  <Stat label="Band radii" value={catchment.params.radiiPerBandM.map((r) => fmtNumber(r, 0)).join(" / ") + " m"} sub={`bands ${catchment.params.minutesBands.join(" / ")} min`} />
                </div>
                <div className="grid gap-1 text-xs" aria-label="per station band table">
                  <div className="flex flex-wrap gap-2 text-zinc-500">
                    <span className="w-28">station</span>
                    <span className="w-16">band</span>
                    <span className="w-24">radius</span>
                    <span className="w-40">ideal band area</span>
                    <span className="w-44">in parcels</span>
                    <span>population</span>
                  </div>
                  {catchment.stations.map((s) =>
                    s.bandAreasM2.map((a, bi) => (
                      <div key={`${s.name}-${bi}`} className="flex flex-wrap gap-2 text-zinc-300">
                        <span className="w-28 truncate">{s.name}</span>
                        <span className="w-16">{catchment.params.minutesBands[bi]} min</span>
                        <span className="w-24">{fmtNumber(s.radiiM[bi], 0)} m</span>
                        <span className="w-40">{fmtNumber(s.idealBandAreasM2[bi] / 1e6, 3)} km2</span>
                        <span className="w-44">{fmtNumber(a / 1e6, 3)} km2 in parcels</span>
                        <span>{s.bandPopulations[bi] === null ? "no density input" : `${fmtNumber(s.bandPopulations[bi] as number, 0)} persons`}</span>
                      </div>
                    ))
                  )}
                </div>
                <div className="grid gap-1 text-xs" aria-label="parcel table">
                  {catchment.parcels.map((p) => (
                    <div key={p.name} className="flex flex-wrap justify-between gap-2 rounded-md border border-zinc-800 bg-zinc-900/60 px-3 py-2">
                      <span className="text-zinc-200">{p.name}</span>
                      <span className="text-zinc-400">{fmtNumber(p.areaM2, 0)} m2</span>
                      <span className="text-zinc-500">{p.convex ? "convex" : "concave"}</span>
                      <span className="text-zinc-500">{p.popPerHa === null ? "no popPerHa" : `${fmtNumber(p.popPerHa, 0)} /ha`}</span>
                      <span className="text-zinc-500">nearest {p.nearestStation} {fmtNumber(p.nearestStationDistM, 0)} m</span>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
                  <span>Dedup nearest-station population total: {catchment.totals.dedupBandPopulations[0] === null ? "no density input" : `${fmtNumber(catchment.totals.dedupPopulationTotal, 0)} persons`}</span>
                  <span>Dedup band populations: {catchment.totals.dedupBandPopulations.map((v) => (v === null ? "n/a" : fmtNumber(v, 0))).join(" / ")}</span>
                </div>
                {catchment.notes.map((n, i) => (
                  <p key={i} className="text-xs text-amber-300/80">{n}</p>
                ))}
                <p className="text-xs text-zinc-600">{catchment.methodNote}</p>
              </div>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {tab === "subdivide" ? (
        <Panel title="Parcel subdivision along a bearing (strip areas, frontage and depth checks, count optimizer)">
          <div className="grid gap-3">{parcelPanel}</div>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <div className="grid gap-1">
              <label className="text-xs text-zinc-400" aria-label="bearing">Bearing deg (division axis direction)</label>
              <Input className="h-9 w-24" inputMode="decimal" aria-label="bearing degrees" value={subBearing} onChange={(e) => setSubBearing(e.target.value)} />
            </div>
            <div className="flex items-center gap-1 pb-0.5" role="group" aria-label="subdivision mode">
              <Button size="sm" variant={subMode === "count" ? "default" : "outline"} onClick={() => setSubMode("count")} aria-label="fixed count mode">fixed count</Button>
              <Button size="sm" variant={subMode === "frontage" ? "default" : "outline"} onClick={() => setSubMode("frontage")} aria-label="requested frontage mode">requested frontage</Button>
              <Button size="sm" variant={subMode === "target" ? "default" : "outline"} onClick={() => setSubMode("target")} aria-label="target lot area optimizer mode">target area optimizer</Button>
            </div>
            {subMode === "count" ? (
              <div className="grid gap-1">
                <label className="text-xs text-zinc-400" aria-label="lot count">Lot count</label>
                <Input className="h-9 w-20" inputMode="numeric" aria-label="lot count" value={subCount} onChange={(e) => setSubCount(e.target.value)} />
              </div>
            ) : null}
            {subMode === "frontage" ? (
              <div className="grid gap-1">
                <label className="text-xs text-zinc-400" aria-label="requested frontage">Requested frontage m</label>
                <Input className="h-9 w-24" inputMode="decimal" aria-label="requested frontage meters" value={subFrontage} onChange={(e) => setSubFrontage(e.target.value)} />
              </div>
            ) : null}
            {subMode === "target" ? (
              <div className="grid gap-1">
                <label className="text-xs text-zinc-400" aria-label="target lot area">Target lot area m2</label>
                <Input className="h-9 w-24" inputMode="decimal" aria-label="target lot area square meters" value={subTarget} onChange={(e) => setSubTarget(e.target.value)} />
              </div>
            ) : null}
            <div className="grid gap-1">
              <label className="text-xs text-zinc-400" aria-label="min frontage">Min frontage m</label>
              <Input className="h-9 w-24" inputMode="decimal" aria-label="minimum frontage meters" value={subMinFrontage} onChange={(e) => setSubMinFrontage(e.target.value)} />
            </div>
            <div className="grid gap-1">
              <label className="text-xs text-zinc-400" aria-label="min lot area">Min lot area m2</label>
              <Input className="h-9 w-24" inputMode="decimal" aria-label="minimum lot area square meters" value={subMinArea} onChange={(e) => setSubMinArea(e.target.value)} />
            </div>
            <Button size="sm" onClick={runSubdivide} disabled={busy} aria-label="compute subdivision">
              {busy ? "Computing..." : "Compute"}
            </Button>
          </div>
          {subdivideErr ? <ErrorBox error={subdivideErr} onRetry={runSubdivide} /> : null}
          {!subdivide && !subdivideErr ? (
            <p className="mt-3 text-sm text-zinc-500">
              The parcel is projected to local meters (valid under 50 km scale), rotated so the bearing maps to the x axis, and cut into equal-width strips; each strip
              area is an exact half-plane clip, so irregular outlines are honored. Frontage is the strip width along the division axis; depth = area / frontage.
            </p>
          ) : null}
          {subdivide && sFrame ? (
            <div className="mt-3 grid gap-3 lg:grid-cols-2">
              <svg viewBox="0 0 320 220" className="w-full rounded-md border border-zinc-800 bg-zinc-950/60" role="img" aria-label="subdivision lot schematic">
                {subdivide.lots.map((l, li) => (
                  <polygon
                    key={li}
                    points={l.polygon.map((p) => subSvg(p.lat, p.lon).join(",")).join(" ")}
                    className={`${LOT_FILLS[li % LOT_FILLS.length]} stroke-1`}
                    fill-opacity="1"
                  >
                    <title>{`lot ${l.index}: ${fmtNumber(l.areaM2, 0)} m2, frontage ${fmtNumber(l.frontageM, 1)} m`}</title>
                  </polygon>
                ))}
                {subdivide.lots.map((l, li) => {
                  const mid = l.polygon.reduce((acc, p) => [acc[0] + p.lat / l.polygon.length, acc[1] + p.lon / l.polygon.length] as [number, number], [0, 0]);
                  const [x, y] = subSvg(mid[0], mid[1]);
                  return (
                    <text key={`t${li}`} x={x - 4} y={y + 3} className="fill-zinc-100 text-[10px]">{l.index}</text>
                  );
                })}
              </svg>
              <div className="grid gap-2">
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  <Stat label="Parcel area" value={val(subdivide.parcelAreaM2, 0, "m2")} sub="local meter shoelace" />
                  <Stat label="Lots" value={`${subdivide.count} lots`} sub={`width ${fmtNumber(subdivide.widthPerLotM, 2)} m each`} />
                  <Stat label="Extents" value={`${fmtNumber(subdivide.extentsM.alongBearingM, 1)} x ${fmtNumber(subdivide.extentsM.acrossBearingM, 1)} m`} sub={`along / across bearing ${fmtNumber(subdivide.bearingDeg, 0)} deg`} />
                  <Stat
                    label="Frontage check"
                    value={subdivide.requestedFrontageM === null ? "not requested" : `${fmtNumber(subdivide.widthPerLotM, 2)} vs ${fmtNumber(subdivide.requestedFrontageM, 2)} m`}
                    sub={subdivide.withinFrontageTolerance === null ? "frontage mode derives count" : subdivide.withinFrontageTolerance ? "within tolerance" : "outside tolerance"}
                  />
                  <Stat label="Passing minima" value={`${subdivide.lotsPassingMinima} / ${subdivide.lots.length}`} sub={`min frontage ${subdivide.minFrontageM === null ? "none" : fmtNumber(subdivide.minFrontageM, 1)} m, min area ${subdivide.minLotAreaM2 === null ? "none" : fmtNumber(subdivide.minLotAreaM2, 0)} m2`} />
                  <Stat
                    label="Optimizer"
                    value={subdivide.optimizer ? (subdivide.optimizer.bestCount > 0 ? `${subdivide.optimizer.bestCount} lots` : "no fit") : "not requested"}
                    sub={subdivide.optimizer ? `target ${fmtNumber(subdivide.optimizer.targetLotAreaM2, 0)} m2` : "target area mode"}
                  />
                </div>
                <div className="grid gap-1 text-xs" aria-label="lot table">
                  <div className="flex flex-wrap gap-2 text-zinc-500">
                    <span className="w-10">lot</span>
                    <span className="w-24">frontage</span>
                    <span className="w-24">depth</span>
                    <span className="w-28">area</span>
                    <span className="w-40">x range (m)</span>
                    <span>minima</span>
                  </div>
                  {subdivide.lots.map((l) => (
                    <div key={l.index} className="flex flex-wrap gap-2 text-zinc-300">
                      <span className="w-10">{l.index}</span>
                      <span className="w-24">{fmtNumber(l.frontageM, 2)} m</span>
                      <span className="w-24">{l.depthM === null ? "n/a" : `${fmtNumber(l.depthM, 1)} m`}</span>
                      <span className="w-28">{fmtNumber(l.areaM2, 0)} m2</span>
                      <span className="w-40 font-mono text-zinc-500">{`${fmtNumber(l.xRangeM[0], 1)} .. ${fmtNumber(l.xRangeM[1], 1)}`}</span>
                      <span className={l.passesMinima ? "text-emerald-400" : "text-red-400"}>{l.passesMinima ? "pass" : "fail"}</span>
                    </div>
                  ))}
                </div>
                {subdivide.notes.map((n, i) => (
                  <p key={i} className="text-xs text-amber-300/80">{n}</p>
                ))}
                <p className="text-xs text-zinc-600">{subdivide.methodNote}</p>
              </div>
            </div>
          ) : null}
        </Panel>
      ) : null}
    </div>
  );
}
