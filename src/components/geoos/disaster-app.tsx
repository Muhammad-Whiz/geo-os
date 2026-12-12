"use client";

// GEO OS Disaster app: department V disaster-management and emergency-response
// tools. Flood damage economics (HAZUS-style depth-damage curves), bathtub
// inundation screening with an honest connected versus naive comparison, a
// Holland (1980) cyclone wind footprint, nearest-shelter evacuation
// accessibility with a heuristic prepositioning plan and a 20-item readiness
// self-assessment all run on the server through /api/geoos/disaster. The UI
// shows API failures verbatim in a red banner and starts from an honest empty
// state; sample buttons load synthetic data that is clearly marked SAMPLE.
// Self-contained: it owns its local state and does not depend on the desktop
// store.
import { useState } from "react";
import { Panel, Stat } from "./shared-ui";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type SectionId = "floodDamage" | "inundation" | "cyclone" | "evacuation" | "readiness";

const SECTIONS: { id: SectionId; label: string; hint: string }[] = [
  { id: "floodDamage", label: "Flood damage", hint: "HAZUS-style depth-damage economics over a building inventory: per-building percent and dollar damage, aggregate exposure by occupancy and a deterministic curve sensitivity band; depth is water above the first floor" },
  { id: "inundation", label: "Inundation screening", hint: "bathtub flood screening on a DEM grid: queue-based connected flood fill from the grid boundary or spill points, reported next to naive below-threshold marking; screening only, no hydrodynamic routing" },
  { id: "cyclone", label: "Cyclone wind field", hint: "Holland (1980) parametric gradient wind with forward-motion superposition, Saffir-Simpson wind radii and per-asset category exposure; a screening footprint of a parametric storm, not a forecast" },
  { id: "evacuation", label: "Evacuation access", hint: "nearest-shelter walk times with a detour ratio, road-capacity clearing hours (800 vehicles per lane per hour planning heuristic, editable) and a greedy supply prepositioning plan explicitly labeled a heuristic" },
  { id: "readiness", label: "Readiness audit", hint: "20-item weighted self-assessment with 0 to 2 scoring per item and an internal letter grade; explicitly not a certification, accreditation or compliance verdict" },
];

type FloodType = "resOneStory" | "resMultiStory" | "commercial";
const FLOOD_TYPES: FloodType[] = ["resOneStory", "resMultiStory", "commercial"];

// ---- formatting and parsing helpers -----------------------------------------

function fmt(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return String(v ?? "-");
  if (Math.abs(v) >= 100000) return v.toLocaleString("en-US", { maximumFractionDigits: 0 });
  return String(Math.round(v * 10 ** digits) / 10 ** digits);
}

function money(v: number): string {
  return fmt(v, 0);
}

function statGrid(children: React.ReactNode): React.ReactNode {
  return <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2 lg:grid-cols-3">{children}</div>;
}

function reqNum(raw: string, name: string): number {
  const t = raw.trim();
  if (t === "") throw new Error(`${name} is required`);
  const n = Number(t);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a finite number, got "${raw}"`);
  return n;
}

function optNum(raw: string, name: string): number | undefined {
  const t = raw.trim();
  if (t === "") return undefined;
  const n = Number(t);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a finite number or blank, got "${raw}"`);
  return n;
}

function optInt(raw: string, name: string): number | undefined {
  const n = optNum(raw, name);
  if (n !== undefined && !Number.isInteger(n)) throw new Error(`${name} must be an integer, got "${raw}"`);
  return n;
}

function parseLines(text: string, label: string): { tokens: string[]; line: number }[] {
  const rows = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("#"));
  if (rows.length === 0) throw new Error(`${label}: no data lines found; enter one record per line, # starts a comment`);
  return rows.map((l, i) => ({ tokens: l.split(/[\s,]+/).filter((t) => t !== ""), line: i + 1 }));
}

// ---- response types (mirror the JSON the route spreads after ok/action) -----

type FloodRowT = { index: number; id: string; structureType: string; depthM: number; depthFt: number; damagePct: number; structureDamage: number; contentDamage: number; totalDamage: number };
type FloodByTypeT = { structureType: string; count: number; structureValueSum: number; contentValueSum: number; structureDamageSum: number; contentDamageSum: number; totalDamageSum: number; meanDamagePct: number };
type FloodDamageResponse = {
  ok: true; action: "floodDamage";
  buildingCount: number; depthSource: "uniform" | "per-building"; uniformDepthM: number | null;
  perBuilding: FloodRowT[]; byType: FloodByTypeT[];
  structureDamageTotal: number; contentDamageTotal: number; totalDamage: number; exposureTotal: number; damageRatioPct: number;
  sensitivity: { band: number; lowTotal: number; highTotal: number; lowRatioPct: number; highRatioPct: number };
  citation: string; note: string;
};

type InundStatsT = { cells: number; areaM2: number; depthMinM: number | null; depthMeanM: number | null; depthMaxM: number | null };
type InundationResponse = {
  ok: true; action: "inundation";
  rows: number; cols: number; cellSizeM: number; origin: { lat: number; lon: number }; waterLevelM: number; mode: "boundary" | "spill";
  spillPoints: { row: number; col: number }[]; nodataCells: number;
  connected: InundStatsT; naive: InundStatsT;
  isolatedBelowWaterCells: number;
  isolatedSample: { row: number; col: number; elevM: number; depthIfFilledM: number }[];
  floodedFlags: boolean[]; naiveFlags: boolean[]; depthMap: (number | null)[];
  inventory: { id: string; row: number; col: number; insideGrid: boolean; cellElevM: number | null; flooded: boolean; depthM: number | null }[];
  affectedInventoryCount: number; note: string;
};

type CycloneResponse = {
  ok: true; action: "cyclone";
  center: { lat: number; lon: number }; centralPressureHpa: number; ambientPressureHpa: number; pressureDeficitHpa: number;
  radiusMaxWindKm: number; forwardSpeedKmh: number; headingDeg: number; latitudeDeg: number; coriolisF: number; shapeB: number; rhoAirKgM3: number;
  hemisphere: "north" | "south"; vortexMaxKmh: number; combinedMaxKmh: number;
  gridMaxKmh: number; gridMaxRow: number; gridMaxCol: number;
  grid: { n: number; spacingKm: number; valuesKmh: number[]; centerRow: number; centerCol: number };
  windRadiiKm: { thresholdKmh: number; label: string; radiusKm: number | null }[];
  destructiveWindRadiusKm: number | null;
  azimuthProbe: { label: string; azimuthDeg: number; windAtRmKmh: number; radius119Km: number | null }[];
  categories: { name: string; minKmh: number; maxKmh: number | null; count: number }[];
  inventory: { index: number; id: string | null; lat: number; lon: number; distanceKm: number; bearingDeg: number; windKmh: number; category: string }[];
  saffirNote: string; note: string;
};

type EvacOutcomeT = { id: string; persons: number; nearestShelterId: string; straightKm: number; detourKm: number; travelTimeMin: number; reachable: boolean };
type EvacuationResponse = {
  ok: true; action: "evacuation";
  totalPersons: number; totalShelterCapacity: number; capacityAdequate: boolean;
  walkSpeedKmh: number; detourRatio: number; thresholdMin: number;
  perPoint: EvacOutcomeT[]; underserved: EvacOutcomeT[];
  shelters: { id: string; capacity: number; naiveNearestPersons: number; overloaded: boolean; utilization: number | null }[];
  lanes: number; personsPerVehicle: number; roadCapacityVehPerLaneHour: number;
  vehiclesNeeded: number; clearingHours: number;
  prepositioning: {
    ran: boolean;
    allocations: { supplyId: string; demandId: string; tons: number; distanceKm: number; tonKm: number }[];
    supplies: { id: string; tonsAvailable: number; tonsPlaced: number; tonsRemaining: number }[];
    demands: { id: string; tonsNeeded: number; tonsReceived: number; tonsUnmet: number }[];
    placedTons: number; unmetTons: number; totalTonKm: number;
  } | null;
  note: string;
};

type ReadinessResponse = {
  ok: true; action: "readiness";
  itemCount: number; weightSum: number; maxPoints: number; earnedPoints: number; scorePct: number; grade: string;
  gradeScale: { grade: string; minPct: number }[];
  items: { id: string; label: string; weight: number; score: number; contribution: number; maxContribution: number; gap: number }[];
  criticalGaps: { id: string; label: string; weight: number }[];
  partialItems: { id: string; label: string; weight: number }[];
  note: string;
};

type DisasterResult = FloodDamageResponse | InundationResponse | CycloneResponse | EvacuationResponse | ReadinessResponse;

// ---- editable table row state ------------------------------------------------

type InvRow = { id: string; structureType: FloodType; structureValue: string; contentValue: string; firstFloorElevM: string; depthM: string };
type CoordRow = { id: string; lat: string; lon: string; qty: string };

function blankInvRow(): InvRow {
  return { id: "", structureType: "resOneStory", structureValue: "", contentValue: "", firstFloorElevM: "", depthM: "" };
}
function blankCoordRow(): CoordRow {
  return { id: "", lat: "", lon: "", qty: "" };
}

// ---- SAMPLE data (synthetic, honestly labeled) -------------------------------
// Karachi coastal setting; every value below is synthetic test data, not
// survey data, not a forecast and not an official record.

const SAMPLE_FLOOD_ROWS: InvRow[] = [
  { id: "KCH-01", structureType: "resOneStory", structureValue: "95000", contentValue: "38000", firstFloorElevM: "1.6", depthM: "1.9" },
  { id: "KCH-02", structureType: "resOneStory", structureValue: "120000", contentValue: "45000", firstFloorElevM: "2.1", depthM: "1.2" },
  { id: "KCH-03", structureType: "resMultiStory", structureValue: "240000", contentValue: "88000", firstFloorElevM: "2.6", depthM: "0.7" },
  { id: "KCH-04", structureType: "resMultiStory", structureValue: "260000", contentValue: "95000", firstFloorElevM: "3.0", depthM: "0.3" },
  { id: "KCH-05", structureType: "commercial", structureValue: "780000", contentValue: "260000", firstFloorElevM: "1.4", depthM: "2.6" },
  { id: "KCH-06", structureType: "commercial", structureValue: "540000", contentValue: "190000", firstFloorElevM: "1.9", depthM: "1.5" },
  { id: "KCH-07", structureType: "resOneStory", structureValue: "88000", contentValue: "32000", firstFloorElevM: "1.2", depthM: "2.8" },
  { id: "KCH-08", structureType: "resMultiStory", structureValue: "210000", contentValue: "76000", firstFloorElevM: "3.4", depthM: "0.0" },
];

