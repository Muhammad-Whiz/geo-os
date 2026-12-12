// GEO OS built environment: civil engineering and urban planning math over
// real inputs. Departments L (civil infrastructure) and M (urban and regional
// planning). Pure deterministic functions on GeoJSON and elevation grids,
// plus real-data fetchers (Open-Meteo DEM, OpenStreetMap API) with honest
// verbatim failures. No mock data anywhere: inputs are user GeoJSON, real
// fixtures, or live keyless APIs.
//
// Documented models and tolerances (stated, not hidden):
//   - Local meter projection shared with network.ts: 110540 m per degree of
//     latitude and 111320*cos(lat) m per degree of longitude evaluated at a
//     stated origin latitude. All planar math (areas, setbacks, clipping,
//     face tracing, circumradii) happens in this space around a documented
//     origin. Fine at neighborhood scale (a few km); errors grow slowly
//     beyond that.
//   - Distances between far-apart points (coverage checks) use haversine on
//     the mean Earth radius 6371008.8 m, same as network.ts.
//   - DEM grids are row-major sample lattices: origin is the southwest sample,
//     rows run north, columns run east. Cell volumes are vertical prisms
//     (cell area at the row latitude times the elevation difference), the
//     classic grid method. No TIN prism method in this build.
//   - Street block faces come from a planar face traversal (rotation system):
//     at each node the next edge is the first outgoing edge clockwise after
//     the reverse edge. Positive signed area faces are interior blocks. Bridge
//     (dead-end) edges produce degenerate zero-area walks that are excluded
//     from the block list; the Euler face count is reported alongside so the
//     difference is always visible.
//   - Setback envelopes are built by Sutherland-Hodgman half-plane clipping:
//     every boundary edge is offset inward by its class setback. This is
//     slightly optimistic at corners versus a true Minkowski erosion; the
//     note string on every result says so.
//   - Facility coverage is sampled: each street segment is evaluated at
//     equally spaced midpoints (default 15 m). Boundary positions can differ
//     from exact coverage by up to half the sample spacing.
//   - The walkability composite is a PROTOTYPE index: weights and benchmark
//     anchors are documented defaults, not adopted municipal standards.
//
// Fetchers run on global fetch by default; callers may inject a transport
// (the API route injects a node:https family 4 transport because undici
// fetch times out against some upstream hosts from this egress, a failure
// mode measured and documented in src/lib/geoos/http.ts).

import {
  M_PER_DEG_LAT,
  buildGraph,
  extractLines,
  forwardBearingDeg,
  haversineM,
  metersPerDegLon,
  parseFeatureCollection,
  type BuiltGraph,
  type ExtractedLine,
  type Position,
} from "./network";

export type Pt = [number, number]; // local meter x (east), y (north)

// ---------- minimal GeoJSON typing (kept local, no external schema deps) ----------

export interface GeoFeature {
  type: "Feature";
  geometry: { type: string; coordinates: unknown } | null;
  properties: Record<string, unknown> | null;
  id?: string | number;
}

export interface GeoFc {
  type: "FeatureCollection";
  features: GeoFeature[];
  [key: string]: unknown;
}

// ---------- small geometry helpers ----------

export function toLocalMeters(p: Position, origin: Position): Pt {
  return [(p[0] - origin[0]) * metersPerDegLon(origin[1]), (p[1] - origin[1]) * M_PER_DEG_LAT];
}

export function toLonLat(p: Pt, origin: Position): Position {
  return [origin[0] + p[0] / metersPerDegLon(origin[1]), origin[1] + p[1] / M_PER_DEG_LAT];
}

export function normalizeDeg180(d: number): number {
  let x = ((d + 180) % 360 + 360) % 360 - 180;
  if (x === -180) x = 180;
  return x;
}

export function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

