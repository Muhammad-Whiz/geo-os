// GEO OS department workflow engine: five real, runnable department playbooks.
// Every step runs real computations on real datasets loaded from the
// GeoOsDataset table (GeoJSON stored in the dataJson string column) and
// returns an honest { name, status, note, data } record. Failures carry the
// verbatim error message; approximations are stated in the step note, never
// hidden. Run records persist through the existing SystemSetting table with
// keys "geoos-wf-run:<id>" (value: JSON string).
import type {
  Feature,
  Geometry,
  LineString,
  MultiLineString,
  MultiPolygon,
  Point,
  Polygon,
  Position,
} from "geojson";
import area from "@turf/area";
import buffer from "@turf/buffer";
import centroid from "@turf/centroid";
import convex from "@turf/convex";
import length from "@turf/length";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import bearing from "@turf/bearing";
import { featureCollection, lineString as turfLineString } from "@turf/helpers";
import { db } from "@/lib/db";

// ---------- types ----------

export type WorkflowStepStatus = "ok" | "skipped" | "failed";

export type WorkflowStepResult = {
  name: string;
  status: WorkflowStepStatus;
  note: string;
  data: unknown;
};

export type WorkflowInput = {
  key: string;
  label: string;
  type: "dataset" | "number";
  required: boolean;
  /** dataset filters: which geometry kinds the picker should offer */
  geometry?: "point" | "line" | "polygon" | "any";
  description: string;
  default?: number;
  min?: number;
  max?: number;
};

export type WorkflowTemplate = {
  id: string;
  department: string;
  departmentName: string;
  name: string;
  description: string;
  inputs: WorkflowInput[];
  steps: string[];
  catalogueRefs: string[];
  run: (params: Record<string, unknown>) => Promise<{ steps: WorkflowStepResult[]; summary: Record<string, unknown> | null }>;
};

export type WorkflowRunRecord = {
  id: string;
  workflowId: string;
  workflowName: string;
  department: string;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  params: Record<string, unknown>;
  steps: WorkflowStepResult[];
  summary: Record<string, unknown> | null;
  status: "ok" | "failed";
  error?: string;
  persistError?: string;
};

export type WorkflowRunMeta = Omit<WorkflowRunRecord, "steps"> & {
  stepStatuses: { name: string; status: WorkflowStepStatus }[];
};

// ---------- small utilities ----------

const EARTH_RADIUS_M = 6371008.8; // same mean radius @turf/helpers uses

/** Haversine distance in meters (turf-compatible mean earth radius). */
function haversineM(a: Position, b: Position): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

let runSeq = 0;
function newRunId(): string {
  runSeq = (runSeq + 1) % 1679616; // 36^4
  const time = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10);
  return `c${time}${runSeq.toString(36).padStart(4, "0")}${rand}`;
}

function roundTo(v: number, digits: number): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

/** Sequential step recorder: failures short-circuit later steps honestly. */
function recorder() {
  const steps: WorkflowStepResult[] = [];
  let failed = false;
  const exec = async (name: string, fn: () => Promise<StepOut> | StepOut): Promise<void> => {
    if (failed) {
      steps.push({ name, status: "skipped", note: "not run: an earlier step failed", data: null });
      return;
    }
    try {
      const out = await fn();
      steps.push({ name, status: out.status ?? "ok", note: out.note, data: out.data });
    } catch (e) {
      failed = true;
      steps.push({ name, status: "failed", note: e instanceof Error ? e.message : String(e), data: null });
    }
  };
  return { steps, exec, isFailed: () => failed };
}

type StepOut = { status?: WorkflowStepStatus; note: string; data: unknown };

// ---------- typed parameter accessors (verbatim errors) ----------

function reqString(params: Record<string, unknown>, key: string): string {
  const v = params[key];
  if (typeof v !== "string" || !v.trim()) {
    throw new Error(`param "${key}" is required and must be a non-empty string${v === undefined ? "" : `; got ${JSON.stringify(v)}`}`);
  }
  return v.trim();
}

function optString(params: Record<string, unknown>, key: string): string | null {
  const v = params[key];
  if (v === undefined || v === null || (typeof v === "string" && !v.trim())) return null;
  if (typeof v !== "string") throw new Error(`param "${key}" must be a string; got ${typeof v}`);
  const t = v.trim();
  return t ? t : null;
}

function reqNumber(params: Record<string, unknown>, key: string, opts: { min?: number; max?: number } = {}): number {
  const v = params[key];
  let n: number;
  if (typeof v === "number") n = v;
  else if (typeof v === "string" && v.trim()) n = parseFloat(v.trim());
  else throw new Error(`param "${key}" is required and must be a number${v === undefined ? "" : `; got ${JSON.stringify(v)}`}`);
  if (!Number.isFinite(n)) throw new Error(`param "${key}" must be a finite number; got ${JSON.stringify(v)}`);
  if (opts.min !== undefined && n < opts.min) throw new Error(`param "${key}" must be >= ${opts.min}; got ${n}`);
  if (opts.max !== undefined && n > opts.max) throw new Error(`param "${key}" must be <= ${opts.max}; got ${n}`);
  return n;
}

function optNumber(params: Record<string, unknown>, key: string, fallback: number, opts: { min?: number; max?: number } = {}): number {
  const v = params[key];
  if (v === undefined || v === null || (typeof v === "string" && !v.trim())) return fallback;
  return reqNumber(params, key, opts);
}

// ---------- dataset loading (real DB reads, verbatim errors) ----------

type UsableFeature = { index: number; label: string; feature: Feature };

type DatasetStats = {
  dataset: string;
  datasetId: string;
  name: string;
  format: string;
  totalFeatures: number;
  invalid: number;
  empty: number;
  usableCount: number;
  kinds: { point: number; line: number; polygon: number; other: number };
};

type LoadedDataset = DatasetStats & { usable: UsableFeature[] };

function geomOf(f: Feature): Geometry | null {
  return (f.geometry as Geometry | null | undefined) ?? null;
}

function featureLabel(f: Feature, index: number): string {
  const p = (f.properties ?? {}) as Record<string, unknown>;
  for (const k of ["name", "Name", "NAME", "title", "Title", "id", "ID", "label", "Label"]) {
    const v = p[k];
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, 80);
    if (typeof v === "number") return String(v);
  }
  return `feature ${index}`;
}

function isEmptyCoords(c: unknown): boolean {
  if (!Array.isArray(c) || c.length === 0) return true;
  if (c.length === 2 && typeof c[0] === "number" && typeof c[1] === "number") return false;
  return (c as unknown[]).every(isEmptyCoords);
}

function isInvalidCoords(c: unknown): boolean {
  if (Array.isArray(c) && c.length === 2 && typeof c[0] === "number" && typeof c[1] === "number") return false;
  if (!Array.isArray(c)) return true;
  if (c.length === 0) return false; // empty is counted separately
  return (c as unknown[]).some(isInvalidCoords);
}

function kindOf(type: string): "point" | "line" | "polygon" | "other" {
  if (type === "Point" || type === "MultiPoint") return "point";
  if (type === "LineString" || type === "MultiLineString") return "line";
  if (type === "Polygon" || type === "MultiPolygon") return "polygon";
  return "other";
}

