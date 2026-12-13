// GEO OS Topo API: department C topographic surveying methods (scattered
// elevation points to an IDW DEM grid, marching squares contours, bilinear
// spot queries, Horn slope and aspect, hillshade, terrain profiles, radial
// viewshed). Computation is delegated to src/lib/geoos/topo.ts; this route
// adds typed validation with verbatim errors, rate limiting and the
// capability description. No live feeds: every elevation point is request data.

import { clientIp, jsonError, rateLimit } from "@/lib/geoos/http";
import { ValidationError } from "@/lib/geoos/intel";
import {
  contoursFromGrid,
  gridFromPoints,
  hillshade,
  sampleElevationPoints,
  slopeAspect,
  terrainProfile,
  viewshed,
  type ElevationPoint,
} from "@/lib/geoos/topo";

export const dynamic = "force-dynamic";

const CAPABILITY = {
  api: "/api/geoos/topo",
  department: "C",
  title: "Topographic Surveying",
  actions: ["grid", "contours", "spot", "slope", "hillshade", "profile", "viewshed", "sample"],
  description:
    "Terrain products from scattered elevation points: IDW gridded DEM, marching squares contours, bilinear spot elevation queries, Horn slope and aspect rasters, hillshade with sun position, geodesic terrain profiles with bilinear sampling, and radial viewshed line-of-sight.",
  note: "All inputs are user-supplied request data; results are computed, never sampled.",
};

function parsePoints(raw: unknown): ElevationPoint[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new ValidationError("points must be a non-empty array of {lat, lon, elevM}");
  return raw.map((p, i) => {
    if (typeof p !== "object" || p === null) throw new ValidationError(`points[${i}] must be an object`);
    const o = p as Record<string, unknown>;
    const lat = Number(o.lat);
    const lon = Number(o.lon);
    const elevM = Number(o.elevM);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new ValidationError(`points[${i}].lat must be a number in [-90, 90], got ${o.lat}`);
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new ValidationError(`points[${i}].lon must be a number in [-180, 180], got ${o.lon}`);
    if (!Number.isFinite(elevM)) throw new ValidationError(`points[${i}].elevM must be a finite number, got ${o.elevM}`);
    return { lat, lon, elevM };
  });
}

function parsePair(raw: unknown, name: string): [number, number] {
  if (!Array.isArray(raw) || raw.length < 2) throw new ValidationError(`${name} must be a [lat, lon] pair`);
  const lat = Number(raw[0]);
  const lon = Number(raw[1]);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new ValidationError(`${name}.lat out of domain`);
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new ValidationError(`${name}.lon out of domain`);
  return [lat, lon];
}

export async function GET() {
  return Response.json(CAPABILITY);
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 120, 60000);
  if (!rl.ok) return jsonError(429, `rate limit exceeded, retry after ${rl.retryAfterSec}s`);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonError(400, "request body must be valid JSON");
  }
  const action = body.action;
  try {
    switch (action) {
      case "sample": {
        return Response.json({ points: sampleElevationPoints() });
      }
      case "grid": {
        const points = parsePoints(body.points);
        const grid = gridFromPoints(points, Number(body.cellDeg ?? 0.001), Number(body.power ?? 2));
        return Response.json({ rows: grid.rows, cols: grid.cols, cellDeg: grid.cellDeg, minM: grid.minM, maxM: grid.maxM, method: grid.method, depthMatrix: "omitted for size; downstream actions compute from the same grid" });
      }
      case "contours": {
        const points = parsePoints(body.points);
        const grid = gridFromPoints(points, Number(body.cellDeg ?? 0.001), Number(body.power ?? 2));
        const levels = Array.isArray(body.levels) && body.levels.length > 0 ? (body.levels as unknown[]).map(Number) : [10, 30, 50];
        if (levels.some((l) => !Number.isFinite(l))) throw new ValidationError("levels must be finite numbers");
        const c = contoursFromGrid(grid, levels, Number(body.indexInterval ?? 0) || undefined);
        return Response.json({ levels: c.levels, counts: c.counts, geojson: c.geojson, note: c.note });
      }
      case "spot": {
        const points = parsePoints(body.points);
        const grid = gridFromPoints(points, Number(body.cellDeg ?? 0.001), Number(body.power ?? 2));
        const pair = parsePair(body.query, "query");
        const q = (await import("@/lib/geoos/topo")).bilinearElevation(grid, pair[0], pair[1]);
        return Response.json({ lat: pair[0], lon: pair[1], elevM: q.elevM, inside: q.inside, gridMethod: grid.method });
      }
      case "slope": {
        const points = parsePoints(body.points);
        const grid = gridFromPoints(points, Number(body.cellDeg ?? 0.001), Number(body.power ?? 2));
        const stats = slopeAspect(grid, Number(body.zScale ?? 1));
        return Response.json({ meanSlopeDeg: stats.meanSlopeDeg, maxSlopeDeg: stats.maxSlopeDeg, aspectHistogram: stats.aspectHistogram, note: stats.note, grid: { rows: grid.rows, cols: grid.cols } });
      }
      case "hillshade": {
        const points = parsePoints(body.points);
        const grid = gridFromPoints(points, Number(body.cellDeg ?? 0.001), Number(body.power ?? 2));
        const hs = hillshade(grid, Number(body.azimuthDeg ?? 315), Number(body.altitudeDeg ?? 45), Number(body.zScale ?? 1));
        return Response.json({ min: hs.min, max: hs.max, note: hs.note, grid: { rows: grid.rows, cols: grid.cols }, shadeMatrix: "omitted for size; the browser renders it as an SVG relief tile" });
      }
      case "profile": {
        const points = parsePoints(body.points);
        const grid = gridFromPoints(points, Number(body.cellDeg ?? 0.001), Number(body.power ?? 2));
        const start = parsePair(body.start, "start");
        const end = parsePair(body.end, "end");
        const samples = Number(body.samples ?? 50);
        const p = terrainProfile(grid, start, end, samples);
        return Response.json({ distanceM: p.distanceM, elevM: p.elevM, samples: p.samples, minM: p.minM, maxM: p.maxM, gainM: p.gainM, lossM: p.lossM, note: p.note });
      }
      case "viewshed": {
        const points = parsePoints(body.points);
        const grid = gridFromPoints(points, Number(body.cellDeg ?? 0.001), Number(body.power ?? 2));
        if (typeof body.observer !== "object" || body.observer === null) throw new ValidationError("observer must be an object {lat, lon, heightM}");
        const o = body.observer as Record<string, unknown>;
        const lat = Number(o.lat);
        const lon = Number(o.lon);
        const heightM = Number(o.heightM ?? 2);
        if (!Number.isFinite(lat) || Math.abs(lat) > 90) throw new ValidationError("observer.lat out of domain");
        if (!Number.isFinite(lon) || Math.abs(lon) > 180) throw new ValidationError("observer.lon out of domain");
        if (!Number.isFinite(heightM) || heightM < 0) throw new ValidationError("observer.heightM must be non-negative");
        const radiusM = Number(body.radiusM ?? 500);
        const v = viewshed(grid, { lat, lon, heightM }, radiusM);
        return Response.json({ visibleCells: v.visibleCells, totalCells: v.totalCells, visibleFraction: v.visibleFraction, geojson: v.visibleGeojson, note: v.note });
      }
      default:
        return jsonError(400, `unknown action ${String(action)}; expected one of ${CAPABILITY.actions.join(", ")}`);
    }
  } catch (err) {
    if (err instanceof ValidationError) return jsonError(400, err.message);
    const message = err instanceof Error ? err.message : String(err);
    return jsonError(500, message);
  }
}
