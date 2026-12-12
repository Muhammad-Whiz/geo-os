// GEO OS disaster: department V, disaster management and emergency response.
// Five deterministic tools on documented, citable math, deliberately distinct
// from the department X geohaz vertical (which owns live USGS earthquake
// exposure, slope landslide ranking, capacity shelter partitioning and fault
// trace buffers):
//   1. floodDamage       HAZUS-style depth-damage economics: percent-of-value
//                        curves (editable table), per-building dollar damage,
//                        aggregate exposure table and a curve sensitivity band
//   2. inundation        bathtub flood screening: queue-based flood fill from
//                        the grid boundary or user spill points, reported next
//                        to naive below-threshold marking, honestly separated
//   3. cycloneWindField  Holland (1980) parametric gradient wind with forward
//                        motion superposition, Saffir-Simpson wind radii and
//                        inventory exposure
//   4. evacuationAccess  nearest-shelter accessibility with detour ratio,
//                        road-capacity clearing hours, underserved zones and a
//                        greedy (heuristic, stated) supply prepositioning plan
//   5. readinessAudit    20-item weighted self-assessment checklist with an
//                        internal letter grade, explicitly not certification
//
// The file is deliberately self-contained (zero imports) so the same code runs
// in the browser, in Next server routes and in the node verification harness
// under native TypeScript type stripping.
//
// Standards cited where each is used:
//   HAZUS-MH Flood Model Technical Manual (FEMA / NIBS), residential and
//     commercial depth-damage percent-of-value functions (depth above first
//     floor in feet, percent of replacement value)
//   Holland, G. J. (1980): "An Analytic Model of the Wind and Pressure
//     Profiles in Hurricanes", Monthly Weather Review 108, 1212-1218
//   NOAA National Weather Service Saffir-Simpson Hurricane Wind Scale
//     (1-minute sustained wind; km/h boundaries 63, 119, 154, 178, 209, 252)
//   Coriolis parameter f = 2 * Omega * sin(lat), Omega = 7.292115e-5 rad/s
//
// Shared model: haversine great-circle distance on the mean Earth radius
// 6371008.8 m for lat/lon point pairs; local planar work uses the platform
// convention 111320*cos(lat) m per degree longitude and 110540 m per degree
// latitude; the international foot is exactly 0.3048 m.

export const EARTH_RADIUS_M = 6371008.8;
export const FOOT_TO_M = 0.3048; // exact, international foot
export const M_PER_DEG_LAT = 110540;
export const M_PER_DEG_LON_COS = 111320; // multiplied by cos(lat)
export const OMEGA_RAD_S = 7.292115e-5; // Earth rotation rate (IERS)

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export interface LatLon {
  lat: number;
  lon: number;
}

function requireFinite(name: string, v: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new Error(`${name} must be a finite number, got ${JSON.stringify(v)}`);
  }
  return v;
}

function requireRange(name: string, v: number, min: number, max: number): number {
  requireFinite(name, v);
  if (v < min || v > max) {
    throw new Error(`${name} must be in [${min}, ${max}], got ${v}`);
  }
  return v;
}

function requireLatLon(name: string, p: LatLon): LatLon {
  if (!p || typeof p !== "object") throw new Error(`${name} must be an object with lat and lon`);
  requireFinite(`${name}.lat`, p.lat);
  requireFinite(`${name}.lon`, p.lon);
  if (p.lat < -90 || p.lat > 90) throw new Error(`${name}.lat out of range [-90, 90]: ${p.lat}`);
  if (p.lon < -180 || p.lon > 180) throw new Error(`${name}.lon out of range [-180, 180]: ${p.lon}`);
  return p;
}

function requireId(name: string, v: unknown): string {
  if (typeof v !== "string" || v.trim() === "") {
    throw new Error(`${name} must be a non-empty string`);
  }
  return v;
}

// Haversine great-circle distance in meters on the mean Earth radius.
export function haversineM(a: LatLon, b: LatLon): number {
  requireLatLon("a", a);
  requireLatLon("b", b);
  const lat1 = a.lat * DEG;
  const lat2 = b.lat * DEG;
  const dLat = lat2 - lat1;
  const dLon = (b.lon - a.lon) * DEG;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function haversineKm(a: LatLon, b: LatLon): number {
  return haversineM(a, b) / 1000;
}

// ---------------------------------------------------------------------------
// tool 1: flood depth-damage economics (HAZUS percent-of-value curves)
// ---------------------------------------------------------------------------

export type FloodStructureType = "resOneStory" | "resMultiStory" | "commercial";

export const FLOOD_STRUCTURE_TYPES: readonly FloodStructureType[] = ["resOneStory", "resMultiStory", "commercial"] as const;

// Depth knots are 0 to 15 ft above the first floor in 1 ft steps. Defaults
// follow the tabulated HAZUS-MH Flood Model Technical Manual depth-damage
// functions: residential one-story without basement (the classic 8 percent per
// foot curve reaching 97 percent at 12 ft and 100 percent at 13 ft), a
// multi-story residential curve of roughly half the one-story rate (flooding
// damages a smaller share of the building envelope per foot of rise), and a
// steeper commercial curve. Percentages are of replacement value. The table is
// fully editable per call; for a production study replace these defaults with
// the occupancy curves from the HAZUS version and region in force for that
// study (the technical manual revises tables between releases).
export const HAZUS_DEPTH_STEPS_FT: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] as const;

export const DEFAULT_HAZUS_CURVES: Record<FloodStructureType, number[]> = {
  resOneStory: [0, 8, 16, 24, 33, 41, 49, 57, 65, 73, 81, 89, 97, 100, 100, 100],
  resMultiStory: [0, 4, 9, 14, 19, 24, 29, 34, 39, 44, 49, 54, 59, 64, 69, 74],
  commercial: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 98, 100, 100, 100, 100, 100],
};

export const HAZUS_CITATION =
  "Default curves follow the HAZUS-MH Flood Model Technical Manual (FEMA / NIBS) depth-damage percent-of-value functions for residential one-story (no basement), multi-story residential and commercial occupancies; depth is water above the first floor in feet and damage is percent of replacement value. The table is editable; verify against the HAZUS version and region in force for your study.";

// Piecewise-linear interpolation on the 0..15 ft knot grid, clamped at both
// ends. Exact at knots; linear between neighbors; depth below 0 clamps to the
// 0 ft knot (water below the first floor produces no per-curve damage).
export function interpHazardCurve(depthFt: number, curve: number[]): number {
  requireFinite("depthFt", depthFt);
  if (!Array.isArray(curve) || curve.length !== HAZUS_DEPTH_STEPS_FT.length) {
    throw new Error(`curve must be an array of exactly ${HAZUS_DEPTH_STEPS_FT.length} percent values (0 to 15 ft knots), got ${Array.isArray(curve) ? `${curve.length} entries` : typeof curve}`);
  }
  for (let i = 0; i < curve.length; i++) {
    requireRange(`curve[${i}]`, curve[i], 0, 100);
  }
  const d = Math.min(15, Math.max(0, depthFt));
  const i = Math.min(14, Math.floor(d));
  const frac = d - i;
  return curve[i] + (curve[i + 1] - curve[i]) * frac;
}

export interface FloodBuilding {
  id: string;
  structureType: FloodStructureType;
  structureValue: number;
  contentValue: number;
  firstFloorElevM: number;
}

export interface FloodDamageRow {
  index: number;
  id: string;
  structureType: FloodStructureType;
  depthM: number;
  depthFt: number;
  damagePct: number;
  structureDamage: number;
  contentDamage: number;
  totalDamage: number;
  structureValue: number;
  contentValue: number;
  firstFloorElevM: number;
}

export interface FloodDamageByType {
  structureType: FloodStructureType;
  count: number;
  structureValueSum: number;
  contentValueSum: number;
  structureDamageSum: number;
  contentDamageSum: number;
  totalDamageSum: number;
  meanDamagePct: number;
}

