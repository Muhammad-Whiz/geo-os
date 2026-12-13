// GEO OS Field: department O GIS field operations methods. Field form schema
// validation, submission validation with explicit coercion rules, GPX track
// parsing and statistics, visited-area grid coverage, and dispatch summaries.
// All computation is pure and deterministic; persistence happens in the route
// through the GeoOsFieldForm and GeoOsFieldSubmission tables.

import { ValidationError } from "@/lib/geoos/intel";

function requireCond(cond: boolean, message: string): void {
  if (!cond) throw new ValidationError(message);
}

export type FieldDef = {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "date" | "geometry";
  required?: boolean;
  options?: string[];
  min?: number;
  max?: number;
};

export type FormIssues = { issues: string[]; ok: boolean };

export function validateFormDef(fields: FieldDef[]): FormIssues {
  requireCond(Array.isArray(fields) && fields.length > 0, "field form needs at least one field definition");
  const issues: string[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < fields.length; i++) {
    const f = fields[i];
    if (typeof f.key !== "string" || f.key.length === 0) issues.push(`field ${i}: key must be a non-empty string`);
    else if (seen.has(f.key)) issues.push(`field ${i}: duplicate key ${f.key}`);
    else seen.add(f.key);
    if (typeof f.label !== "string" || f.label.length === 0) issues.push(`field ${f.key ?? i}: label must be a non-empty string`);
    const types = ["text", "number", "select", "date", "geometry"];
    if (!types.includes(f.type)) issues.push(`field ${f.key ?? i}: type must be one of ${types.join(", ")}`);
    if (f.type === "select" && (!Array.isArray(f.options) || f.options.length === 0)) issues.push(`field ${f.key ?? i}: select fields need a non-empty options array`);
    if (f.type === "number") {
      if (f.min !== undefined && !Number.isFinite(f.min)) issues.push(`field ${f.key ?? i}: min must be a finite number`);
      if (f.max !== undefined && !Number.isFinite(f.max)) issues.push(`field ${f.key ?? i}: max must be a finite number`);
      if (f.min !== undefined && f.max !== undefined && f.min > f.max) issues.push(`field ${f.key ?? i}: min exceeds max`);
    }
  }
  if (JSON.stringify(fields).length > 100000) issues.push("field definitions exceed 100000 characters");
  return { issues, ok: issues.length === 0 };
}

export type SubmissionValidation = { cleaned: Record<string, unknown>; geometry: unknown | null; issues: string[]; ok: boolean };

export function validateSubmission(fields: FieldDef[], data: unknown, geometry?: unknown): SubmissionValidation {
  requireCond(typeof data === "object" && data !== null, "data must be an object of field values");
  const obj = data as Record<string, unknown>;
  const cleaned: Record<string, unknown> = {};
  const issues: string[] = [];
  const allowed = new Set(fields.map((f) => f.key));
  for (const k of Object.keys(obj)) if (!allowed.has(k)) issues.push(`unknown field ${k}`);
  for (const f of fields) {
    const v = obj[f.key];
    if (v === undefined || v === null || v === "") {
      if (f.required) issues.push(`field ${f.key} is required`);
      continue;
    }
    switch (f.type) {
      case "text": {
        cleaned[f.key] = String(v);
        break;
      }
      case "number": {
        const n = typeof v === "number" ? v : Number(String(v).trim());
        if (!Number.isFinite(n)) {
          issues.push(`field ${f.key}: value ${String(v)} does not coerce to a finite number`);
          break;
        }
        if (f.min !== undefined && n < f.min) issues.push(`field ${f.key}: ${n} below min ${f.min}`);
        if (f.max !== undefined && n > f.max) issues.push(`field ${f.key}: ${n} above max ${f.max}`);
        if (Number.isFinite(n) && (f.min === undefined || n >= f.min) && (f.max === undefined || n <= f.max)) cleaned[f.key] = n;
        break;
      }
      case "select": {
        const s = String(v);
        if (!f.options || !f.options.includes(s)) issues.push(`field ${f.key}: value ${s} not in options [${(f.options ?? []).join(", ")}]`);
        else cleaned[f.key] = s;
        break;
      }
      case "date": {
        const raw = String(v).trim();
        const iso = raw.length === 10 ? raw : new Date(raw).toISOString().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) issues.push(`field ${f.key}: value ${raw} is not a parseable date (YYYY-MM-DD)`);
        else cleaned[f.key] = iso;
        break;
      }
      case "geometry": {
        if (typeof v !== "object" || v === null) {
          issues.push(`field ${f.key}: geometry must be a GeoJSON geometry object`);
          break;
        }
        const g = v as Record<string, unknown>;
        const t = String(g.type ?? "");
        if (!["Point", "LineString", "Polygon"].includes(t)) {
          issues.push(`field ${f.key}: geometry type must be Point, LineString or Polygon, got ${t}`);
          break;
        }
        const coords = g.coordinates;
        const check = (c: unknown, depth: number): boolean => {
          if (!Array.isArray(c)) return false;
          if (depth === 0) return c.length >= 2 && Number.isFinite(Number(c[0])) && Number.isFinite(Number(c[1])) && Number(c[1]) >= -90 && Number(c[1]) <= 90 && Number(c[0]) >= -180 && Number(c[0]) <= 180;
          return c.every((x) => check(x, depth - 1));
        };
        const depth = t === "Point" ? 0 : t === "LineString" ? 1 : 2;
        if (!check(coords, depth)) issues.push(`field ${f.key}: coordinates invalid for ${t} or out of WGS84 domain`);
        else cleaned[f.key] = v;
        break;
      }
    }
  }
  let geomOut: unknown = null;
  if (geometry !== undefined && geometry !== null) {
    const g = geometry as Record<string, unknown>;
    const t = String(g.type ?? "");
    if (!["Point", "LineString", "Polygon"].includes(t)) issues.push(`geometry type must be Point, LineString or Polygon, got ${t}`);
    else {
      const coords = g.coordinates;
      const check = (c: unknown, depth: number): boolean => {
        if (!Array.isArray(c)) return false;
        if (depth === 0) return c.length >= 2 && Number.isFinite(Number(c[0])) && Number.isFinite(Number(c[1])) && Number(c[1]) >= -90 && Number(c[1]) <= 90 && Number(c[0]) >= -180 && Number(c[0]) <= 180;
        return c.every((x) => check(x, depth - 1));
      };
      const depth = t === "Point" ? 0 : t === "LineString" ? 1 : 2;
      if (!check(coords, depth)) issues.push("geometry coordinates invalid or out of WGS84 domain");
      else geomOut = geometry;
    }
  }
  return { cleaned, geometry: geomOut, issues, ok: issues.length === 0 };
}