// 12 rows by 14 columns, 50 m cells. The west edge is the sea, a creek crosses
// row 6, and an enclosed polder sits at rows 3 to 5, columns 8 to 9: the polder
// is below the water level but has no connection to the boundary, which makes
// the connected versus naive difference visible.
const SAMPLE_DEM: (number | null)[][] = [
  [1.2, 1.4, 1.8, 2.6, 3.2, 3.4, 3.6, 3.8, 4.0, 4.2, 4.4, 4.6, null, null],
  [0.8, 1.0, 1.6, 2.8, 3.2, 3.4, 3.6, 3.8, 4.0, 4.2, 4.4, 4.6, 4.8, null],
  [0.6, 0.9, 1.5, 2.2, 3.0, 3.4, 3.6, 3.8, 4.0, 4.2, 4.4, 4.6, 4.8, 5.0],
  [0.5, 0.8, 1.4, 2.4, 3.2, 3.5, 3.7, 3.9, 2.0, 1.9, 4.2, 4.6, 4.8, 5.0],
  [0.4, 0.7, 1.3, 2.4, 3.2, 3.5, 3.7, 3.9, 2.1, 1.8, 4.2, 4.6, 4.8, 5.0],
  [0.5, 0.8, 1.4, 2.5, 3.3, 3.5, 3.7, 3.9, 1.9, 2.0, 4.2, 4.6, 4.8, 5.0],
  [0.3, 0.5, 1.2, 1.5, 1.8, 2.1, 3.0, 3.4, 3.6, 3.8, 4.0, 4.4, 4.6, 4.8],
  [0.4, 0.6, 1.3, 2.6, 3.1, 3.4, 3.5, 3.7, 3.9, 4.0, 4.2, 4.6, 4.8, 5.0],
  [0.5, 0.9, 1.6, 2.9, 3.3, 3.6, 3.8, 4.0, 4.2, 4.4, 4.6, 4.8, 5.0, 5.2],
  [0.7, 1.1, 1.8, 3.1, 3.5, 3.8, 4.0, 4.2, 4.4, 4.6, 4.8, 5.4, 5.6, 5.8],
  [0.9, 1.4, 2.0, 3.3, 3.7, 4.0, 4.2, 4.4, 4.6, 4.8, 5.0, 5.4, 5.6, 5.8],
  [1.1, 1.6, 2.2, 3.5, 3.9, 4.2, 4.4, 4.6, 4.8, 5.0, 5.2, 5.6, 5.8, 6.0],
];
const SAMPLE_DEM_JSON = "[\n" + SAMPLE_DEM.map((r) => "  [" + r.map((v) => (v === null ? "null" : String(v))).join(", ") + "]").join(",\n") + "\n]";

const SAMPLE_INUNDATION_INVENTORY = "# id lat lon (SAMPLE synthetic assets)\nW1 24.79910 67.04148\nW2 24.79729 67.04099\nW3 24.79729 67.04247\nW4 24.79819 67.04400\nW5 24.79593 67.04544";

const SAMPLE_EVAC_POINTS: CoordRow[] = [
  { id: "P1", lat: "24.8420", lon: "67.0700", qty: "1200" },
  { id: "P2", lat: "24.8451", lon: "67.0742", qty: "900" },
  { id: "P3", lat: "24.8398", lon: "67.0655", qty: "1500" },
  { id: "P4", lat: "24.8610", lon: "67.0780", qty: "800" },
  { id: "P5", lat: "24.8632", lon: "67.0811", qty: "650" },
  { id: "P6", lat: "24.8200", lon: "67.1000", qty: "1100" },
];
const SAMPLE_EVAC_SHELTERS: CoordRow[] = [
  { id: "S1", lat: "24.8450", lon: "67.0700", qty: "3000" },
  { id: "S2", lat: "24.8620", lon: "67.0790", qty: "1500" },
  { id: "S3", lat: "24.8210", lon: "67.0980", qty: "1800" },
];
const SAMPLE_EVAC_SUPPLIES: CoordRow[] = [
  { id: "SUP-1", lat: "24.8300", lon: "67.0500", qty: "120" },
  { id: "SUP-2", lat: "24.8700", lon: "67.0900", qty: "90" },
];
const SAMPLE_EVAC_DEMANDS: CoordRow[] = [
  { id: "D-1", lat: "24.8450", lon: "67.0700", qty: "100" },
  { id: "D-2", lat: "24.8620", lon: "67.0790", qty: "60" },
  { id: "D-3", lat: "24.8210", lon: "67.0980", qty: "80" },
];

const CYCLONE_ASSETS_SAMPLE = "# id lat lon (SAMPLE synthetic assets)\nport 24.8400 67.0300\nairport 24.9060 67.1600\nhospital 24.8700 67.0500\npowerplant 24.7500 67.0100\nfishharbor 24.8150 66.9950";

// ---- readiness checklist (labels mirror the server defaults, weights sum to 100)

const READINESS_INPUTS: { id: string; label: string; weight: number }[] = [
  { id: "hazardId", label: "Multi-hazard identification and risk assessment is current", weight: 6 },
  { id: "warningSystems", label: "Warning systems reach the whole exposed population", weight: 8 },
  { id: "alertChannels", label: "Redundant alert channels are tested on schedule", weight: 5 },
  { id: "evacRoutes", label: "Evacuation routes are mapped, signed and drilled", weight: 6 },
  { id: "shelters", label: "Shelter capacity and access are verified", weight: 7 },
  { id: "drills", label: "Evacuation drills were held in the last 12 months", weight: 5 },
  { id: "comms", label: "Backup communications work independent of grid and cell", weight: 5 },
  { id: "eoc", label: "Emergency operations center is staffed with current SOPs", weight: 5 },
  { id: "medicalSurge", label: "Medical surge plan has casualty thresholds and staffing", weight: 5 },
  { id: "powerBackup", label: "Backup power for critical facilities is tested", weight: 5 },
  { id: "water", label: "Emergency water supply covers 72 hours", weight: 4 },
  { id: "fuel", label: "Emergency fuel reserves cover generators and vehicles", weight: 4 },
  { id: "stockpiles", label: "Relief stockpiles are prepositioned and rotated", weight: 6 },
  { id: "transport", label: "Transportation agreements cover assets and fuel movement", weight: 4 },
  { id: "mutualAid", label: "Mutual aid agreements are signed and exercised", weight: 4 },
  { id: "vulnerablePop", label: "Vulnerable population registry is maintained", weight: 5 },
  { id: "criticalFacilities", label: "Critical facilities are screened against the hazards", weight: 4 },
  { id: "floodDefenses", label: "Flood defenses are inspected and maintained", weight: 4 },
  { id: "debris", label: "Debris removal capacity is contracted", weight: 3 },
  { id: "afterAction", label: "After-action reviews produce tracked fixes", weight: 5 },
];

// UI-side grouping of the 20 server items; every id appears exactly once.
const READY_GROUPS: { label: string; ids: string[] }[] = [
  { label: "Risk and planning", ids: ["hazardId", "evacRoutes", "vulnerablePop", "criticalFacilities", "floodDefenses"] },
  { label: "Resources and logistics", ids: ["shelters", "medicalSurge", "powerBackup", "water", "fuel", "stockpiles", "transport", "mutualAid", "debris"] },
  { label: "Warning and communications", ids: ["warningSystems", "alertChannels", "comms", "eoc"] },
  { label: "Drills and review", ids: ["drills", "afterAction"] },
];

// ---- wind field colors (Saffir-Simpson bins, NOAA NWS boundaries) ------------

const WIND_COLORS: { label: string; maxKmh: number | null; fill: string; chip: string }[] = [
  { label: "tropical depression, below 63 km/h", maxKmh: 63, fill: "#3f3f46", chip: "bg-[#3f3f46]" },
  { label: "tropical storm, 63 to 119 km/h", maxKmh: 119, fill: "#0d9488", chip: "bg-[#0d9488]" },
  { label: "category 1, 119 to 154 km/h", maxKmh: 154, fill: "#facc15", chip: "bg-[#facc15]" },
  { label: "category 2, 154 to 178 km/h", maxKmh: 178, fill: "#f59e0b", chip: "bg-[#f59e0b]" },
  { label: "category 3, 178 to 209 km/h", maxKmh: 209, fill: "#f97316", chip: "bg-[#f97316]" },
  { label: "category 4, 209 to 252 km/h", maxKmh: 252, fill: "#ef4444", chip: "bg-[#ef4444]" },
  { label: "category 5, 252 km/h and above", maxKmh: null, fill: "#b91c1c", chip: "bg-[#b91c1c]" },
];

function windFill(kmh: number): string {
  for (const c of WIND_COLORS) {
    if (c.maxKmh === null || kmh < c.maxKmh) return c.fill;
  }
  return WIND_COLORS[WIND_COLORS.length - 1].fill;
}

// ---- small shared pieces ------------------------------------------------------

function Note({ text, label }: { text: string; label: string }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-xs text-zinc-400 break-words" aria-label={label}>
      {text}
    </div>
  );
}

function SampleTag({ text }: { text: string }) {
  return (
    <div className="rounded-md border border-amber-800/60 bg-amber-950/20 px-2.5 py-1.5 text-xs text-amber-200/90" aria-label="sample data notice">
      <span className="font-semibold text-amber-300">SAMPLE: </span>
      {text}
    </div>
  );
}

function InundationMap({ rows, cols, flags, overFlags, depthMap, title, ariaLabel }: { rows: number; cols: number; flags: boolean[]; overFlags?: boolean[]; depthMap: (number | null)[]; title: string; ariaLabel: string }) {
  const cell = 16;
  return (
    <div className="min-w-0">
      <div className="text-xs uppercase tracking-wider text-zinc-500">{title}</div>
      <svg
        viewBox={`0 0 ${cols * cell} ${rows * cell}`}
        width={cols * cell}
        height={rows * cell}
        role="img"
        aria-label={ariaLabel}
        className="mt-1 max-w-full rounded-md border border-zinc-800 bg-zinc-950"
        shapeRendering="crispEdges"
      >
        {flags.map((f, idx) => {
          const over = overFlags ? overFlags[idx] && !f : false;
          const fill = f ? "#38bdf8" : over ? "#f59e0b" : "#27272a";
          const row = Math.floor(idx / cols);
          const col = idx % cols;
          const d = depthMap[idx];
          return (
            <rect key={idx} x={col * cell} y={row * cell} width={cell} height={cell} fill={fill}>
              <title>{`row ${row}, col ${col}: ${f ? `flooded, depth ${fmt(d, 2)} m` : over ? "naive-only: below water level but not connected" : "dry or no-data"}`}</title>
            </rect>
          );
        })}
      </svg>
    </div>
  );
}