export interface FloodDamageResult {
  buildingCount: number;
  depthSource: "uniform" | "per-building";
  uniformDepthM: number | null;
  curvesUsed: Record<FloodStructureType, number[]>;
  perBuilding: FloodDamageRow[];
  byType: FloodDamageByType[];
  structureDamageTotal: number;
  contentDamageTotal: number;
  totalDamage: number;
  exposureTotal: number;
  damageRatioPct: number;
  sensitivity: { band: number; lowTotal: number; highTotal: number; lowRatioPct: number; highRatioPct: number };
  citation: string;
  note: string;
}

export interface FloodDamageOptions {
  depthsById?: Record<string, number>;
  uniformDepthM?: number;
  curves?: Partial<Record<FloodStructureType, number[]>>;
  sensitivityBand?: number;
}

// Depth-damage economics over a building inventory. Depths are water above the
// first floor in meters (converted with the exact foot). Content damage applies
// the same interpolated percent to contentValue, the HAZUS convention that
// content functions track the structure functions for these occupancies; this
// is stated as a convention, not a measured curve. The sensitivity band
// recomputes all totals with every curve percent scaled by (1 - band) and
// (1 + band), clamped to [0, 100]: a deterministic what-if band, not a
// published uncertainty distribution.
export function floodDamage(inventory: FloodBuilding[], options: FloodDamageOptions): FloodDamageResult {
  if (!Array.isArray(inventory) || inventory.length === 0) {
    throw new Error(`inventory must be a non-empty array of buildings, got ${Array.isArray(inventory) ? inventory.length : "not an array"}`);
  }
  if (inventory.length > 50000) throw new Error(`inventory has ${inventory.length} entries; the cap is 50000`);
  const seen = new Set<string>();
  const buildings = inventory.map((b, i) => {
    if (!b || typeof b !== "object") throw new Error(`inventory[${i}] must be an object with id, structureType, structureValue, contentValue, firstFloorElevM`);
    const id = requireId(`inventory[${i}].id`, b.id);
    if (seen.has(id)) throw new Error(`inventory id "${id}" is duplicated; ids must be unique`);
    seen.add(id);
    if (typeof b.structureType !== "string" || !(FLOOD_STRUCTURE_TYPES as readonly string[]).includes(b.structureType)) {
      throw new Error(`inventory[${i}].structureType must be one of: ${FLOOD_STRUCTURE_TYPES.join(", ")}; received ${JSON.stringify(b.structureType ?? null)}`);
    }
    requireFinite(`inventory[${i}].structureValue`, b.structureValue);
    requireFinite(`inventory[${i}].contentValue`, b.contentValue);
    requireFinite(`inventory[${i}].firstFloorElevM`, b.firstFloorElevM);
    if (b.structureValue < 0) throw new Error(`inventory[${i}].structureValue must be >= 0, got ${b.structureValue}`);
    if (b.contentValue < 0) throw new Error(`inventory[${i}].contentValue must be >= 0, got ${b.contentValue}`);
    return {
      id,
      structureType: b.structureType as FloodStructureType,
      structureValue: b.structureValue,
      contentValue: b.contentValue,
      firstFloorElevM: b.firstFloorElevM,
    };
  });

  const hasById = options.depthsById !== undefined && options.depthsById !== null;
  const hasUniform = options.uniformDepthM !== undefined;
  if (hasById && hasUniform) {
    throw new Error("provide either depthsById or uniformDepthM, not both; the two depth sources are mutually exclusive");
  }
  if (!hasById && !hasUniform) {
    throw new Error("a depth source is required: pass depthsById (map of inventory id to water depth above first floor in meters) or uniformDepthM (one depth for every building)");
  }
  let depths: Map<string, number>;
  let depthSource: "uniform" | "per-building";
  let uniformDepthM: number | null = null;
  if (hasUniform) {
    const u = requireFinite("uniformDepthM", options.uniformDepthM as number);
    if (u < 0) throw new Error(`uniformDepthM must be >= 0 (water above first floor; pass 0 to model water below the first floor), got ${u}`);
    depths = new Map(buildings.map((b) => [b.id, u]));
    depthSource = "uniform";
    uniformDepthM = u;
  } else {
    const byId = options.depthsById as Record<string, number>;
    if (typeof byId !== "object" || Array.isArray(byId)) {
      throw new Error(`depthsById must be an object mapping inventory id to depth in meters; received ${Array.isArray(byId) ? "an array" : typeof byId}`);
    }
    depths = new Map();
    for (const [k, v] of Object.entries(byId)) {
      requireFinite(`depthsById["${k}"]`, v);
      if (v < 0) throw new Error(`depthsById["${k}"] must be >= 0 (water above first floor), got ${v}`);
      depths.set(k, v);
    }
    const missing = buildings.filter((b) => !depths.has(b.id)).map((b) => b.id);
    if (missing.length > 0) {
      throw new Error(`depthsById is missing depths for inventory ids: ${missing.join(", ")}`);
    }
    const unknown = [...depths.keys()].filter((k) => !seen.has(k));
    if (unknown.length > 0) {
      throw new Error(`depthsById contains ids not in the inventory: ${unknown.join(", ")}`);
    }
    depthSource = "per-building";
  }

  const curvesUsed: Record<FloodStructureType, number[]> = {
    resOneStory: [...DEFAULT_HAZUS_CURVES.resOneStory],
    resMultiStory: [...DEFAULT_HAZUS_CURVES.resMultiStory],
    commercial: [...DEFAULT_HAZUS_CURVES.commercial],
  };
  if (options.curves !== undefined && options.curves !== null) {
    if (typeof options.curves !== "object" || Array.isArray(options.curves)) {
      throw new Error("curves must be an object keyed by structureType with arrays of 16 percent values");
    }
    for (const t of FLOOD_STRUCTURE_TYPES) {
      const override = (options.curves as Record<string, unknown>)[t];
      if (override === undefined) continue;
      if (!Array.isArray(override) || override.length !== HAZUS_DEPTH_STEPS_FT.length) {
        throw new Error(`curves.${t} must be an array of exactly ${HAZUS_DEPTH_STEPS_FT.length} percent values (0 to 15 ft knots), got ${Array.isArray(override) ? `${override.length} entries` : typeof override}`);
      }
      curvesUsed[t] = (override as number[]).map((v, i) => requireRange(`curves.${t}[${i}]`, v, 0, 100));
    }
  }

  const bandRaw = options.sensitivityBand === undefined ? 0.25 : options.sensitivityBand;
  const band = requireRange("sensitivityBand", bandRaw, 0, 0.9);
  if (band === 0) throw new Error("sensitivityBand must be > 0; pass a positive band or omit it for the default 0.25");

  const perBuilding: FloodDamageRow[] = buildings.map((b, i) => {
    const depthM = depths.get(b.id) as number;
    const depthFt = depthM / FOOT_TO_M;
    const pct = interpHazardCurve(depthFt, curvesUsed[b.structureType]);
    const structureDamage = (pct / 100) * b.structureValue;
    const contentDamage = (pct / 100) * b.contentValue;
    return {
      index: i,
      id: b.id,
      structureType: b.structureType,
      depthM,
      depthFt,
      damagePct: pct,
      structureDamage,
      contentDamage,
      totalDamage: structureDamage + contentDamage,
      structureValue: b.structureValue,
      contentValue: b.contentValue,
      firstFloorElevM: b.firstFloorElevM,
    };
  });

  const byType: FloodDamageByType[] = FLOOD_STRUCTURE_TYPES.filter((t) => perBuilding.some((r) => r.structureType === t)).map((t) => {
    const rows = perBuilding.filter((r) => r.structureType === t);
    const structureDamageSum = rows.reduce((a, r) => a + r.structureDamage, 0);
    const contentDamageSum = rows.reduce((a, r) => a + r.contentDamage, 0);
    return {
      structureType: t,
      count: rows.length,
      structureValueSum: rows.reduce((a, r) => a + r.structureValue, 0),
      contentValueSum: rows.reduce((a, r) => a + r.contentValue, 0),
      structureDamageSum,
      contentDamageSum,
      totalDamageSum: structureDamageSum + contentDamageSum,
      meanDamagePct: rows.reduce((a, r) => a + r.damagePct, 0) / rows.length,
    };
  });

  const structureDamageTotal = perBuilding.reduce((a, r) => a + r.structureDamage, 0);
  const contentDamageTotal = perBuilding.reduce((a, r) => a + r.contentDamage, 0);
  const totalDamage = structureDamageTotal + contentDamageTotal;
  const exposureTotal = perBuilding.reduce((a, r) => a + r.structureValue + r.contentValue, 0);

  // sensitivity band: every curve percent scaled by (1 - band) / (1 + band),
  // clamped to [0, 100], then all totals recomputed
  let lowTotal = 0;
  let highTotal = 0;
  for (const r of perBuilding) {
    const c = curvesUsed[r.structureType];
    const scaledLow = interpHazardCurve(r.depthFt, c.map((v) => Math.min(100, Math.max(0, v * (1 - band)))));
    const scaledHigh = interpHazardCurve(r.depthFt, c.map((v) => Math.min(100, Math.max(0, v * (1 + band)))));
    lowTotal += (scaledLow / 100) * (r.structureValue + r.contentValue);
    highTotal += (scaledHigh / 100) * (r.structureValue + r.contentValue);
  }

  return {
    buildingCount: buildings.length,
    depthSource,
    uniformDepthM,
    curvesUsed,
    perBuilding,
    byType,
    structureDamageTotal,
    contentDamageTotal,
    totalDamage,
    exposureTotal,
    damageRatioPct: exposureTotal > 0 ? (totalDamage / exposureTotal) * 100 : 0,
    sensitivity: {
      band,
      lowTotal,
      highTotal,
      lowRatioPct: exposureTotal > 0 ? (lowTotal / exposureTotal) * 100 : 0,
      highRatioPct: exposureTotal > 0 ? (highTotal / exposureTotal) * 100 : 0,
    },
    citation: HAZUS_CITATION,
    note:
      "Depth-damage economics from HAZUS-style percent-of-value curves: percent damage at each building's depth above first floor is read from the editable curve table (piecewise linear between 1 ft knots, clamped at both ends) and applied to structure and content value. Content damage follows the structure percent (documented convention, not a separate measured curve). The sensitivity band is a deterministic what-if recomputation, not a published confidence interval. Values are caller-defined units; the model is currency agnostic.",
  };
}