async function loadDataset(datasetId: string, label: string): Promise<LoadedDataset> {
  if (typeof datasetId !== "string" || !datasetId.trim()) {
    throw new Error(`${label}: datasetId is required`);
  }
  const row = await db.geoOsDataset.findUnique({ where: { id: datasetId } });
  if (!row) throw new Error(`${label}: dataset "${datasetId}" not found`);
  let fc: unknown;
  try {
    fc = JSON.parse(row.dataJson);
  } catch (e) {
    throw new Error(`${label}: dataset "${row.name}" stored dataJson is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  const coll = fc as { type?: string; features?: unknown };
  if (coll.type !== "FeatureCollection" || !Array.isArray(coll.features)) {
    throw new Error(`${label}: dataset "${row.name}" dataJson is not a GeoJSON FeatureCollection (type: ${String(coll.type)})`);
  }
  const stats: DatasetStats = {
    dataset: label,
    datasetId: row.id,
    name: row.name,
    format: row.format,
    totalFeatures: coll.features.length,
    invalid: 0,
    empty: 0,
    usableCount: 0,
    kinds: { point: 0, line: 0, polygon: 0, other: 0 },
  };
  const usable: UsableFeature[] = [];
  coll.features.forEach((raw, i) => {
    const f = raw as Feature;
    const g = geomOf(f);
    if (!f || f.type !== "Feature" || !g || g.type === "GeometryCollection" || g.coordinates === undefined || g.coordinates === null || isInvalidCoords(g.coordinates)) {
      stats.invalid++;
      return;
    }
    if (isEmptyCoords(g.coordinates)) {
      stats.empty++;
      return;
    }
    stats.kinds[kindOf(g.type)]++;
    stats.usableCount++;
    usable.push({ index: i, label: featureLabel(f, i), feature: f });
  });
  if (!usable.length) {
    throw new Error(`${label}: dataset "${row.name}" has ${stats.totalFeatures} features and none with usable geometry (${stats.invalid} invalid, ${stats.empty} empty)`);
  }
  return { ...stats, usable };
}

function statsNote(ds: LoadedDataset): string {
  return `${ds.dataset} "${ds.name}": ${ds.usableCount} usable of ${ds.totalFeatures} features (${ds.invalid} invalid, ${ds.empty} empty; kinds: point ${ds.kinds.point}, line ${ds.kinds.line}, polygon ${ds.kinds.polygon}${ds.kinds.other ? `, other ${ds.kinds.other}` : ""})`;
}

// ---------- geometry helpers ----------

function isLineGeom(g: Geometry | null): g is LineString | MultiLineString {
  return g !== null && (g.type === "LineString" || g.type === "MultiLineString");
}

function isPolyGeom(g: Geometry | null): g is Polygon | MultiPolygon {
  return g !== null && (g.type === "Polygon" || g.type === "MultiPolygon");
}

function positionsOf(coords: unknown, out: Position[]): void {
  if (Array.isArray(coords) && coords.length === 2 && typeof coords[0] === "number" && typeof coords[1] === "number") {
    out.push(coords as Position);
    return;
  }
  if (Array.isArray(coords)) for (const c of coords) positionsOf(c, out);
}

function allPositions(f: Feature): Position[] {
  const g = geomOf(f);
  const out: Position[] = [];
  if (g && g.type !== "GeometryCollection" && g.coordinates !== undefined && g.coordinates !== null) positionsOf(g.coordinates, out);
  return out;
}

function bboxOf(positions: Position[]): [number, number, number, number] | null {
  if (!positions.length) return null;
  let minLon = Infinity, minLat = Infinity, maxLon = -Infinity, maxLat = -Infinity;
  for (const [lon, lat] of positions) {
    if (lon < minLon) minLon = lon;
    if (lat < minLat) minLat = lat;
    if (lon > maxLon) maxLon = lon;
    if (lat > maxLat) maxLat = lat;
  }
  return [minLon, minLat, maxLon, maxLat];
}

/** Andrew monotone-chain convex hull over point features. Equivalent result
 * to @turf/convex for non-degenerate sets; used only as a documented fallback
 * when @turf/convex throws in this runtime. Returns null for degenerate
 * (fewer than 3 distinct or collinear) point sets. */
function monotoneChainHull(points: Feature<Point>[]): Feature<Polygon> | null {
  const uniq = new Map<string, Position>();
  for (const p of points) {
    const c = p.geometry?.coordinates;
    if (Array.isArray(c) && c.length >= 2) uniq.set(`${c[0]},${c[1]}`, [c[0], c[1]]);
  }
  const sorted = [...uniq.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return null;
  const cross = (o: Position, a: Position, b: Position) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Position[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Position[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  const ring = [...lower, ...upper];
  if (ring.length < 3) return null;
  return {
    type: "Feature",
    properties: { method: "monotone-chain convex hull" },
    geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] },
  };
}

/** Proxy point for census style checks: Point features pass through, everything else via turf centroid. */
function proxyPoint(f: Feature): { point: Feature<Point>; viaCentroid: boolean } {
  const g = geomOf(f);
  if (g && g.type === "Point") {
    return { point: f as unknown as Feature<Point>, viaCentroid: false };
  }
  return { point: centroid(f), viaCentroid: true };
}

function tryArea(f: Feature): number | null {
  try {
    return area(f);
  } catch {
    return null;
  }
}

// ---------- workflow 1: L-civil road buffer impact analysis ----------

async function runRoadBufferImpact(params: Record<string, unknown>) {
  const rec = recorder();
  const box: { parcels?: LoadedDataset; roads?: LoadedDataset; bufferMeters?: number; buffered: Feature<Polygon | MultiPolygon>[]; roadFeatureCount: number; affected: boolean[] } = {
    buffered: [],
    roadFeatureCount: 0,
    affected: [],
  };

  await rec.exec("Validate geometries", async () => {
    const parcelsId = reqString(params, "datasetId");
    const bufferMeters = reqNumber(params, "bufferMeters", { min: 1, max: 50_000 });
    const roadsId = optString(params, "linearDatasetId");
    const parcels = await loadDataset(parcelsId, "parcels dataset (datasetId)");
    box.parcels = parcels;
    box.bufferMeters = bufferMeters;
    const parts: (DatasetStats | { dataset: string; provided: false })[] = [statsObject(parcels)];
    if (roadsId) {
      const roads = await loadDataset(roadsId, "roads dataset (linearDatasetId)");
      box.roads = roads;
      parts.push(statsObject(roads));
    } else {
      parts.push({ dataset: "roads dataset (linearDatasetId)", provided: false });
    }
    return { note: parts.map((p) => ("datasetId" in p ? statsNote(p as LoadedDataset) : `${p.dataset}: not provided`)).join("; "), data: parts };
  });

  await rec.exec("Buffer roads", () => {
    const bufferMeters = box.bufferMeters ?? 0;
    let lineFeatures: Feature<LineString | MultiLineString>[];
    if (box.roads) {
      lineFeatures = box.roads.usable.map((u) => u.feature).filter((f) => isLineGeom(geomOf(f))) as Feature<LineString | MultiLineString>[];
      if (!lineFeatures.length) {
        throw new Error(`roads dataset "${box.roads.name}" has ${box.roads.usable} usable features but none are LineString or MultiLineString; road buffering needs line geometry`);
      }
    } else {
      const parcels = box.parcels;
      if (!parcels) throw new Error("internal: parcels dataset missing after validation");
      lineFeatures = parcels.usable.map((u) => u.feature).filter((f) => isLineGeom(geomOf(f))) as Feature<LineString | MultiLineString>[];
      if (!lineFeatures.length) {
        return {
          status: "skipped" as const,
          note: `linearDatasetId was not provided and the parcels dataset "${parcels.name}" contains no line features; there is no road corridor to buffer, so parcel impact cannot be classified`,
          data: { bufferMeters, roadFeatureCount: 0, bufferedCount: 0 },
        };
      }
    }
    box.roadFeatureCount = lineFeatures.length;
    const buffered: Feature<Polygon | MultiPolygon>[] = [];
    let nullBufferCount = 0;
    for (const f of lineFeatures) {
      const b = buffer(f, bufferMeters, { units: "meters" });
      if (b) buffered.push(b);
      else nullBufferCount++;
    }
    box.buffered = buffered;
    return {
      note: `buffered ${buffered.length} of ${lineFeatures.length} line feature(s) by ${bufferMeters} m with @turf/buffer (geodesic WGS84 approximation on the mean sphere, so edges are approximate, worst at high latitudes)${nullBufferCount ? `; ${nullBufferCount} line feature(s) produced no buffer geometry and were skipped` : ""}`,
      data: { bufferMeters, roadFeatureCount: lineFeatures.length, bufferedCount: buffered.length, nullBufferCount },
    };
  });

  await rec.exec("Classify parcels in buffer", () => {
    if (!box.buffered.length) {
      return { status: "skipped" as const, note: "no buffered road geometry available; parcels were not classified", data: null };
    }
    const parcels = box.parcels;
    if (!parcels) throw new Error("internal: parcels dataset missing after validation");
    const affected: boolean[] = [];
    let centroidFailures = 0;
    for (const u of parcels.usable) {
      try {
        const pt = proxyPoint(u.feature).point;
        const hit = box.buffered.some((poly) => booleanPointInPolygon(pt, poly));
        affected.push(hit);
      } catch {
        centroidFailures++;
        affected.push(false);
      }
    }
    box.affected = affected;
    const affectedCount = affected.filter(Boolean).length;
    return {
      note: `classified ${parcels.usable.length} parcel centroid(s) against ${box.buffered.length} buffered polygon(s): ${affectedCount} affected${centroidFailures ? `; ${centroidFailures} parcel(s) could not be classified and were counted as unaffected` : ""}. Approximation: centroid-in-buffer classification, not polygon clipping. A parcel counts as affected only when its centroid falls inside the buffer; partial overlaps are not measured and sliver parcels are missed.`,
      data: { totalParcels: parcels.usable.length, affectedCount, centroidFailures },
    };
  });

  await rec.exec("Sum affected area", () => {
    const parcels = box.parcels;
    if (!parcels) throw new Error("internal: parcels dataset missing after validation");
    let totalAreaM2 = 0;
    let affectedAreaM2 = 0;
    let areaFailures = 0;
    parcels.usable.forEach((u, i) => {
      const a = tryArea(u.feature);
      if (a === null) {
        areaFailures++;
        return;
      }
      totalAreaM2 += a;
      if (box.affected[i]) affectedAreaM2 += a;
    });
    if (totalAreaM2 <= 0) {
      throw new Error(`parcel areas summed to ${totalAreaM2} m2; dataset "${parcels.name}" has no measurable polygon area`);
    }
    const pctAffected = (100 * affectedAreaM2) / totalAreaM2;
    return {
      note: `measured ${parcels.usable.length - areaFailures} parcel area(s) with @turf/area (geodesic m2): ${roundTo(affectedAreaM2, 2)} of ${roundTo(totalAreaM2, 2)} m2 affected (${roundTo(pctAffected, 2)}%)${areaFailures ? `; ${areaFailures} parcel(s) had no computable area and were excluded` : ""}. Affected area is the sum of full parcel areas for centroid-affected parcels, which overstates truly clipped area.`,
      data: { totalAreaM2: roundTo(totalAreaM2, 2), affectedAreaM2: roundTo(affectedAreaM2, 2), pctAffected: roundTo(pctAffected, 4), areaFailures },
    };
  });

  const parcels = box.parcels;
  const failed = rec.isFailed();
  const summary: Record<string, unknown> | null = failed || !parcels
    ? null
    : {
        affectedCount: box.affected.filter(Boolean).length,
        totalParcels: parcels.usable.length,
        totalAreaM2: roundTo(parcels.usable.reduce((s, u) => s + (tryArea(u.feature) ?? 0), 0), 2),
        affectedAreaM2: roundTo(
          parcels.usable.reduce((s, u, i) => s + (box.affected[i] ? (tryArea(u.feature) ?? 0) : 0), 0),
          2,
        ),
        pctAffected: box.affected.length
          ? roundTo(
              (100 * parcels.usable.reduce((s, u, i) => s + (box.affected[i] ? (tryArea(u.feature) ?? 0) : 0), 0)) /
                Math.max(parcels.usable.reduce((s, u) => s + (tryArea(u.feature) ?? 0), 0), 1e-9),
              4,
            )
          : 0,
        bufferMeters: box.bufferMeters ?? null,
        roadFeatureCount: box.roadFeatureCount,
        bufferedPolygonCount: box.buffered.length,
        classification: "centroid-in-buffer (approximate, not polygon clipping)",
      };
  return { steps: rec.steps, summary };
}

function statsObject(ds: LoadedDataset): DatasetStats {
  return {
    dataset: ds.dataset,
    datasetId: ds.datasetId,
    name: ds.name,
    format: ds.format,
    totalFeatures: ds.totalFeatures,
    invalid: ds.invalid,
    empty: ds.empty,
    usableCount: ds.usableCount,
    kinds: ds.kinds,
  };
}

// ---------- workflow 2: M-urban density proxy audit ----------

async function runDensityProxyAudit(params: Record<string, unknown>) {
  const rec = recorder();
  const box: {
    primary?: LoadedDataset;
    areas?: LoadedDataset;
    proxyPoints: Feature<Point>[];
    viaCentroidCount: number;
    insideFlags: boolean[];
    auditAreaM2: number;
  } = { proxyPoints: [], viaCentroidCount: 0, insideFlags: [], auditAreaM2: 0 };

  await rec.exec("Validate geometries", async () => {
    const primaryId = reqString(params, "datasetId");
    const areaId = reqString(params, "areaDatasetId");
    const primary = await loadDataset(primaryId, "census dataset (datasetId)");
    const areas = await loadDataset(areaId, "audit area dataset (areaDatasetId)");
    box.primary = primary;
    box.areas = areas;
    const polyCount = areas.usable.filter((u) => isPolyGeom(geomOf(u.feature))).length;
    if (!polyCount) {
      throw new Error(`audit area dataset "${areas.name}" has ${areas.usable} usable features but no Polygon or MultiPolygon features; density needs audit area polygons`);
    }
    return { note: `${statsNote(primary)}; ${statsNote(areas)}`, data: { primary: statsObject(primary), areas: statsObject(areas), auditPolygons: polyCount } };
  });

  await rec.exec("Census points in audit areas", () => {
    const primary = box.primary;
    const areas = box.areas;
    if (!primary || !areas) throw new Error("internal: datasets missing after validation");
    const areaPolys = areas.usable.filter((u) => isPolyGeom(geomOf(u.feature))).map((u) => u.feature) as Feature<Polygon | MultiPolygon>[];
    const proxyPoints: Feature<Point>[] = [];
    let viaCentroidCount = 0;
    for (const u of primary.usable) {
      const pp = proxyPoint(u.feature);
      if (pp.viaCentroid) viaCentroidCount++;
      proxyPoints.push(pp.point);
    }
    const insideFlags = proxyPoints.map((pt) => areaPolys.some((poly) => booleanPointInPolygon(pt, poly)));
    box.proxyPoints = proxyPoints;
    box.viaCentroidCount = viaCentroidCount;
    box.insideFlags = insideFlags;
    const inside = insideFlags.filter(Boolean).length;
    return {
      note: `census of ${proxyPoints.length} point(s) against ${areaPolys.length} audit polygon(s) with boolean-point-in-polygon: ${inside} inside, ${proxyPoints.length - inside} outside${viaCentroidCount ? `; ${viaCentroidCount} polygon feature(s) were proxied by their turf centroid because this census counts points, not shapes` : ""}`,
      data: { censusPoints: proxyPoints.length, inside, outside: proxyPoints.length - inside, viaCentroidCount },
    };
  });

  await rec.exec("Compute audit area", () => {
    const areas = box.areas;
    if (!areas) throw new Error("internal: datasets missing after validation");
    let areaM2 = 0;
    let failures = 0;
    const polys = areas.usable.filter((u) => isPolyGeom(geomOf(u.feature)));
    for (const u of polys) {
      const a = tryArea(u.feature);
      if (a === null) failures++;
      else areaM2 += a;
    }
    box.auditAreaM2 = areaM2;
    return {
      note: `audit area is ${roundTo(areaM2, 2)} m2 over ${polys.length - failures} polygon(s) via @turf/area (geodesic)${failures ? `; ${failures} polygon(s) had no computable area and were excluded` : ""}`,
      data: { areaM2: roundTo(areaM2, 2), areaKm2: roundTo(areaM2 / 1e6, 6), areaHa: roundTo(areaM2 / 10000, 4), polygonCount: polys.length - failures, areaFailures: failures },
    };
  });

  await rec.exec("Compute density", () => {
    if (box.auditAreaM2 <= 0) throw new Error(`audit area is ${box.auditAreaM2} m2; density is undefined for zero or negative area`);
    const inside = box.insideFlags.filter(Boolean).length;
    const perM2 = inside / box.auditAreaM2;
    return {
      note: `density proxy = inside census points (${inside}) divided by audit area (${roundTo(box.auditAreaM2, 2)} m2). This is a feature-count density, not a population figure; points outside the audit polygons are counted honestly but excluded from the numerator.`,
      data: { insideCount: inside, areaM2: roundTo(box.auditAreaM2, 2), densityPerM2: roundTo(perM2, 10), densityPerHa: roundTo(perM2 * 10_000, 4), densityPerKm2: roundTo(perM2 * 1e6, 4) },
    };
  });

  await rec.exec("Convex hull extent", () => {
    const points = box.proxyPoints;
    if (points.length < 3) {
      return { status: "skipped" as const, note: `only ${points.length} census point(s); a convex hull needs at least 3`, data: null };
    }
    let hull: Feature<Polygon> | null = null;
    let convexError = "";
    try {
      hull = convex(featureCollection(points));
    } catch (e) {
      // this runtime's @turf/convex bundle can be broken (rbush interop):
      // record the verbatim error and fall back to an equivalent hull
      convexError = e instanceof Error ? e.message : String(e);
    }
    if (!hull && convexError) {
      hull = monotoneChainHull(points);
    }
    if (!hull) {
      return {
        status: "skipped" as const,
        note: convexError
          ? `no hull: @turf/convex failed (${convexError}) and the monotone-chain fallback found no hull (degenerate or collinear census points)`
          : "@turf/convex returned no hull (degenerate or collinear census points)",
        data: null,
      };
    }
    const hullAreaM2 = area(hull);
    const auditPct = box.auditAreaM2 > 0 ? (100 * hullAreaM2) / box.auditAreaM2 : null;
    return {
      note: `convex envelope of ${points.length} census point(s) covers ${roundTo(hullAreaM2, 2)} m2${convexError ? `, computed with the built-in monotone-chain hull because @turf/convex threw in this runtime (${convexError})` : " via @turf/convex"}. The hull is the outermost convex extent of the census points, not the built-up area.`,
      data: { hullAreaM2: roundTo(hullAreaM2, 2), hullAreaKm2: roundTo(hullAreaM2 / 1e6, 6), hullToAuditAreaPct: auditPct === null ? null : roundTo(auditPct, 4), engine: convexError ? "monotone-chain fallback" : "turf-convex" },
    };
  });

  const primary = box.primary;
  const areas = box.areas;
  const failed = rec.isFailed();
  const summary: Record<string, unknown> | null = failed || !primary || !areas
    ? null
    : {
        censusPoints: box.proxyPoints.length,
        insideCount: box.insideFlags.filter(Boolean).length,
        outsideCount: box.insideFlags.length - box.insideFlags.filter(Boolean).length,
        auditPolygons: areas.usable.filter((u) => isPolyGeom(geomOf(u.feature))).length,
        auditAreaM2: roundTo(box.auditAreaM2, 2),
        densityPerHa: box.auditAreaM2 > 0 ? roundTo((box.insideFlags.filter(Boolean).length / box.auditAreaM2) * 10_000, 4) : null,
        densityPerKm2: box.auditAreaM2 > 0 ? roundTo((box.insideFlags.filter(Boolean).length / box.auditAreaM2) * 1e6, 4) : null,
        censusDataset: primary.name,
        auditDataset: areas.name,
      };
  return { steps: rec.steps, summary };
}

// ---------- workflow 3: V-disaster hazard proximity census ----------

const NN_COMPARISON_CAP = 2000;

async function runHazardProximityCensus(params: Record<string, unknown>) {
  const rec = recorder();
  const box: {
    assets?: LoadedDataset;
    hazards?: LoadedDataset;
    radiusKm?: number;
    zones: Feature<Polygon | MultiPolygon>[];
    insideFlags: boolean[];
    distances: (number | null)[];
    comparisons: number;
    vertexSampled: number;
    totalVertices: number;
  } = { zones: [], insideFlags: [], distances: [], comparisons: 0, vertexSampled: 0, totalVertices: 0 };

  await rec.exec("Validate geometries", async () => {
    const assetsId = reqString(params, "datasetId");
    const hazardId = reqString(params, "hazardDatasetId");
    const radiusKm = optNumber(params, "radiusKm", 5, { min: 0.001, max: 500 });
    box.radiusKm = radiusKm;
    const assets = await loadDataset(assetsId, "assets dataset (datasetId)");
    const hazards = await loadDataset(hazardId, "hazard dataset (hazardDatasetId)");
    box.assets = assets;
    box.hazards = hazards;
    return { note: `${statsNote(assets)}; ${statsNote(hazards)}`, data: { assets: statsObject(assets), hazards: statsObject(hazards), radiusKm } };
  });

  await rec.exec("Build hazard zones", () => {
    const hazards = box.hazards;
    const radiusKm = box.radiusKm ?? 5;
    if (!hazards) throw new Error("internal: hazard dataset missing after validation");
    const zones: Feature<Polygon | MultiPolygon>[] = [];
    let pointHazardsBuffered = 0;
    let lineHazardsSkipped = 0;
    for (const u of hazards.usable) {
      const g = geomOf(u.feature);
      if (isPolyGeom(g)) {
        zones.push(u.feature as unknown as Feature<Polygon | MultiPolygon>);
      } else if (g && g.type === "Point") {
        const b = buffer(u.feature, radiusKm * 1000, { units: "meters" });
        if (b) {
          zones.push(b);
          pointHazardsBuffered++;
        }
      } else {
        lineHazardsSkipped++;
      }
    }
    if (!zones.length) {
      throw new Error(`hazard dataset "${hazards.name}" produced no zones (0 polygons, ${pointHazardsBuffered} buffered points; line hazards are not supported by this census)`);
    }
    box.zones = zones;
    return {
      note: `${zones.length} hazard zone(s): ${zones.length - pointHazardsBuffered} polygon(s) used as-is, ${pointHazardsBuffered} point hazard(s) buffered by ${radiusKm} km with @turf/buffer (geodesic WGS84 approximation)${lineHazardsSkipped ? `; ${lineHazardsSkipped} line feature(s) skipped (not supported)` : ""}`,
      data: { zoneCount: zones.length, polygonZones: zones.length - pointHazardsBuffered, pointHazardsBuffered, lineHazardsSkipped, radiusKm },
    };
  });

  await rec.exec("Classify assets inside or outside", () => {
    const assets = box.assets;
    if (!assets) throw new Error("internal: assets dataset missing after validation");
    const flags: boolean[] = [];
    let viaCentroidCount = 0;
    let classificationFailures = 0;
    for (const u of assets.usable) {
      const pp = proxyPoint(u.feature);
      if (pp.viaCentroid) viaCentroidCount++;
      try {
        flags.push(box.zones.some((zone) => booleanPointInPolygon(pp.point, zone)));
      } catch {
        classificationFailures++;
        flags.push(true); // unresolvable assets stay in the conservative inside bucket
      }
    }
    box.insideFlags = flags;
    const inside = flags.filter(Boolean).length;
    return {
      note: `${flags.length} asset(s) classified with boolean-point-in-polygon against ${box.zones.length} zone(s): ${inside} inside, ${flags.length - inside} outside${viaCentroidCount ? `; ${viaCentroidCount} polygon asset(s) proxied by centroid` : ""}${classificationFailures ? `; ${classificationFailures} asset(s) failed classification and were kept in the inside (conservative) bucket` : ""}`,
      data: { assets: flags.length, inside, outside: flags.length - inside, viaCentroidCount, classificationFailures },
    };
  });

  await rec.exec("Nearest distances for outside assets", () => {
    const assets = box.assets;
    if (!assets) throw new Error("internal: assets dataset missing after validation");
    const outsideIdx: number[] = [];
    box.insideFlags.forEach((f, i) => {
      if (!f) outsideIdx.push(i);
    });
    if (!outsideIdx.length) {
      return { status: "ok" as const, note: "all assets are inside hazard zones; no outside distances to compute", data: { outsideCount: 0, comparisons: 0 } };
    }
    const vertexList: Position[] = [];
    for (const z of box.zones) positionsOf(z.geometry.coordinates, vertexList);
    box.totalVertices = vertexList.length;
    if (!vertexList.length) {
      return { status: "skipped" as const, note: "hazard zones expose no vertices; sampled nearest-neighbor cannot run", data: null };
    }
    let computed = 0;
    let vertexSampled = 0;
    if (outsideIdx.length > NN_COMPARISON_CAP) {
      // budget 2000 comparisons: 1 sampled vertex per outside asset for the first 2000 outside assets
      vertexSampled = 1;
      for (let i = 0; i < NN_COMPARISON_CAP; i++) {
        const u = assets.usable[outsideIdx[i]];
        box.distances[outsideIdx[i]] = haversineM(proxyPoint(u.feature).point.geometry.coordinates, vertexList[0]);
        computed++;
      }
      for (let i = NN_COMPARISON_CAP; i < outsideIdx.length; i++) box.distances[outsideIdx[i]] = null;
    } else {
      vertexSampled = Math.min(vertexList.length, Math.max(1, Math.floor(NN_COMPARISON_CAP / outsideIdx.length)));
      const stride = Math.max(1, Math.floor(vertexList.length / vertexSampled));
      const sampled: Position[] = [];
      for (let i = 0; i < vertexList.length && sampled.length < vertexSampled; i += stride) sampled.push(vertexList[i]);
      vertexSampled = sampled.length;
      for (const idx of outsideIdx) {
        const u = assets.usable[idx];
        const pt = proxyPoint(u.feature).point.geometry.coordinates;
        let best = Infinity;
        for (const v of sampled) {
          const d = haversineM(pt, v);
          box.comparisons++;
          if (d < best) best = d;
        }
        box.distances[idx] = best;
        computed++;
      }
    }
    const values = box.distances.filter((d): d is number => d !== null);
    const min = Math.min(...values);
    const max = Math.max(...values);
    const mean = values.reduce((s, v) => s + v, 0) / values.length;
    return {
      note: `nearest-neighbor distances for ${computed} of ${outsideIdx.length} outside asset(s), haversine with turf mean earth radius ${EARTH_RADIUS_M} m. Approximation: vertex-sampled distance (point to hazard vertex, not point to nearest edge) over ${vertexSampled} of ${box.totalVertices} hazard vertices, capped at ${NN_COMPARISON_CAP} comparisons (${box.comparisons} used)${computed < outsideIdx.length ? `; ${outsideIdx.length - computed} outside asset(s) got no distance because the cap was exhausted` : ""}.`,
      data: { outsideCount: outsideIdx.length, computed, nulls: outsideIdx.length - computed, comparisons: box.comparisons, comparisonCap: NN_COMPARISON_CAP, vertexSampled, totalVertices: box.totalVertices, minM: roundTo(min, 2), maxM: roundTo(max, 2), meanM: roundTo(mean, 2) },
    };
  });

  const assets = box.assets;
  const failed = rec.isFailed();
  const summary: Record<string, unknown> | null = failed || !assets
    ? null
    : {
        assetCount: assets.usable.length,
        inside: box.insideFlags.filter(Boolean).length,
        outside: box.insideFlags.length - box.insideFlags.filter(Boolean).length,
        radiusKm: box.radiusKm ?? null,
        hazardZoneCount: box.zones.length,
        nearestDistanceM: {
          computed: box.distances.filter((d): d is number => d !== null).length,
          nulls: box.distances.filter((d) => d === null).length,
          min: box.distances.some((d) => d !== null) ? roundTo(Math.min(...(box.distances.filter((d): d is number => d !== null))), 2) : null,
          max: box.distances.some((d) => d !== null) ? roundTo(Math.max(...(box.distances.filter((d): d is number => d !== null))), 2) : null,
          mean: box.distances.some((d) => d !== null) ? roundTo(box.distances.filter((d): d is number => d !== null).reduce((s, v) => s + v, 0) / box.distances.filter((d): d is number => d !== null).length, 2) : null,
          comparisons: box.comparisons,
          cap: NN_COMPARISON_CAP,
          method: "vertex-sampled haversine (not point to edge)",
        },
        assetsDataset: assets.name,
      };
  return { steps: rec.steps, summary };
}

// ---------- workflow 4: O-field visit route plan ----------

async function runVisitRoutePlan(params: Record<string, unknown>) {
  const rec = recorder();
  const box: {
    stops?: LoadedDataset;
    start: Position;
    startSource: string;
    order: { seq: number; featureIndex: number; label: string; lat: number; lon: number }[];
    legs: { seq: number; fromLabel: string; toLabel: string; distanceM: number; bearingDeg: number }[];
  } = { start: [0, 0], startSource: "", order: [], legs: [] };

  await rec.exec("Validate geometries", async () => {
    const datasetId = reqString(params, "datasetId");
    const stops = await loadDataset(datasetId, "visit points dataset (datasetId)");
    box.stops = stops;
    const pointCount = stops.usable.filter((u) => geomOf(u.feature)?.type === "Point").length;
    if (!pointCount) {
      throw new Error(`visit dataset "${stops.name}" has ${stops.usable} usable features but no Point features; route planning needs point stops`);
    }
    const latRaw = params["startLat"];
    const lonRaw = params["startLon"];
    if ((latRaw === undefined || latRaw === null || latRaw === "") && (lonRaw === undefined || lonRaw === null || lonRaw === "")) {
      const first = stops.usable[0];
      const c = (geomOf(first.feature) as { coordinates: Position }).coordinates;
      box.start = c;
      box.startSource = `first feature "${first.label}" (no start coords provided)`;
    } else {
      const lat = reqNumber(params, "startLat", { min: -90, max: 90 });
      const lon = reqNumber(params, "startLon", { min: -180, max: 180 });
      box.start = [lon, lat];
      box.startSource = "startLat/startLon params";
    }
    return {
      note: `${statsNote(stops)}; ${pointCount} point stop(s) to plan${pointCount < stops.usable.length ? ` (${stops.usable.length - pointCount} non-point feature(s) excluded)` : ""}; start ${JSON.stringify(box.start)} from ${box.startSource}`,
      data: { stops: statsObject(stops), pointStops: pointCount, start: box.start, startSource: box.startSource },
    };
  });

  await rec.exec("Order visits nearest-neighbor from start", () => {
    const stops = box.stops;
    if (!stops) throw new Error("internal: stops dataset missing after validation");
    const points = stops.usable
      .filter((u) => geomOf(u.feature)?.type === "Point")
      .map((u) => ({ ...u, coord: (geomOf(u.feature) as { coordinates: Position }).coordinates }));
    if (!points.length) throw new Error(`visit dataset "${stops.name}" has no Point stops to order`);
    const unvisited = new Set(points.map((_, i) => i));
    let current: Position = box.start;
    const order: { seq: number; featureIndex: number; label: string; lat: number; lon: number }[] = [];
    let seq = 0;
    while (unvisited.size) {
      let bestIdx = -1;
      let bestDist = Infinity;
      for (const i of unvisited) {
        const d = haversineM(current, points[i].coord);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      unvisited.delete(bestIdx);
      const chosen = points[bestIdx];
      current = chosen.coord;
      order.push({ seq: seq++, featureIndex: chosen.index, label: chosen.label, lat: chosen.coord[1], lon: chosen.coord[0] });
    }
    box.order = order;
    return {
      note: `greedy nearest-neighbor ordering of ${order.length} stop(s) from ${box.startSource}: this is a heuristic that always visits the nearest unvisited stop, not an optimal traveling-salesman route`,
      data: { order },
    };
  });

  await rec.exec("Measure legs", () => {
    const stops = box.stops;
    if (!stops) throw new Error("internal: stops dataset missing after validation");
    const coords = stops.usable
      .filter((u) => geomOf(u.feature)?.type === "Point")
      .map((u) => (geomOf(u.feature) as { coordinates: Position }).coordinates);
    if (!box.order.length) throw new Error("internal: visit order missing after ordering step");
    const legs: { seq: number; fromLabel: string; toLabel: string; distanceM: number; bearingDeg: number }[] = [];
    for (let i = 0; i < box.order.length; i++) {
      const from = i === 0 ? box.start : coords[box.order[i - 1].featureIndex];
      const to = coords[box.order[i].featureIndex];
      const seg = turfLineString([from, to]);
      const distanceM = length(seg, { units: "meters" });
      const bearingDeg = bearing(from, to);
      legs.push({
        seq: i + 1,
        fromLabel: i === 0 ? "start" : stops.usable[box.order[i - 1].featureIndex].label,
        toLabel: stops.usable[box.order[i].featureIndex].label,
        distanceM: roundTo(distanceM, 2),
        bearingDeg: roundTo(bearingDeg, 1),
      });
    }
    box.legs = legs;
    return {
      note: `${legs.length} leg(s) measured with @turf/length (geodesic meters) and @turf/bearing (initial bearing, degrees from north)`,
      data: { legs },
    };
  });

  await rec.exec("Total route distance", () => {
    if (!box.legs.length) throw new Error("internal: no legs measured");
    const totalM = box.legs.reduce((s, l) => s + l.distanceM, 0);
    return {
      note: `total planned route ${roundTo(totalM, 2)} m (${roundTo(totalM / 1000, 3)} km) over ${box.legs.length} leg(s). Straight-line leg lengths: real travel distance on the road network is longer.`,
      data: { totalM: roundTo(totalM, 2), totalKm: roundTo(totalM / 1000, 3), legCount: box.legs.length },
    };
  });

  const stops = box.stops;
  const failed = rec.isFailed();
  const summary: Record<string, unknown> | null = failed || !stops
    ? null
    : {
        visitCount: box.order.length,
        startPoint: { lon: box.start[0], lat: box.start[1], source: box.startSource },
        order: box.order.map((o) => o.label),
        orderFeatureIndexes: box.order.map((o) => o.featureIndex),
        segmentsM: box.legs.map((l) => l.distanceM),
        legBearingsDeg: box.legs.map((l) => l.bearingDeg),
        totalM: roundTo(box.legs.reduce((s, l) => s + l.distanceM, 0), 2),
        method: "greedy nearest-neighbor heuristic (not optimal TSP)",
        stopsDataset: stops.name,
      };
  return { steps: rec.steps, summary };
}

// ---------- workflow 5: K-agri parcel area and centroid ledger ----------

const LEDGER_ROW_CAP = 2000;

async function runParcelLedger(params: Record<string, unknown>) {
  const rec = recorder();
  const box: {
    parcels?: LoadedDataset;
    areas: number[];
    centroids: { lat: number; lon: number }[];
    bboxes: ([number, number, number, number] | null)[];
  } = { areas: [], centroids: [], bboxes: [] };

  await rec.exec("Validate geometries", async () => {
    const datasetId = reqString(params, "datasetId");
    const parcels = await loadDataset(datasetId, "parcel dataset (datasetId)");
    box.parcels = parcels;
    const polyCount = parcels.usable.filter((u) => isPolyGeom(geomOf(u.feature))).length;
    if (!polyCount) {
      throw new Error(`parcel dataset "${parcels.name}" has ${parcels.usable} usable features but no Polygon or MultiPolygon features; the ledger needs polygon parcels`);
    }
    return {
      note: `${statsNote(parcels)}; ${polyCount} polygon parcel(s) for the ledger${polyCount < parcels.usable.length ? ` (${parcels.usable.length - polyCount} non-polygon feature(s) excluded)` : ""}`,
      data: { parcels: statsObject(parcels), polygonParcels: polyCount },
    };
  });

  await rec.exec("Measure parcel areas", () => {
    const parcels = box.parcels;
    if (!parcels) throw new Error("internal: parcels dataset missing after validation");
    const polys = parcels.usable.filter((u) => isPolyGeom(geomOf(u.feature)));
    const areas: number[] = [];
    let failures = 0;
    for (const u of polys) {
      const a = tryArea(u.feature);
      if (a === null) {
        failures++;
        areas.push(0);
      } else {
        areas.push(a);
      }
    }
    if (!areas.some((a) => a > 0)) {
      throw new Error(`every parcel in "${parcels.name}" measured 0 m2; areas are not usable`);
    }
    box.areas = areas;
    const total = areas.reduce((s, a) => s + a, 0);
    return {
      note: `measured ${areas.length - failures} of ${areas.length} parcel area(s) with @turf/area (geodesic m2), total ${roundTo(total, 2)} m2${failures ? `; ${failures} parcel(s) had no computable area and were recorded as 0` : ""}`,
      data: { parcelCount: areas.length, totalAreaM2: roundTo(total, 2), minAreaM2: roundTo(Math.min(...areas), 2), maxAreaM2: roundTo(Math.max(...areas), 2), areaFailures: failures },
    };
  });

  await rec.exec("Compute centroids and bounding boxes", () => {
    const parcels = box.parcels;
    if (!parcels) throw new Error("internal: parcels dataset missing after validation");
    const polys = parcels.usable.filter((u) => isPolyGeom(geomOf(u.feature)));
    const centroids: { lat: number; lon: number }[] = [];
    const bboxes: ([number, number, number, number] | null)[] = [];
    let failures = 0;
    for (const u of polys) {
      try {
        const c = centroid(u.feature);
        centroids.push({ lat: c.geometry.coordinates[1], lon: c.geometry.coordinates[0] });
      } catch {
        failures++;
        centroids.push({ lat: 0, lon: 0 });
      }
      bboxes.push(bboxOf(allPositions(u.feature)));
    }
    box.centroids = centroids;
    box.bboxes = bboxes;
    return {
      note: `computed ${centroids.length - failures} centroid(s) with @turf/centroid and ${bboxes.filter(Boolean).length} bounding box(es) from raw coordinates${failures ? `; ${failures} centroid(s) failed and were recorded as 0,0` : ""}`,
      data: { parcelCount: polys.length, centroidFailures: failures, bboxFailures: bboxes.filter((b) => b === null).length },
    };
  });

  await rec.exec("Sort ledger", () => {
    const parcels = box.parcels;
    if (!parcels) throw new Error("internal: parcels dataset missing after validation");
    const polys = parcels.usable.filter((u) => isPolyGeom(geomOf(u.feature)));
    const rows = polys.map((u, i) => ({
      seq: i + 1,
      label: u.label,
      areaM2: roundTo(box.areas[i] ?? 0, 2),
      areaHa: roundTo((box.areas[i] ?? 0) / 10_000, 4),
      centroidLat: box.centroids[i] ? roundTo(box.centroids[i].lat, 6) : null,
      centroidLon: box.centroids[i] ? roundTo(box.centroids[i].lon, 6) : null,
      bboxMinLon: box.bboxes[i]?.[0] ?? null,
      bboxMinLat: box.bboxes[i]?.[1] ?? null,
      bboxMaxLon: box.bboxes[i]?.[2] ?? null,
      bboxMaxLat: box.bboxes[i]?.[3] ?? null,
    }));
    rows.sort((a, b) => b.areaM2 - a.areaM2);
    const truncated = rows.length > LEDGER_ROW_CAP;
    const stored = truncated ? rows.slice(0, LEDGER_ROW_CAP) : rows;
    return {
      note: `ledger of ${rows.length} parcel(s) sorted by area, largest first${truncated ? `; capped at ${LEDGER_ROW_CAP} stored rows (honest truncation, full count is ${rows.length})` : ""}`,
      data: { rows: stored, rowCount: rows.length, truncated },
    };
  });

  const parcels = box.parcels;
  const failed = rec.isFailed();
  const summary: Record<string, unknown> | null = failed || !parcels
    ? null
    : {
        parcelCount: box.areas.length,
        totalAreaM2: roundTo(box.areas.reduce((s, a) => s + a, 0), 2),
        meanAreaM2: box.areas.length ? roundTo(box.areas.reduce((s, a) => s + a, 0) / box.areas.length, 2) : null,
        largest: box.areas.length ? { label: parcelLabelFor(box, box.areas.indexOf(Math.max(...box.areas))), areaM2: roundTo(Math.max(...box.areas), 2) } : null,
        smallest: box.areas.length ? { label: parcelLabelFor(box, box.areas.indexOf(Math.min(...box.areas))), areaM2: roundTo(Math.min(...box.areas), 2) } : null,
        ledgerRows: Math.min(box.areas.length, LEDGER_ROW_CAP),
        parcelsDataset: parcels.name,
      };
  return { steps: rec.steps, summary };
}

function parcelLabelFor(box: { parcels?: LoadedDataset }, i: number): string {
  const polys = box.parcels?.usable.filter((u) => isPolyGeom(geomOf(u.feature))) ?? [];
  return polys[i]?.label ?? `parcel ${i}`;
}

// ---------- template catalogue ----------

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: "L-road-buffer-impact",
    department: "L",
    departmentName: "Civil Engineering and Infrastructure",
    name: "Road buffer impact analysis",
    description:
      "Buffers road lines by a width in meters and classifies parcel polygons as affected when their centroid falls inside the buffer, then sums affected parcel area. Screening support for right-of-way band generation (L-043) and property impact and acquisition screening (L-045). Classification is centroid-in-buffer, an honest approximation, not polygon clipping.",
    inputs: [
      { key: "datasetId", label: "Parcel polygons", type: "dataset", required: true, geometry: "polygon", description: "Polygon or MultiPolygon parcel features to classify" },
      { key: "bufferMeters", label: "Buffer width (m)", type: "number", required: true, default: 500, min: 1, max: 50000, description: "Buffer radius around each road line, in meters" },
      { key: "linearDatasetId", label: "Road lines", type: "dataset", required: false, geometry: "line", description: "LineString or MultiLineString road features to buffer; when omitted, line features found inside the parcels dataset are used" },
    ],
    steps: ["Validate geometries", "Buffer roads", "Classify parcels in buffer", "Sum affected area"],
    catalogueRefs: ["L-043", "L-045"],
    run: runRoadBufferImpact,
  },
  {
    id: "M-density-proxy-audit",
    department: "M",
    departmentName: "Urban and Regional Planning",
    name: "Density proxy audit",
    description:
      "Counts census points (or polygon features proxied by centroid) inside audit area polygons, measures audit area with geodesic turf area, derives a feature-count density, and computes the convex hull extent of the census points. QC support for gridded population surfaces (M-009) and dasymetric density refinement (M-010); the density is a feature count per area, not a population figure.",
    inputs: [
      { key: "datasetId", label: "Census features", type: "dataset", required: true, geometry: "any", description: "Point features to census; polygon features are proxied by their centroid" },
      { key: "areaDatasetId", label: "Audit area polygons", type: "dataset", required: true, geometry: "polygon", description: "Polygon or MultiPolygon audit areas" },
    ],
    steps: ["Validate geometries", "Census points in audit areas", "Compute audit area", "Compute density", "Convex hull extent"],
    catalogueRefs: ["M-009", "M-010"],
    run: runDensityProxyAudit,
  },
  {
    id: "V-hazard-proximity-census",
    department: "V",
    departmentName: "Disaster Management and Emergency Response",
    name: "Hazard proximity census",
    description:
      "Builds hazard zones from polygons as-is and from point hazards buffered by a radius, classifies asset points inside or outside with boolean-point-in-polygon, and computes vertex-sampled nearest distances for outside assets capped at 2000 comparisons. Exposure screening support for the exposure asset inventory (V-007) and evacuation zone activation mapping (V-019).",
    inputs: [
      { key: "datasetId", label: "Asset points", type: "dataset", required: true, geometry: "point", description: "Point assets to classify; polygon assets are proxied by centroid" },
      { key: "hazardDatasetId", label: "Hazard features", type: "dataset", required: true, geometry: "any", description: "Hazard polygons used as zones, or hazard points buffered by radiusKm (line hazards not supported)" },
      { key: "radiusKm", label: "Point hazard radius (km)", type: "number", required: false, default: 5, min: 0.001, max: 500, description: "Radius used to buffer point hazards; ignored when the hazard dataset has polygons" },
    ],
    steps: ["Validate geometries", "Build hazard zones", "Classify assets inside or outside", "Nearest distances for outside assets"],
    catalogueRefs: ["V-007", "V-019"],
    run: runHazardProximityCensus,
  },
  {
    id: "O-field-visit-route",
    department: "O",
    departmentName: "GIS Field Operations",
    name: "Visit route plan",
    description:
      "Orders point stops with a greedy nearest-neighbor pass from a start point (provided coordinates or the first feature), measures every leg with geodesic turf length plus the initial bearing, and totals the route. Planning support for the task assignment and dispatch board (O-011) and navigation and stakeout guidance (O-034). Leg lengths are straight-line; real travel distance is longer.",
    inputs: [
      { key: "datasetId", label: "Visit points", type: "dataset", required: true, geometry: "point", description: "Point features to visit" },
      { key: "startLat", label: "Start latitude", type: "number", required: false, min: -90, max: 90, description: "Route start latitude; omit both start fields to start at the first feature" },
      { key: "startLon", label: "Start longitude", type: "number", required: false, min: -180, max: 180, description: "Route start longitude; omit both start fields to start at the first feature" },
    ],
    steps: ["Validate geometries", "Order visits nearest-neighbor from start", "Measure legs", "Total route distance"],
    catalogueRefs: ["O-011", "O-034"],
    run: runVisitRoutePlan,
  },
  {
    id: "K-parcel-area-ledger",
    department: "K",
    departmentName: "Agriculture and Forestry",
    name: "Parcel area and centroid ledger",
    description:
      "Measures per-parcel geodesic area with turf area, computes centroids with turf centroid, derives bounding boxes, and emits a ledger sorted largest first. Register support for the farm and field parcel register (K-001) and acreage certification packages (K-043).",
    inputs: [
      { key: "datasetId", label: "Parcel polygons", type: "dataset", required: true, geometry: "polygon", description: "Polygon or MultiPolygon parcels to ledger" },
    ],
    steps: ["Validate geometries", "Measure parcel areas", "Compute centroids and bounding boxes", "Sort ledger"],
    catalogueRefs: ["K-001", "K-043"],
    run: runParcelLedger,
  },
];

export function getTemplate(id: string): WorkflowTemplate | undefined {
  return WORKFLOW_TEMPLATES.find((t) => t.id === id);
}

// ---------- execution and persistence ----------

export async function executeWorkflow(workflowId: string, params: Record<string, unknown>): Promise<WorkflowRunRecord> {
  const template = getTemplate(workflowId);
  if (!template) {
    throw new Error(`unknown workflowId "${workflowId}"; available: ${WORKFLOW_TEMPLATES.map((t) => t.id).join(", ")}`);
  }
  const safeParams: Record<string, unknown> = params && typeof params === "object" && !Array.isArray(params) ? params : {};
  const startedAt = new Date();
  let steps: WorkflowStepResult[] = [];
  let summary: Record<string, unknown> | null = null;
  let status: "ok" | "failed" = "ok";
  let error: string | undefined;
  try {
    const out = await template.run(safeParams);
    steps = out.steps;
    summary = out.summary;
    status = out.steps.some((s) => s.status === "failed") ? "failed" : "ok";
  } catch (e) {
    status = "failed";
    error = e instanceof Error ? e.message : String(e);
    steps = [{ name: template.steps[0] ?? "Workflow", status: "failed", note: error, data: null }];
  }
  const finishedAt = new Date();
  const record: WorkflowRunRecord = {
    id: newRunId(),
    workflowId: template.id,
    workflowName: template.name,
    department: template.department,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt.toISOString(),
    durationMs: finishedAt.getTime() - startedAt.getTime(),
    params: safeParams,
    steps,
    summary,
    status,
  };
  if (error) record.error = error;
  return record;
}

export const RUN_KEY_PREFIX = "geoos-wf-run:";

export async function persistRunRecord(record: WorkflowRunRecord): Promise<void> {
  await db.systemSetting.upsert({
    where: { key: RUN_KEY_PREFIX + record.id },
    create: { key: RUN_KEY_PREFIX + record.id, value: JSON.stringify(record), updatedBy: "geoos-workflows" },
    update: { value: JSON.stringify(record), updatedBy: "geoos-workflows" },
  });
}

function toRunMeta(record: WorkflowRunRecord): WorkflowRunMeta {
  const { steps, ...rest } = record;
  return { ...rest, stepStatuses: steps.map((s) => ({ name: s.name, status: s.status })) };
}

export async function listRecentRuns(limit = 20): Promise<WorkflowRunMeta[]> {
  const rows = await db.systemSetting.findMany({
    where: { key: { startsWith: RUN_KEY_PREFIX } },
    orderBy: { updatedAt: "desc" },
    take: 400,
  });
  const parsed: WorkflowRunRecord[] = [];
  for (const row of rows) {
    try {
      const rec = JSON.parse(row.value) as WorkflowRunRecord;
      if (rec && typeof rec.id === "string" && typeof rec.workflowId === "string") parsed.push(rec);
    } catch {
      // unreadable row: skip it honestly rather than failing the list
    }
  }
  parsed.sort((a, b) => (b.startedAt ?? "").localeCompare(a.startedAt ?? ""));
  return parsed.slice(0, Math.max(1, Math.min(limit, 100))).map(toRunMeta);
}

export async function getRunRecord(runId: string): Promise<WorkflowRunRecord | null> {
  const row = await db.systemSetting.findUnique({ where: { key: RUN_KEY_PREFIX + runId } });
  if (!row) return null;
  try {
    return JSON.parse(row.value) as WorkflowRunRecord;
  } catch {
    return null;
  }
}