export type TrackPoint = { lat: number; lon: number; ele?: number | null; time?: Date | null };

export async function gpxParse(xml: string): Promise<{ points: TrackPoint[]; waypoints: number; routes: number; note: string }> {
  requireCond(typeof xml === "string" && xml.trim().length > 0, "gpx xml must be a non-empty string");
  requireCond(xml.length < 2000000, "gpx xml exceeds the 2 MB cap");
  const { DOMParser } = await import("@xmldom/xmldom");
  const { gpx } = await import("@tmcw/togeojson");
  let doc;
  try {
    doc = new DOMParser().parseFromString(xml, "text/xml");
  } catch (err) {
    throw new ValidationError(`gpx parse failed: ${err instanceof Error ? err.message : String(err)}`);
  }
  const fc = gpx(doc as never) as { features: { geometry: { type: string; coordinates: unknown } | null; properties?: Record<string, unknown> }[] };
  const points: TrackPoint[] = [];
  let waypoints = 0;
  let routes = 0;
  for (const f of fc.features) {
    const geom = f.geometry;
    if (!geom) continue;
    // togeojson 7 marks GPX origins as properties._gpxType: trk | rte | wpt;
    // waypoints additionally arrive as Point features
    const props = (f.properties ?? {}) as Record<string, unknown>;
    const gpxType = String(props._gpxType ?? "");
    if (geom.type === "Point") waypoints++;
    if (gpxType === "rte") routes++;
  }
  // track points: LineString features carry trkseg points; coordTimes carries
  // timestamps when present. Single-point segments produce no LineString and
  // are dropped (togeojson behavior, stated in the note).
  let note = "tracks parsed; routes and waypoints counted but not merged into the recorded track";
  for (const f of fc.features) {
    if (!f.geometry || f.geometry.type !== "LineString") continue;
    const line = f.geometry.coordinates as [number, number, number?][];
    if (line.length < 2) {
      note = "a segment with a single point was dropped (togeojson behavior); routes and waypoints counted but not merged into the recorded track";
      continue;
    }
    const props = (f.properties ?? {}) as Record<string, unknown>;
    const coordProps = (props.coordinateProperties ?? {}) as Record<string, unknown>;
    const times = ((props.coordTimes ?? coordProps.times) as string[] | undefined) ?? null;
    line.forEach((c, idx) => {
      points.push({
        lat: c[1],
        lon: c[0],
        ele: c.length > 2 && Number.isFinite(c[2] as number) ? (c[2] as number) : null,
        time: times && times[idx] && !isNaN(new Date(times[idx]).getTime()) ? new Date(times[idx]) : null,
      });
    });
  }
  return { points, waypoints, routes, note };
}