// ---------------------------------------------------------------------------
// tool 2: bathtub inundation screening
// ---------------------------------------------------------------------------

export type DemValue = number | null;

export interface InundationSpill {
  row: number;
  col: number;
}

export interface InundationInventoryPoint {
  id: string;
  lat: number;
  lon: number;
}

export interface InundationStats {
  cells: number;
  areaM2: number;
  depthMinM: number | null;
  depthMeanM: number | null;
  depthMaxM: number | null;
}

export interface InundationResult {
  rows: number;
  cols: number;
  cellSizeM: number;
  origin: { lat: number; lon: number };
  waterLevelM: number;
  mode: "boundary" | "spill";
  spillPoints: InundationSpill[];
  nodataCells: number;
  connected: InundationStats;
  naive: InundationStats;
  isolatedBelowWaterCells: number;
  isolatedSample: { row: number; col: number; elevM: number; depthIfFilledM: number }[];
  floodedFlags: boolean[]; // row-major, connected-mode flooded mask
  naiveFlags: boolean[]; // row-major, naive below-threshold mask (for display)
  depthMap: (number | null)[]; // row-major, connected-mode water depth per cell, null where dry
  inventory: { id: string; row: number; col: number; insideGrid: boolean; cellElevM: number | null; flooded: boolean; depthM: number | null }[];
  affectedInventoryCount: number;
  note: string;
}

export interface InundationOptions {
  cellSizeM: number;
  originLat: number;
  originLon: number;
  waterLevelM: number;
  mode?: "boundary" | "spill";
  spillPoints?: InundationSpill[];
  inventory?: InundationInventoryPoint[];
}

