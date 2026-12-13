// GEO OS Survey API: department N oceanography and coastal geography
// (sounding QC, IDW bathymetric gridding, marching squares depth contours,
// shoalest sounding selection, DSAS-style transect change, SLR inundation
// with sea connectivity, NOAA CO-OPS tide ingestion, reduced harmonic fit
// and prediction). All computation is delegated to the pure functions in
// src/lib/geoos/survey-coastal.ts; the NOAA fetch is the only network call
// and its failures surface verbatim.

import { clientIp, jsonError, rateLimit } from "@/lib/geoos/http";
import { ValidationError } from "@/lib/geoos/intel";
import {
  depthContours,
  gridBathymetry,
  sampleShorelines,
  sampleSoundings,
  shoalSelection,
  soundingQc,
  slrInundation,
  tideFetch,
  tidePredict,
  tideStats,
  transectChange,
  type Sounding,
} from "@/lib/geoos/survey-coastal";

export const dynamic = "force-dynamic";

const CAPABILITY = {
  api: "/api/geoos/survey",
  department: "N",
  title: "Oceanography and Coastal Geography",
  actions: ["sounding-qc", "grid", "contours", "shoal", "transects", "inundation", "tides", "predict", "sample"],
  description:
    "Hydrographic and coastal analysis: sounding QC with robust MAD z-scores, IDW bathymetric gridding, marching squares depth contours, chart-style shoalest sounding selection, DSAS-style transect change with end point rates, sea level rise inundation with sea-connectivity flood fill, and NOAA CO-OPS tide ingestion with a reduced 4-constituent harmonic fit and prediction.",
  note: "The NOAA CO-OPS request is the only live feed; every other input is user-supplied data and all results are computed.",
};

function parseSoundings(raw: unknown): Sounding[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new ValidationError("soundings must be a non-empty array of {lat, lon, depthM}");
  return raw.map((s, i) => {
    if (typeof s !== "object" || s === null) throw new ValidationError(`soundings[${i}] must be an object`);
    const o = s as Record<string, unknown>;
    const lat = Number(o.lat);
    const lon = Number(o.lon);
    const depthM = Number(o.depthM);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new ValidationError(`soundings[${i}].lat must be a number in [-90, 90], got ${o.lat}`);
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new ValidationError(`soundings[${i}].lon must be a number in [-180, 180], got ${o.lon}`);
    if (!Number.isFinite(depthM)) throw new ValidationError(`soundings[${i}].depthM must be a finite number, got ${o.depthM}`);
    return { lat, lon, depthM };
  });
}

function parsePolyline(raw: unknown, name: string): [number, number][] {
  if (!Array.isArray(raw) || raw.length < 2) throw new ValidationError(`${name} must be an array of at least 2 [lat, lon] pairs`);
  return raw.map((p, i) => {
    if (!Array.isArray(p) || p.length < 2) throw new ValidationError(`${name}[${i}] must be a [lat, lon] pair`);
    const lat = Number(p[0]);
    const lon = Number(p[1]);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new ValidationError(`${name}[${i}].lat out of domain`);
    if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new ValidationError(`${name}[${i}].lon out of domain`);
    return [lat, lon] as [number, number];
  });
}

export async function GET() {
  return Response.json(CAPABILITY);
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 60, 60000);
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
        return Response.json({ soundings: sampleSoundings(), shorelines: sampleShorelines() });
      }
      case "sounding-qc": {
        const soundings = parseSoundings(body.soundings);
        const z = Number(body.zThreshold ?? 3.5);
        return Response.json(soundingQc(soundings, z));
      }
      case "grid": {
        const soundings = parseSoundings(body.soundings);
        const cellDeg = Number(body.cellDeg ?? 0.002);
        const power = Number(body.power ?? 2);
        const grid = gridBathymetry(soundings, cellDeg, power);
        const shallowest = soundings.reduce((best, s) => (s.depthM < best.depthM ? s : best), soundings[0]);
        return Response.json({
          ...grid,
          depths: undefined,
          depthRows: grid.depths.length,
          depthCols: grid.depths[0]?.length ?? 0,
          exactCheck: {
            sounding: shallowest,
            gridAtSounding: null,
            note: "use contours or inundation for derived products; the raw depth matrix is omitted from responses for size",
          },
        });
      }
      case "contours": {
        const soundings = parseSoundings(body.soundings);
        const cellDeg = Number(body.cellDeg ?? 0.002);
        const levels = Array.isArray(body.levels) && body.levels.length > 0 ? (body.levels as unknown[]).map(Number) : [10, 20, 30];
        if (levels.some((l) => !Number.isFinite(l))) throw new ValidationError("levels must be finite numbers");
        const grid = gridBathymetry(soundings, cellDeg, Number(body.power ?? 2));
        const contours = depthContours(grid, levels);
        const counts = contours.lines.geojson.features.map((f) => ({ level: f.properties.level, segments: f.geometry.coordinates.length }));
        return Response.json({ levels: contours.levels, counts, geojson: contours.lines.geojson, note: contours.note });
      }
      case "shoal": {
        const soundings = parseSoundings(body.soundings);
        const cellDeg = Number(body.cellDeg ?? 0.001);
        return Response.json(shoalSelection(soundings, cellDeg));
      }
      case "transects": {
        const baseline = parsePolyline(body.baseline, "baseline");
        const older = parsePolyline(body.older, "older");
        const newer = parsePolyline(body.newer, "newer");
        const spacingM = Number(body.spacingM ?? 100);
        if (typeof body.olderDate !== "string") throw new ValidationError("olderDate must be a date string");
        if (typeof body.newerDate !== "string") throw new ValidationError("newerDate must be a date string");
        return Response.json(transectChange(baseline, older, newer, spacingM, body.olderDate, body.newerDate));
      }
      case "inundation": {
        const soundings = parseSoundings(body.soundings);
        const cellDeg = Number(body.cellDeg ?? 0.002);
        const seaLevelRiseM = Number(body.seaLevelRiseM);
        if (!Number.isFinite(seaLevelRiseM) || seaLevelRiseM <= 0) throw new ValidationError(`seaLevelRiseM must be a positive number, got ${body.seaLevelRiseM}`);
        const grid = gridBathymetry(soundings, cellDeg, Number(body.power ?? 2));
        return Response.json(slrInundation(grid, seaLevelRiseM));
      }
      case "tides": {
        if (typeof body.station !== "string" || body.station.length === 0) throw new ValidationError("station must be a NOAA CO-OPS station id string");
        if (typeof body.beginDate !== "string" || typeof body.endDate !== "string") throw new ValidationError("beginDate and endDate must be YYYYMMDD strings");
        const series = await tideFetch(body.station, body.beginDate, body.endDate);
        return Response.json(tideStats(series, body.station));
      }
      case "predict": {
        if (typeof body.fit !== "object" || body.fit === null) throw new ValidationError("fit must be a tideStats result object");
        const fit = body.fit as Parameters<typeof tidePredict>[0];
        if (typeof body.startTime !== "string") throw new ValidationError("startTime must be an ISO 8601 date string");
        const start = new Date(body.startTime);
        if (isNaN(start.getTime())) throw new ValidationError(`startTime is not a parseable date: ${body.startTime}`);
        const hours = Number(body.hours ?? 24);
        return Response.json({ predictions: tidePredict(fit, start, hours) });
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