export type TrackStats = {
  pointCount: number;
  distanceM: number;
  durationS: number | null;
  movingS: number | null;
  avgSpeedMps: number | null;
  movingSpeedMps: number | null;
  elevationGainM: number;
  elevationLossM: number;
  minEleM: number | null;
  maxEleM: number | null;
  track: { type: "LineString"; coordinates: [number, number][] };
  note: string;
};

const MOVING_THRESHOLD_MPS = 0.5;

export function trackStats(points: TrackPoint[]): TrackStats {
  requireCond(Array.isArray(points) && points.length >= 2, "track stats need at least 2 points");
  let distance = 0;
  let duration: number | null = 0;
  let moving: number | null = 0;
  let gain = 0;
  let loss = 0;
  let minEle: number | null = null;
  let maxEle: number | null = null;
  const timed = points.every((p) => p.time instanceof Date && !isNaN(p.time.getTime()));
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const R = 6371008.8;
    const toR = (d: number) => (d * Math.PI) / 180;
    const dLat = toR(b.lat - a.lat);
    const dLon = toR(b.lon - a.lon);
    const h = 2 * R * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLon / 2) ** 2));
    distance += h;
    if (a.ele !== null && a.ele !== undefined && b.ele !== null && b.ele !== undefined) {
      const d = b.ele - a.ele;
      if (d > 0) gain += d;
      else loss += -d;
      minEle = minEle === null ? Math.min(a.ele, b.ele) : Math.min(minEle, a.ele, b.ele);
      maxEle = maxEle === null ? Math.max(a.ele, b.ele) : Math.max(maxEle, a.ele, b.ele);
    }
    if (timed) {
      const dt = ((b.time as Date).getTime() - (a.time as Date).getTime()) / 1000;
      duration = (duration ?? 0) + dt;
      if (h / Math.max(dt, 1e-9) > MOVING_THRESHOLD_MPS) moving = (moving ?? 0) + dt;
    } else {
      duration = null;
      moving = null;
    }
  }
  const cap = Math.min(points.length, 500);
  const step = Math.max(1, Math.floor(points.length / cap));
  const coords: [number, number][] = [];
  for (let i = 0; i < points.length; i += step) coords.push([points[i].lon, points[i].lat]);
  const last = points[points.length - 1];
  coords.push([last.lon, last.lat]);
  return {
    pointCount: points.length,
    distanceM: distance,
    durationS: timed ? duration : null,
    movingS: timed ? moving : null,
    avgSpeedMps: timed && (duration ?? 0) > 0 ? distance / (duration as number) : null,
    movingSpeedMps: timed && (moving ?? 0) > 0 ? distance / (moving as number) : null,
    elevationGainM: gain,
    elevationLossM: loss,
    minEleM: minEle,
    maxEleM: maxEle,
    track: { type: "LineString", coordinates: coords },
    note: timed ? "duration and moving time from track timestamps; moving threshold 0.5 m/s" : "no usable timestamps on every point: duration and speed reported as null (stated, not faked); simplified track capped at 500 vertices",
  };
}

export type CoverageResult = {
  totalCells: number;
  visitedCells: number;
  fraction: number;
  largestGapCells: number;
  largestGapMeters: number;
  bbox: [number, number, number, number];
  cellDeg: number;
  visitedRects: { type: "Feature"; properties: Record<string, unknown>; geometry: { type: "Polygon"; coordinates: [number, number][][] } }[];
  note: string;
};