// Bathtub inundation screening on a grid DEM. A cell floods when its ground
// elevation is strictly below the water level. Two counts are always reported
// and clearly labeled:
//   connected: queue-based flood fill. In boundary mode every boundary cell
//     below the water level seeds the fill; in spill mode only the given spill
//     cells seed it. Water spreads through 4-neighbors that are below the
//     level, so enclosed depressions NOT connected to the boundary (or a spill)
//     do not flood, however deep they are.
//   naive: every below-threshold cell marked flooded with no connectivity
//     test. This over-marks enclosed depressions; it is reported so the
//     difference is visible, not as an alternative truth.
// This is a screening method only: no hydrodynamic routing, no rainfall-runoff,
// no drainage or infiltration, and the connected test is a topological check,
// not a hydraulic one.
export function inundationScreening(dem: DemValue[][], options: InundationOptions): InundationResult {
  if (!Array.isArray(dem) || dem.length === 0) {
    throw new Error(`dem must be a non-empty array of rows, got ${Array.isArray(dem) ? `${dem.length} rows` : "not an array"}`);
  }
  const rows = dem.length;
  let cols = -1;
  let nodataCells = 0;
  for (let i = 0; i < rows; i++) {
    const row = dem[i];
    if (!Array.isArray(row)) throw new Error(`dem[${i}] must be an array of elevations (numbers or null), received ${typeof row}`);
    if (cols === -1) cols = row.length;
    if (row.length !== cols) {
      throw new Error(`dem must be rectangular; row ${i} has ${row.length} cells but row 0 has ${cols}`);
    }
    for (let j = 0; j < cols; j++) {
      const v = row[j];
      if (v !== null && !Number.isFinite(v)) {
        throw new Error(`dem[${i}][${j}] must be a finite elevation or null, got ${JSON.stringify(v)}`);
      }
      if (v === null) nodataCells += 1;
    }
  }
  if (cols === 0) throw new Error("dem rows must not be empty (0 columns)");
  if (rows * cols > 1000000) throw new Error(`dem has ${rows}x${cols} = ${rows * cols} cells; the cap is 1000000 cells`);
  const cellSizeM = requireRange("cellSizeM", options.cellSizeM, 0.001, 10000);
  const originLat = requireRange("originLat", options.originLat, -90, 90);
  const originLon = requireRange("originLon", options.originLon, -180, 180);
  const waterLevelM = requireFinite("waterLevelM", options.waterLevelM);
  const mode = options.mode === undefined ? "boundary" : options.mode;
  if (mode !== "boundary" && mode !== "spill") {
    throw new Error(`mode must be "boundary" or "spill"; received ${JSON.stringify(mode)}`);
  }

  const below: boolean[] = new Array(rows * cols).fill(false);
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const v = dem[i][j];
      below[i * cols + j] = v !== null && v < waterLevelM;
    }
  }

  const spills: InundationSpill[] = [];
  if (mode === "spill") {
    const raw = options.spillPoints;
    if (!Array.isArray(raw) || raw.length === 0) {
      throw new Error('spill mode requires a non-empty spillPoints array of { row, col } grid cells (boundary mode is the default when no spill is given)');
    }
    if (raw.length > 1000) throw new Error(`spillPoints has ${raw.length} entries; the cap is 1000`);
    const seenSpill = new Set<string>();
    for (let k = 0; k < raw.length; k++) {
      const sp = raw[k];
      if (!sp || typeof sp !== "object") throw new Error(`spillPoints[${k}] must be an object with integer row and col`);
      if (!Number.isInteger(sp.row) || !Number.isInteger(sp.col)) {
        throw new Error(`spillPoints[${k}].row and .col must be integers, got ${JSON.stringify(sp.row)}, ${JSON.stringify(sp.col)}`);
      }
      if (sp.row < 0 || sp.row >= rows || sp.col < 0 || sp.col >= cols) {
        throw new Error(`spillPoints[${k}] (${sp.row}, ${sp.col}) is outside the ${rows}x${cols} grid`);
      }
      if (dem[sp.row][sp.col] === null) {
        throw new Error(`spillPoints[${k}] (${sp.row}, ${sp.col}) is a no-data cell; spills must be on cells with elevations`);
      }
      const key = `${sp.row},${sp.col}`;
      if (seenSpill.has(key)) throw new Error(`spillPoints[${k}] (${sp.row}, ${sp.col}) is duplicated`);
      seenSpill.add(key);
      spills.push({ row: sp.row, col: sp.col });
    }
  }

  // queue-based flood fill (BFS, 4-neighbor, below-water cells only)
  const flooded: boolean[] = new Array(rows * cols).fill(false);
  const queue: number[] = [];
  if (mode === "boundary") {
    for (let j = 0; j < cols; j++) {
      if (below[j]) { flooded[j] = true; queue.push(j); } // row 0
      const b = (rows - 1) * cols + j;
      if (below[b] && !flooded[b]) { flooded[b] = true; queue.push(b); } // last row
    }
    for (let i = 0; i < rows; i++) {
      const l = i * cols;
      if (below[l] && !flooded[l]) { flooded[l] = true; queue.push(l); } // col 0
      const r = i * cols + (cols - 1);
      if (below[r] && !flooded[r]) { flooded[r] = true; queue.push(r); } // last col
    }
  } else {
    for (const sp of spills) {
      const idx = sp.row * cols + sp.col;
      if (below[idx] && !flooded[idx]) { flooded[idx] = true; queue.push(idx); }
    }
  }
  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const i = Math.floor(idx / cols);
    const j = idx % cols;
    if (i > 0) { const n = idx - cols; if (below[n] && !flooded[n]) { flooded[n] = true; queue.push(n); } }
    if (i < rows - 1) { const n = idx + cols; if (below[n] && !flooded[n]) { flooded[n] = true; queue.push(n); } }
    if (j > 0) { const n = idx - 1; if (below[n] && !flooded[n]) { flooded[n] = true; queue.push(n); } }
    if (j < cols - 1) { const n = idx + 1; if (below[n] && !flooded[n]) { flooded[n] = true; queue.push(n); } }
  }

  function stats(mask: boolean[]): InundationStats {
    let cells = 0;
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        const idx = i * cols + j;
        if (!mask[idx]) continue;
        cells += 1;
        const d = waterLevelM - (dem[i][j] as number);
        if (d < min) min = d;
        if (d > max) max = d;
        sum += d;
      }
    }
    return {
      cells,
      areaM2: cells * cellSizeM * cellSizeM,
      depthMinM: cells ? min : null,
      depthMeanM: cells ? sum / cells : null,
      depthMaxM: cells ? max : null,
    };
  }

  const connectedStats = stats(flooded);
  const naiveMask: boolean[] = [];
  for (let idx = 0; idx < rows * cols; idx++) naiveMask.push(below[idx]);
  const naiveStats = stats(naiveMask);
  const depthMap: (number | null)[] = [];
  for (let idx = 0; idx < rows * cols; idx++) depthMap.push(flooded[idx] ? waterLevelM - (dem[Math.floor(idx / cols)][idx % cols] as number) : null);

  const isolatedSample: { row: number; col: number; elevM: number; depthIfFilledM: number }[] = [];
  let isolated = 0;
  for (let i = 0; i < rows && isolatedSample.length < 100; i++) {
    for (let j = 0; j < cols && isolatedSample.length < 100; j++) {
      const idx = i * cols + j;
      if (below[idx] && !flooded[idx]) {
        isolated += 1;
        if (isolatedSample.length < 100) {
          isolatedSample.push({ row: i, col: j, elevM: dem[i][j] as number, depthIfFilledM: waterLevelM - (dem[i][j] as number) });
        }
      }
    }
  }

  const inventoryOut: { id: string; row: number; col: number; insideGrid: boolean; cellElevM: number | null; flooded: boolean; depthM: number | null }[] = [];
  let affected = 0;
  const inv = Array.isArray(options.inventory) ? options.inventory : [];
  if (options.inventory !== undefined && !Array.isArray(options.inventory)) {
    throw new Error("inventory must be an array of { id, lat, lon } points");
  }
  if (inv.length > 20000) throw new Error(`inventory has ${inv.length} entries; the cap is 20000`);
  const seenInv = new Set<string>();
  for (let k = 0; k < inv.length; k++) {
    const p = inv[k];
    if (!p || typeof p !== "object") throw new Error(`inventory[${k}] must be an object with id, lat, lon`);
    const id = requireId(`inventory[${k}].id`, p.id);
    if (seenInv.has(id)) throw new Error(`inventory id "${id}" is duplicated; ids must be unique`);
    seenInv.add(id);
    requireLatLon(`inventory[${k}]`, p);
    // platform convention: rows grow southward from the origin row, columns
    // eastward; the origin is the center of cell (0, 0)
    const dNorthM = (originLat - p.lat) * M_PER_DEG_LAT;
    const dEastM = (p.lon - originLon) * M_PER_DEG_LON_COS * Math.cos(originLat * DEG);
    const row = Math.round(dNorthM / cellSizeM);
    const col = Math.round(dEastM / cellSizeM);
    const insideGrid = row >= 0 && row < rows && col >= 0 && col < cols;
    const idx = insideGrid ? row * cols + col : -1;
    const elev = insideGrid ? dem[row][col] : null;
    const isFlooded = insideGrid && flooded[idx] === true;
    if (isFlooded) affected += 1;
    inventoryOut.push({
      id,
      row,
      col,
      insideGrid,
      cellElevM: elev,
      flooded: isFlooded,
      depthM: isFlooded ? waterLevelM - (elev as number) : null,
    });
  }

  return {
    rows,
    cols,
    cellSizeM,
    origin: { lat: originLat, lon: originLon },
    waterLevelM,
    mode,
    spillPoints: spills,
    nodataCells,
    connected: connectedStats,
    naive: naiveStats,
    isolatedBelowWaterCells: isolated,
    isolatedSample,
    floodedFlags: flooded,
    naiveFlags: naiveMask,
    depthMap,
    inventory: inventoryOut,
    affectedInventoryCount: affected,
    note:
      "Bathtub screening only: no hydrodynamic routing, no rainfall-runoff, no drainage or infiltration. Connected mode is a topological flood fill from the grid boundary (or the given spill points) through below-water cells; enclosed depressions with no path to the boundary do not flood. Naive mode marks every below-threshold cell regardless of connectivity and over-marks enclosed depressions; both counts are reported so the difference (isolatedBelowWaterCells) is visible. Cells flood when ground elevation is strictly below the water level, so flooded depths are strictly positive.",
  };
}

// ---------------------------------------------------------------------------
// tool 3: cyclone wind footprint (Holland 1980 parametric model)
// ---------------------------------------------------------------------------

export interface HollandParams {
  shapeB: number; // Holland B, dimensionless (published range roughly 1.0 to 2.5)
  dPPa: number; // ambient minus central pressure difference in Pa
  rhoAirKgM3: number; // near-surface air density, kg/m3
  f: number; // Coriolis parameter 2 * Omega * sin(lat), 1/s
  radiusMaxWindM: number; // radius of maximum wind, m
}

// Holland (1980) gradient wind speed at radius r (meters), m/s:
//   V(r) = sqrt( B * dP / rho * (Rm/r)^B * exp(-(Rm/r)^B) + (r*f/2)^2 ) - r*f/2
// At r = 0 the limit is 0 (the exponential term collapses faster than the power
// term grows); the Coriolis correction term (r*f/2) is retained per the paper.
export function hollandWindMs(rM: number, p: HollandParams): number {
  requireFinite("rM", rM);
  requireFinite("shapeB", p.shapeB);
  requireFinite("dPPa", p.dPPa);
  requireFinite("rhoAirKgM3", p.rhoAirKgM3);
  requireFinite("f", p.f);
  requireFinite("radiusMaxWindM", p.radiusMaxWindM);
  if (rM <= 0) return 0;
  const ratio = p.radiusMaxWindM / rM;
  const pow = Math.pow(ratio, p.shapeB);
  const v = Math.sqrt((p.shapeB * p.dPPa / p.rhoAirKgM3) * pow * Math.exp(-pow) + (rM * p.f / 2) ** 2) - (rM * p.f) / 2;
  return v;
}

