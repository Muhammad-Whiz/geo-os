// GEO OS geohaz API: geology and disaster-management tools in one endpoint.
// POST { tool, params } runs one tool and returns the full result:
//   strikeDip    plane attitude solved from surveyed XYZ points (least squares)
//   stereonet    equal-area / equal-angle pole projection, grid density
//                counting and Fisher direction statistics
//   traceBuffer  spherical fault / fracture trace buffer with asset exposure
//                counting and an exact-cover outline GeoJSON
//   landslide    slope-class susceptibility prototype index (honestly labeled)
//   earthquake   live USGS FDSN event query plus exposure summary by magnitude
//                class with per-asset nearest-event distances
//   evacuation   capacity-aware shelter assignment with honest overflow
// GET returns this capability document. Every failure is HTTP 400 with the
// verbatim message; upstream USGS failures are surfaced unchanged.
import { jsonError, clientIp, rateLimit } from "@/lib/geoos/http";
import {
  strikeDipFromPoints,
  projectOrientations,
  densityGrid,
  fisherStats,
  traceBufferExposure,
  landslideSusceptibility,
  fetchUsgsEarthquakes,
  earthquakeExposure,
  evacuationCatchment,
  type ProjectionMode,
  type Orientation,
  type XyzPoint,
  type LatLon,
} from "@/lib/geoos/geohaz";

export const dynamic = "force-dynamic";

const TOOLS = ["strikeDip", "stereonet", "traceBuffer", "landslide", "earthquake", "evacuation"] as const;
type Tool = (typeof TOOLS)[number];

export async function GET() {
  return Response.json({
    app: "geohaz",
    tools: [
      { id: "strikeDip", params: { points: "array of { x, y, z } surveyed points (x east, y north, z up, meters), at least 3, non-collinear in plan" }, description: "least squares plane fit: dip, dip direction, right-hand strike, quadrant attitude, unit normal, RMS residual" },
      { id: "stereonet", params: { orientations: "array of { dipDirDeg, dipDeg }", mode: "equal-area (default) or equal-angle", cellsPerDiameter: "integer in [2, 400], default 24" }, description: "lower-hemisphere pole projection, grid density counting and Fisher mean / K / alpha95" },
      { id: "traceBuffer", params: { trace: "array of { lat, lon } vertices (>= 2)", assets: "array of { lat, lon, id? }", bufferM: "positive number, cap 200000" }, description: "spherical point-to-polyline buffer with inside/outside asset counts and exact-cover outline GeoJSON" },
      { id: "landslide", params: { samples: "array of { slopeDeg, id?, lat?, lon? }" }, description: "slope-class susceptibility prototype index with class histogram and ranking; explicitly not a calibrated model" },
      { id: "earthquake", params: { lat: "number", lon: "number", radiusKm: "number in (0, 20001]", days: "lookback in days, (0, 3650]", minMagnitude: "number in [-10, 12]", limit: "optional integer in [1, 20000], default 2000", assets: "optional array of { lat, lon, id? }", assetThresholdMag: "optional, default 4.5", assetRadiusKm: "optional, default = radiusKm" }, description: "live USGS FDSN event query with magnitude classes, nearest/strongest event and per-asset exposure; upstream errors surfaced verbatim" },
      { id: "evacuation", params: { points: "array of { id, lat, lon, persons }", shelters: "array of { id, lat, lon, capacity, name? }" }, description: "deterministic capacity-aware greedy shelter partition with per-shelter utilization, per-point splitting, overflow and unassigned reporting" },
    ],
    distanceModel: "haversine on the mean Earth radius 6371008.8 m",
    dataSources: { earthquake: "USGS FDSN event service, keyless, live (https://earthquake.usgs.gov/fdsnws/event/1/)" },
    errors: "HTTP 400 with the verbatim failure message",
  });
}

type Params = Record<string, unknown>;

function needParams(body: { params?: unknown }): Params {
  if (!body.params || typeof body.params !== "object" || Array.isArray(body.params)) {
    throw new Error(`field "params" must be a JSON object of tool parameters; received ${body.params === undefined ? "nothing" : Array.isArray(body.params) ? "an array" : typeof body.params}`);
  }
  return body.params as Params;
}