export function shoelaceArea(ring: Pt[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

export function ringPerimeter(ring: Pt[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    s += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  return s;
}

export function pointToSegmentDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-12) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.min(1, Math.max(0, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

// Sutherland-Hodgman clip: keep the half plane nx*x + ny*y <= c
function clipHalfPlane(poly: Pt[], nx: number, ny: number, c: number): Pt[] {
  const eps = 1e-9;
  const out: Pt[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const cur = poly[i];
    const nxt = poly[(i + 1) % n];
    const dc = cur[0] * nx + cur[1] * ny;
    const dn = nxt[0] * nx + nxt[1] * ny;
    const curIn = dc <= c + eps;
    const nxtIn = dn <= c + eps;
    if (curIn) {
      out.push(cur);
      if (!nxtIn) out.push(lineHit(cur, nxt, nx, ny, c));
    } else if (nxtIn) {
      out.push(lineHit(cur, nxt, nx, ny, c));
    }
  }
  return out;
  function lineHit(a: Pt, b: Pt, nx2: number, ny2: number, c2: number): Pt {
    const da = a[0] * nx2 + a[1] * ny2;
    const db = b[0] * nx2 + b[1] * ny2;
    const t = (c2 - da) / (db - da);
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  }
}

function convexHull(points: Pt[]): Pt[] {
  if (points.length < 3) return points.slice();
  const sorted = points.slice().sort((a, b) => (a[0] === b[0] ? a[1] - b[1] : a[0] - b[0]));
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Pt[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

// ---------- GeoJSON input extraction (verbatim rejections) ----------

interface RingPart {
  featureIndex: number;
  exterior: Position[];
  holes: Position[][];
  properties: Record<string, unknown> | null;
}

function positionArray(v: unknown, where: string): Position[] {
  if (!Array.isArray(v)) throw new Error(`${where}: coordinates are not an array`);
  const out: Position[] = [];
  for (let i = 0; i < v.length; i++) {
    const p = v[i];
    if (
      !Array.isArray(p) ||
      p.length < 2 ||
      typeof p[0] !== "number" ||
      typeof p[1] !== "number" ||
      !Number.isFinite(p[0]) ||
      !Number.isFinite(p[1])
    ) {
      throw new Error(`${where}: position ${i} is not a finite [lon, lat] pair`);
    }
    out.push([p[0], p[1]]);
  }
  return out;
}

function singlePosition(v: unknown, where: string): Position {
  if (
    !Array.isArray(v) ||
    v.length < 2 ||
    typeof v[0] !== "number" ||
    typeof v[1] !== "number" ||
    !Number.isFinite(v[0]) ||
    !Number.isFinite(v[1])
  ) {
    throw new Error(`${where}: coordinates are not a finite [lon, lat] pair`);
  }
  return [v[0], v[1]];
}

function dedupeRing(ring: Position[]): Position[] {
  const out: Position[] = [];
  for (const p of ring) {
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  const first = out[0];
  const last = out[out.length - 1];
  if (out.length > 1 && first[0] === last[0] && first[1] === last[1]) out.pop();
  return out;
}

// exterior rings (and hole lists) of every Polygon part; MultiPolygon parts
// are flattened when allowMulti, otherwise rejected verbatim
export function extractPolygonParts(fc: unknown, allowMulti: boolean, label: string): RingPart[] {
  const features = parseFeatureCollection(fc);
  const parts: RingPart[] = [];
  for (let fi = 0; fi < features.length; fi++) {
    const g = features[fi].geometry;
    if (!g) throw new Error(`${label} feature ${fi}: no geometry`);
    const gt = typeof g.type === "string" ? g.type : "none";
    if (gt !== "Polygon" && gt !== "MultiPolygon") {
      throw new Error(`${label} feature ${fi}: geometry type ${gt} is not Polygon or MultiPolygon`);
    }
    if (gt === "MultiPolygon" && !allowMulti) {
      throw new Error(`${label} feature ${fi}: MultiPolygon is not accepted here (Polygon only); split it first`);
    }
    const polys: unknown[] =
      gt === "Polygon" ? [g.coordinates] : Array.isArray(g.coordinates) ? (g.coordinates as unknown[]) : [];
    if (polys.length === 0) throw new Error(`${label} feature ${fi}: ${gt} has no polygon parts`);
    for (let pi = 0; pi < polys.length; pi++) {
      const rings = polys[pi];
      if (!Array.isArray(rings) || rings.length === 0) {
        throw new Error(`${label} feature ${fi} part ${pi}: polygon has no rings`);
      }
      const exteriorRaw = positionArray(rings[0], `${label} feature ${fi} part ${pi} exterior ring`);
      const exterior = dedupeRing(exteriorRaw);
      if (exterior.length < 3) {
        throw new Error(`${label} feature ${fi} part ${pi}: exterior ring has ${exterior.length} unique positions; at least 3 needed`);
      }
      const holes: Position[][] = [];
      for (let hi = 1; hi < rings.length; hi++) {
        const hole = dedupeRing(positionArray(rings[hi], `${label} feature ${fi} part ${pi} hole ${hi - 1}`));
        if (hole.length >= 3) holes.push(hole);
      }
      parts.push({
        featureIndex: fi,
        exterior,
        holes,
        properties: (features[fi] as unknown as { properties?: Record<string, unknown> }).properties ?? null,
      });
    }
  }
  if (parts.length === 0) throw new Error(`${label}: the FeatureCollection contains no polygon geometry`);
  return parts;
}

function ringOrigin(ring: Position[]): Position {
  let lonSum = 0;
  let latSum = 0;
  for (const p of ring) {
    lonSum += p[0];
    latSum += p[1];
  }
  return [lonSum / ring.length, latSum / ring.length];
}

// planar polygon area in m2 (exterior minus holes) in local meter space
function partAreaM2(part: { exterior: Position[]; holes: Position[][] }): number {
  const origin = ringOrigin(part.exterior);
  let area = Math.abs(shoelaceArea(part.exterior.map((p) => toLocalMeters(p, origin))));
  for (const hole of part.holes) {
    area -= Math.abs(shoelaceArea(hole.map((p) => toLocalMeters(p, origin))));
  }
  return Math.max(0, area);
}

// ---------- tool 1: earthworks cut and fill between two DEM grids (L-007) ----------

export interface DemGrid {
  name?: string;
  origin: Position; // [lon, lat] of the southwest sample
  dLatDeg: number; // row step toward north, positive
  dLonDeg: number; // column step toward east, positive
  rows: number;
  cols: number;
  elevationsM: number[]; // row-major; row 0 is the southernmost row
}

export function validateDemGrid(v: unknown, label: string): DemGrid {
  if (!v || typeof v !== "object") throw new Error(`${label}: grid input is not an object`);
  const g = v as Record<string, unknown>;
  const origin = g.origin;
  if (!Array.isArray(origin) || origin.length < 2 || typeof origin[0] !== "number" || typeof origin[1] !== "number") {
    throw new Error(`${label}: origin must be a [lon, lat] pair`);
  }
  if (origin[0] < -180 || origin[0] > 180 || origin[1] < -90 || origin[1] > 90) {
    throw new Error(`${label}: origin ${origin[0]}, ${origin[1]} is outside the WGS84 range`);
  }
  const rows = g.rows;
  const cols = g.cols;
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || (rows as number) < 2 || (cols as number) < 2) {
    throw new Error(`${label}: rows and cols must be integers of at least 2 (got rows ${String(rows)}, cols ${String(cols)})`);
  }
  const dLatDeg = g.dLatDeg;
  const dLonDeg = g.dLonDeg;
  if (typeof dLatDeg !== "number" || dLatDeg <= 0 || typeof dLonDeg !== "number" || dLonDeg <= 0) {
    throw new Error(`${label}: dLatDeg and dLonDeg must be positive numbers`);
  }
  const elev = g.elevationsM;
  if (!Array.isArray(elev) || elev.length !== (rows as number) * (cols as number)) {
    throw new Error(
      `${label}: elevationsM must be a row-major array of ${(rows as number) * (cols as number)} values (rows x cols); got ${Array.isArray(elev) ? elev.length : typeof elev}`,
    );
  }
  for (let i = 0; i < elev.length; i++) {
    if (typeof elev[i] !== "number" || !Number.isFinite(elev[i] as number)) {
      throw new Error(`${label}: elevationsM[${i}] is not a finite number`);
    }
  }
  return {
    name: typeof g.name === "string" ? g.name : undefined,
    origin: [origin[0], origin[1]],
    dLatDeg,
    dLonDeg,
    rows: rows as number,
    cols: cols as number,
    elevationsM: elev as number[],
  };
}

export interface DemGridSummary {
  name: string;
  rows: number;
  cols: number;
  cellCount: number;
  minElevM: number;
  maxElevM: number;
  meanElevM: number;
  spacingLatM: number;
  spacingLonM: number;
  bbox: [number, number, number, number];
  planAreaM2: number;
}

export function demGridSummary(g: DemGrid): DemGridSummary {
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  for (const e of g.elevationsM) {
    min = Math.min(min, e);
    max = Math.max(max, e);
    sum += e;
  }
  const latMid = g.origin[1] + ((g.rows - 1) * g.dLatDeg) / 2;
  const spacingLatM = g.dLatDeg * M_PER_DEG_LAT;
  const spacingLonM = g.dLonDeg * metersPerDegLon(latMid);
  const planAreaM2 = spacingLatM * spacingLonM * (g.rows - 1) * (g.cols - 1);
  return {
    name: g.name ?? "unnamed grid",
    rows: g.rows,
    cols: g.cols,
    cellCount: g.rows * g.cols,
    minElevM: min,
    maxElevM: max,
    meanElevM: sum / g.elevationsM.length,
    spacingLatM,
    spacingLonM,
    bbox: [
      g.origin[0],
      g.origin[1],
      g.origin[0] + (g.cols - 1) * g.dLonDeg,
      g.origin[1] + (g.rows - 1) * g.dLatDeg,
    ],
    planAreaM2,
  };
}

// deterministic design surface: an inclined plane over the existing grid
export function designPlaneGrid(
  existing: DemGrid,
  params: { padElevM: number; slopePctAlongLon?: number; slopePctAlongLat?: number; name?: string },
): DemGrid {
  if (typeof params.padElevM !== "number" || !Number.isFinite(params.padElevM)) {
    throw new Error("designPlaneGrid: padElevM must be a finite number (meters above datum)");
  }
  const slopeLon = params.slopePctAlongLon ?? 0;
  const slopeLat = params.slopePctAlongLat ?? 0;
  if (!Number.isFinite(slopeLon) || !Number.isFinite(slopeLat)) {
    throw new Error("designPlaneGrid: slope percentages must be finite numbers");
  }
  const latMid = existing.origin[1] + ((existing.rows - 1) * existing.dLatDeg) / 2;
  const elevationsM: number[] = new Array(existing.rows * existing.cols);
  for (let j = 0; j < existing.rows; j++) {
    const yM = j * existing.dLatDeg * M_PER_DEG_LAT;
    for (let i = 0; i < existing.cols; i++) {
      const xM = i * existing.dLonDeg * metersPerDegLon(latMid);
      elevationsM[j * existing.cols + i] =
        params.padElevM + (slopeLon / 100) * xM + (slopeLat / 100) * yM;
    }
  }
  return {
    name: params.name ?? `design plane pad ${params.padElevM} m, slopes ${slopeLon}/${slopeLat} percent`,
    origin: existing.origin,
    dLatDeg: existing.dLatDeg,
    dLonDeg: existing.dLonDeg,
    rows: existing.rows,
    cols: existing.cols,
    elevationsM,
  };
}

export interface DepthRangeRow {
  rangeLabel: string;
  cutM3: number;
  fillM3: number;
  cells: number;
}

export interface CutFillResult {
  method: string;
  rows: number;
  cols: number;
  cells: number;
  meanCellAreaM2: number;
  totalPlanAreaM2: number;
  cutM3: number;
  fillM3: number;
  netM3: number;
  cutAreaM2: number;
  fillAreaM2: number;
  unchangedAreaM2: number;
  meanCutDepthM: number | null;
  meanFillDepthM: number | null;
  maxCutDepthM: number;
  maxFillDepthM: number;
  balanceRatio: number;
  balanceFlag: boolean;
  balanceNote: string;
  depthBreaksM: number[];
  depthRanges: DepthRangeRow[];
  modelNote: string;
}

export interface CutFillOptions {
  depthBreaksM?: number[];
  balanceTolerancePct?: number;
}

export function cutFillVolumes(existing: DemGrid, proposed: DemGrid, options?: CutFillOptions): CutFillResult {
  if (
    existing.rows !== proposed.rows ||
    existing.cols !== proposed.cols ||
    existing.origin[0] !== proposed.origin[0] ||
    existing.origin[1] !== proposed.origin[1] ||
    existing.dLatDeg !== proposed.dLatDeg ||
    existing.dLonDeg !== proposed.dLonDeg
  ) {
    throw new Error(
      `surface grids do not share the same lattice: existing is ${existing.rows}x${existing.cols} at origin ${existing.origin[0]}, ${existing.origin[1]} step ${existing.dLatDeg}/${existing.dLonDeg} deg while proposed is ${proposed.rows}x${proposed.cols} at origin ${proposed.origin[0]}, ${proposed.origin[1]} step ${proposed.dLatDeg}/${proposed.dLonDeg} deg; resample one surface to match the other before differencing`,
    );
  }
  const breaks = options?.depthBreaksM ?? [0.5, 1, 2];
  if (!Array.isArray(breaks) || breaks.some((b) => typeof b !== "number" || !Number.isFinite(b) || b <= 0)) {
    throw new Error("cutFillVolumes: depthBreaksM must be positive numbers when provided");
  }
  const sortedBreaks = breaks.slice().sort((a, b) => a - b);
  const tolerancePct = options?.balanceTolerancePct ?? 10;
  if (typeof tolerancePct !== "number" || !Number.isFinite(tolerancePct) || tolerancePct < 0) {
    throw new Error("cutFillVolumes: balanceTolerancePct must be a non negative number");
  }

  const latMid = existing.origin[1] + ((existing.rows - 1) * existing.dLatDeg) / 2;
  const spacingLatM = existing.dLatDeg * M_PER_DEG_LAT;
  const spacingLonM = existing.dLonDeg * metersPerDegLon(latMid);
  // per-row cell area varies with latitude; the summary uses the mid latitude
  const rowArea = (j: number) =>
    existing.dLatDeg * M_PER_DEG_LAT * (existing.dLonDeg * metersPerDegLon(existing.origin[1] + j * existing.dLatDeg));

  let cutM3 = 0;
  let fillM3 = 0;
  let cutAreaM2 = 0;
  let fillAreaM2 = 0;
  let unchangedAreaM2 = 0;
  let maxCut = 0;
  let maxFill = 0;
  let totalPlanAreaM2 = 0;
  const rangeCut = new Array(sortedBreaks.length + 1).fill(0);
  const rangeFill = new Array(sortedBreaks.length + 1).fill(0);
  const rangeCells = new Array(sortedBreaks.length + 1).fill(0);

  for (let j = 0; j < existing.rows; j++) {
    const cellArea = rowArea(j);
    totalPlanAreaM2 += cellArea * existing.cols;
    for (let i = 0; i < existing.cols; i++) {
      const k = j * existing.cols + i;
      const dz = proposed.elevationsM[k] - existing.elevationsM[k];
      let bucket = sortedBreaks.findIndex((b) => Math.abs(dz) <= b);
      if (bucket < 0) bucket = sortedBreaks.length;
      if (dz > 0) {
        fillM3 += dz * cellArea;
        fillAreaM2 += cellArea;
        maxFill = Math.max(maxFill, dz);
        rangeFill[bucket] += dz * cellArea;
        rangeCells[bucket] += 1;
      } else if (dz < 0) {
        cutM3 += -dz * cellArea;
        cutAreaM2 += cellArea;
        maxCut = Math.max(maxCut, -dz);
        rangeCut[bucket] += -dz * cellArea;
        rangeCells[bucket] += 1;
      } else {
        unchangedAreaM2 += cellArea;
        rangeCells[bucket] += 1;
      }
    }
  }

  const netM3 = fillM3 - cutM3;
  const denom = Math.max(cutM3, fillM3);
  const balanceRatio = denom > 0 ? netM3 / denom : 0;
  const balanceFlag = denom === 0 || Math.abs(netM3) <= (tolerancePct / 100) * denom;

  const rangeLabel = (idx: number, kind: "cut" | "fill"): string => {
    const lo = idx === 0 ? 0 : sortedBreaks[idx - 1];
    const hi = idx < sortedBreaks.length ? sortedBreaks[idx] : null;
    if (hi === null) return `over ${lo} m ${kind}`;
    return `${lo} to ${hi} m ${kind}`;
  };
  const depthRanges: DepthRangeRow[] = [];
  for (let idx = 0; idx <= sortedBreaks.length; idx++) {
    depthRanges.push({
      rangeLabel: rangeLabel(idx, "cut"),
      cutM3: rangeCut[idx],
      fillM3: rangeFill[idx],
      cells: rangeCells[idx],
    });
  }

  return {
    method: "grid differencing, vertical prism per cell",
    rows: existing.rows,
    cols: existing.cols,
    cells: existing.rows * existing.cols,
    meanCellAreaM2: spacingLatM * spacingLonM,
    totalPlanAreaM2,
    cutM3,
    fillM3,
    netM3,
    cutAreaM2,
    fillAreaM2,
    unchangedAreaM2,
    meanCutDepthM: cutAreaM2 > 0 ? cutM3 / cutAreaM2 : null,
    meanFillDepthM: fillAreaM2 > 0 ? fillM3 / fillAreaM2 : null,
    maxCutDepthM: maxCut,
    maxFillDepthM: maxFill,
    balanceRatio,
    balanceFlag,
    balanceNote:
      denom === 0
        ? "surfaces are identical: no earthworks"
        : balanceFlag
          ? `balanced within ${tolerancePct} percent (net ${netM3.toFixed(1)} m3 of ${denom.toFixed(1)} m3 moved)`
          : `out of balance beyond ${tolerancePct} percent (net ${netM3.toFixed(1)} m3 of ${denom.toFixed(1)} m3 moved)`,
    depthBreaksM: sortedBreaks,
    depthRanges,
    modelNote:
      "vertical prisms on the sample lattice; cell area computed at each row latitude; no TIN prism method and no shrink and swell factors in this build",
  };
}

// ---------- tool 2: alignment geometry from a centerline (L-001 subset) ----------

export interface AlignmentVertexRow {
  vertexIndex: number;
  lon: number;
  lat: number;
  chainageM: number;
  inBearingDeg: number | null;
  outBearingDeg: number | null;
  deflectionDeg: number | null;
  radiusM: number | null;
  belowMinRadius: boolean;
}

export interface AlignmentResult {
  lineIndex: number;
  featureIndex: number;
  partIndex: number;
  vertexCount: number;
  segmentCount: number;
  totalLengthM: number;
  startBearingDeg: number | null;
  endBearingDeg: number | null;
  netTurnDeg: number;
  maxAbsDeflectionDeg: number;
  minRadiusM: number | null;
  designMinRadiusM: number;
  flaggedVertexCount: number;
  vertices: AlignmentVertexRow[];
  modelNote: string;
}

export interface AlignmentOptions {
  lineIndex?: number;
  designMinRadiusM?: number;
}

export function alignmentGeometry(fc: unknown, options?: AlignmentOptions): AlignmentResult {
  const designMinRadiusM = options?.designMinRadiusM ?? 100;
  if (typeof designMinRadiusM !== "number" || !Number.isFinite(designMinRadiusM) || designMinRadiusM <= 0) {
    throw new Error("alignmentGeometry: designMinRadiusM must be a positive number of meters");
  }
  const { lines, nonLineFeatures } = extractLines(fc);
  const lineIndex = options?.lineIndex ?? 0;
  if (!Number.isInteger(lineIndex) || (lineIndex as number) < 0 || (lineIndex as number) >= lines.length) {
    throw new Error(
      `alignmentGeometry: lineIndex ${String(lineIndex)} is out of range; the dataset has ${lines.length} measured line(s) (${nonLineFeatures} non line features skipped)`,
    );
  }
  const line: ExtractedLine = lines[lineIndex as number];
  const coords = line.coords;
  const segBearings: number[] = [];
  for (let i = 1; i < coords.length; i++) segBearings.push(forwardBearingDeg(coords[i - 1], coords[i]));

  const vertices: AlignmentVertexRow[] = [];
  let minRadius: number | null = null;
  let maxAbsDeflection = 0;
  let flaggedCount = 0;
  let netTurn = 0;

  for (let i = 0; i < coords.length; i++) {
    const inB = i > 0 ? segBearings[i - 1] : null;
    const outB = i < coords.length - 1 ? segBearings[i] : null;
    let deflection: number | null = null;
    let radius: number | null = null;
    if (inB !== null && outB !== null) {
      deflection = normalizeDeg180(outB - inB);
      netTurn += deflection;
      maxAbsDeflection = Math.max(maxAbsDeflection, Math.abs(deflection));
      // circumradius of three consecutive vertices in local meter space
      const origin = coords[i];
      const p1 = toLocalMeters(coords[i - 1], origin);
      const p2: Pt = [0, 0];
      const p3 = toLocalMeters(coords[i + 1], origin);
      const a = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      const b = Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
      const c = Math.hypot(p3[0] - p1[0], p3[1] - p1[1]);
      const area2 = Math.abs((p2[0] - p1[0]) * (p3[1] - p1[1]) - (p2[1] - p1[1]) * (p3[0] - p1[0]));
      if (area2 > 1e-9 && a > 0 && b > 0) {
        radius = (a * b * c) / (2 * area2);
        if (minRadius === null || radius < minRadius) minRadius = radius;
      }
    }
    const belowMin = radius !== null && radius < designMinRadiusM;
    if (belowMin) flaggedCount++;
    vertices.push({
      vertexIndex: i,
      lon: coords[i][0],
      lat: coords[i][1],
      chainageM: line.cum[i],
      inBearingDeg: inB,
      outBearingDeg: outB,
      deflectionDeg: deflection,
      radiusM: radius,
      belowMinRadius: belowMin,
    });
  }

  return {
    lineIndex,
    featureIndex: line.featureIndex,
    partIndex: line.partIndex,
    vertexCount: coords.length,
    segmentCount: coords.length - 1,
    totalLengthM: line.lengthM,
    startBearingDeg: segBearings.length > 0 ? segBearings[0] : null,
    endBearingDeg: segBearings.length > 0 ? segBearings[segBearings.length - 1] : null,
    netTurnDeg: normalizeDeg180(netTurn),
    maxAbsDeflectionDeg: maxAbsDeflection,
    minRadiusM: minRadius,
    designMinRadiusM,
    flaggedVertexCount: flaggedCount,
    vertices,
    modelNote:
      "chainage by haversine; radius is the circumradius of three consecutive vertices in local meter space (null where collinear or at line ends); deflection is the signed turn at each vertex; flagged means the circumradius is below designMinRadiusM",
  };
}

// ---------- tool 3: setback and zoning envelope check (M-019, M-020 subset) ----------

export interface SetbackRules {
  frontSetbackM: number;
  sideSetbackM: number;
  rearSetbackM: number;
  minLotAreaM2?: number;
  minFrontageM?: number;
  maxCoverageRatio?: number;
  roadToleranceM?: number;
}

export interface SetbackEdgeRow {
  edgeIndex: number;
  edgeClass: "front" | "side" | "rear";
  lengthM: number;
  distToRoadM: number;
  setbackM: number;
}

export interface SetbackParcelResult {
  parcelIndex: number;
  parcelId: string;
  areaM2: number;
  perimeterM: number;
  frontageM: number;
  nearestRoadDistanceM: number;
  frontEdgeCount: number;
  rearEdgeCount: number;
  sideEdgeCount: number;
  edges: SetbackEdgeRow[];
  buildableAreaM2: number;
  buildablePolygonCount: number;
  buildableRings: Position[][];
  coverageRatio: number | null;
  violations: string[];
  conforms: boolean;
}

export interface SetbackResult {
  parcels: SetbackParcelResult[];
  parcelCount: number;
  conformingCount: number;
  violatingCount: number;
  skippedChecks: string[];
  modelNote: string;
}

function validateRuleNum(v: number | undefined, key: string, min: number, exclusiveMax?: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new Error(`setback rules.${key} must be a finite number`);
  if (v < min) throw new Error(`setback rules.${key} must be >= ${min}`);
  if (exclusiveMax !== undefined && v > exclusiveMax) {
    throw new Error(`setback rules.${key} must be <= ${exclusiveMax}`);
  }
  return v;
}

export function setbackEnvelopeCheck(
  parcelsFc: unknown,
  roadsFc: unknown,
  rules: SetbackRules,
  buildingsFc?: unknown,
): SetbackResult {
  if (!rules || typeof rules !== "object") throw new Error("setbackEnvelopeCheck: rules object is required");
  const frontS = validateRuleNum(rules.frontSetbackM, "frontSetbackM", 0);
  const sideS = validateRuleNum(rules.sideSetbackM, "sideSetbackM", 0);
  const rearS = validateRuleNum(rules.rearSetbackM, "rearSetbackM", 0);
  const roadTol = rules.roadToleranceM === undefined ? 2 : validateRuleNum(rules.roadToleranceM, "roadToleranceM", 0);
  const minLotAreaM2 =
    rules.minLotAreaM2 === undefined ? undefined : validateRuleNum(rules.minLotAreaM2, "minLotAreaM2", 0);
  const minFrontageM =
    rules.minFrontageM === undefined ? undefined : validateRuleNum(rules.minFrontageM, "minFrontageM", 0);
  const maxCoverageRatio =
    rules.maxCoverageRatio === undefined
      ? undefined
      : validateRuleNum(rules.maxCoverageRatio, "maxCoverageRatio", 0, 1);

  const roads = extractLines(roadsFc);
  if (roads.lines.length === 0) {
    throw new Error("setbackEnvelopeCheck: the road reference contains no LineString geometry");
  }

  let buildingParts: RingPart[] | null = null;
  if (buildingsFc !== undefined && buildingsFc !== null) {
    buildingParts = extractPolygonParts(buildingsFc, true, "building footprints");
  }

  const parcelParts = extractPolygonParts(parcelsFc, false, "parcels");
  const skippedChecks: string[] = [];
  if (maxCoverageRatio !== undefined && buildingParts === null) {
    skippedChecks.push(
      "maxCoverageRatio was set but no building footprint GeoJSON was supplied, so the coverage check was skipped on every parcel",
    );
  }
  if (buildingParts !== null && maxCoverageRatio === undefined) {
    skippedChecks.push("building footprints were supplied but maxCoverageRatio is unset, so the coverage check was not evaluated");
  }

  const parcels: SetbackParcelResult[] = [];

  for (let idx = 0; idx < parcelParts.length; idx++) {
    const part = parcelParts[idx];
    const origin = ringOrigin(part.exterior);
    const ring = part.exterior.map((p) => toLocalMeters(p, origin));
    if (shoelaceArea(ring) < 0) ring.reverse();
    const areaM2 = Math.abs(shoelaceArea(ring));
    if (areaM2 < 0.01) {
      throw new Error(`parcels: parcel at feature ${part.featureIndex} degenerates to zero plan area in local meter space`);
    }
    const perimeterM = ringPerimeter(ring);

    // road geometry in this parcel's local space
    const roadSegs: [Pt, Pt][] = [];
    for (const rl of roads.lines) {
      const local = rl.coords.map((p) => toLocalMeters(p, origin));
      for (let i = 1; i < local.length; i++) roadSegs.push([local[i - 1], local[i]]);
    }

    const n = ring.length;
    const edges: { i: number; a: Pt; b: Pt; nx: number; ny: number; len: number; dist: number }[] = [];
    for (let i = 0; i < n; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % n];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy);
      if (len < 1e-9) continue;
      const nx = dy / len;
      const ny = -dx / len; // outward normal for a CCW ring
      const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      let dist = Infinity;
      for (const [ra, rb] of roadSegs) dist = Math.min(dist, pointToSegmentDist(mid, ra, rb));
      edges.push({ i, a, b, nx, ny, len, dist });
    }
    const minDist = edges.reduce((m, e) => Math.min(m, e.dist), Infinity);
    const frontEdges = edges.filter((e) => e.dist <= minDist + roadTol);
    let fnx = 0;
    let fny = 0;
    for (const e of frontEdges) {
      fnx += e.nx;
      fny += e.ny;
    }
    const fLen = Math.hypot(fnx, fny);
    if (fLen < 1e-9) {
      // opposite fronts cancel; fall back to the closest front edge normal
      const closest = frontEdges.reduce((m, e) => (e.dist < m.dist ? e : m), frontEdges[0]);
      fnx = closest.nx;
      fny = closest.ny;
    } else {
      fnx /= fLen;
      fny /= fLen;
    }
    const rearCandidates = edges
      .filter((e) => !frontEdges.includes(e) && e.nx * fnx + e.ny * fny < -0.5)
      .sort((a, b) => b.dist - a.dist);
    const rearEdge = rearCandidates.length > 0 ? rearCandidates[0] : null;

    const edgeRows: SetbackEdgeRow[] = [];
    let frontageM = 0;
    let frontCount = 0;
    let rearCount = 0;
    let sideCount = 0;
    for (const e of edges) {
      const isFront = frontEdges.includes(e);
      const isRear = rearEdge !== null && e === rearEdge;
      const cls: "front" | "side" | "rear" = isFront ? "front" : isRear ? "rear" : "side";
      const setbackM = cls === "front" ? frontS : cls === "rear" ? rearS : sideS;
      if (cls === "front") {
        frontCount++;
        frontageM += e.len;
      } else if (cls === "rear") rearCount++;
      else sideCount++;
      edgeRows.push({ edgeIndex: e.i, edgeClass: cls, lengthM: e.len, distToRoadM: e.dist, setbackM });
    }

    // buildable envelope: clip the parcel by each inward offset edge in turn
    let buildable: Pt[] = ring;
    let collapseViolation: string | null = null;
    for (const e of edges) {
      const isFront = frontEdges.includes(e);
      const isRear = rearEdge !== null && e === rearEdge;
      const cls: "front" | "side" | "rear" = isFront ? "front" : isRear ? "rear" : "side";
      const s = cls === "front" ? frontS : cls === "rear" ? rearS : sideS;
      const c = e.nx * e.a[0] + e.ny * e.a[1] - s;
      const clipped = clipHalfPlane(buildable, e.nx, e.ny, c);
      if (clipped.length < 3) {
        collapseViolation = `${cls} setback of ${s} m on edge ${e.i} (${e.len.toFixed(1)} m long, ${e.dist.toFixed(1)} m from the road) eliminates the buildable envelope`;
        buildable = [];
        break;
      }
      buildable = clipped;
    }
    const buildableAreaM2 = buildable.length >= 3 ? Math.abs(shoelaceArea(buildable)) : 0;
    const buildableRings: Position[][] =
      buildable.length >= 3
        ? [buildable.map((p) => toLonLat(p, origin))]
        : [];

    const violations: string[] = [];
    if (collapseViolation) violations.push(collapseViolation);
    if (minLotAreaM2 !== undefined && areaM2 < minLotAreaM2) {
      violations.push(`lot area ${areaM2.toFixed(1)} m2 is below the minimum lot area of ${minLotAreaM2.toFixed(1)} m2`);
    }
    if (minFrontageM !== undefined && frontageM < minFrontageM) {
      violations.push(`frontage ${frontageM.toFixed(1)} m is below the minimum frontage of ${minFrontageM.toFixed(1)} m`);
    }

    let coverageRatio: number | null = null;
    if (buildingParts !== null && maxCoverageRatio !== undefined) {
      const parcelConstraints: [number, number, number][] = [];
      for (const e of edges) {
        parcelConstraints.push([e.nx, e.ny, e.nx * e.a[0] + e.ny * e.a[1]]);
      }
      let buildingInsideM2 = 0;
      for (const bp of buildingParts) {
        if (partAreaM2(bp) <= 0) continue;
        const bOrigin = ringOrigin(bp.exterior);
        const extLocal = bp.exterior.map((p) => toLocalMeters(p, bOrigin));
        // clip the building part by this parcel, then translate into the
        // parcel local frame by clipping in parcel space
        const parcelOriginLocalExt = extLocal.map((p) => toLonLat(p, bOrigin)).map((p) => toLocalMeters(p, origin));
        if (shoelaceArea(parcelOriginLocalExt) < 0) parcelOriginLocalExt.reverse();
        let clipped = parcelOriginLocalExt;
        for (const [nx, ny, c] of parcelConstraints) {
          clipped = clipHalfPlane(clipped, nx, ny, c);
          if (clipped.length < 3) break;
        }
        let inside = clipped.length >= 3 ? Math.abs(shoelaceArea(clipped)) : 0;
        for (const hole of bp.holes) {
          const holeLocal = hole.map((p) => toLocalMeters(p, bOrigin));
          const holeParcelLocal = holeLocal.map((p) => toLonLat(p, bOrigin)).map((p) => toLocalMeters(p, origin));
          if (shoelaceArea(holeParcelLocal) < 0) holeParcelLocal.reverse();
          let clippedHole = holeParcelLocal;
          for (const [nx, ny, c] of parcelConstraints) {
            clippedHole = clipHalfPlane(clippedHole, nx, ny, c);
            if (clippedHole.length < 3) break;
          }
          if (clippedHole.length >= 3) inside -= Math.abs(shoelaceArea(clippedHole));
        }
        buildingInsideM2 += Math.max(0, inside);
      }
      coverageRatio = buildingInsideM2 / areaM2;
      if (coverageRatio > maxCoverageRatio) {
        violations.push(
          `building coverage ${(coverageRatio * 100).toFixed(1)} percent of the lot exceeds the maximum ${(maxCoverageRatio * 100).toFixed(1)} percent (${buildingInsideM2.toFixed(1)} m2 of footprint on ${areaM2.toFixed(1)} m2)`,
        );
      }
    }

    const parcelProps = part.properties ?? {};
    const parcelId =
      typeof parcelProps.parcelId === "string"
        ? parcelProps.parcelId
        : typeof parcelProps.name === "string" && parcelProps.name !== ""
          ? parcelProps.name
          : `parcel ${idx}`;

    parcels.push({
      parcelIndex: idx,
      parcelId,
      areaM2,
      perimeterM,
      frontageM,
      nearestRoadDistanceM: minDist,
      frontEdgeCount: frontCount,
      rearEdgeCount: rearCount,
      sideEdgeCount: sideCount,
      edges: edgeRows,
      buildableAreaM2,
      buildablePolygonCount: buildableRings.length,
      buildableRings,
      coverageRatio,
      violations,
      conforms: violations.length === 0,
    });
  }

  return {
    parcels,
    parcelCount: parcels.length,
    conformingCount: parcels.filter((p) => p.conforms).length,
    violatingCount: parcels.filter((p) => !p.conforms).length,
    skippedChecks,
    modelNote:
      "edge classes from road proximity: edges whose midpoint sits within roadToleranceM of the closest road distance are front, the farthest edge whose outward normal opposes the front normal is rear, the rest are side; the envelope is the parcel clipped inward by each edge setback (Sutherland-Hodgman), which is slightly optimistic at corners versus a true Minkowski erosion; areas use the local meter projection",
  };
}

// ---------- tool 4: street connectivity, blocks and density (M-029) ----------

export interface BlockFaceRow {
  faceIndex: number;
  vertexCount: number;
  areaM2: number;
  perimeterM: number;
  ring: Position[];
}

export interface StreetStatsOptions {
  areaPolygon?: unknown;
  minBlockAreaM2?: number;
}

export interface StreetStatsResult {
  nodeCount: number;
  edgeCount: number;
  segmentCount: number;
  componentCount: number;
  intersectionCount: number;
  deadEndCount: number;
  networkLengthM: number;
  studyAreaSource: string;
  studyAreaM2: number;
  intersectionDensityPerKm2: number;
  networkDensityKmPerKm2: number;
  edgeNodeRatio: number;
  cyclomaticNumber: number;
  blockCount: number;
  meanBlockAreaM2: number;
  medianBlockAreaM2: number;
  minBlockAreaM2: number;
  maxBlockAreaM2: number;
  blocks: BlockFaceRow[];
  faceTraceNote: string;
}

export function streetNetworkStats(fc: unknown, options?: StreetStatsOptions): StreetStatsResult {
  const minBlockArea = options?.minBlockAreaM2 ?? 25;
  if (typeof minBlockArea !== "number" || minBlockArea < 0) {
    throw new Error("streetNetworkStats: minBlockAreaM2 must be a non negative number");
  }
  const graph: BuiltGraph = buildGraph(fc);
  if (graph.nodes.length === 0) {
    throw new Error("streetNetworkStats: the street network built no graph nodes");
  }

  // study area: supplied polygon or convex hull of the node positions
  const origin: Position = [
    (Math.min(...graph.nodes.map((n) => n.lon)) + Math.max(...graph.nodes.map((n) => n.lon))) / 2,
    (Math.min(...graph.nodes.map((n) => n.lat)) + Math.max(...graph.nodes.map((n) => n.lat))) / 2,
  ];
  let studyAreaM2 = 0;
  let studyAreaSource = "convex hull of network nodes";
  if (options?.areaPolygon !== undefined && options.areaPolygon !== null) {
    const parts = extractPolygonParts(options.areaPolygon, true, "area polygon");
    const p = parts[0];
    const o = ringOrigin(p.exterior);
    let a = Math.abs(shoelaceArea(p.exterior.map((q) => toLocalMeters(q, o))));
    for (const hole of p.holes) a -= Math.abs(shoelaceArea(hole.map((q) => toLocalMeters(q, o))));
    studyAreaM2 = Math.max(0, a);
    studyAreaSource = "supplied area polygon (first polygon of the input)";
  } else {
    const uniq = new Map<string, Pt>();
    for (const nd of graph.nodes) uniq.set(nd.key, toLocalMeters([nd.lon, nd.lat], origin));
    const hull = convexHull([...uniq.values()]);
    studyAreaM2 = hull.length >= 3 ? Math.abs(shoelaceArea(hull)) : 0;
  }
  if (studyAreaM2 <= 0) {
    throw new Error("streetNetworkStats: study area is zero; supply options.areaPolygon (a Polygon FeatureCollection) or use a spread out network");
  }

  // directed edge lists for the face traversal
  type OutEdge = { edgeIndex: number; dir: 0 | 1; toNode: number; toPos: Position; bearing: number };
  const outEdges: OutEdge[][] = graph.nodes.map(() => []);
  for (const e of graph.edges) {
    outEdges[e.u].push({ edgeIndex: e.edgeIndex, dir: 0, toNode: e.v, toPos: e.bPos, bearing: forwardBearingDeg(e.aPos, e.bPos) });
    outEdges[e.v].push({ edgeIndex: e.edgeIndex, dir: 1, toNode: e.u, toPos: e.aPos, bearing: forwardBearingDeg(e.bPos, e.aPos) });
  }
  for (const list of outEdges) list.sort((a, b) => a.bearing - b.bearing || a.edgeIndex - b.edgeIndex || a.dir - b.dir);

  const visited = new Set<string>();
  const blockAreas: number[] = [];
  const blocks: BlockFaceRow[] = [];
  let tracedFaces = 0;
  for (let u = 0; u < outEdges.length; u++) {
    for (const start of outEdges[u]) {
      const startId = `${start.edgeIndex}:${start.dir}`;
      if (visited.has(startId)) continue;
      const ringLocal: Pt[] = [];
      let cur: OutEdge = start;
      let guard = 0;
      while (guard++ < outEdges.length * 4 + 16) {
        visited.add(`${cur.edgeIndex}:${cur.dir}`);
        ringLocal.push(toLocalMeters(cur.toPos, origin));
        const outs = outEdges[cur.toNode];
        let revIdx = -1;
        for (let i = 0; i < outs.length; i++) {
          if (outs[i].edgeIndex === cur.edgeIndex && outs[i].dir !== cur.dir) {
            revIdx = i;
            break;
          }
        }
        if (revIdx < 0) break;
        const rev = outs[revIdx];
        let next: OutEdge | null = null;
        for (let i = 1; i <= outs.length; i++) {
          const cand = outs[(revIdx + i) % outs.length];
          if (cand.edgeIndex === cur.edgeIndex && cand.dir !== cur.dir) continue;
          if (cand.bearing > rev.bearing) {
            next = cand;
            break;
          }
        }
        if (!next) {
          for (const cand of outs) {
            if (cand.edgeIndex === cur.edgeIndex && cand.dir !== cur.dir) continue;
            next = cand;
            break;
          }
        }
        if (!next) break;
        if (next.edgeIndex === start.edgeIndex && next.dir === start.dir) break;
        cur = next;
      }
      const area = shoelaceArea(ringLocal);
      tracedFaces++;
      if (area > 0 && area >= minBlockArea) {
        blockAreas.push(area);
        blocks.push({
          faceIndex: blocks.length,
          vertexCount: ringLocal.length,
          areaM2: area,
          perimeterM: ringPerimeter(ringLocal),
          ring: ringLocal.map((p) => toLonLat(p, origin)),
        });
      }
    }
  }

  // components via BFS over the undirected graph
  let componentCount = 0;
  const seen = new Array(graph.nodes.length).fill(false);
  const adjacency: number[][] = graph.nodes.map(() => []);
  for (const e of graph.edges) {
    adjacency[e.u].push(e.v);
    adjacency[e.v].push(e.u);
  }
  for (let i = 0; i < graph.nodes.length; i++) {
    if (seen[i]) continue;
    componentCount++;
    const stack = [i];
    seen[i] = true;
    while (stack.length > 0) {
      const v = stack.pop() as number;
      for (const w of adjacency[v]) {
        if (!seen[w]) {
          seen[w] = true;
          stack.push(w);
        }
      }
    }
  }

  const intersectionCount = graph.nodes.filter((n) => n.degree >= 3).length;
  const deadEndCount = graph.nodes.filter((n) => n.degree === 1).length;
  const sortedAreas = blockAreas.slice().sort((a, b) => a - b);
  const median = sortedAreas.length === 0 ? 0 : sortedAreas[Math.floor(sortedAreas.length / 2)];
  const mean = sortedAreas.length === 0 ? 0 : sortedAreas.reduce((s, a) => s + a, 0) / sortedAreas.length;

  return {
    nodeCount: graph.nodes.length,
    edgeCount: graph.edges.length,
    segmentCount: graph.degenerateSegments + graph.edges.length,
    componentCount,
    intersectionCount,
    deadEndCount,
    networkLengthM: graph.totalLengthM,
    studyAreaSource,
    studyAreaM2,
    intersectionDensityPerKm2: intersectionCount / (studyAreaM2 / 1e6),
    networkDensityKmPerKm2: graph.totalLengthM / 1000 / (studyAreaM2 / 1e6),
    edgeNodeRatio: graph.nodes.length > 0 ? graph.edges.length / graph.nodes.length : 0,
    cyclomaticNumber: graph.edges.length - graph.nodes.length + componentCount,
    blockCount: blocks.length,
    meanBlockAreaM2: mean,
    medianBlockAreaM2: median,
    minBlockAreaM2: sortedAreas.length > 0 ? sortedAreas[0] : 0,
    maxBlockAreaM2: sortedAreas.length > 0 ? sortedAreas[sortedAreas.length - 1] : 0,
    blocks,
    faceTraceNote: `planar face traversal visited ${tracedFaces} directed edge walks including degenerate dead end walks; the Euler face count for this graph is ${graph.edges.length - graph.nodes.length + componentCount + 1} including outer faces; block faces are the positive area walks at or above ${minBlockArea} m2`,
  };
}

// ---------- tool 5: land use mix entropy (M-006, M-028 input) ----------

export interface LandUseClassRow {
  landUseClass: string;
  featureCount: number;
  areaM2: number;
  share: number;
}

export interface LandUseMixResult {
  classProperty: string;
  featureCount: number;
  unclassifiedFeatureCount: number;
  classCount: number;
  totalClassifiedAreaM2: number;
  shannonEntropyNat: number;
  shannonEntropyBits: number;
  maxEntropyNat: number;
  normalizedEntropy: number;
  effectiveClassCount: number;
  giniSimpsonIndex: number;
  classes: LandUseClassRow[];
  areaModelNote: string;
}

export function landUseMixEntropy(fc: unknown, options?: { classProperty?: string }): LandUseMixResult {
  const classProperty = options?.classProperty ?? "class";
  const parts = extractPolygonParts(fc, true, "land use polygons");
  const perClass = new Map<string, { area: number; count: number }>();
  let unclassified = 0;
  let featureCount = 0;
  for (const part of parts) {
    featureCount++;
    const props = part.properties ?? {};
    const rawClass = props[classProperty];
    const cls = rawClass === undefined || rawClass === null || rawClass === "" ? null : String(rawClass);
    const area = partAreaM2(part);
    if (cls === null) {
      unclassified++;
      continue;
    }
    const cur = perClass.get(cls) ?? { area: 0, count: 0 };
    cur.area += area;
    cur.count += 1;
    perClass.set(cls, cur);
  }
  const totalArea = [...perClass.values()].reduce((s, c) => s + c.area, 0);
  if (totalArea <= 0) {
    throw new Error(
      `landUseMixEntropy: classified polygon area totals 0 m2 (property "${classProperty}"); check the class property name and polygon geometry`,
    );
  }
  const classRows: LandUseClassRow[] = [...perClass.entries()]
    .map(([cls, c]) => ({ landUseClass: cls, featureCount: c.count, areaM2: c.area, share: c.area / totalArea }))
    .sort((a, b) => b.areaM2 - a.areaM2);
  const K = classRows.length;
  let H = 0;
  let simpson = 0;
  for (const row of classRows) {
    if (row.share > 0) H -= row.share * Math.log(row.share);
    simpson += row.share * row.share;
  }
  const maxH = K > 1 ? Math.log(K) : 0;
  return {
    classProperty,
    featureCount,
    unclassifiedFeatureCount: unclassified,
    classCount: K,
    totalClassifiedAreaM2: totalArea,
    shannonEntropyNat: H,
    shannonEntropyBits: H / Math.LN2,
    maxEntropyNat: maxH,
    normalizedEntropy: maxH > 0 ? H / maxH : 0,
    effectiveClassCount: Math.exp(H),
    giniSimpsonIndex: 1 - simpson,
    classes: classRows,
    areaModelNote:
      "planar areas in local meter space around each polygon vertex mean (110540 m per degree lat, 111320*cos(lat) per degree lon); holes subtract; features missing the class property are counted but excluded from the entropy",
  };
}

// ---------- tool 6: walkability composite, prototype (M-028) ----------

export interface WalkabilityWeights {
  intersectionDensity?: number;
  landUseMix?: number;
  networkDensity?: number;
  deadEndRatio?: number;
}

export interface WalkabilityComponentRow {
  component: string;
  raw: number;
  unit: string;
  benchmarkLow: number;
  benchmarkHigh: number;
  normalized: number;
  weight: number;
  contribution: number;
  direction: "higher is more walkable" | "lower is more walkable";
}

export interface WalkabilityResult {
  prototype: true;
  score: number;
  scoreLabel: string;
  activeWeightSum: number;
  components: WalkabilityComponentRow[];
  metrics: {
    intersectionDensityPerKm2: number;
    networkDensityKmPerKm2: number;
    deadEndRatio: number;
    meanBlockAreaM2: number;
    normalizedEntropy: number;
    landUseClassCount: number;
  };
  notes: string[];
}

export function walkabilityIndex(input: {
  streets: unknown;
  landUse?: unknown;
  areaPolygon?: unknown;
  weights?: WalkabilityWeights;
}): WalkabilityResult {
  if (!input || typeof input !== "object") throw new Error("walkabilityIndex: input object is required");
  const w = input.weights ?? {};
  const wi = w.intersectionDensity ?? 0.35;
  const wl = w.landUseMix ?? 0.3;
  const wn = w.networkDensity ?? 0.2;
  const wd = w.deadEndRatio ?? 0.15;
  for (const [name, val] of [
    ["weights.intersectionDensity", wi],
    ["weights.landUseMix", wl],
    ["weights.networkDensity", wn],
    ["weights.deadEndRatio", wd],
  ] as const) {
    if (typeof val !== "number" || !Number.isFinite(val) || val < 0) {
      throw new Error(`walkabilityIndex: ${name} must be a non negative finite number`);
    }
  }

  const stats = streetNetworkStats(input.streets, { areaPolygon: input.areaPolygon });
  const deadEndRatio = stats.nodeCount > 0 ? stats.deadEndCount / stats.nodeCount : 0;

  const notes: string[] = [
    "PROTOTYPE composite index: weights and benchmark anchors are documented defaults in src/lib/geoos/built.ts, not adopted municipal standards",
    `study area source: ${stats.studyAreaSource}`,
  ];

  const components: WalkabilityComponentRow[] = [];
  const linNorm = (raw: number, low: number, high: number) => clamp01((raw - low) / (high - low));
  const invNorm = (raw: number, low: number, high: number) => clamp01((high - raw) / (high - low));

  components.push({
    component: "intersectionDensity",
    raw: stats.intersectionDensityPerKm2,
    unit: "intersections per km2",
    benchmarkLow: 50,
    benchmarkHigh: 150,
    normalized: linNorm(stats.intersectionDensityPerKm2, 50, 150),
    weight: wi,
    contribution: 0,
    direction: "higher is more walkable",
  });
  components.push({
    component: "networkDensity",
    raw: stats.networkDensityKmPerKm2,
    unit: "km of street per km2",
    benchmarkLow: 5,
    benchmarkHigh: 20,
    normalized: linNorm(stats.networkDensityKmPerKm2, 5, 20),
    weight: wn,
    contribution: 0,
    direction: "higher is more walkable",
  });
  components.push({
    component: "deadEndRatio",
    raw: deadEndRatio,
    unit: "share of nodes that are dead ends",
    benchmarkLow: 0.02,
    benchmarkHigh: 0.25,
    normalized: invNorm(deadEndRatio, 0.02, 0.25),
    weight: wd,
    contribution: 0,
    direction: "lower is more walkable",
  });

  let normalizedEntropy = 0;
  let classCount = 0;
  if (input.landUse !== undefined && input.landUse !== null) {
    const mix = landUseMixEntropy(input.landUse);
    normalizedEntropy = mix.normalizedEntropy;
    classCount = mix.classCount;
    components.push({
      component: "landUseMix",
      raw: normalizedEntropy,
      unit: "normalized Shannon entropy of land use class areas",
      benchmarkLow: 0.2,
      benchmarkHigh: 0.9,
      normalized: linNorm(normalizedEntropy, 0.2, 0.9),
      weight: wl,
      contribution: 0,
      direction: "higher is more walkable",
    });
  } else if (wl > 0) {
    notes.push(`landUseMix weight ${wl} was dropped because no land use GeoJSON was supplied; the score renormalizes over the remaining components`);
  }

  const active = components.filter((c) => c.weight > 0);
  const weightSum = active.reduce((s, c) => s + c.weight, 0);
  if (weightSum <= 0) throw new Error("walkabilityIndex: total active weight is zero; set at least one positive weight");
  for (const c of components) c.contribution = (c.weight / weightSum) * c.normalized;
  const score = 100 * active.reduce((s, c) => s + (c.weight / weightSum) * c.normalized, 0);
  const scoreLabel =
    score >= 70 ? "higher walkability (prototype band)" : score >= 40 ? "moderate walkability (prototype band)" : "lower walkability (prototype band)";

  return {
    prototype: true,
    score,
    scoreLabel,
    activeWeightSum: weightSum,
    components,
    metrics: {
      intersectionDensityPerKm2: stats.intersectionDensityPerKm2,
      networkDensityKmPerKm2: stats.networkDensityKmPerKm2,
      deadEndRatio,
      meanBlockAreaM2: stats.meanBlockAreaM2,
      normalizedEntropy,
      landUseClassCount: classCount,
    },
    notes,
  };
}

// ---------- tool 7: facility coverage ratio (M-017 subset) ----------

export interface CoverageFacilityRow {
  facilityIndex: number;
  lat: number;
  lon: number;
  facilityType: string;
  coveredSampleCount: number;
  attributedLengthM: number;
  attributedShareOfCovered: number;
}

export interface CoverageResult {
  facilityCount: number;
  radiusM: number;
  sampleSpacingM: number;
  networkFeatureCount: number;
  networkNonLineFeatures: number;
  networkLengthM: number;
  sampleCount: number;
  coveredSampleCount: number;
  coveredLengthM: number;
  uncoveredLengthM: number;
  coverageRatio: number;
  perFacility: CoverageFacilityRow[];
  samplingNote: string;
}

export interface CoverageOptions {
  radiusM?: number;
  sampleSpacingM?: number;
}

function facilityPositions(facilitiesFc: unknown): { lat: number; lon: number; type: string }[] {
  const features = parseFeatureCollection(facilitiesFc);
  const out: { lat: number; lon: number; type: string }[] = [];
  const rejected: Record<string, number> = {};
  for (let fi = 0; fi < features.length; fi++) {
    const g = features[fi].geometry;
    if (!g) {
      rejected["none"] = (rejected["none"] ?? 0) + 1;
      continue;
    }
    const gt = typeof g.type === "string" ? g.type : "none";
    const props =
      ((features[fi] as unknown as { properties?: Record<string, unknown> }).properties ?? {}) as Record<string, unknown>;
    const type =
      typeof props.amenity === "string"
        ? props.amenity
        : typeof props.facilityType === "string"
          ? props.facilityType
          : typeof props.type === "string"
            ? props.type
            : "facility";
    if (gt === "Point") {
      const p = singlePosition(g.coordinates, `facilities feature ${fi}`);
      out.push({ lon: p[0], lat: p[1], type });
    } else if (gt === "MultiPoint") {
      const ps = positionArray(g.coordinates, `facilities feature ${fi}`);
      for (const p of ps) out.push({ lon: p[0], lat: p[1], type });
    } else {
      rejected[gt] = (rejected[gt] ?? 0) + 1;
    }
  }
  if (out.length === 0) {
    const hist = Object.entries(rejected)
      .map(([k, v]) => `${k} x${v}`)
      .join(", ");
    throw new Error(`facilities: no Point or MultiPoint geometry found (non point geometries: ${hist || "none"}); coverage needs facility points`);
  }
  return out;
}

export function facilityCoverage(networkFc: unknown, facilitiesFc: unknown, options?: CoverageOptions): CoverageResult {
  const radiusM = options?.radiusM ?? 300;
  const spacing = options?.sampleSpacingM ?? 15;
  if (typeof radiusM !== "number" || !Number.isFinite(radiusM) || radiusM <= 0) {
    throw new Error(`facilityCoverage: radiusM must be a positive number of meters; got ${String(options?.radiusM)}`);
  }
  if (typeof spacing !== "number" || !Number.isFinite(spacing) || spacing <= 0) {
    throw new Error(`facilityCoverage: sampleSpacingM must be a positive number of meters; got ${String(options?.sampleSpacingM)}`);
  }
  const facilities = facilityPositions(facilitiesFc);
  const { lines, nonLineFeatures } = extractLines(networkFc);
  if (lines.length === 0) {
    throw new Error("facilityCoverage: the network contains no LineString or MultiLineString geometry");
  }
  const expectedSamples = lines.reduce((s, l) => s + l.lengthM, 0) / spacing;
  if (expectedSamples > 400000) {
    throw new Error(
      `facilityCoverage: sampling ${lines.reduce((s, l) => s + l.lengthM, 0).toFixed(0)} m at ${spacing} m needs about ${expectedSamples.toFixed(0)} samples (cap 400000); raise sampleSpacingM`,
    );
  }

  const perFac: CoverageFacilityRow[] = facilities.map((f, i) => ({
    facilityIndex: i,
    lat: f.lat,
    lon: f.lon,
    facilityType: f.type,
    coveredSampleCount: 0,
    attributedLengthM: 0,
    attributedShareOfCovered: 0,
  }));

  let totalLengthM = 0;
  let sampleCount = 0;
  let coveredSamples = 0;
  let coveredLengthM = 0;

  for (const line of lines) {
    for (let i = 1; i < line.coords.length; i++) {
      const a = line.coords[i - 1];
      const b = line.coords[i];
      const segLen = line.cum[i] - line.cum[i - 1];
      totalLengthM += segLen;
      const n = Math.max(1, Math.ceil(segLen / spacing));
      const w = segLen / n;
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        const lon = a[0] + (b[0] - a[0]) * t;
        const lat = a[1] + (b[1] - a[1]) * t;
        let bestD = Infinity;
        let bestF = -1;
        for (let f = 0; f < facilities.length; f++) {
          const d = haversineM([lon, lat], [facilities[f].lon, facilities[f].lat]);
          if (d < bestD) {
            bestD = d;
            bestF = f;
          }
        }
        sampleCount++;
        if (bestD <= radiusM && bestF >= 0) {
          coveredSamples++;
          coveredLengthM += w;
          perFac[bestF].coveredSampleCount++;
          perFac[bestF].attributedLengthM += w;
        }
      }
    }
  }

  const coveredTotal = coveredLengthM;
  for (const row of perFac) {
    row.attributedShareOfCovered = coveredTotal > 0 ? row.attributedLengthM / coveredTotal : 0;
  }

  return {
    facilityCount: facilities.length,
    radiusM,
    sampleSpacingM: spacing,
    networkFeatureCount: lines.length,
    networkNonLineFeatures: nonLineFeatures,
    networkLengthM: totalLengthM,
    sampleCount,
    coveredSampleCount: coveredSamples,
    coveredLengthM,
    uncoveredLengthM: totalLengthM - coveredLengthM,
    coverageRatio: totalLengthM > 0 ? coveredLengthM / totalLengthM : 0,
    perFacility: perFac,
    samplingNote: `each segment is evaluated at midpoints spaced about ${String(spacing)} m apart; positions near a coverage boundary can be misclassified by up to half the sample spacing; facility attribution uses the nearest facility by haversine distance`,
  };
}

// ---------- real-data fetchers (honest failures, no fabricated values) ----------

export interface FetchTransport {
  (url: string, timeoutMs?: number): Promise<{ status: number; text: string }>;
}

export interface DemFetchMeta {
  source: string;
  servedBy: string;
  primaryError: string | null;
  attribution: string;
  requestCount: number;
  fetchedAtIso: string;
  note: string;
}

export interface DemFetchResult {
  grid: DemGrid;
  meta: DemFetchMeta;
}

const ELEVATION_PRIMARY = "https://api.open-meteo.com/v1/elevation";
const ELEVATION_FALLBACK = "https://historical-forecast-api.open-meteo.com/v1/forecast";
const OSM_MAP_API = "https://api.openstreetmap.org/api/0.6/map";
const UA = "GEO-OS/1.0 (built environment tools; contact: https://muhammadwhiz.vercel.app)";

async function defaultTransport(url: string, timeoutMs = 20000): Promise<{ status: number; text: string }> {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  return { status: res.status, text };
}

export function validateBbox(bbox: unknown, label: string): [number, number, number, number] {
  if (
    !Array.isArray(bbox) ||
    bbox.length !== 4 ||
    bbox.some((v) => typeof v !== "number" || !Number.isFinite(v))
  ) {
    throw new Error(`${label}: bbox must be [minLon, minLat, maxLon, maxLat] numbers`);
  }
  const [minLon, minLat, maxLon, maxLat] = bbox as number[];
  if (minLon >= maxLon || minLat >= maxLat) {
    throw new Error(`${label}: bbox must satisfy minLon < maxLon and minLat < maxLat (got ${minLon}, ${minLat}, ${maxLon}, ${maxLat})`);
  }
  if (minLon < -180 || maxLon > 180 || minLat < -90 || maxLat > 90) {
    throw new Error(`${label}: bbox is outside the WGS84 range`);
  }
  return [minLon, minLat, maxLon, maxLat];
}

// Fetch a real DEM sample lattice from Open-Meteo. The dedicated elevation
// endpoint is Copernicus DEM GLO-90; when it is unavailable (for example its
// shared-IP daily quota) the historical-forecast host serves the same
// elevation field and the result records which host served the data.
export async function fetchDemGrid(
  bbox: [number, number, number, number],
  rows: number,
  cols: number,
  options?: { name?: string; transport?: FetchTransport },
): Promise<DemFetchResult> {
  const [minLon, minLat, maxLon, maxLat] = validateBbox(bbox, "fetchDemGrid");
  if (!Number.isInteger(rows) || !Number.isInteger(cols) || rows < 2 || cols < 2) {
    throw new Error(`fetchDemGrid: rows and cols must be integers of at least 2 (got ${String(rows)}, ${String(cols)})`);
  }
  if (rows * cols > 1000) {
    throw new Error(`fetchDemGrid: rows*cols is ${rows * cols} samples; the Open-Meteo multi coordinate limit is 100 per request and this fetcher caps grids at 1000 samples`);
  }
  const transport = options?.transport ?? defaultTransport;
  const dLat = (maxLat - minLat) / (rows - 1);
  const dLon = (maxLon - minLon) / (cols - 1);
  const lats: string[] = [];
  const lons: string[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      lats.push((minLat + j * dLat).toFixed(6));
      lons.push((minLon + i * dLon).toFixed(6));
    }
  }
  const elevationsM: number[] = new Array(lats.length).fill(NaN);
  let servedBy: string | null = null;
  let primaryError: string | null = null;
  let requestCount = 0;
  const parseElevationChunk = (text: string, expected: number, host: string): number[] => {
    let doc: unknown;
    try {
      doc = JSON.parse(text);
    } catch {
      throw new Error(`upstream returned non-JSON body from ${host}: ${text.slice(0, 200)}`);
    }
    const arr = Array.isArray(doc)
      ? (doc as { elevation?: unknown }[]).map((x) => x?.elevation)
      : [(doc as { elevation?: unknown }).elevation];
    if (arr.length !== expected) {
      throw new Error(`upstream ${host} returned ${arr.length} values for ${expected} requested coordinates`);
    }
    const out = arr.map((v, i) => {
      if (typeof v !== "number" || !Number.isFinite(v)) {
        throw new Error(`upstream ${host} returned a non finite elevation at sample ${i}: ${String(v)}`);
      }
      return v;
    });
    return out;
  };

  for (let start = 0; start < lats.length; start += 100) {
    const n = Math.min(100, lats.length - start);
    const latQ = lats.slice(start, start + n).join(",");
    const lonQ = lons.slice(start, start + n).join(",");
    let values: number[] | null = null;
    if (primaryError === null) {
      const url = `${ELEVATION_PRIMARY}?latitude=${latQ}&longitude=${lonQ}`;
      requestCount++;
      try {
        const r = await transport(url);
        if (r.status < 200 || r.status >= 300) {
          throw new Error(`upstream ${r.status} from ${new URL(url).host}: ${r.text.slice(0, 300)}`);
        }
        values = parseElevationChunk(r.text, n, new URL(url).host);
        servedBy = ELEVATION_PRIMARY;
      } catch (e) {
        primaryError = e instanceof Error ? e.message : String(e);
      }
    }
    if (values === null) {
      const url = `${ELEVATION_FALLBACK}?latitude=${latQ}&longitude=${lonQ}&current=temperature_2m&forecast_days=1`;
      requestCount++;
      let lastError: unknown = null;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const r = await transport(url);
          if (r.status === 429) {
            throw new Error(`upstream 429 from ${new URL(url).host}: ${r.text.slice(0, 200)}`);
          }
          if (r.status < 200 || r.status >= 300) {
            throw new Error(`upstream ${r.status} from ${new URL(url).host}: ${r.text.slice(0, 300)}`);
          }
          values = parseElevationChunk(r.text, n, new URL(url).host);
          servedBy = ELEVATION_FALLBACK;
          break;
        } catch (e) {
          lastError = e;
          const msg = e instanceof Error ? e.message : String(e);
          if (!msg.includes("429") || attempt === 3) break;
          await new Promise((res) => setTimeout(res, 30000));
        }
      }
      if (values === null) {
        throw new Error(
          `fetchDemGrid failed on both Open-Meteo endpoints${primaryError ? `; elevation endpoint: ${primaryError}` : ""}; historical-forecast endpoint: ${lastError instanceof Error ? lastError.message : String(lastError)}`,
        );
      }
    }
    for (let k = 0; k < n; k++) elevationsM[start + k] = values[k];
  }

  return {
    grid: {
      name: options?.name ?? "existing ground from Open-Meteo (Copernicus DEM GLO-90)",
      origin: [minLon, minLat],
      dLatDeg: dLat,
      dLonDeg: dLon,
      rows,
      cols,
      elevationsM,
    },
    meta: {
      source: servedBy === ELEVATION_PRIMARY ? "Open-Meteo elevation API (Copernicus DEM GLO-90)" : "Open-Meteo historical-forecast host, elevation field (Copernicus DEM GLO-90)",
      servedBy: servedBy ?? "none",
      primaryError,
      attribution: "Elevation data from Open-Meteo (Copernicus DEM GLO-90), keyless API",
      requestCount,
      fetchedAtIso: new Date().toISOString(),
      note: "row order runs south to north, row 0 is the southernmost latitude; the historical-forecast host returns the model elevation for the exact requested coordinates while echoing snapped model grid coordinates",
    },
  };
}