// Saffir-Simpson Hurricane Wind Scale, NOAA National Weather Service
// (1-minute sustained winds): tropical storm 63 to 118 km/h, category 1
// 119 to 153, category 2 154 to 177, category 3 178 to 208, category 4
// 209 to 251, category 5 252 and above. Below 63 km/h is a tropical depression.
export const SAFFIR_CATEGORIES: readonly { name: string; minKmh: number; maxKmh: number }[] = [
  { name: "tropical depression", minKmh: 0, maxKmh: 63 },
  { name: "tropical storm", minKmh: 63, maxKmh: 119 },
  { name: "category 1", minKmh: 119, maxKmh: 154 },
  { name: "category 2", minKmh: 154, maxKmh: 178 },
  { name: "category 3", minKmh: 178, maxKmh: 209 },
  { name: "category 4", minKmh: 209, maxKmh: 252 },
  { name: "category 5", minKmh: 252, maxKmh: Infinity },
] as const;

export function saffirClass(windKmh: number): string {
  requireFinite("windKmh", windKmh);
  const w = Math.max(0, windKmh);
  for (const c of SAFFIR_CATEGORIES) {
    if (w < c.maxKmh) return c.name;
  }
  return SAFFIR_CATEGORIES[SAFFIR_CATEGORIES.length - 1].name;
}

export interface CycloneInput {
  centerLat: number;
  centerLon: number;
  centralPressureHpa: number;
  ambientPressureHpa: number;
  radiusMaxWindKm: number;
  forwardSpeedKmh: number;
  headingDeg: number;
  latitudeDeg?: number;
  shapeB?: number;
  rhoAirKgM3?: number;
  gridSizeN?: number;
  gridSpacingKm?: number;
  inventory?: { id?: string; lat: number; lon: number }[];
}

export interface CycloneResult {
  center: { lat: number; lon: number };
  centralPressureHpa: number;
  ambientPressureHpa: number;
  pressureDeficitHpa: number;
  radiusMaxWindKm: number;
  forwardSpeedKmh: number;
  headingDeg: number;
  latitudeDeg: number;
  coriolisF: number;
  shapeB: number;
  rhoAirKgM3: number;
  hemisphere: "north" | "south";
  vortexMaxKmh: number;
  combinedMaxKmh: number;
  gridMaxKmh: number;
  gridMaxRow: number;
  gridMaxCol: number;
  grid: { n: number; spacingKm: number; valuesKmh: number[]; centerRow: number; centerCol: number };
  windRadiiKm: { thresholdKmh: number; label: string; radiusKm: number | null }[];
  destructiveWindRadiusKm: number | null;
  azimuthProbe: { label: string; azimuthDeg: number; windAtRmKmh: number; radius119Km: number | null }[];
  categories: { name: string; minKmh: number; maxKmh: number; count: number }[];
  inventory: { index: number; id: string | null; lat: number; lon: number; distanceKm: number; bearingDeg: number; windKmh: number; category: string }[];
  saffirNote: string;
  note: string;
}

const CYCLONE_THRESHOLDS: readonly { thresholdKmh: number; label: string }[] = [
  { thresholdKmh: 63, label: "tropical storm force (63 km/h)" },
  { thresholdKmh: 119, label: "category 1 destructive (119 km/h)" },
  { thresholdKmh: 154, label: "category 2 (154 km/h)" },
  { thresholdKmh: 178, label: "category 3 (178 km/h)" },
  { thresholdKmh: 209, label: "category 4 (209 km/h)" },
  { thresholdKmh: 252, label: "category 5 (252 km/h)" },
] as const;