export function visitedCoverage(points: { lat: number; lon: number }[], radiusM: number, bbox: [number, number, number, number], cellDeg: number): CoverageResult {
  requireCond(Array.isArray(points) && points.length >= 1, "coverage needs at least one track point");
  requireCond(Number.isFinite(radiusM) && radiusM > 0, "radiusM must be a positive number");
  const [w, s, e, n] = bbox;
  requireCond(e > w && n > s, "bbox must have east > west and north > south");
  requireCond(Number.isFinite(cellDeg) && cellDeg > 0 && cellDeg <= 0.1, "cellDeg must be in (0, 0.1]");
  const cols = Math.max(1, Math.ceil((e - w) / cellDeg));
  const rows = Math.max(1, Math.ceil((n - s) / cellDeg));
  requireCond(cols * rows <= 4000000, `grid too large: ${cols} x ${rows}; increase cellDeg`);
  const visited: boolean[] = new Array(rows * cols).fill(false);
  // precompute per-point scan window in cell coordinates
  const latDegPerM = 1 / 111320;
  const lonDegPerM = 1 / (111320 * Math.cos(((s + n) / 2) * (Math.PI / 180)));
  const rLat = radiusM * latDegPerM;
  const rLon = radiusM * lonDegPerM;
  for (const p of points) {
    if (p.lat < s || p.lat > n || p.lon < w || p.lon > e) continue;
    const cMin = Math.max(0, Math.floor((p.lon - rLon - w) / cellDeg));
    const cMax = Math.min(cols - 1, Math.ceil((p.lon + rLon - w) / cellDeg));
    const rMin = Math.max(0, Math.floor((p.lat - rLat - s) / cellDeg));
    const rMax = Math.min(rows - 1, Math.ceil((p.lat + rLat - s) / cellDeg));
    for (let r = rMin; r <= rMax; r++) {
      for (let c = cMin; c <= cMax; c++) {
        const cLat = s + (r + 0.5) * cellDeg;
        const cLon = w + (c + 0.5) * cellDeg;
        const dLat = (cLat - p.lat) * 111320;
        const dLon = (cLon - p.lon) * 111320 * Math.cos((cLat * Math.PI) / 180);
        if (Math.sqrt(dLat * dLat + dLon * dLon) <= radiusM) visited[r * cols + c] = true;
      }
    }
  }
  let visitedCount = 0;
  for (const v of visited) if (v) visitedCount++;
  // largest horizontal uncovered run per row
  let largestGapCells = 0;
  for (let r = 0; r < rows; r++) {
    let run = 0;
    for (let c = 0; c < cols; c++) {
      if (!visited[r * cols + c]) run++;
      else {
        if (run > largestGapCells) largestGapCells = run;
        run = 0;
      }
    }
    if (run > largestGapCells) largestGapCells = run;
  }
  const metersPerCellLon = cellDeg * 111320 * Math.cos(((s + n) / 2) * (Math.PI / 180));
  const rects: CoverageResult["visitedRects"] = [];
  const cap = 5000;
  for (let r = 0; r < rows && rects.length < cap; r++) {
    for (let c = 0; c < cols && rects.length < cap; c++) {
      if (!visited[r * cols + c]) continue;
      const lonA = w + c * cellDeg;
      const latA = s + r * cellDeg;
      rects.push({
        type: "Feature",
        properties: { row: r, col: c },
        geometry: { type: "Polygon", coordinates: [[[lonA, latA], [lonA + cellDeg, latA], [lonA + cellDeg, latA + cellDeg], [lonA, latA + cellDeg], [lonA, latA]]] },
      });
    }
  }
  return {
    totalCells: rows * cols,
    visitedCells: visitedCount,
    fraction: visitedCount / (rows * cols),
    largestGapCells,
    largestGapMeters: largestGapCells * metersPerCellLon,
    bbox: [w, s, e, n],
    cellDeg,
    visitedRects: rects,
    note: rects.length >= cap ? `visited cell rectangles capped at ${cap} features; counts cover the full grid` : "grid marking marks cells whose center lies within the radius of any point",
  };
}

export type DispatchSummary = {
  forms: number;
  rows: { formId: string; title: string; submissions: number; lastRecordedAt: string | null; withGeometry: number; todayUtc: number }[];
};

export function dispatchSummary(forms: { id: string; title: string }[], submissions: { formId: string; geometryJson: string | null; recordedAt: Date }[]): DispatchSummary {
  const today = new Date().toISOString().slice(0, 10);
  const rows = forms.map((f) => {
    const subs = submissions.filter((s) => s.formId === f.id);
    const last = subs.reduce<Date | null>((acc, s) => (acc === null || s.recordedAt > acc ? s.recordedAt : acc), null);
    return {
      formId: f.id,
      title: f.title,
      submissions: subs.length,
      lastRecordedAt: last ? last.toISOString() : null,
      withGeometry: subs.filter((s) => s.geometryJson !== null && s.geometryJson.length > 0).length,
      todayUtc: subs.filter((s) => s.recordedAt.toISOString().slice(0, 10) === today).length,
    };
  });
  return { forms: forms.length, rows };
}

export function sampleTrackGpx(): string {
  // sample input: a short 3-point track with elevations and timestamps, plus
  // one waypoint; users edit this freely
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="geo-os-sample" xmlns="http://www.topografix.com/GPX/1/1">
  <wpt lat="24.8600" lon="67.0000"><ele>100</ele><name>start camp</name></wpt>
  <trk><name>sample transect</name><trkseg>
    <trkpt lat="24.8600" lon="67.0000"><ele>100</ele><time>2026-12-14T09:00:00Z</time></trkpt>
    <trkpt lat="24.8604" lon="67.0000"><ele>140</ele><time>2026-12-14T09:00:10Z</time></trkpt>
    <trkpt lat="24.8608" lon="67.0000"><ele>120</ele><time>2026-12-14T09:00:20Z</time></trkpt>
  </trkseg></trk>
</gpx>`;
}