function CycloneMap({ grid, headingDeg }: { grid: { n: number; spacingKm: number; valuesKmh: number[]; centerRow: number; centerCol: number }; headingDeg: number }) {
  const n = grid.n;
  const cell = 320 / n;
  const rad = (headingDeg * Math.PI) / 180;
  const dx = Math.sin(rad);
  const dy = -Math.cos(rad);
  const cx = (grid.centerCol + 0.5) * cell;
  const cy = (grid.centerRow + 0.5) * cell;
  const len = cell * 3.2;
  const tipX = cx + dx * len;
  const tipY = cy + dy * len;
  const px = -dy;
  const py = dx;
  const head = `${tipX},${tipY} ${tipX - dx * 9 + px * 4.5},${tipY - dy * 9 + py * 4.5} ${tipX - dx * 9 - px * 4.5},${tipY - dy * 9 - py * 4.5}`;
  return (
    <svg
      viewBox="0 0 320 320"
      width={320}
      height={320}
      role="img"
      aria-label="cyclone wind field heatmap grid, north at the top, with storm track arrow"
      className="max-w-full self-start rounded-md border border-zinc-800 bg-zinc-950"
      shapeRendering="crispEdges"
    >
      {grid.valuesKmh.map((w, idx) => {
        const row = Math.floor(idx / n);
        const col = idx % n;
        return (
          <rect key={idx} x={col * cell} y={row * cell} width={cell} height={cell} fill={windFill(w)}>
            <title>{`row ${row}, col ${col}: ${fmt(w, 1)} km/h`}</title>
          </rect>
        );
      })}
      <line x1={cx} y1={cy} x2={tipX} y2={tipY} stroke="#e4e4e7" strokeWidth={2} />
      <polygon points={head} fill="#e4e4e7" stroke="none" />
      <circle cx={cx} cy={cy} r={3} fill="#fafafa" stroke="#18181b" strokeWidth={1} />
      <text x={cx + 10} y={cy - 8} fontSize={10} fill="#e4e4e7">storm center, arrow: heading {fmt(((headingDeg % 360) + 360) % 360, 0)} deg</text>
    </svg>
  );
}

// ---- main app -----------------------------------------------------------------