// Holland (1980) wind footprint with forward-motion asymmetry. The vortex is
// the published gradient-wind solution; forward motion is added by full vector
// superposition of the storm translation velocity on the tangential flow
// (stronger right of track in the northern hemisphere). Grid rows grow
// southward from the northern edge, columns eastward; row 0 col 0 is the
// northwest corner. Distances inside the footprint use the local planar
// convention; screening scale only.
export function cycloneWindField(input: CycloneInput): CycloneResult {
  if (!input || typeof input !== "object") throw new Error("cyclone input must be an object");
  const centerLat = requireRange("centerLat", input.centerLat, -89.5, 89.5);
  const centerLon = requireRange("centerLon", input.centerLon, -180, 180);
  const centralPressureHpa = requireRange("centralPressureHpa", input.centralPressureHpa, 500, 1100);
  const ambientPressureHpa = requireRange("ambientPressureHpa", input.ambientPressureHpa, 500, 1100);
  if (ambientPressureHpa <= centralPressureHpa) {
    throw new Error(`ambientPressureHpa (${ambientPressureHpa}) must be greater than centralPressureHpa (${centralPressureHpa}); a tropical cyclone requires a positive pressure deficit`);
  }
  const radiusMaxWindKm = requireRange("radiusMaxWindKm", input.radiusMaxWindKm, 2, 200);
  const forwardSpeedKmh = requireRange("forwardSpeedKmh", input.forwardSpeedKmh, 0, 150);
  const headingDeg = requireRange("headingDeg", input.headingDeg, 0, 360);
  const latitudeDeg = input.latitudeDeg === undefined ? centerLat : requireRange("latitudeDeg", input.latitudeDeg, -89.5, 89.5);
  const shapeB = input.shapeB === undefined ? 1.3 : requireRange("shapeB", input.shapeB, 0.5, 2.5);
  const rhoAirKgM3 = input.rhoAirKgM3 === undefined ? 1.0 : requireRange("rhoAirKgM3", input.rhoAirKgM3, 0.8, 1.4);
  const gridSizeN = input.gridSizeN === undefined ? 41 : input.gridSizeN;
  if (!Number.isInteger(gridSizeN) || gridSizeN < 3 || gridSizeN > 201 || gridSizeN % 2 === 0) {
    throw new Error(`gridSizeN must be an odd integer in [3, 201], got ${JSON.stringify(input.gridSizeN ?? null)}`);
  }
  const gridSpacingKm = input.gridSpacingKm === undefined ? 5 : requireRange("gridSpacingKm", input.gridSpacingKm, 0.5, 50);

  const f = 2 * OMEGA_RAD_S * Math.sin(latitudeDeg * DEG);
  const dPPa = (ambientPressureHpa - centralPressureHpa) * 100;
  const hp: HollandParams = { shapeB, dPPa, rhoAirKgM3, f, radiusMaxWindM: radiusMaxWindKm * 1000 };
  const hemisphere: "north" | "south" = latitudeDeg >= 0 ? "north" : "south";

  const vortexMaxKmh = hollandWindMs(hp.radiusMaxWindM, hp) * 3.6;
  const forwardMs = forwardSpeedKmh / 3.6;
  const combinedMaxKmh = (hollandWindMs(hp.radiusMaxWindM, hp) + forwardMs) * 3.6;

  // combined wind along azimuth thetaDeg at radius r: vortex tangential flow
  // rotated (counterclockwise circulation north of the equator, clockwise
  // south of it) plus the forward vector; the tangential bearing is theta - 90
  // (north hemisphere) or theta + 90 (south hemisphere)
  function combinedWindMs(rM: number, thetaDeg: number): number {
    const vt = hollandWindMs(rM, hp);
    if (vt === 0) return forwardMs;
    const tangentBearing = hemisphere === "north" ? thetaDeg - 90 : thetaDeg + 90;
    const cosDelta = Math.cos((tangentBearing - headingDeg) * DEG);
    return Math.sqrt(vt * vt + forwardMs * forwardMs + 2 * vt * forwardMs * cosDelta);
  }

  function radiusForThreshold(thresholdKmh: number, thetaDeg: number): number | null {
    const thr = thresholdKmh / 3.6;
    if (combinedWindMs(hp.radiusMaxWindM, thetaDeg) < thr) return null;
    let hi = Math.max(hp.radiusMaxWindM * 2, hp.radiusMaxWindM + 10000);
    while (combinedWindMs(hi, thetaDeg) >= thr && hi < 1500000) hi *= 1.5;
    if (combinedWindMs(hi, thetaDeg) >= thr) return null;
    let lo = hp.radiusMaxWindM;
    for (let it = 0; it < 80; it++) {
      const mid = (lo + hi) / 2;
      if (combinedWindMs(mid, thetaDeg) >= thr) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2 / 1000;
  }

  // grid wind field, row 0 is the north edge
  const n = gridSizeN;
  const spacingM = gridSpacingKm * 1000;
  const mid = (n - 1) / 2;
  const valuesKmh: number[] = new Array(n * n).fill(0);
  let gridMaxKmh = -1;
  let gridMaxRow = 0;
  let gridMaxCol = 0;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const east = (j - mid) * spacingM;
      const north = (mid - i) * spacingM;
      const r = Math.hypot(east, north);
      const theta = r > 0 ? ((Math.atan2(east, north) * RAD) % 360 + 360) % 360 : 0;
      const w = combinedWindMs(r, theta) * 3.6;
      valuesKmh[i * n + j] = w;
      if (w > gridMaxKmh) {
        gridMaxKmh = w;
        gridMaxRow = i;
        gridMaxCol = j;
      }
    }
  }

  // wind radii: max over 72 azimuths of the threshold crossing radius
  const azimuths: number[] = [];
  for (let a = 0; a < 360; a += 5) azimuths.push(a);
  const windRadiiKm = CYCLONE_THRESHOLDS.map(({ thresholdKmh, label }) => {
    let best: number | null = null;
    for (const az of azimuths) {
      const r = radiusForThreshold(thresholdKmh, az);
      if (r !== null && (best === null || r > best)) best = r;
    }
    return { thresholdKmh, label, radiusKm: best };
  });
  const destructiveWindRadiusKm = windRadiiKm.find((r) => r.thresholdKmh === 119)?.radiusKm ?? null;

  const probeAzimuths: { label: string; azimuthDeg: number }[] = [
    { label: "right of track", azimuthDeg: ((headingDeg + 90) % 360 + 360) % 360 },
    { label: "left of track", azimuthDeg: ((headingDeg + 270) % 360 + 360) % 360 },
    { label: "along track", azimuthDeg: ((headingDeg) % 360 + 360) % 360 },
    { label: "opposite track", azimuthDeg: ((headingDeg + 180) % 360 + 360) % 360 },
  ];
  const azimuthProbe = probeAzimuths.map((p) => ({
    label: p.label,
    azimuthDeg: p.azimuthDeg,
    windAtRmKmh: combinedWindMs(hp.radiusMaxWindM, p.azimuthDeg) * 3.6,
    radius119Km: radiusForThreshold(119, p.azimuthDeg),
  }));

  // inventory exposure with the same planar metric as the grid
  const inv = Array.isArray(input.inventory) ? input.inventory : [];
  if (input.inventory !== undefined && !Array.isArray(input.inventory)) {
    throw new Error("inventory must be an array of { id?, lat, lon } points");
  }
  if (inv.length > 2000) throw new Error(`inventory has ${inv.length} entries; the cap is 2000`);
  const lonMPerDeg = M_PER_DEG_LON_COS * Math.cos(centerLat * DEG);
  const inventory = inv.map((p, i) => {
    if (!p || typeof p !== "object") throw new Error(`inventory[${i}] must be an object with lat and lon`);
    requireLatLon(`inventory[${i}]`, p);
    const east = (p.lon - centerLon) * lonMPerDeg;
    const north = (p.lat - centerLat) * M_PER_DEG_LAT;
    const r = Math.hypot(east, north);
    const theta = r > 0 ? ((Math.atan2(east, north) * RAD) % 360 + 360) % 360 : 0;
    const windKmh = combinedWindMs(r, theta) * 3.6;
    return {
      index: i,
      id: typeof p.id === "string" && p.id.trim() !== "" ? p.id : null,
      lat: p.lat,
      lon: p.lon,
      distanceKm: r / 1000,
      bearingDeg: theta,
      windKmh,
      category: saffirClass(windKmh),
    };
  });
  const categories = SAFFIR_CATEGORIES.map((c) => ({
    name: c.name,
    minKmh: c.minKmh,
    maxKmh: c.maxKmh,
    count: inventory.filter((p) => p.category === c.name).length,
  }));

  return {
    center: { lat: centerLat, lon: centerLon },
    centralPressureHpa,
    ambientPressureHpa,
    pressureDeficitHpa: ambientPressureHpa - centralPressureHpa,
    radiusMaxWindKm,
    forwardSpeedKmh,
    headingDeg,
    latitudeDeg,
    coriolisF: f,
    shapeB,
    rhoAirKgM3,
    hemisphere,
    vortexMaxKmh,
    combinedMaxKmh,
    gridMaxKmh,
    gridMaxRow,
    gridMaxCol,
    grid: { n, spacingKm: gridSpacingKm, valuesKmh, centerRow: mid, centerCol: mid },
    windRadiiKm,
    destructiveWindRadiusKm,
    azimuthProbe,
    categories,
    inventory,
    saffirNote:
      "Saffir-Simpson categories per the NOAA National Weather Service scale (1-minute sustained winds): tropical depression below 63 km/h, tropical storm 63 to 118, category 1 119 to 153, category 2 154 to 177, category 3 178 to 208, category 4 209 to 251, category 5 252 and above.",
    note:
      "Holland (1980) parametric gradient-wind model with the Coriolis term retained; winds are gradient-level, no boundary-layer surface reduction is applied. Asymmetry is full vector superposition of the storm translation velocity on a symmetric vortex (stronger right of track in the northern hemisphere). This is a screening footprint of a parametric storm, not a forecast or a hindcast of any real event.",
  };
}

// ---------------------------------------------------------------------------
// tool 4: evacuation accessibility and heuristic supply prepositioning
// ---------------------------------------------------------------------------

export interface EvacPopulationPoint {
  id: string;
  lat: number;
  lon: number;
  persons: number;
}

export interface EvacShelter {
  id: string;
  lat: number;
  lon: number;
  capacity: number;
}

export interface SupplySite {
  id: string;
  lat: number;
  lon: number;
  tons: number;
}

export interface DemandSite {
  id: string;
  lat: number;
  lon: number;
  tons: number;
}

export interface EvacPointOutcome {
  id: string;
  persons: number;
  nearestShelterId: string;
  straightKm: number;
  detourKm: number;
  travelTimeMin: number;
  reachable: boolean;
}

export interface EvacShelterOutcome {
  id: string;
  capacity: number;
  naiveNearestPersons: number;
  overloaded: boolean;
  utilization: number | null;
}

export interface PrepositionAllocation {
  supplyId: string;
  demandId: string;
  tons: number;
  distanceKm: number;
  tonKm: number;
}

export interface EvacAccessResult {
  totalPersons: number;
  totalShelterCapacity: number;
  capacityAdequate: boolean;
  walkSpeedKmh: number;
  detourRatio: number;
  thresholdMin: number;
  perPoint: EvacPointOutcome[];
  underserved: EvacPointOutcome[];
  shelters: EvacShelterOutcome[];
  lanes: number;
  personsPerVehicle: number;
  roadCapacityVehPerLaneHour: number;
  vehiclesNeeded: number;
  clearingHours: number;
  prepositioning: {
    ran: boolean;
    allocations: PrepositionAllocation[];
    supplies: { id: string; tonsAvailable: number; tonsPlaced: number; tonsRemaining: number }[];
    demands: { id: string; tonsNeeded: number; tonsReceived: number; tonsUnmet: number }[];
    placedTons: number;
    unmetTons: number;
    totalTonKm: number;
  } | null;
  note: string;
}

export interface EvacAccessOptions {
  walkSpeedKmh?: number;
  detourRatio?: number;
  thresholdMin?: number;
  lanes?: number;
  personsPerVehicle?: number;
  roadCapacityVehPerLaneHour?: number;
  supplies?: SupplySite[];
  demands?: DemandSite[];
}