// ---------- OpenStreetMap fetchers (map call, JSON via Accept header) ----------

interface OsmDoc {
  elements: {
    type: string;
    id: number;
    lat?: number;
    lon?: number;
    nodes?: number[];
    tags?: Record<string, string>;
  }[];
}

async function fetchOsmMap(
  bbox: [number, number, number, number],
  transport?: FetchTransport,
): Promise<{ doc: OsmDoc; fetchedAtIso: string; endpoint: string }> {
  const [minLon, minLat, maxLon, maxLat] = validateBbox(bbox, "fetchOsmMap");
  if ((maxLon - minLon) * (maxLat - minLat) > 0.25) {
    throw new Error("fetchOsmMap: bbox area exceeds the OpenStreetMap API map call limit of 0.25 square degrees; shrink the bbox");
  }
  const url = `${OSM_MAP_API}?bbox=${minLon},${minLat},${maxLon},${maxLat}`;
  const t = transport ?? defaultTransport;
  let res: { status: number; text: string };
  try {
    res = await t(url, 60000);
  } catch (e) {
    throw new Error(`upstream ${new URL(url).host} failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`upstream ${res.status} from ${new URL(url).host}: ${res.text.slice(0, 300)}`);
  }
  let doc: OsmDoc;
  try {
    doc = JSON.parse(res.text) as OsmDoc;
  } catch {
    throw new Error(`upstream returned non-JSON body from ${new URL(url).host} (send Accept: application/json): ${res.text.slice(0, 200)}`);
  }
  if (!Array.isArray(doc.elements)) {
    throw new Error(`upstream ${new URL(url).host} response has no elements array: ${res.text.slice(0, 200)}`);
  }
  return { doc, fetchedAtIso: new Date().toISOString(), endpoint: OSM_MAP_API };
}

export interface OsmFetchMeta {
  endpoint: string;
  attribution: string;
  fetchedAtIso: string;
  nodeCount: number;
  wayCount: number;
}

export interface StreetsFetchResult {
  fc: GeoFc;
  meta: OsmFetchMeta;
  wayCount: number;
  classCounts: Record<string, number>;
}

const STREET_CLASSES = ["motorway", "trunk", "primary", "secondary", "tertiary", "residential", "unclassified"];

export async function fetchStreetNetwork(
  bbox: [number, number, number, number],
  options?: { transport?: FetchTransport },
): Promise<StreetsFetchResult> {
  const { doc, fetchedAtIso, endpoint } = await fetchOsmMap(bbox, options?.transport);
  const nodes = new Map<number, [number, number]>();
  const ways: { id: number; tags: Record<string, string>; refs: number[] }[] = [];
  for (const el of doc.elements) {
    if (el.type === "node" && typeof el.lat === "number" && typeof el.lon === "number") {
      nodes.set(el.id, [el.lon, el.lat]);
    } else if (el.type === "way") {
      ways.push({ id: el.id, tags: el.tags ?? {}, refs: el.nodes ?? [] });
    }
  }
  const features: GeoFeature[] = [];
  const classCounts: Record<string, number> = {};
  for (const w of ways) {
    const cls = w.tags.highway;
    if (!cls || !STREET_CLASSES.includes(cls)) continue;
    const coords: Position[] = [];
    for (const ref of w.refs) {
      const p = nodes.get(ref);
      if (p) coords.push(p);
    }
    if (coords.length < 2) continue;
    features.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates: coords },
      properties: { osmId: `way/${w.id}`, highway: cls, name: w.tags.name ?? "" },
    });
    classCounts[cls] = (classCounts[cls] ?? 0) + 1;
  }
  if (features.length === 0) {
    throw new Error(`fetchStreetNetwork: no mapped street ways of classes ${STREET_CLASSES.join(", ")} inside the bbox; try a built up area`);
  }
  features.sort((a, b) => String(a.properties?.osmId).localeCompare(String(b.properties?.osmId), "en"));
  return {
    fc: {
      type: "FeatureCollection",
      features,
      builtMeta: {
        attribution: "OpenStreetMap contributors, ODbL (api.openstreetmap.org)",
        source: "OpenStreetMap API 0.6 map call",
        bbox,
        classCounts,
        featureCount: features.length,
        fetchedAtIso,
      },
    },
    meta: {
      endpoint,
      attribution: "OpenStreetMap contributors, ODbL (api.openstreetmap.org)",
      fetchedAtIso,
      nodeCount: nodes.size,
      wayCount: ways.length,
    },
    wayCount: features.length,
    classCounts,
  };
}

const GREEN_LEISURE = new Set(["park", "garden", "pitch", "playground", "common", "golf_course"]);

export interface LandUseFetchResult {
  fc: GeoFc;
  meta: OsmFetchMeta;
  wayCount: number;
  skippedUnclosed: number;
  classCounts: Record<string, number>;
}

export async function fetchLandUse(
  bbox: [number, number, number, number],
  options?: { transport?: FetchTransport },
): Promise<LandUseFetchResult> {
  const { doc, fetchedAtIso, endpoint } = await fetchOsmMap(bbox, options?.transport);
  const nodes = new Map<number, [number, number]>();
  const ways: { id: number; tags: Record<string, string>; refs: number[] }[] = [];
  for (const el of doc.elements) {
    if (el.type === "node" && typeof el.lat === "number" && typeof el.lon === "number") {
      nodes.set(el.id, [el.lon, el.lat]);
    } else if (el.type === "way") {
      ways.push({ id: el.id, tags: el.tags ?? {}, refs: el.nodes ?? [] });
    }
  }
  const features: GeoFeature[] = [];
  const classCounts: Record<string, number> = {};
  let skippedUnclosed = 0;
  for (const w of ways) {
    const cls = w.tags.landuse ?? (GREEN_LEISURE.has(w.tags.leisure ?? "") ? (w.tags.leisure as string) : null);
    if (!cls) continue;
    const refs = w.refs;
    const closed = refs.length >= 4 && refs[0] === refs[refs.length - 1];
    if (!closed) {
      skippedUnclosed++;
      continue;
    }
    const coords: Position[] = [];
    for (const ref of refs) {
      const p = nodes.get(ref);
      if (p) coords.push(p);
    }
    if (coords.length < 4) continue;
    features.push({
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [coords] },
      properties: { osmId: `way/${w.id}`, class: cls, name: w.tags.name ?? "" },
    });
    classCounts[cls] = (classCounts[cls] ?? 0) + 1;
  }
  if (features.length === 0) {
    throw new Error(`fetchLandUse: no closed landuse or leisure ways inside the bbox (${skippedUnclosed} unclosed ways skipped); try an area with mapped land use`);
  }
  features.sort((a, b) => String(a.properties?.osmId).localeCompare(String(b.properties?.osmId), "en"));
  return {
    fc: {
      type: "FeatureCollection",
      features,
      builtMeta: {
        attribution: "OpenStreetMap contributors, ODbL (api.openstreetmap.org)",
        source: "OpenStreetMap API 0.6 map call",
        bbox,
        classRule: "class = landuse tag, or the leisure tag for park-like leisure values",
        classCounts,
        featureCount: features.length,
        skippedUnclosed,
        fetchedAtIso,
      },
    },
    meta: {
      endpoint,
      attribution: "OpenStreetMap contributors, ODbL (api.openstreetmap.org)",
      fetchedAtIso,
      nodeCount: nodes.size,
      wayCount: ways.length,
    },
    wayCount: features.length,
    skippedUnclosed,
    classCounts,
  };
}

const FACILITY_AMENITIES = [
  "hospital", "clinic", "doctors", "school", "college", "university",
  "kindergarten", "library", "fire_station", "police",
];

export interface FacilitiesFetchResult {
  fc: GeoFc;
  meta: OsmFetchMeta;
  nodeCount: number;
  wayCount: number;
}

export async function fetchFacilities(
  bbox: [number, number, number, number],
  options?: { transport?: FetchTransport },
): Promise<FacilitiesFetchResult> {
  const { doc, fetchedAtIso, endpoint } = await fetchOsmMap(bbox, options?.transport);
  const nodes = new Map<number, [number, number]>();
  const nodeTags = new Map<number, Record<string, string>>();
  const ways: { id: number; tags: Record<string, string>; refs: number[] }[] = [];
  for (const el of doc.elements) {
    if (el.type === "node" && typeof el.lat === "number" && typeof el.lon === "number") {
      nodes.set(el.id, [el.lon, el.lat]);
      if (el.tags && el.tags.amenity) nodeTags.set(el.id, el.tags);
    } else if (el.type === "way") {
      ways.push({ id: el.id, tags: el.tags ?? {}, refs: el.nodes ?? [] });
    }
  }
  const features: GeoFeature[] = [];
  let nodeFeatures = 0;
  let wayFeatures = 0;
  for (const [id, tags] of nodeTags) {
    const amenity = tags.amenity;
    if (!amenity || !FACILITY_AMENITIES.includes(amenity)) continue;
    const p = nodes.get(id);
    if (!p) continue;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: p },
      properties: { osmId: `node/${id}`, amenity, name: tags.name ?? "" },
    });
    nodeFeatures++;
  }
  for (const w of ways) {
    const amenity = w.tags.amenity;
    if (!amenity || !FACILITY_AMENITIES.includes(amenity)) continue;
    const closed = w.refs.length >= 4 && w.refs[0] === w.refs[w.refs.length - 1];
    if (!closed) continue;
    let lonSum = 0;
    let latSum = 0;
    let count = 0;
    for (const ref of w.refs.slice(0, w.refs.length - 1)) {
      const p = nodes.get(ref);
      if (!p) continue;
      lonSum += p[0];
      latSum += p[1];
      count++;
    }
    if (count < 3) continue;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [lonSum / count, latSum / count] },
      properties: { osmId: `way/${w.id}`, amenity, name: w.tags.name ?? "", centroidRule: "mean of unique ring vertices" },
    });
    wayFeatures++;
  }
  if (features.length === 0) {
    throw new Error(`fetchFacilities: no nodes or closed ways with amenity in ${FACILITY_AMENITIES.join(", ")} inside the bbox`);
  }
  features.sort((a, b) => String(a.properties?.osmId).localeCompare(String(b.properties?.osmId), "en"));
  return {
    fc: {
      type: "FeatureCollection",
      features,
      builtMeta: {
        attribution: "OpenStreetMap contributors, ODbL (api.openstreetmap.org)",
        source: "OpenStreetMap API 0.6 map call",
        bbox,
        amenityClasses: FACILITY_AMENITIES,
        featureCount: features.length,
        fetchedAtIso,
      },
    },
    meta: {
      endpoint,
      attribution: "OpenStreetMap contributors, ODbL (api.openstreetmap.org)",
      fetchedAtIso,
      nodeCount: nodes.size,
      wayCount: ways.length,
    },
    nodeCount: nodeFeatures,
    wayCount: wayFeatures,
  };
}