export function DisasterApp() {
  const [section, setSection] = useState<SectionId>("floodDamage");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<DisasterResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // flood damage state
  const [inv, setInv] = useState<InvRow[]>([]);
  const [floodMode, setFloodMode] = useState<"uniform" | "per-building">("uniform");
  const [floodSample, setFloodSample] = useState(false);
  const [f, setF] = useState<Record<string, string>>({
    uniformDepthM: "1.5",
    sensitivityBand: "0.25",
    demJson: "",
    cellSizeM: "50",
    originLat: "24.8000",
    originLon: "67.0400",
    waterLevelM: "2.5",
    inundMode: "boundary",
    spillPoints: "",
    inundInventory: "",
    cycloneCenterLat: "24.5000",
    cycloneCenterLon: "66.8000",
    centralPressureHpa: "968",
    ambientPressureHpa: "1005",
    radiusMaxWindKm: "35",
    forwardSpeedKmh: "12",
    headingDeg: "335",
    latitudeDeg: "",
    shapeB: "",
    rhoAirKgM3: "",
    gridSizeN: "41",
    gridSpacingKm: "5",
    cycloneInventory: CYCLONE_ASSETS_SAMPLE,
    walkSpeedKmh: "5",
    detourRatio: "1.3",
    thresholdMin: "30",
    lanes: "2",
    personsPerVehicle: "3",
    roadCapacityVehPerLaneHour: "800",
  });

  // evacuation tables
  const [evacPoints, setEvacPoints] = useState<CoordRow[]>([]);
  const [evacShelters, setEvacShelters] = useState<CoordRow[]>([]);
  const [evacSupplies, setEvacSupplies] = useState<CoordRow[]>([]);
  const [evacDemands, setEvacDemands] = useState<CoordRow[]>([]);
  const [evacSampleLoaded, setEvacSampleLoaded] = useState(false);

  // readiness scores, 20 items, 0 absent, 1 partial, 2 adequate
  const [scores, setScores] = useState<number[]>(READINESS_INPUTS.map(() => 0));

  function set(key: string, v: string) {
    setF((prev) => ({ ...prev, [key]: v }));
  }

  function setInvRow(i: number, key: keyof InvRow, v: string) {
    setInv((prev) => prev.map((r, k) => (k === i ? { ...r, [key]: key === "structureType" ? (v as FloodType) : v } : r)));
  }
  function setCoordRow(rows: CoordRow[], setRows: (fn: (prev: CoordRow[]) => CoordRow[]) => void, i: number, key: keyof CoordRow, v: string) {
    setRows((prev) => prev.map((r, k) => (k === i ? { ...r, [key]: v } : r)));
  }

  const activeSection = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];

  function switchSection(id: SectionId) {
    setSection(id);
    setError(null);
    setResult(null);
  }

  function fillSample() {
    setError(null);
    setResult(null);
    if (section === "floodDamage") {
      setInv(SAMPLE_FLOOD_ROWS.map((r) => ({ ...r })));
      setFloodMode("per-building");
      setFloodSample(true);
    } else if (section === "inundation") {
      set("demJson", SAMPLE_DEM_JSON);
      set("inundInventory", SAMPLE_INUNDATION_INVENTORY);
      set("cellSizeM", "50");
      set("originLat", "24.8000");
      set("originLon", "67.0400");
      set("waterLevelM", "2.5");
      set("inundMode", "boundary");
      set("spillPoints", "");
    } else if (section === "evacuation") {
      setEvacPoints(SAMPLE_EVAC_POINTS.map((r) => ({ ...r })));
      setEvacShelters(SAMPLE_EVAC_SHELTERS.map((r) => ({ ...r })));
      setEvacSupplies(SAMPLE_EVAC_SUPPLIES.map((r) => ({ ...r })));
      setEvacDemands(SAMPLE_EVAC_DEMANDS.map((r) => ({ ...r })));
      setEvacSampleLoaded(true);
    }
  }

  function clearTables() {
    if (section === "floodDamage") {
      setInv([]);
      setFloodSample(false);
    } else if (section === "evacuation") {
      setEvacPoints([]);
      setEvacShelters([]);
      setEvacSupplies([]);
      setEvacDemands([]);
      setEvacSampleLoaded(false);
    }
  }

  function coordRows(rows: CoordRow[], label: string, qtyName: string): { id: string; lat: number; lon: number; [k: string]: string | number }[] {
    return rows.map((r, i) => {
      const id = r.id.trim();
      if (!id) throw new Error(`${label} row ${i + 1}: id is required`);
      const lat = reqNum(r.lat, `${label} row ${i + 1} lat`);
      const lon = reqNum(r.lon, `${label} row ${i + 1} lon`);
      const qty = reqNum(r.qty, `${label} row ${i + 1} ${qtyName}`);
      return { id, lat, lon, [qtyName]: qty };
    });
  }

  function buildParams(): Record<string, unknown> {
    if (section === "floodDamage") {
      const inventory = inv.map((r, i) => {
        const id = r.id.trim();
        if (!id) throw new Error(`inventory row ${i + 1}: id is required`);
        return {
          id,
          structureType: r.structureType,
          structureValue: reqNum(r.structureValue, `inventory row ${i + 1} structureValue`),
          contentValue: reqNum(r.contentValue, `inventory row ${i + 1} contentValue`),
          firstFloorElevM: reqNum(r.firstFloorElevM, `inventory row ${i + 1} firstFloorElevM`),
        };
      });
      const params: Record<string, unknown> = { inventory };
      if (floodMode === "uniform") {
        params.uniformDepthM = reqNum(f.uniformDepthM, "uniform depth (m)");
      } else {
        const depthsById: Record<string, number> = {};
        inv.forEach((r, i) => {
          const id = r.id.trim();
          if (!id) throw new Error(`inventory row ${i + 1}: id is required (used as the depth key in per-building mode)`);
          depthsById[id] = reqNum(r.depthM, `inventory row ${i + 1} flood depth`);
        });
        params.depthsById = depthsById;
      }
      const band = optNum(f.sensitivityBand, "sensitivity band");
      if (band !== undefined) params.sensitivityBand = band;
      return params;
    }

    if (section === "inundation") {
      let parsed: unknown;
      try {
        parsed = JSON.parse(f.demJson);
      } catch (e) {
        throw new Error(`DEM grid is not valid JSON: ${(e as Error).message}`);
      }
      if (!Array.isArray(parsed) || parsed.length === 0) throw new Error("DEM grid must be a non-empty JSON array of rows");
      const dem = parsed.map((row, i) => {
        if (!Array.isArray(row)) throw new Error(`DEM row ${i} must be an array of elevations (numbers or null)`);
        return row.map((v, j) => {
          if (v === null) return null;
          if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`DEM[${i}][${j}] must be a finite number or null, got ${JSON.stringify(v)}`);
          return v;
        });
      });
      const mode = f.inundMode === "spill" ? "spill" : "boundary";
      const params: Record<string, unknown> = {
        dem,
        cellSizeM: reqNum(f.cellSizeM, "cell size (m)"),
        originLat: reqNum(f.originLat, "origin latitude (deg)"),
        originLon: reqNum(f.originLon, "origin longitude (deg)"),
        waterLevelM: reqNum(f.waterLevelM, "water level (m)"),
        mode,
      };
      if (mode === "spill") {
        params.spillPoints = parseLines(f.spillPoints, "spill points").map(({ tokens, line }) => {
          if (tokens.length !== 2) throw new Error(`spill points line ${line}: expected "row col" (2 columns, 0-based grid indices), got ${tokens.length}`);
          const row = Number(tokens[0]);
          const col = Number(tokens[1]);
          if (!Number.isInteger(row) || !Number.isInteger(col)) throw new Error(`spill points line ${line}: row and col must be integers`);
          return { row, col };
        });
      }
      const invText = f.inundInventory.trim();
      if (invText !== "") {
        params.inventory = parseLines(invText, "inundation inventory").map(({ tokens, line }) => {
          if (tokens.length === 2) return { lat: reqNum(tokens[0], `inventory line ${line} lat`), lon: reqNum(tokens[1], `inventory line ${line} lon`) };
          if (tokens.length === 3) return { id: tokens[0], lat: reqNum(tokens[1], `inventory line ${line} lat`), lon: reqNum(tokens[2], `inventory line ${line} lon`) };
          throw new Error(`inundation inventory line ${line}: expected "lat lon" or "id lat lon", got ${tokens.length} columns`);
        });
      }
      return params;
    }

    if (section === "cyclone") {
      const params: Record<string, unknown> = {
        centerLat: reqNum(f.cycloneCenterLat, "center latitude (deg)"),
        centerLon: reqNum(f.cycloneCenterLon, "center longitude (deg)"),
        centralPressureHpa: reqNum(f.centralPressureHpa, "central pressure (hPa)"),
        ambientPressureHpa: reqNum(f.ambientPressureHpa, "ambient pressure (hPa)"),
        radiusMaxWindKm: reqNum(f.radiusMaxWindKm, "radius of maximum wind (km)"),
        forwardSpeedKmh: reqNum(f.forwardSpeedKmh, "forward speed (km/h)"),
        headingDeg: reqNum(f.headingDeg, "heading (deg)"),
      };
      const lat = optNum(f.latitudeDeg, "latitude for Coriolis (deg)");
      if (lat !== undefined) params.latitudeDeg = lat;
      const b = optNum(f.shapeB, "Holland B");
      if (b !== undefined) params.shapeB = b;
      const rho = optNum(f.rhoAirKgM3, "air density (kg/m3)");
      if (rho !== undefined) params.rhoAirKgM3 = rho;
      const n = optInt(f.gridSizeN, "grid size n");
      if (n !== undefined) params.gridSizeN = n;
      const spacing = optNum(f.gridSpacingKm, "grid spacing (km)");
      if (spacing !== undefined) params.gridSpacingKm = spacing;
      const invText = f.cycloneInventory.trim();
      if (invText !== "") {
        params.inventory = parseLines(invText, "cyclone inventory").map(({ tokens, line }) => {
          if (tokens.length === 2) return { lat: reqNum(tokens[0], `inventory line ${line} lat`), lon: reqNum(tokens[1], `inventory line ${line} lon`) };
          if (tokens.length === 3) return { id: tokens[0], lat: reqNum(tokens[1], `inventory line ${line} lat`), lon: reqNum(tokens[2], `inventory line ${line} lon`) };
          throw new Error(`cyclone inventory line ${line}: expected "lat lon" or "id lat lon", got ${tokens.length} columns`);
        });
      }
      return params;
    }

    if (section === "evacuation") {
      const points = coordRows(evacPoints, "population points", "persons");
      const shelters = coordRows(evacShelters, "shelters", "capacity");
      const params: Record<string, unknown> = { points, shelters };
      const walk = optNum(f.walkSpeedKmh, "walk speed (km/h)");
      if (walk !== undefined) params.walkSpeedKmh = walk;
      const detour = optNum(f.detourRatio, "detour ratio");
      if (detour !== undefined) params.detourRatio = detour;
      const threshold = optNum(f.thresholdMin, "threshold (min)");
      if (threshold !== undefined) params.thresholdMin = threshold;
      const lanes = optInt(f.lanes, "lanes");
      if (lanes !== undefined) params.lanes = lanes;
      const ppv = optNum(f.personsPerVehicle, "persons per vehicle");
      if (ppv !== undefined) params.personsPerVehicle = ppv;
      const cap = optNum(f.roadCapacityVehPerLaneHour, "road capacity (vehicles per lane per hour)");
      if (cap !== undefined) params.roadCapacityVehPerLaneHour = cap;
      const hasSupplies = evacSupplies.some((r) => r.id.trim() !== "" || r.lat.trim() !== "" || r.lon.trim() !== "" || r.qty.trim() !== "");
      const hasDemands = evacDemands.some((r) => r.id.trim() !== "" || r.lat.trim() !== "" || r.lon.trim() !== "" || r.qty.trim() !== "");
      if (hasSupplies !== hasDemands) {
        throw new Error("prepositioning needs both supplies and demands; fill both tables or leave both empty");
      }
      if (hasSupplies && hasDemands) {
        params.supplies = coordRows(evacSupplies, "supplies", "tons");
        params.demands = coordRows(evacDemands, "demands", "tons");
      }
      return params;
    }

    // readiness
    return { scores: scores.slice() };
  }

  async function run() {
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const params = buildParams();
      const res = await fetch("/api/geoos/disaster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: section, params }),
      });
      const data: unknown = await res.json();
      if (!res.ok) {
        const msg = (data as { error?: unknown }).error;
        setError(typeof msg === "string" ? msg : `HTTP ${res.status} with an unreadable error body`);
        return;
      }
      setResult(data as DisasterResult);
    } catch (e) {
      setError(`${activeSection.label} failed: ${(e as Error).message}`);
    } finally {
      setRunning(false);
    }
  }

  // ---- result rendering -------------------------------------------------------

  function floodCards(r: FloodDamageResponse): React.ReactNode {
    return (
      <div className="flex flex-col gap-3 min-w-0">
        {statGrid(
          <>
            <Stat label="Buildings assessed" value={fmt(r.buildingCount, 0)} sub={`depth source: ${r.depthSource}${r.uniformDepthM !== null ? `, ${fmt(r.uniformDepthM, 2)} m uniform` : ""}`} />
            <Stat label="Total damage" value={`${money(r.totalDamage)} USD`} sub={`${fmt(r.damageRatioPct, 2)}% of ${money(r.exposureTotal)} USD exposure`} />
            <Stat label="Structure damage" value={`${money(r.structureDamageTotal)} USD`} sub={`content ${money(r.contentDamageTotal)} USD`} />
            <Stat label="Sensitivity low" value={`${money(r.sensitivity.lowTotal)} USD`} sub={`curves scaled by 1 minus ${fmt(r.sensitivity.band, 2)}, ${fmt(r.sensitivity.lowRatioPct, 2)}% of exposure`} />
            <Stat label="Central estimate" value={`${money(r.totalDamage)} USD`} sub={`${fmt(r.damageRatioPct, 2)}% of exposure`} />
            <Stat label="Sensitivity high" value={`${money(r.sensitivity.highTotal)} USD`} sub={`curves scaled by 1 plus ${fmt(r.sensitivity.band, 2)}, ${fmt(r.sensitivity.highRatioPct, 2)}% of exposure`} />
          </>,
        )}
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="per building flood damage table">
          <div className="text-xs uppercase tracking-wider text-zinc-500">Per-building damage</div>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-xs text-zinc-300">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-2 font-medium">Building</th>
                  <th className="py-1 pr-2 font-medium">Occupancy</th>
                  <th className="py-1 pr-2 font-medium">Depth (m)</th>
                  <th className="py-1 pr-2 font-medium">Depth (ft)</th>
                  <th className="py-1 pr-2 font-medium">Damage (%)</th>
                  <th className="py-1 pr-2 font-medium">Structure (USD)</th>
                  <th className="py-1 pr-2 font-medium">Content (USD)</th>
                  <th className="py-1 font-medium">Total (USD)</th>
                </tr>
              </thead>
              <tbody>
                {r.perBuilding.map((row) => (
                  <tr key={row.id} className="border-t border-zinc-800">
                    <td className="py-1 pr-2">{row.id}</td>
                    <td className="py-1 pr-2">{row.structureType}</td>
                    <td className="py-1 pr-2">{fmt(row.depthM, 2)}</td>
                    <td className="py-1 pr-2">{fmt(row.depthFt, 2)}</td>
                    <td className="py-1 pr-2">{fmt(row.damagePct, 2)}</td>
                    <td className="py-1 pr-2">{money(row.structureDamage)}</td>
                    <td className="py-1 pr-2">{money(row.contentDamage)}</td>
                    <td className="py-1">{money(row.totalDamage)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="aggregate exposure by occupancy table">
          <div className="text-xs uppercase tracking-wider text-zinc-500">Aggregate exposure by occupancy</div>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-xs text-zinc-300">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-2 font-medium">Occupancy</th>
                  <th className="py-1 pr-2 font-medium">Buildings</th>
                  <th className="py-1 pr-2 font-medium">Structure exposure (USD)</th>
                  <th className="py-1 pr-2 font-medium">Content exposure (USD)</th>
                  <th className="py-1 pr-2 font-medium">Structure damage (USD)</th>
                  <th className="py-1 pr-2 font-medium">Content damage (USD)</th>
                  <th className="py-1 pr-2 font-medium">Total damage (USD)</th>
                  <th className="py-1 font-medium">Mean damage (%)</th>
                </tr>
              </thead>
              <tbody>
                {r.byType.map((t) => (
                  <tr key={t.structureType} className="border-t border-zinc-800">
                    <td className="py-1 pr-2">{t.structureType}</td>
                    <td className="py-1 pr-2">{fmt(t.count, 0)}</td>
                    <td className="py-1 pr-2">{money(t.structureValueSum)}</td>
                    <td className="py-1 pr-2">{money(t.contentValueSum)}</td>
                    <td className="py-1 pr-2">{money(t.structureDamageSum)}</td>
                    <td className="py-1 pr-2">{money(t.contentDamageSum)}</td>
                    <td className="py-1 pr-2">{money(t.totalDamageSum)}</td>
                    <td className="py-1">{fmt(t.meanDamagePct, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-xs text-zinc-400" aria-label="sensitivity band explanation">
          <span className="font-semibold text-zinc-300">Sensitivity band: </span>
          every curve percent scaled by (1 minus band) and (1 plus band), clamped to 0 to 100 percent, all totals recomputed. Band {fmt(r.sensitivity.band, 2)}: {money(r.sensitivity.lowTotal)} USD ({fmt(r.sensitivity.lowRatioPct, 2)}%) to {money(r.sensitivity.highTotal)} USD ({fmt(r.sensitivity.highRatioPct, 2)}%). This is a deterministic what-if band, not a published confidence interval.
        </div>
        <Note text={r.note} label="flood damage note" />
        <Note text={r.citation} label="HAZUS citation" />
      </div>
    );
  }

  function inundationCards(r: InundationResponse): React.ReactNode {
    return (
      <div className="flex flex-col gap-3 min-w-0">
        {statGrid(
          <>
            <Stat label="Connected flood cells" value={fmt(r.connected.cells, 0)} sub={`${fmt(r.connected.areaM2, 0)} m2 flood area`} />
            <Stat label="Naive below-threshold cells" value={fmt(r.naive.cells, 0)} sub={`${fmt(r.naive.areaM2, 0)} m2 if every below-water cell were flooded`} />
            <Stat label="Isolated below-water cells" value={fmt(r.isolatedBelowWaterCells, 0)} sub="marked naive-only: below water level, not connected to a seed" />
            <Stat label="Connected depth range" value={r.connected.depthMinM === null ? "no flooded cells" : `${fmt(r.connected.depthMinM, 2)} to ${fmt(r.connected.depthMaxM, 2)} m`} sub={r.connected.depthMeanM === null ? "" : `mean ${fmt(r.connected.depthMeanM, 2)} m`} />
            <Stat label="No-data cells" value={fmt(r.nodataCells, 0)} sub={`grid ${r.rows} rows by ${r.cols} cols, ${fmt(r.cellSizeM, 2)} m cells`} />
            <Stat label="Affected inventory" value={fmt(r.affectedInventoryCount, 0)} sub={`of ${fmt(r.inventory.length, 0)} inventory points inside or near the grid`} />
          </>,
        )}
        <div className="flex flex-wrap gap-4 min-w-0" aria-label="inundation maps">
          <InundationMap
            rows={r.rows}
            cols={r.cols}
            flags={r.floodedFlags}
            depthMap={r.depthMap}
            title="Connected flood fill (blue: flooded)"
            ariaLabel={`connected flood fill map, ${r.rows} rows by ${r.cols} columns, ${r.connected.cells} flooded cells`}
          />
          <InundationMap
            rows={r.rows}
            cols={r.cols}
            flags={r.naiveFlags}
            overFlags={r.floodedFlags}
            depthMap={r.depthMap}
            title="Naive marking (amber: naive-only)"
            ariaLabel={`naive below-threshold map, ${r.naive.cells} below-water cells including ${r.isolatedBelowWaterCells} not connected`}
          />
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-zinc-500" aria-label="inundation map legend">
          <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm bg-[#38bdf8]" /> flooded (connected)</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm bg-[#f59e0b]" /> naive-only (not connected)</span>
          <span className="flex items-center gap-1.5"><span className="h-3 w-5 rounded-sm bg-[#27272a]" /> dry or no-data</span>
          <span>row 0 is the origin row and grows southward, columns grow eastward; origin is the center of cell (0, 0) at {fmt(r.origin.lat, 5)}, {fmt(r.origin.lon, 5)}</span>
        </div>
        {r.isolatedSample.length > 0 ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="isolated below-water cells table">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Isolated below-water cells (first 100)</div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs text-zinc-300">
                <thead>
                  <tr className="text-left text-zinc-500">
                    <th className="py-1 pr-2 font-medium">Row</th>
                    <th className="py-1 pr-2 font-medium">Col</th>
                    <th className="py-1 pr-2 font-medium">Elevation (m)</th>
                    <th className="py-1 font-medium">Depth if filled (m)</th>
                  </tr>
                </thead>
                <tbody>
                  {r.isolatedSample.map((s) => (
                    <tr key={`${s.row}-${s.col}`} className="border-t border-zinc-800">
                      <td className="py-1 pr-2">{s.row}</td>
                      <td className="py-1 pr-2">{s.col}</td>
                      <td className="py-1 pr-2">{fmt(s.elevM, 2)}</td>
                      <td className="py-1">{fmt(s.depthIfFilledM, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
        {r.inventory.length > 0 ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="inundation inventory table">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Inventory exposure</div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs text-zinc-300">
                <thead>
                  <tr className="text-left text-zinc-500">
                    <th className="py-1 pr-2 font-medium">Point</th>
                    <th className="py-1 pr-2 font-medium">Row</th>
                    <th className="py-1 pr-2 font-medium">Col</th>
                    <th className="py-1 pr-2 font-medium">In grid</th>
                    <th className="py-1 pr-2 font-medium">Cell elevation (m)</th>
                    <th className="py-1 pr-2 font-medium">Flooded</th>
                    <th className="py-1 font-medium">Depth (m)</th>
                  </tr>
                </thead>
                <tbody>
                  {r.inventory.map((p) => (
                    <tr key={p.id} className="border-t border-zinc-800">
                      <td className="py-1 pr-2">{p.id}</td>
                      <td className="py-1 pr-2">{p.row}</td>
                      <td className="py-1 pr-2">{p.col}</td>
                      <td className={`py-1 pr-2 ${p.insideGrid ? "text-zinc-300" : "text-amber-400"}`}>{p.insideGrid ? "yes" : "no"}</td>
                      <td className="py-1 pr-2">{p.cellElevM === null ? "-" : fmt(p.cellElevM, 2)}</td>
                      <td className={`py-1 pr-2 ${p.flooded ? "text-sky-400" : "text-zinc-500"}`}>{p.flooded ? "flooded" : "dry"}</td>
                      <td className="py-1">{p.depthM === null ? "-" : fmt(p.depthM, 2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
        <div className="rounded-lg border border-amber-800/60 bg-amber-950/20 px-3 py-2.5 text-xs text-amber-200/90 break-words" aria-label="inundation honesty note">
          <span className="font-semibold text-amber-300">Honest comparison: </span>
          the connected count is the screening result: a queue-based flood fill through below-water cells, seeded {r.mode === "boundary" ? "from every boundary cell below the water level (boundary mode)" : `only at the given spill points (${r.spillPoints.map((s) => `${s.row},${s.col}`).join("; ")})`}; the naive count marks every below-threshold cell with no connectivity test and over-marks enclosed depressions. The naive count is reported so the difference is visible, not as an alternative truth.
        </div>
        <Note text={r.note} label="inundation note" />
      </div>
    );
  }

  function cycloneCards(r: CycloneResponse): React.ReactNode {
    const maxCat = Math.max(1, ...r.categories.map((c) => c.count));
    return (
      <div className="flex flex-col gap-3 min-w-0">
        {statGrid(
          <>
            <Stat label="Vortex max wind" value={`${fmt(r.vortexMaxKmh, 1)} km/h`} sub={`at the radius of maximum wind ${fmt(r.radiusMaxWindKm, 1)} km`} />
            <Stat label="Combined max wind" value={`${fmt(r.combinedMaxKmh, 1)} km/h`} sub={`vortex plus ${fmt(r.forwardSpeedKmh, 1)} km/h forward motion`} />
            <Stat label="Grid max wind" value={`${fmt(r.gridMaxKmh, 1)} km/h`} sub={`at row ${r.gridMaxRow}, col ${r.gridMaxCol} of the ${r.grid.n} by ${r.grid.n} grid`} />
            <Stat label="Destructive wind radius" value={r.destructiveWindRadiusKm === null ? "not reached" : `${fmt(r.destructiveWindRadiusKm, 1)} km`} sub="max radius of 119 km/h category 1 winds over 72 azimuths" />
            <Stat label="Pressure deficit" value={`${fmt(r.pressureDeficitHpa, 1)} hPa`} sub={`central ${fmt(r.centralPressureHpa, 1)} hPa, ambient ${fmt(r.ambientPressureHpa, 1)} hPa`} />
            <Stat label="Hemisphere and Coriolis" value={`${r.hemisphere}, f ${r.coriolisF.toExponential(3)} 1/s`} sub={`latitude ${fmt(r.latitudeDeg, 3)} deg, Holland B ${fmt(r.shapeB, 2)}, rho ${fmt(r.rhoAirKgM3, 2)} kg/m3`} />
          </>,
        )}
        <div className="flex flex-col gap-2 min-w-0">
          <CycloneMap grid={r.grid} headingDeg={r.headingDeg} />
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-zinc-500" aria-label="wind speed color legend">
            {WIND_COLORS.map((c) => (
              <span key={c.label} className="flex items-center gap-1.5">
                <span className={`h-3 w-5 rounded-sm ${c.chip}`} />
                {c.label}
              </span>
            ))}
          </div>
          <span className="text-xs text-zinc-500">grid rows grow southward from the northern edge, columns eastward; cell size {fmt(r.grid.spacingKm, 2)} km; the arrow shows the storm heading</span>
        </div>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="saffir category table">
          <div className="text-xs uppercase tracking-wider text-zinc-500">Saffir-Simpson categories: inventory assets per category</div>
          <div className="mt-2 grid gap-1 min-w-0">
            {r.categories.map((c) => (
              <div key={c.name} className="flex items-center gap-2 text-xs min-w-0">
                <span className={`h-2.5 w-8 shrink-0 rounded-sm ${WIND_COLORS.find((w) => w.label.startsWith(c.name))?.chip ?? "bg-[#3f3f46]"}`} />
                <span className="w-40 shrink-0 text-zinc-400">{c.name}</span>
                <div className="h-2 min-w-0 flex-1 rounded-sm bg-zinc-800">
                  <div className="h-2 rounded-sm bg-amber-500" style={{ width: `${(c.count / maxCat) * 100}%` }} />
                </div>
                <span className="w-32 shrink-0 text-right text-zinc-300">
                  {fmt(c.minKmh, 0)} to {c.maxKmh === null ? "and above" : `${fmt(c.maxKmh, 0)} km/h`}
                </span>
                <span className="w-10 shrink-0 text-right text-zinc-500">{fmt(c.count, 0)}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 text-xs text-zinc-500">bar: share of assets in the category; the counts classify the inventory wind speeds, not grid cells</div>
        </div>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="wind radii table">
          <div className="text-xs uppercase tracking-wider text-zinc-500">Wind radii (max over 72 azimuths)</div>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-xs text-zinc-300">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-2 font-medium">Threshold</th>
                  <th className="py-1 font-medium">Radius (km)</th>
                </tr>
              </thead>
              <tbody>
                {r.windRadiiKm.map((w) => (
                  <tr key={w.thresholdKmh} className="border-t border-zinc-800">
                    <td className="py-1 pr-2">{w.label}</td>
                    <td className="py-1">{w.radiusKm === null ? "not reached anywhere in the field" : fmt(w.radiusKm, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="azimuth probe table">
          <div className="text-xs uppercase tracking-wider text-zinc-500">Forward-motion asymmetry probe</div>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-xs text-zinc-300">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-2 font-medium">Azimuth</th>
                  <th className="py-1 pr-2 font-medium">Bearing (deg)</th>
                  <th className="py-1 pr-2 font-medium">Wind at Rm (km/h)</th>
                  <th className="py-1 font-medium">Radius of 119 km/h (km)</th>
                </tr>
              </thead>
              <tbody>
                {r.azimuthProbe.map((p) => (
                  <tr key={p.label} className="border-t border-zinc-800">
                    <td className="py-1 pr-2">{p.label}</td>
                    <td className="py-1 pr-2">{fmt(p.azimuthDeg, 0)}</td>
                    <td className="py-1 pr-2">{fmt(p.windAtRmKmh, 1)}</td>
                    <td className="py-1">{p.radius119Km === null ? "not reached" : fmt(p.radius119Km, 1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {r.inventory.length > 0 ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="cyclone inventory exposure table">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Inventory exposure</div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs text-zinc-300">
                <thead>
                  <tr className="text-left text-zinc-500">
                    <th className="py-1 pr-2 font-medium">Asset</th>
                    <th className="py-1 pr-2 font-medium">Lat, lon (deg)</th>
                    <th className="py-1 pr-2 font-medium">Distance (km)</th>
                    <th className="py-1 pr-2 font-medium">Bearing (deg)</th>
                    <th className="py-1 pr-2 font-medium">Wind (km/h)</th>
                    <th className="py-1 font-medium">Category</th>
                  </tr>
                </thead>
                <tbody>
                  {r.inventory.map((p) => (
                    <tr key={p.index} className="border-t border-zinc-800">
                      <td className="py-1 pr-2">{p.id ?? `#${p.index}`}</td>
                      <td className="py-1 pr-2">{fmt(p.lat, 4)}, {fmt(p.lon, 4)}</td>
                      <td className="py-1 pr-2">{fmt(p.distanceKm, 2)}</td>
                      <td className="py-1 pr-2">{fmt(p.bearingDeg, 1)}</td>
                      <td className="py-1 pr-2">{fmt(p.windKmh, 1)}</td>
                      <td className="py-1">{p.category}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : null}
        <Note text={r.saffirNote} label="saffir scale note" />
        <Note text={r.note} label="cyclone model note" />
      </div>
    );
  }

  function evacuationCards(r: EvacuationResponse): React.ReactNode {
    return (
      <div className="flex flex-col gap-3 min-w-0">
        {statGrid(
          <>
            <Stat label="Population total" value={`${fmt(r.totalPersons, 0)} persons`} sub={`${fmt(r.perPoint.length, 0)} population points`} />
            <Stat label="Shelter capacity" value={`${fmt(r.totalShelterCapacity, 0)} persons`} sub={r.capacityAdequate ? "capacity adequate against naive nearest loads" : "capacity inadequate: naive nearest loads exceed capacity somewhere"} />
            <Stat label="Underserved points" value={fmt(r.underserved.length, 0)} sub={`above the ${fmt(r.thresholdMin, 0)} min threshold`} />
            <Stat label="Clearing time (road capacity)" value={`${fmt(r.clearingHours, 2)} h`} sub={`${fmt(r.vehiclesNeeded, 0)} vehicles at ${fmt(r.personsPerVehicle, 1)} persons per vehicle, ${r.lanes} lanes at ${fmt(r.roadCapacityVehPerLaneHour, 0)} vehicles per lane per hour`} />
            <Stat label="Walk speed and detour" value={`${fmt(r.walkSpeedKmh, 1)} km/h, x${fmt(r.detourRatio, 2)}`} sub="straight-line haversine inflated by the detour ratio" />
            <Stat label="Threshold" value={`${fmt(r.thresholdMin, 0)} min`} sub="walk time above this marks a point underserved" />
          </>,
        )}
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="per point evacuation table">
          <div className="text-xs uppercase tracking-wider text-zinc-500">Per-point accessibility</div>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-xs text-zinc-300">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-2 font-medium">Point</th>
                  <th className="py-1 pr-2 font-medium">Persons</th>
                  <th className="py-1 pr-2 font-medium">Nearest shelter</th>
                  <th className="py-1 pr-2 font-medium">Straight (km)</th>
                  <th className="py-1 pr-2 font-medium">Detour (km)</th>
                  <th className="py-1 pr-2 font-medium">Time (min)</th>
                  <th className="py-1 font-medium">Verdict</th>
                </tr>
              </thead>
              <tbody>
                {r.perPoint.map((p) => (
                  <tr key={p.id} className="border-t border-zinc-800">
                    <td className="py-1 pr-2">{p.id}</td>
                    <td className="py-1 pr-2">{fmt(p.persons, 0)}</td>
                    <td className="py-1 pr-2">{p.nearestShelterId}</td>
                    <td className="py-1 pr-2">{fmt(p.straightKm, 2)}</td>
                    <td className="py-1 pr-2">{fmt(p.detourKm, 2)}</td>
                    <td className="py-1 pr-2">{fmt(p.travelTimeMin, 1)}</td>
                    <td className={`py-1 ${p.reachable ? "text-emerald-400" : "text-amber-400"}`}>{p.reachable ? "served" : "underserved"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="shelter load table">
          <div className="text-xs uppercase tracking-wider text-zinc-500">Shelter loads (naive nearest-shelter assignment)</div>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-xs text-zinc-300">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-2 font-medium">Shelter</th>
                  <th className="py-1 pr-2 font-medium">Capacity (persons)</th>
                  <th className="py-1 pr-2 font-medium">Nearest-load (persons)</th>
                  <th className="py-1 pr-2 font-medium">Utilization</th>
                  <th className="py-1 font-medium">Overloaded</th>
                </tr>
              </thead>
              <tbody>
                {r.shelters.map((s) => (
                  <tr key={s.id} className="border-t border-zinc-800">
                    <td className="py-1 pr-2">{s.id}</td>
                    <td className="py-1 pr-2">{fmt(s.capacity, 0)}</td>
                    <td className="py-1 pr-2">{fmt(s.naiveNearestPersons, 0)}</td>
                    <td className="py-1 pr-2">{s.utilization === null ? "no capacity" : `${fmt(s.utilization * 100, 1)}%`}</td>
                    <td className={`py-1 ${s.overloaded ? "text-amber-400" : "text-zinc-500"}`}>{s.overloaded ? "yes" : "no"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-2 text-xs text-zinc-500">loads assume everyone walks to their nearest shelter; the geohaz vertical owns the capacity-aware partitioning computation</div>
        </div>
        {r.prepositioning !== null && r.prepositioning.ran ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="prepositioning plan table">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Prepositioning allocations (greedy heuristic, nearest pair first; not an optimal transport LP)</div>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-xs text-zinc-300">
                <thead>
                  <tr className="text-left text-zinc-500">
                    <th className="py-1 pr-2 font-medium">Supply site</th>
                    <th className="py-1 pr-2 font-medium">Demand site</th>
                    <th className="py-1 pr-2 font-medium">Tons (t)</th>
                    <th className="py-1 pr-2 font-medium">Distance (km)</th>
                    <th className="py-1 font-medium">Ton-km (t km)</th>
                  </tr>
                </thead>
                <tbody>
                  {r.prepositioning.allocations.length === 0 ? (
                    <tr className="border-t border-zinc-800"><td className="py-1 text-zinc-500" colSpan={5}>no allocations: no supply or demand tonnage to move</td></tr>
                  ) : (
                    r.prepositioning.allocations.map((a, i) => (
                      <tr key={`${a.supplyId}-${a.demandId}-${i}`} className="border-t border-zinc-800">
                        <td className="py-1 pr-2">{a.supplyId}</td>
                        <td className="py-1 pr-2">{a.demandId}</td>
                        <td className="py-1 pr-2">{fmt(a.tons, 2)}</td>
                        <td className="py-1 pr-2">{fmt(a.distanceKm, 2)}</td>
                        <td className="py-1">{fmt(a.tonKm, 2)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="mt-3 grid gap-2 min-[480px]:grid-cols-2">
              <div className="min-w-0" aria-label="supply summary table">
                <div className="text-xs uppercase tracking-wider text-zinc-500">Supply sites</div>
                <table className="mt-1 w-full text-xs text-zinc-300">
                  <thead>
                    <tr className="text-left text-zinc-500">
                      <th className="py-1 pr-2 font-medium">Site</th>
                      <th className="py-1 pr-2 font-medium">Available (t)</th>
                      <th className="py-1 pr-2 font-medium">Placed (t)</th>
                      <th className="py-1 font-medium">Remaining (t)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.prepositioning.supplies.map((s) => (
                      <tr key={s.id} className="border-t border-zinc-800">
                        <td className="py-1 pr-2">{s.id}</td>
                        <td className="py-1 pr-2">{fmt(s.tonsAvailable, 2)}</td>
                        <td className="py-1 pr-2">{fmt(s.tonsPlaced, 2)}</td>
                        <td className="py-1">{fmt(s.tonsRemaining, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="min-w-0" aria-label="demand summary table">
                <div className="text-xs uppercase tracking-wider text-zinc-500">Demand sites</div>
                <table className="mt-1 w-full text-xs text-zinc-300">
                  <thead>
                    <tr className="text-left text-zinc-500">
                      <th className="py-1 pr-2 font-medium">Site</th>
                      <th className="py-1 pr-2 font-medium">Needed (t)</th>
                      <th className="py-1 pr-2 font-medium">Received (t)</th>
                      <th className="py-1 font-medium">Unmet (t)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.prepositioning.demands.map((d) => (
                      <tr key={d.id} className="border-t border-zinc-800">
                        <td className="py-1 pr-2">{d.id}</td>
                        <td className="py-1 pr-2">{fmt(d.tonsNeeded, 2)}</td>
                        <td className="py-1 pr-2">{fmt(d.tonsReceived, 2)}</td>
                        <td className={`py-1 ${d.tonsUnmet > 0 ? "text-amber-400" : "text-zinc-500"}`}>{fmt(d.tonsUnmet, 2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="mt-2 text-xs text-zinc-500">
              placed {fmt(r.prepositioning.placedTons, 2)} t, unmet {fmt(r.prepositioning.unmetTons, 2)} t, total {fmt(r.prepositioning.totalTonKm, 2)} t km. Greedy nearest-pair-first is deterministic but not guaranteed to minimize total ton-km; minimizing requires a transportation linear program.
            </div>
          </div>
        ) : null}
        <Note text={r.note} label="evacuation note" />
      </div>
    );
  }

  function readinessCards(r: ReadinessResponse): React.ReactNode {
    return (
      <div className="flex flex-col gap-3 min-w-0">
        {statGrid(
          <>
            <Stat label="Letter grade (internal)" value={r.grade} sub={`${fmt(r.scorePct, 1)}% of maximum points; a tracking aid, not a certification`} />
            <Stat label="Earned points" value={`${fmt(r.earnedPoints, 0)} / ${fmt(r.maxPoints, 0)}`} sub={`${r.itemCount} items, weights sum to ${fmt(r.weightSum, 0)}`} />
            <Stat label="Critical gaps" value={fmt(r.criticalGaps.length, 0)} sub="items scored 0 (absent)" />
            <Stat label="Partial items" value={fmt(r.partialItems.length, 0)} sub="items scored 1 (partial)" />
          </>,
        )}
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="grade scale table">
          <div className="text-xs uppercase tracking-wider text-zinc-500">Grade scale (minimum percent for each letter)</div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-300">
            {r.gradeScale.map((g) => (
              <span key={g.grade}>
                {g.grade}: {fmt(g.minPct, 0)}% and above{r.grade === g.grade ? <span className="ml-1 text-emerald-400">(this score)</span> : null}
              </span>
            ))}
          </div>
        </div>
        {r.criticalGaps.length > 0 ? (
          <div className="rounded-lg border border-amber-800/60 bg-amber-950/20 px-3 py-2.5 text-xs text-amber-200/90" aria-label="critical gaps list">
            <div className="font-semibold text-amber-300">Critical gaps (scored 0, absent)</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {r.criticalGaps.map((g) => (
                <li key={g.id} className="break-words">{g.label} (weight {fmt(g.weight, 0)})</li>
              ))}
            </ul>
          </div>
        ) : null}
        {r.partialItems.length > 0 ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-xs text-zinc-300" aria-label="partial items list">
            <div className="font-semibold text-zinc-200">Partial items (scored 1)</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              {r.partialItems.map((g) => (
                <li key={g.id} className="break-words">{g.label} (weight {fmt(g.weight, 0)})</li>
              ))}
            </ul>
          </div>
        ) : null}
        {READY_GROUPS.map((group) => (
          <div key={group.label} className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label={`readiness results: ${group.label}`}>
            <div className="text-xs uppercase tracking-wider text-zinc-500">{group.label}</div>
            <table className="mt-2 w-full text-xs text-zinc-300">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-2 font-medium">Item</th>
                  <th className="py-1 pr-2 font-medium">Weight</th>
                  <th className="py-1 pr-2 font-medium">Score (0 to 2)</th>
                  <th className="py-1 pr-2 font-medium">Contribution (points)</th>
                  <th className="py-1 font-medium">Gap (points)</th>
                </tr>
              </thead>
              <tbody>
                {group.ids.map((id) => {
                  const it = r.items.find((x) => x.id === id);
                  if (!it) return null;
                  return (
                    <tr key={id} className="border-t border-zinc-800">
                      <td className="py-1 pr-2">{it.label}</td>
                      <td className="py-1 pr-2">{fmt(it.weight, 0)}</td>
                      <td className="py-1 pr-2">{it.score}</td>
                      <td className="py-1 pr-2">{fmt(it.contribution, 0)} / {fmt(it.maxContribution, 0)}</td>
                      <td className={`py-1 ${it.gap > 0 ? "text-amber-400" : "text-emerald-400"}`}>{fmt(it.gap, 0)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-xs text-zinc-400 break-words" aria-label="readiness honesty note">
          <span className="font-semibold text-zinc-300">Honest self-assessment frame: </span>
          {r.note}
        </div>
      </div>
    );
  }

  function resultCards(): React.ReactNode {
    if (!result) return null;
    if (result.action !== section) return null;
    if (result.action === "floodDamage") return floodCards(result);
    if (result.action === "inundation") return inundationCards(result);
    if (result.action === "cyclone") return cycloneCards(result);
    if (result.action === "evacuation") return evacuationCards(result);
    return readinessCards(result);
  }

  // ---- render -----------------------------------------------------------------

  const numInput = "h-9 w-full";
  const cellInput = "h-8 w-full min-w-[70px]";

  const showSample = section === "floodDamage" || section === "inundation" || section === "evacuation";

  return (
    <div className="flex flex-col gap-3 min-w-0" aria-label="Disaster">
      <Panel title="Section">
        <div className="flex flex-col gap-3">
          <label className="grid gap-1 text-xs text-zinc-400">
            Section
            <select
              className="h-9 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100"
              value={section}
              onChange={(e) => switchSection(e.target.value as SectionId)}
              aria-label="disaster section"
            >
              {SECTIONS.map((s) => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
          </label>
          <p className="text-xs text-zinc-500">{activeSection.hint}</p>
          {showSample ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" className="w-fit" onClick={fillSample} aria-label="load sample data marked SAMPLE">
                {section === "floodDamage" ? "Load Karachi coastal sample (SAMPLE)" : section === "inundation" ? "Load sample grid (SAMPLE)" : "Load sample points and shelters (SAMPLE)"}
              </Button>
              {section === "floodDamage" || section === "evacuation" ? (
                <Button size="sm" variant="outline" className="w-fit" onClick={clearTables} aria-label="clear editable tables">
                  Clear tables
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </Panel>

      <Panel title="Inputs">
        <div className="flex flex-col gap-3">
          {section === "floodDamage" ? (
            <>
              <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-3 min-w-0" aria-label="building inventory editor">
                <div className="text-xs uppercase tracking-wider text-zinc-500">Building inventory{floodSample ? " (SAMPLE)" : ""}</div>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-xs text-zinc-300">
                    <thead>
                      <tr className="text-left text-zinc-500">
                        <th className="py-1 pr-2 font-medium">Id</th>
                        <th className="py-1 pr-2 font-medium">Occupancy</th>
                        <th className="py-1 pr-2 font-medium">Structure value (USD)</th>
                        <th className="py-1 pr-2 font-medium">Content value (USD)</th>
                        <th className="py-1 pr-2 font-medium">First floor elev (m)</th>
                        <th className="py-1 pr-2 font-medium">Flood depth (m, per-building mode)</th>
                        <th className="py-1 font-medium">Row</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inv.length === 0 ? (
                        <tr className="border-t border-zinc-800"><td className="py-2 text-zinc-500" colSpan={7}>empty inventory: add a row or load the SAMPLE</td></tr>
                      ) : (
                        inv.map((r, i) => (
                          <tr key={i} className="border-t border-zinc-800">
                            <td className="py-1 pr-2"><Input className={cellInput} value={r.id} onChange={(e) => setInvRow(i, "id", e.target.value)} aria-label={`inventory row ${i + 1} id`} /></td>
                            <td className="py-1 pr-2">
                              <select
                                className="h-8 w-full min-w-[110px] rounded-md border border-zinc-700 bg-zinc-900 px-1 text-xs text-zinc-100"
                                value={r.structureType}
                                onChange={(e) => setInvRow(i, "structureType", e.target.value)}
                                aria-label={`inventory row ${i + 1} occupancy`}
                              >
                                {FLOOD_TYPES.map((t) => (
                                  <option key={t} value={t}>{t}</option>
                                ))}
                              </select>
                            </td>
                            <td className="py-1 pr-2"><Input className={cellInput} value={r.structureValue} onChange={(e) => setInvRow(i, "structureValue", e.target.value)} aria-label={`inventory row ${i + 1} structure value`} inputMode="decimal" /></td>
                            <td className="py-1 pr-2"><Input className={cellInput} value={r.contentValue} onChange={(e) => setInvRow(i, "contentValue", e.target.value)} aria-label={`inventory row ${i + 1} content value`} inputMode="decimal" /></td>
                            <td className="py-1 pr-2"><Input className={cellInput} value={r.firstFloorElevM} onChange={(e) => setInvRow(i, "firstFloorElevM", e.target.value)} aria-label={`inventory row ${i + 1} first floor elevation`} inputMode="decimal" /></td>
                            <td className="py-1 pr-2"><Input className={cellInput} value={r.depthM} onChange={(e) => setInvRow(i, "depthM", e.target.value)} aria-label={`inventory row ${i + 1} flood depth`} inputMode="decimal" /></td>
                            <td className="py-1">
                              <Button size="sm" variant="outline" onClick={() => setInv((prev) => prev.filter((_, k) => k !== i))} aria-label={`remove inventory row ${i + 1}`}>Remove</Button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
                <div className="mt-2">
                  <Button size="sm" variant="outline" onClick={() => setInv((prev) => [...prev, blankInvRow()])} aria-label="add inventory row">Add row</Button>
                </div>
                {floodSample ? <div className="mt-2"><SampleTag text="synthetic Karachi coastal building stock for testing; values are USD; not survey data" /></div> : null}
              </div>
              <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-3">
                <label className="grid gap-1 text-xs text-zinc-400">
                  Depth mode
                  <select
                    className="h-9 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100"
                    value={floodMode}
                    onChange={(e) => setFloodMode(e.target.value === "per-building" ? "per-building" : "uniform")}
                    aria-label="flood depth mode"
                  >
                    <option value="uniform">uniform: one depth for every building</option>
                    <option value="per-building">per-building: depth column in the table</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Uniform depth (m, used in uniform mode)
                  <Input className={numInput} value={f.uniformDepthM} onChange={(e) => set("uniformDepthM", e.target.value)} aria-label="uniform water depth in meters" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Sensitivity band (0 to 0.9, blank for the default 0.25)
                  <Input className={numInput} value={f.sensitivityBand} onChange={(e) => set("sensitivityBand", e.target.value)} aria-label="curve sensitivity band" inputMode="decimal" />
                </label>
              </div>
            </>
          ) : null}

          {section === "inundation" ? (
            <>
              <label className="grid gap-1 text-xs text-zinc-400">
                DEM grid JSON (array of rows; elevations in meters or null for no-data; cap 1000000 cells)
                <textarea
                  className="min-h-48 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-zinc-100"
                  value={f.demJson}
                  onChange={(e) => set("demJson", e.target.value)}
                  aria-label="DEM grid as JSON, one array of elevations per row"
                  spellCheck={false}
                />
              </label>
              <div className="grid grid-cols-2 gap-2 min-[480px]:grid-cols-3">
                <label className="grid gap-1 text-xs text-zinc-400">
                  Cell size (m, 0.001 to 10000)
                  <Input className={numInput} value={f.cellSizeM} onChange={(e) => set("cellSizeM", e.target.value)} aria-label="DEM cell size in meters" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Origin latitude (deg, center of cell (0, 0))
                  <Input className={numInput} value={f.originLat} onChange={(e) => set("originLat", e.target.value)} aria-label="grid origin latitude" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Origin longitude (deg, center of cell (0, 0))
                  <Input className={numInput} value={f.originLon} onChange={(e) => set("originLon", e.target.value)} aria-label="grid origin longitude" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Water level (m)
                  <Input className={numInput} value={f.waterLevelM} onChange={(e) => set("waterLevelM", e.target.value)} aria-label="flood water level in meters" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Fill mode
                  <select
                    className="h-9 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100"
                    value={f.inundMode}
                    onChange={(e) => set("inundMode", e.target.value)}
                    aria-label="inundation fill mode"
                  >
                    <option value="boundary">boundary: flood fill from the grid boundary</option>
                    <option value="spill">spill: flood fill from given spill cells</option>
                  </select>
                </label>
              </div>
              {f.inundMode === "spill" ? (
                <label className="grid gap-1 text-xs text-zinc-400">
                  Spill points (one "row col" per line, 0-based grid indices, required in spill mode)
                  <textarea
                    className="min-h-16 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-zinc-100"
                    value={f.spillPoints}
                    onChange={(e) => set("spillPoints", e.target.value)}
                    aria-label="spill points, one row and col pair per line"
                    spellCheck={false}
                  />
                </label>
              ) : null}
              <label className="grid gap-1 text-xs text-zinc-400">
                Inventory to test (one "id lat lon" per line, optional)
                <textarea
                  className="min-h-20 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-zinc-100"
                  value={f.inundInventory}
                  onChange={(e) => set("inundInventory", e.target.value)}
                  aria-label="inundation inventory points, one id lat lon per line"
                  spellCheck={false}
                />
              </label>
            </>
          ) : null}

          {section === "cyclone" ? (
            <>
              <div className="grid grid-cols-2 gap-2 min-[480px]:grid-cols-3">
                <label className="grid gap-1 text-xs text-zinc-400">
                  Center latitude (deg, -89.5 to 89.5)
                  <Input className={numInput} value={f.cycloneCenterLat} onChange={(e) => set("cycloneCenterLat", e.target.value)} aria-label="cyclone center latitude" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Center longitude (deg, -180 to 180)
                  <Input className={numInput} value={f.cycloneCenterLon} onChange={(e) => set("cycloneCenterLon", e.target.value)} aria-label="cyclone center longitude" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Central pressure (hPa, 500 to 1100)
                  <Input className={numInput} value={f.centralPressureHpa} onChange={(e) => set("centralPressureHpa", e.target.value)} aria-label="central pressure in hectopascals" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Ambient pressure (hPa, greater than central)
                  <Input className={numInput} value={f.ambientPressureHpa} onChange={(e) => set("ambientPressureHpa", e.target.value)} aria-label="ambient pressure in hectopascals" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Radius of max wind Rm (km, 2 to 200)
                  <Input className={numInput} value={f.radiusMaxWindKm} onChange={(e) => set("radiusMaxWindKm", e.target.value)} aria-label="radius of maximum wind in kilometers" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Forward speed (km/h, 0 to 150)
                  <Input className={numInput} value={f.forwardSpeedKmh} onChange={(e) => set("forwardSpeedKmh", e.target.value)} aria-label="storm forward speed in kilometers per hour" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Heading (deg, 0 to 360, from north clockwise)
                  <Input className={numInput} value={f.headingDeg} onChange={(e) => set("headingDeg", e.target.value)} aria-label="storm heading in degrees" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Coriolis latitude (deg, blank uses the center latitude)
                  <Input className={numInput} value={f.latitudeDeg} onChange={(e) => set("latitudeDeg", e.target.value)} aria-label="latitude driving Coriolis and hemisphere" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Holland B (0.5 to 2.5, blank for the default 1.3)
                  <Input className={numInput} value={f.shapeB} onChange={(e) => set("shapeB", e.target.value)} aria-label="Holland shape parameter B" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Air density (kg/m3, 0.8 to 1.4, blank for the default 1.0)
                  <Input className={numInput} value={f.rhoAirKgM3} onChange={(e) => set("rhoAirKgM3", e.target.value)} aria-label="air density in kilograms per cubic meter" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Grid size n (odd integer 3 to 201, blank for the default 41)
                  <Input className={numInput} value={f.gridSizeN} onChange={(e) => set("gridSizeN", e.target.value)} aria-label="wind field grid size" inputMode="numeric" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Grid spacing (km, 0.5 to 50, blank for the default 5)
                  <Input className={numInput} value={f.gridSpacingKm} onChange={(e) => set("gridSpacingKm", e.target.value)} aria-label="wind field grid spacing in kilometers" inputMode="decimal" />
                </label>
              </div>
              <label className="grid gap-1 text-xs text-zinc-400">
                Inventory exposure (one "id lat lon" per line, optional; prefilled with SAMPLE synthetic assets, editable)
                <textarea
                  className="min-h-24 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-zinc-100"
                  value={f.cycloneInventory}
                  onChange={(e) => set("cycloneInventory", e.target.value)}
                  aria-label="cyclone inventory assets, one id lat lon per line"
                  spellCheck={false}
                />
              </label>
            </>
          ) : null}

          {section === "evacuation" ? (
            <>
              <div className="grid grid-cols-2 gap-2 min-[480px]:grid-cols-3">
                <label className="grid gap-1 text-xs text-zinc-400">
                  Walk speed (km/h, 0.5 to 40)
                  <Input className={numInput} value={f.walkSpeedKmh} onChange={(e) => set("walkSpeedKmh", e.target.value)} aria-label="walking speed in kilometers per hour" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Detour ratio (1 to 5)
                  <Input className={numInput} value={f.detourRatio} onChange={(e) => set("detourRatio", e.target.value)} aria-label="network detour ratio" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Threshold (min, 0 exclusive to 1440)
                  <Input className={numInput} value={f.thresholdMin} onChange={(e) => set("thresholdMin", e.target.value)} aria-label="underserved threshold in minutes" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Lanes (integer 1 to 64)
                  <Input className={numInput} value={f.lanes} onChange={(e) => set("lanes", e.target.value)} aria-label="evacuation lanes" inputMode="numeric" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Persons per vehicle (0.5 to 10)
                  <Input className={numInput} value={f.personsPerVehicle} onChange={(e) => set("personsPerVehicle", e.target.value)} aria-label="persons per vehicle" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Road capacity (vehicles per lane per hour, 100 to 5000)
                  <Input className={numInput} value={f.roadCapacityVehPerLaneHour} onChange={(e) => set("roadCapacityVehPerLaneHour", e.target.value)} aria-label="road capacity in vehicles per lane per hour" inputMode="decimal" />
                </label>
              </div>
              {(
                [
                  { title: `Population points${evacSampleLoaded ? " (SAMPLE)" : ""}`, rows: evacPoints, setRows: setEvacPoints, label: "population points", qty: "persons" },
                  { title: "Shelters", rows: evacShelters, setRows: setEvacShelters, label: "shelters", qty: "capacity" },
                  { title: "Supply sites (optional, tons)", rows: evacSupplies, setRows: setEvacSupplies, label: "supplies", qty: "tons" },
                  { title: "Demand sites (optional, tons)", rows: evacDemands, setRows: setEvacDemands, label: "demands", qty: "tons" },
                ] as { title: string; rows: CoordRow[]; setRows: (fn: (prev: CoordRow[]) => CoordRow[]) => void; label: string; qty: string }[]
              ).map((tbl) => (
                <div key={tbl.title} className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-3 min-w-0" aria-label={tbl.label}>
                  <div className="text-xs uppercase tracking-wider text-zinc-500">{tbl.title}</div>
                  <div className="mt-2 overflow-x-auto">
                    <table className="w-full text-xs text-zinc-300">
                      <thead>
                        <tr className="text-left text-zinc-500">
                          <th className="py-1 pr-2 font-medium">Id</th>
                          <th className="py-1 pr-2 font-medium">Lat (deg)</th>
                          <th className="py-1 pr-2 font-medium">Lon (deg)</th>
                          <th className="py-1 pr-2 font-medium">{tbl.qty === "persons" ? "Persons" : tbl.qty === "capacity" ? "Capacity (persons)" : "Tons (t)"}</th>
                          <th className="py-1 font-medium">Row</th>
                        </tr>
                      </thead>
                      <tbody>
                        {tbl.rows.length === 0 ? (
                          <tr className="border-t border-zinc-800"><td className="py-2 text-zinc-500" colSpan={5}>empty: add a row or load the SAMPLE</td></tr>
                        ) : (
                          tbl.rows.map((r, i) => (
                            <tr key={i} className="border-t border-zinc-800">
                              <td className="py-1 pr-2"><Input className={cellInput} value={r.id} onChange={(e) => setCoordRow(tbl.rows, tbl.setRows, i, "id", e.target.value)} aria-label={`${tbl.label} row ${i + 1} id`} /></td>
                              <td className="py-1 pr-2"><Input className={cellInput} value={r.lat} onChange={(e) => setCoordRow(tbl.rows, tbl.setRows, i, "lat", e.target.value)} aria-label={`${tbl.label} row ${i + 1} latitude`} inputMode="decimal" /></td>
                              <td className="py-1 pr-2"><Input className={cellInput} value={r.lon} onChange={(e) => setCoordRow(tbl.rows, tbl.setRows, i, "lon", e.target.value)} aria-label={`${tbl.label} row ${i + 1} longitude`} inputMode="decimal" /></td>
                              <td className="py-1 pr-2"><Input className={cellInput} value={r.qty} onChange={(e) => setCoordRow(tbl.rows, tbl.setRows, i, "qty", e.target.value)} aria-label={`${tbl.label} row ${i + 1} ${tbl.qty}`} inputMode="decimal" /></td>
                              <td className="py-1">
                                <Button size="sm" variant="outline" onClick={() => tbl.setRows((prev) => prev.filter((_, k) => k !== i))} aria-label={`remove ${tbl.label} row ${i + 1}`}>Remove</Button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  <div className="mt-2">
                    <Button size="sm" variant="outline" onClick={() => tbl.setRows((prev) => [...prev, blankCoordRow()])} aria-label={`add ${tbl.label} row`}>Add row</Button>
                  </div>
                </div>
              ))}
              {evacSampleLoaded ? <SampleTag text="synthetic Karachi district population points, shelters and relief supply demand for testing; not survey data" /> : null}
              <div className="text-xs text-zinc-500">prepositioning runs only when both the supply and demand tables have rows; supply, demand, point and shelter ids must all be distinct</div>
            </>
          ) : null}

          {section === "readiness" ? (
            <>
              <div className="rounded-lg border border-amber-800/60 bg-amber-950/20 px-3 py-2.5 text-xs text-amber-200/90" aria-label="readiness self assessment framing">
                <span className="font-semibold text-amber-300">Self-assessment, not a certification: </span>
                score each item 0 (absent), 1 (partial) or 2 (adequate). Nothing verifies the scores against field evidence; the letter grade is an internal tracking aid for comparing self-assessments over time.
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => setScores(READINESS_INPUTS.map(() => 0))} aria-label="reset all readiness scores to zero">Reset scores to 0</Button>
                <span className="self-center text-xs text-zinc-500">weighted maximum is 200 points with the default weights (they sum to 100)</span>
              </div>
              {READY_GROUPS.map((group) => (
                <div key={group.label} className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-3 min-w-0" aria-label={`readiness inputs: ${group.label}`}>
                  <div className="text-xs uppercase tracking-wider text-zinc-500">{group.label}</div>
                  <div className="mt-2 grid gap-2 min-w-0">
                    {group.ids.map((id) => {
                      const item = READINESS_INPUTS.find((x) => x.id === id);
                      if (!item) return null;
                      const idx = READINESS_INPUTS.indexOf(item);
                      return (
                        <label key={id} className="grid gap-1 text-xs text-zinc-400 min-[720px]:grid-cols-[1fr_140px] min-[720px]:items-center">
                          <span>{item.label} <span className="text-zinc-500">(weight {fmt(item.weight, 0)})</span></span>
                          <select
                            className="h-8 w-full rounded-md border border-zinc-700 bg-zinc-900 px-1 text-xs text-zinc-100"
                            value={scores[idx]}
                            onChange={(e) => setScores((prev) => prev.map((s, k) => (k === idx ? Number(e.target.value) : s)))}
                            aria-label={`score for ${item.label}`}
                          >
                            <option value={0}>0: absent</option>
                            <option value={1}>1: partial</option>
                            <option value={2}>2: adequate</option>
                          </select>
                        </label>
                      );
                    })}
                  </div>
                </div>
              ))}
            </>
          ) : null}

          <Button className="w-full sm:w-auto" onClick={run} disabled={running} aria-label="run disaster section">
            {running ? "Running..." : "Run section"}
          </Button>
        </div>
      </Panel>

      {error ? (
        <div role="alert" className="rounded-lg border border-red-800 bg-red-950/40 px-3 py-2.5 text-sm text-red-200" aria-label="disaster error">
          <span className="font-semibold text-red-300">Failed: </span>
          {error}
        </div>
      ) : null}

      {result ? (
        <Panel title={`Result: ${activeSection.label}`}>
          <div className="flex flex-col gap-3 min-w-0">{resultCards()}</div>
        </Panel>
      ) : null}
    </div>
  );
}