// Nearest-shelter evacuation accessibility. Straight-line haversine distance to
// the nearest shelter is inflated by a detour ratio (default 1.3, a common
// network-detour screening factor) and converted to travel time at the walking
// speed. Road-capacity clearing hours use the classic planning heuristic of 800
// vehicles per lane per hour (editable): vehiclesNeeded = persons /
// personsPerVehicle, clearingHours = vehiclesNeeded / (lanes * capacity).
// Shelter loads are the naive nearest-shelter loads (whoever is closest goes
// there), flagged against capacity; for a capacity-aware partition of demand
// across shelters see the geohaz vertical's evacuation tool, which owns that
// computation. Supply prepositioning is a greedy nearest-pair-first heuristic:
// deterministic, but not guaranteed to minimize total ton-km (that requires a
// transportation linear program); the verification harness compares it against
// brute force on small cases.
export function evacuationAccess(points: EvacPopulationPoint[], shelters: EvacShelter[], options: EvacAccessOptions = {}): EvacAccessResult {
  if (!Array.isArray(points) || points.length === 0) {
    throw new Error(`population points must be a non-empty array, got ${Array.isArray(points) ? points.length : "not an array"}`);
  }
  if (points.length > 50000) throw new Error(`points has ${points.length} entries; the cap is 50000`);
  if (!Array.isArray(shelters) || shelters.length === 0) {
    throw new Error(`shelters must be a non-empty array, got ${Array.isArray(shelters) ? shelters.length : "not an array"}`);
  }
  if (shelters.length > 5000) throw new Error(`shelters has ${shelters.length} entries; the cap is 5000`);

  const pointIds = new Set<string>();
  const pts = points.map((p, i) => {
    if (!p || typeof p !== "object") throw new Error(`points[${i}] must be an object with id, lat, lon, persons`);
    const id = requireId(`points[${i}].id`, p.id);
    if (pointIds.has(id)) throw new Error(`population point id "${id}" is duplicated; ids must be unique`);
    pointIds.add(id);
    requireLatLon(`points[${i}]`, p);
    requireFinite(`points[${i}].persons`, p.persons);
    if (p.persons < 0) throw new Error(`points[${i}].persons must be >= 0, got ${p.persons}`);
    return { id, lat: p.lat, lon: p.lon, persons: p.persons };
  });
  const shelterIds = new Set<string>();
  const shs = shelters.map((s, i) => {
    if (!s || typeof s !== "object") throw new Error(`shelters[${i}] must be an object with id, lat, lon, capacity`);
    const id = requireId(`shelters[${i}].id`, s.id);
    if (shelterIds.has(id)) throw new Error(`shelter id "${id}" is duplicated; ids must be unique`);
    shelterIds.add(id);
    requireLatLon(`shelters[${i}]`, s);
    requireFinite(`shelters[${i}].capacity`, s.capacity);
    if (s.capacity < 0) throw new Error(`shelters[${i}].capacity must be >= 0, got ${s.capacity}`);
    return { id, lat: s.lat, lon: s.lon, capacity: s.capacity };
  });

  const walkSpeedKmh = requireRange("walkSpeedKmh", options.walkSpeedKmh === undefined ? 5 : options.walkSpeedKmh, 0.5, 40);
  const detourRatio = requireRange("detourRatio", options.detourRatio === undefined ? 1.3 : options.detourRatio, 1, 5);
  const thresholdMin = requireRange("thresholdMin", options.thresholdMin === undefined ? 30 : options.thresholdMin, 0.1, 1440);
  const lanes = options.lanes === undefined ? 2 : options.lanes;
  if (!Number.isInteger(lanes) || lanes < 1 || lanes > 64) {
    throw new Error(`lanes must be an integer in [1, 64], got ${JSON.stringify(options.lanes ?? null)}`);
  }
  const personsPerVehicle = requireRange("personsPerVehicle", options.personsPerVehicle === undefined ? 3 : options.personsPerVehicle, 0.5, 10);
  const roadCapacityVehPerLaneHour = requireRange("roadCapacityVehPerLaneHour", options.roadCapacityVehPerLaneHour === undefined ? 800 : options.roadCapacityVehPerLaneHour, 100, 5000);

  const perPoint: EvacPointOutcome[] = pts.map((p) => {
    let bestId = "";
    let bestD = Infinity;
    for (const s of shs) {
      const d = haversineKm(p, s);
      if (d < bestD || (d === bestD && s.id < bestId)) {
        bestD = d;
        bestId = s.id;
      }
    }
    const detourKm = bestD * detourRatio;
    const travelTimeMin = (detourKm / walkSpeedKmh) * 60;
    return {
      id: p.id,
      persons: p.persons,
      nearestShelterId: bestId,
      straightKm: bestD,
      detourKm,
      travelTimeMin,
      reachable: travelTimeMin <= thresholdMin,
    };
  });
  const underserved = perPoint.filter((p) => !p.reachable).sort((a, b) => b.travelTimeMin - a.travelTimeMin);

  const sheltersOut: EvacShelterOutcome[] = shs.map((s) => {
    const naive = perPoint.filter((p) => p.nearestShelterId === s.id).reduce((a, p) => a + p.persons, 0);
    return {
      id: s.id,
      capacity: s.capacity,
      naiveNearestPersons: naive,
      overloaded: naive > s.capacity,
      utilization: s.capacity > 0 ? naive / s.capacity : null,
    };
  });

  const totalPersons = pts.reduce((a, p) => a + p.persons, 0);
  const totalShelterCapacity = shs.reduce((a, s) => a + s.capacity, 0);
  const vehiclesNeeded = totalPersons / personsPerVehicle;
  const clearingHours = vehiclesNeeded / (lanes * roadCapacityVehPerLaneHour);

  let prepositioning: EvacAccessResult["prepositioning"] = null;
  const hasSupplies = options.supplies !== undefined;
  const hasDemands = options.demands !== undefined;
  if (hasSupplies !== hasDemands) {
    throw new Error("prepositioning needs both supplies and demands; pass both arrays or neither");
  }
  if (hasSupplies && hasDemands) {
    const supplies = (options.supplies as SupplySite[]).map((s, i) => {
      if (!s || typeof s !== "object") throw new Error(`supplies[${i}] must be an object with id, lat, lon, tons`);
      const id = requireId(`supplies[${i}].id`, s.id);
      if (shelterIds.has(id) || pointIds.has(id)) throw new Error(`supplies[${i}].id "${id}" collides with a population point or shelter id; all ids must be unique within the request`);
      requireLatLon(`supplies[${i}]`, s);
      requireFinite(`supplies[${i}].tons`, s.tons);
      if (s.tons < 0) throw new Error(`supplies[${i}].tons must be >= 0, got ${s.tons}`);
      return { id, lat: s.lat, lon: s.lon, tons: s.tons };
    });
    const demands = (options.demands as DemandSite[]).map((d, i) => {
      if (!d || typeof d !== "object") throw new Error(`demands[${i}] must be an object with id, lat, lon, tons`);
      const id = requireId(`demands[${i}].id`, d.id);
      if (shelterIds.has(id) || pointIds.has(id)) throw new Error(`demands[${i}].id "${id}" collides with a population point or shelter id; all ids must be unique within the request`);
      requireLatLon(`demands[${i}]`, d);
      requireFinite(`demands[${i}].tons`, d.tons);
      if (d.tons < 0) throw new Error(`demands[${i}].tons must be >= 0, got ${d.tons}`);
      return { id, lat: d.lat, lon: d.lon, tons: d.tons };
    });
    const supIds = new Set<string>();
    for (const s of supplies) {
      if (supIds.has(s.id)) throw new Error(`supply id "${s.id}" is duplicated`);
      supIds.add(s.id);
    }
    const demIds = new Set<string>();
    for (const d of demands) {
      if (demIds.has(d.id)) throw new Error(`demand id "${d.id}" is duplicated`);
      if (supIds.has(d.id)) throw new Error(`demand id "${d.id}" duplicates a supply id; supply and demand ids must be distinct`);
      demIds.add(d.id);
    }
    if (supplies.length > 2000) throw new Error(`supplies has ${supplies.length} entries; the cap is 2000`);
    if (demands.length > 2000) throw new Error(`demands has ${demands.length} entries; the cap is 2000`);

    // greedy nearest-pair-first: repeatedly allocate the globally closest
    // (supply, demand) pair with remaining tonnage; ties break by supply id
    // then demand id, so the plan is deterministic
    const remainingSupply = new Map<string, number>(supplies.map((s) => [s.id, s.tons]));
    const remainingDemand = new Map<string, number>(demands.map((d) => [d.id, d.tons]));
    const pairs = supplies.flatMap((s) =>
      demands.map((d) => ({ s, d, distanceKm: haversineKm(s, d) })),
    );
    pairs.sort((a, b) =>
      a.distanceKm - b.distanceKm ||
      (a.s.id < b.s.id ? -1 : a.s.id > b.s.id ? 1 : 0) ||
      (a.d.id < b.d.id ? -1 : a.d.id > b.d.id ? 1 : 0),
    );
    const allocations: PrepositionAllocation[] = [];
    for (const pair of pairs) {
      const sRem = remainingSupply.get(pair.s.id) as number;
      const dRem = remainingDemand.get(pair.d.id) as number;
      if (sRem <= 0 || dRem <= 0) continue;
      const take = Math.min(sRem, dRem);
      remainingSupply.set(pair.s.id, sRem - take);
      remainingDemand.set(pair.d.id, dRem - take);
      allocations.push({ supplyId: pair.s.id, demandId: pair.d.id, tons: take, distanceKm: pair.distanceKm, tonKm: take * pair.distanceKm });
    }
    const suppliesOut = supplies.map((s) => {
      const placed = s.tons - (remainingSupply.get(s.id) as number);
      return { id: s.id, tonsAvailable: s.tons, tonsPlaced: placed, tonsRemaining: remainingSupply.get(s.id) as number };
    });
    const demandsOut = demands.map((d) => {
      const received = d.tons - (remainingDemand.get(d.id) as number);
      return { id: d.id, tonsNeeded: d.tons, tonsReceived: received, tonsUnmet: remainingDemand.get(d.id) as number };
    });
    const placedTons = allocations.reduce((a, al) => a + al.tons, 0);
    const unmetTons = demandsOut.reduce((a, d) => a + d.tonsUnmet, 0);
    const totalTonKm = allocations.reduce((a, al) => a + al.tonKm, 0);
    prepositioning = {
      ran: true,
      allocations,
      supplies: suppliesOut,
      demands: demandsOut,
      placedTons,
      unmetTons,
      totalTonKm,
    };
  }

  return {
    totalPersons,
    totalShelterCapacity,
    capacityAdequate: totalShelterCapacity >= totalPersons,
    walkSpeedKmh,
    detourRatio,
    thresholdMin,
    perPoint,
    underserved,
    shelters: sheltersOut,
    lanes,
    personsPerVehicle,
    roadCapacityVehPerLaneHour,
    vehiclesNeeded,
    clearingHours,
    prepositioning,
    note:
      "Travel times inflate straight-line haversine distance to the nearest shelter by the detour ratio at the given speed; they are screening values, not routed network times. Clearing hours use the 800 vehicles per lane per hour planning heuristic with no network model, no traffic progression and no contraflow assumption. Shelter loads are naive nearest-shelter loads flagged against capacity, not a capacity-aware partition (the geohaz vertical owns that computation). Prepositioning is a greedy nearest-pair-first heuristic: deterministic but not guaranteed to minimize ton-km; exact optimality requires a transportation linear program.",
  };
}