function arr(params: Params, key: string): unknown[] {
  const v = params[key];
  if (!Array.isArray(v)) throw new Error(`params.${key} must be an array; received ${v === undefined ? "nothing" : JSON.stringify(v).slice(0, 80)}`);
  return v;
}

function num(params: Params, key: string): number {
  const v = params[key];
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) {
    throw new Error(`params.${key} must be a number; received ${JSON.stringify(v ?? null)}`);
  }
  return n;
}

function optNum(params: Params, key: string): number | undefined {
  return params[key] === undefined ? undefined : num(params, key);
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 120, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 120 calls per minute; retry after ${rl.retryAfterSec}s`, { retryAfterSec: rl.retryAfterSec });
  try {
    const body = (await req.json().catch(() => {
      throw new Error("request body is not valid JSON");
    })) as { tool?: unknown; params?: unknown };
    if (typeof body.tool !== "string" || !(TOOLS as readonly string[]).includes(body.tool)) {
      return jsonError(400, `field "tool" must be one of: ${TOOLS.join(", ")}; received ${JSON.stringify(body.tool ?? null)}`);
    }
    const tool = body.tool as Tool;
    const params = needParams(body);

    if (tool === "strikeDip") {
      const result = strikeDipFromPoints(arr(params, "points") as XyzPoint[]);
      return Response.json({ ok: true, tool, ...result });
    }
    if (tool === "stereonet") {
      const orientations = arr(params, "orientations") as Orientation[];
      const modeRaw = params.mode === undefined ? "equal-area" : params.mode;
      if (modeRaw !== "equal-area" && modeRaw !== "equal-angle") {
        throw new Error(`params.mode must be "equal-area" or "equal-angle"; received ${JSON.stringify(modeRaw)}`);
      }
      const mode = modeRaw as ProjectionMode;
      const cells = params.cellsPerDiameter === undefined ? 24 : num(params, "cellsPerDiameter");
      if (!Number.isInteger(cells)) throw new Error(`params.cellsPerDiameter must be an integer, received ${JSON.stringify(params.cellsPerDiameter ?? null)}`);
      const poles = projectOrientations(orientations, mode);
      const density = densityGrid(poles, cells);
      const fisher = fisherStats(poles.map((p) => ({ trendDeg: p.trendDeg, plungeDeg: p.plungeDeg })));
      return Response.json({ ok: true, tool, mode, poles, density, fisher });
    }
    if (tool === "traceBuffer") {
      const trace = arr(params, "trace") as LatLon[];
      const assets = params.assets === undefined ? [] : (arr(params, "assets") as (LatLon & { id?: string })[]);
      const bufferM = num(params, "bufferM");
      const result = traceBufferExposure(trace, assets, bufferM);
      return Response.json({ ok: true, tool, ...result });
    }
    if (tool === "landslide") {
      const result = landslideSusceptibility(arr(params, "samples") as Parameters<typeof landslideSusceptibility>[0]);
      return Response.json({ ok: true, tool, ...result });
    }
    if (tool === "earthquake") {
      const lat = num(params, "lat");
      const lon = num(params, "lon");
      const radiusKm = num(params, "radiusKm");
      const days = num(params, "days");
      const minMagnitude = num(params, "minMagnitude");
      const limit = optNum(params, "limit");
      if (limit !== undefined && !Number.isInteger(limit)) {
        throw new Error(`params.limit must be an integer, received ${JSON.stringify(params.limit)}`);
      }
      const fetched = await fetchUsgsEarthquakes({
        lat,
        lon,
        radiusKm,
        days,
        minMagnitude,
        limit,
      });
      const assets = params.assets === undefined ? [] : (arr(params, "assets") as (LatLon & { id?: string })[]);
      const exposure = earthquakeExposure(fetched.events, { lat, lon }, radiusKm, {
        assets,
        assetThresholdMag: optNum(params, "assetThresholdMag"),
        assetRadiusKm: optNum(params, "assetRadiusKm"),
      });
      return Response.json({ ok: true, tool, fetch: fetched, exposure });
    }
    // evacuation
    const points = arr(params, "points") as Parameters<typeof evacuationCatchment>[0];
    const shelters = arr(params, "shelters") as Parameters<typeof evacuationCatchment>[1];
    const result = evacuationCatchment(points, shelters);
    return Response.json({ ok: true, tool, ...result });
  } catch (e) {
    return jsonError(400, e instanceof Error ? e.message : String(e));
  }
}