// ---------------------------------------------------------------------------
// tool 5: readiness audit (20-item weighted self-assessment)
// ---------------------------------------------------------------------------

export interface ReadyItem {
  id: string;
  label: string;
  weight: number;
}

// Twenty weighted checklist items. Each is scored 0 (absent), 1 (partial) or
// 2 (adequate) by the caller; weights sum to 100 so the weighted maximum is
// exactly 200 points. The domains follow standard emergency-management
// readiness frameworks (planning, warning, evacuation, logistics, recovery)
// but the weighting here is this tool's own and is not a published standard.
export const READY_ITEMS: readonly ReadyItem[] = [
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
] as const;

export const GRADE_SCALE: readonly { grade: string; minPct: number }[] = [
  { grade: "A", minPct: 90 },
  { grade: "B", minPct: 80 },
  { grade: "C", minPct: 70 },
  { grade: "D", minPct: 60 },
  { grade: "F", minPct: 0 },
] as const;

export function gradeFor(scorePct: number): string {
  requireFinite("scorePct", scorePct);
  for (const g of GRADE_SCALE) {
    if (scorePct >= g.minPct) return g.grade;
  }
  return "F";
}

export interface ReadinessResult {
  itemCount: number;
  weightSum: number;
  maxPoints: number;
  earnedPoints: number;
  scorePct: number;
  grade: string;
  gradeScale: { grade: string; minPct: number }[];
  items: { id: string; label: string; weight: number; score: number; contribution: number; maxContribution: number; gap: number }[];
  criticalGaps: { id: string; label: string; weight: number }[];
  partialItems: { id: string; label: string; weight: number }[];
  note: string;
}

// Weighted readiness self-assessment. The caller supplies one score per item
// (0 absent, 1 partial, 2 adequate); weights default to READY_ITEMS and may be
// overridden with any 20 positive numbers. scorePct = earned / (2 * weightSum).
// This is an honest self-assessment frame: nothing verifies the scores, and the
// letter grade is an internal tracking aid, not a certification, accreditation
// or compliance verdict.
export function readinessAudit(scores: number[], weightsOverride?: number[]): ReadinessResult {
  if (!Array.isArray(scores)) throw new Error(`scores must be an array of ${READY_ITEMS.length} integers, got ${typeof scores}`);
  if (scores.length !== READY_ITEMS.length) {
    throw new Error(`scores must have exactly ${READY_ITEMS.length} entries (one per checklist item), got ${scores.length}`);
  }
  const weights = weightsOverride === undefined ? READY_ITEMS.map((it) => it.weight) : weightsOverride;
  if (!Array.isArray(weights) || weights.length !== READY_ITEMS.length) {
    throw new Error(`weights must have exactly ${READY_ITEMS.length} entries, got ${Array.isArray(weights) ? weights.length : typeof weights}`);
  }
  const weightSum = weights.reduce((a, w) => a + requireFinite("weight", w), 0);
  for (let i = 0; i < weights.length; i++) {
    if (weights[i] <= 0) throw new Error(`weights[${i}] must be > 0, got ${weights[i]}`);
  }
  const items = scores.map((s, i) => {
    const item = READY_ITEMS[i];
    if (!Number.isInteger(s) || s < 0 || s > 2) {
      throw new Error(`scores[${i}] (${item.id}) must be an integer 0, 1 or 2 (0 absent, 1 partial, 2 adequate), got ${JSON.stringify(s ?? null)}`);
    }
    const w = weights[i];
    return {
      id: item.id,
      label: item.label,
      weight: w,
      score: s,
      contribution: s * w,
      maxContribution: 2 * w,
      gap: (2 - s) * w,
    };
  });
  const earnedPoints = items.reduce((a, it) => a + it.contribution, 0);
  const maxPoints = 2 * weightSum;
  const scorePct = maxPoints > 0 ? (earnedPoints / maxPoints) * 100 : 0;
  return {
    itemCount: items.length,
    weightSum,
    maxPoints,
    earnedPoints,
    scorePct,
    grade: gradeFor(scorePct),
    gradeScale: GRADE_SCALE.map((g) => ({ ...g })),
    items,
    criticalGaps: items.filter((it) => it.score === 0).map((it) => ({ id: it.id, label: it.label, weight: it.weight })),
    partialItems: items.filter((it) => it.score === 1).map((it) => ({ id: it.id, label: it.label, weight: it.weight })),
    note:
      "Honest self-assessment frame: every score is caller-supplied and nothing here verifies it against field evidence. The letter grade is an internal tracking aid for comparing self-assessments over time; it is not a certification, accreditation or compliance verdict of any kind.",
  };
}
