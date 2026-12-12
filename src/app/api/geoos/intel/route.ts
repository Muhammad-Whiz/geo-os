// GEO OS Intel API: department W geoint and public safety methods (hotspot
// kernel density estimation, DBSCAN incident clustering, watchlist proximity
// monitoring, patrol route coverage, shift response matrix). All computation
// is delegated to the pure functions in src/lib/geoos/intel.ts; this route
// adds typed validation with verbatim errors, rate limiting and the capability
// description. No live feeds of any kind: every position, timestamp and speed
// is user-supplied request data.

import { clientIp, jsonError, rateLimit } from "@/lib/geoos/http";
import {
  ValidationError,
  dbscanCompute,
  kdeCompute,
  patrolCompute,
  responseCompute,
  sampleIncidents,
  samplePatrol,
  sampleResponse,
  sampleWatchlist,
  watchlistCompute,
  type DbscanInput,
  type KdeGridSpec,
  type KdeInput,
  type LatLon,
  type PatrolInput,
  type ResponseInput,
  type WatchlistInput,
} from "@/lib/geoos/intel";

export const dynamic = "force-dynamic";

const ACTIONS = new Set(["kde", "dbscan", "watchlist", "patrol", "response", "sample"]);
const ACTION_LIST = "kde, dbscan, watchlist, patrol, response, sample";

type Body = { action?: unknown; params?: Record<string, unknown> | undefined };

function asObject(v: unknown, label: string): Record<string, unknown> {
  if (v === null || typeof v !== "object" || Array.isArray(v)) {
    throw new ValidationError(`${label} must be an object; got ${Array.isArray(v) ? "array" : typeof v}`);
  }
  return v as Record<string, unknown>;
}

function num(v: unknown, label: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new ValidationError(`${label} must be a finite number; got ${JSON.stringify(v) ?? String(v)}`);
  }
  return v;
}

function optNum(params: Record<string, unknown>, key: string): number | undefined {
  const v = params[key];
  if (v === undefined) return undefined;
  return num(v, `params.${key}`);
}

function latLon(v: unknown, label: string): LatLon {
  const o = asObject(v, label);
  return { lat: num(o.lat, `${label}.lat`), lon: num(o.lon, `${label}.lon`) };
}

function optLatLon(params: Record<string, unknown>, key: string): LatLon | null {
  const v = params[key];
  if (v === undefined) return null;
  return latLon(v, `params.${key}`);
}

function str(v: unknown, label: string): string {
  if (typeof v !== "string") throw new ValidationError(`${label} must be a string; got ${typeof v}`);
  return v;
}

function optBool(params: Record<string, unknown>, key: string, fallback: boolean): boolean {
  const v = params[key];
  if (v === undefined) return fallback;
  if (typeof v !== "boolean") throw new ValidationError(`params.${key} must be a boolean; got ${typeof v}`);
  return v;
}

type PointIn = { id?: string; label?: string; lat: number; lon: number };

function pointsArray(v: unknown, label: string): PointIn[] {
  if (!Array.isArray(v)) throw new ValidationError(`${label} must be an array of {lat, lon} point objects`);
  const out: PointIn[] = [];
  for (let i = 0; i < v.length; i++) {
    const o = asObject(v[i], `${label}[${i}]`);
    if (typeof o.lat !== "number" || !Number.isFinite(o.lat)) {
      throw new ValidationError(`${label}[${i}].lat is not a finite number; got ${JSON.stringify(o.lat) ?? String(o.lat)}`);
    }
    if (typeof o.lon !== "number" || !Number.isFinite(o.lon)) {
      throw new ValidationError(`${label}[${i}].lon is not a finite number; got ${JSON.stringify(o.lon) ?? String(o.lon)}`);
    }
    const row: PointIn = { lat: o.lat, lon: o.lon };
    if (typeof o.id === "string") row.id = o.id;
    if (typeof o.label === "string") row.label = o.label;
    out.push(row);
  }
  return out;
}

function parseGrid(v: unknown): KdeGridSpec {
  const o = asObject(v, "params.grid");
  return {
    cols: o.cols,
    rows: o.rows,
    cellSizeM: o.cellSizeM,
    xMinM: o.xMinM,
    xMaxM: o.xMaxM,
    yMinM: o.yMinM,
    yMaxM: o.yMaxM,
  };
}

function looCandidates(v: unknown): number[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) throw new ValidationError("params.looCandidates must be an array of bandwidth numbers in meters");
  const out: number[] = [];
  for (let i = 0; i < v.length; i++) {
    if (typeof v[i] !== "number" || !Number.isFinite(v[i])) {
      throw new ValidationError(`params.looCandidates[${i}] is not a finite number; got ${JSON.stringify(v[i]) ?? String(v[i])}`);
    }
    out.push(v[i]);
  }
  return out;
}

// incidents may come as an explicit array or as a GeoJSON FeatureCollection of
// Point features (ids from properties.id, falling back to incident-<index>)
function parseIncidents(params: Record<string, unknown>): { id: string; lat: number; lon: number }[] {
  if (params.incidentsGeojson !== undefined) {
    if (params.incidents !== undefined) {
      throw new ValidationError("pass either params.incidents or params.incidentsGeojson, not both");
    }
    const fc = asObject(params.incidentsGeojson, "params.incidentsGeojson");
    if (fc.type !== "FeatureCollection" || !Array.isArray(fc.features)) {
      throw new ValidationError("params.incidentsGeojson must be a GeoJSON FeatureCollection");
    }
    const out: { id: string; lat: number; lon: number }[] = [];
    for (let i = 0; i < fc.features.length; i++) {
      const f = asObject(fc.features[i], `params.incidentsGeojson.features[${i}]`);
      const geom = asObject(f.geometry, `params.incidentsGeojson.features[${i}].geometry`);
      if (geom.type !== "Point") {
        throw new ValidationError(`params.incidentsGeojson.features[${i}].geometry.type must be "Point"; got ${JSON.stringify(geom.type)}`);
      }
      const coords = geom.coordinates;
      if (!Array.isArray(coords) || coords.length < 2 || typeof coords[0] !== "number" || typeof coords[1] !== "number") {
        throw new ValidationError(`params.incidentsGeojson.features[${i}].geometry.coordinates must be a [lon, lat] pair of numbers`);
      }
      const props = f.properties && typeof f.properties === "object" && !Array.isArray(f.properties) ? (f.properties as Record<string, unknown>) : {};
      const id = typeof props.id === "string" ? props.id : `incident-${i}`;
      out.push({ id, lat: coords[1], lon: coords[0] });
    }
    return out;
  }
  const pts = pointsArray(params.incidents, "params.incidents");
  return pts.map((p, i) => ({ id: p.id ?? `incident-${i}`, lat: p.lat, lon: p.lon }));
}

function parseStations(v: unknown): { id: string; label?: string; lat: number; lon: number; speedKph: number }[] {
  if (!Array.isArray(v)) throw new ValidationError("params.stations must be an array of {id, lat, lon, speedKph} objects");
  const out: { id: string; label?: string; lat: number; lon: number; speedKph: number }[] = [];
  for (let i = 0; i < v.length; i++) {
    const o = asObject(v[i], `params.stations[${i}]`);
    if (typeof o.id !== "string" || !o.id.trim()) {
      throw new ValidationError(`params.stations[${i}].id must be a non-empty string; got ${JSON.stringify(o.id)}`);
    }
    if (typeof o.speedKph !== "number" || !Number.isFinite(o.speedKph)) {
      throw new ValidationError(`params.stations[${i}].speedKph is not a finite number; got ${JSON.stringify(o.speedKph) ?? String(o.speedKph)}`);
    }
    const row: { id: string; label?: string; lat: number; lon: number; speedKph: number } = {
      id: o.id,
      lat: num(o.lat, `params.stations[${i}].lat`),
      lon: num(o.lon, `params.stations[${i}].lon`),
      speedKph: o.speedKph,
    };
    if (typeof o.label === "string") row.label = o.label;
    out.push(row);
  }
  return out;
}

export async function GET() {
  return Response.json({
    app: "intel",
    department: "W: Geospatial Intelligence and Public Safety",
    actions: [
      { id: "kde", params: { points: "[{lat, lon}]", bandwidth: '"silverman" | "scott" | "fixed"', bandwidthHM: "required meters when bandwidth is fixed", grid: "{cols, rows, cellSizeM} or {cols, rows, xMinM, xMaxM, yMinM, yMaxM}", origin: "optional {lat, lon} (default data centroid)", topN: "optional int (default 10)", looCandidates: "optional [h meters]; bandwidth comparison" }, description: "Gaussian KDE on the equirectangular local plane (valid under 50 km): Silverman rule h = 0.9*min(sd, IQR/1.34)*n^(-1/5), Scott rule h = n^(-1/6)*sd, grid cell densities, top-N hotspot cells, leave-one-out likelihood comparison (Silverman 1986 sec 3.4.2)" },
      { id: "dbscan", params: { points: "[{lat, lon}]", epsM: "required meters", minPts: "required integer (eps-neighborhood includes the point itself)", metric: '"projected" | "haversine" (default projected)', origin: "optional {lat, lon}" }, description: "DBSCAN incident clustering (Ester et al 1996): core/border/noise labels, per-cluster count, centroid, convex hull area, density, ranking by density" },
      { id: "watchlist", params: { subjects: "[{id, lat, lon, lastSeenIso}]", sites: "[{id, lat, lon, alertRadiusM}]", halfLifeMinutes: "optional (default 60)", nowIso: "optional ISO timestamp (default server time)", includeClear: "optional boolean (default false)" }, description: "watchlist proximity monitor over static user-supplied data: haversine verdicts inside/near(2x radius)/clear, exponential recency 0.5^(age/halfLife), combined priority list with the formula shown per row; no tracking feed" },
      { id: "patrol", params: { route: "[[lon, lat], ...] (GeoJSON order)", corridorHalfWidthM: "optional meters (default 150)", waypointSpacingM: "optional meters (default 250)", pois: "[{id, lat, lon}]" }, description: "patrol route coverage: haversine route length, segment-rectangle corridor area with semicircular endcaps (honest overestimate at bends), POI in/out coverage, gaps sorted by distance, greedy insertion order maximizing coverage per added km" },
      { id: "response", params: { incidents: "[{id, lat, lon}]", incidentsGeojson: "optional FeatureCollection of Points (alternative to incidents)", stations: "[{id, lat, lon, speedKph}]", detourRatio: "optional 1..5 (default 1.3)", maxResponseMin: "optional (default 10)" }, description: "shift response matrix: per-station nearest-assignment, travel time = haversine * detourRatio / speed, p50/p90 percentiles (R type 7), coverage verdicts, over/under-loaded stations vs fair share n/k; nearest-assignment math, not a dispatch simulation" },
      { id: "sample", params: { kind: '"incidents" | "watchlist" | "patrol" | "response"', seed: "optional int (default 20250601)" }, description: "deterministic synthetic samples with realistic Karachi-local coordinates, labeled SAMPLE everywhere" },
    ],
    notes: [
      "all data is user-supplied request input; there are no live incident, tracking or traffic feeds in this app",
      "the equirectangular local projection used by kde, dbscan (projected metric) and patrol is documented for extents under 50 km and rejected verbatim beyond that",
      "citations: Silverman 1986 (KDE rule of thumb and likelihood cross-validation), Scott 1992 (multivariate bandwidth), Ester et al 1996 (DBSCAN)",
      "validation failures return HTTP 400 with the verbatim reason; nothing is silently coerced",
    ],
  });
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 120, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 120 intel requests per minute; retry after ${rl.retryAfterSec}s`);
  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch (e) {
    return jsonError(400, `request body is not valid JSON: ${(e as Error).message}`);
  }
  const action = typeof body.action === "string" ? body.action : "";
  if (!ACTIONS.has(action)) {
    return jsonError(400, `action must be one of ${ACTION_LIST}; got "${action}"`);
  }
  const params = asObject(body.params ?? {}, "params");

  try {
    if (action === "kde") {
      const pts = pointsArray(params.points, "params.points");
      const bandwidth = params.bandwidth === undefined ? "silverman" : str(params.bandwidth, "params.bandwidth");
      if (bandwidth !== "silverman" && bandwidth !== "scott" && bandwidth !== "fixed") {
        throw new ValidationError(`params.bandwidth must be "silverman", "scott" or "fixed"; got ${JSON.stringify(bandwidth)}`);
      }
      const fixedHM = optNum(params, "bandwidthHM") ?? null;
      if (bandwidth === "fixed" && fixedHM === null) {
        throw new ValidationError('params.bandwidthHM is required when params.bandwidth is "fixed"');
      }
      if (params.grid === undefined) throw new ValidationError("params.grid is required for kde ({cols, rows, cellSizeM} or {cols, rows, xMinM, xMaxM, yMinM, yMaxM})");
      const topN = optNum(params, "topN");
      if (topN !== undefined && (!Number.isInteger(topN) || topN < 1 || topN > 10000)) {
        throw new ValidationError(`params.topN must be an integer between 1 and 10000; got ${JSON.stringify(topN)}`);
      }
      const input: KdeInput = {
        points: pts,
        bandwidthMode: bandwidth,
        fixedHM,
        gridSpec: parseGrid(params.grid),
        origin: optLatLon(params, "origin"),
        topN: topN ?? 10,
        looCandidatesHM: looCandidates(params.looCandidates),
      };
      return Response.json({ action, result: kdeCompute(input) });
    }

    if (action === "dbscan") {
      const pts = pointsArray(params.points, "params.points");
      const epsM = optNum(params, "epsM");
      const minPts = optNum(params, "minPts");
      if (epsM === undefined) throw new ValidationError("params.epsM is required for dbscan");
      if (minPts === undefined) throw new ValidationError("params.minPts is required for dbscan");
      if (!Number.isInteger(minPts)) throw new ValidationError(`params.minPts must be an integer; got ${JSON.stringify(minPts)}`);
      const metric = params.metric === undefined ? "projected" : str(params.metric, "params.metric");
      if (metric !== "projected" && metric !== "haversine") {
        throw new ValidationError(`params.metric must be "projected" or "haversine"; got ${JSON.stringify(metric)}`);
      }
      const input: DbscanInput = { points: pts, epsM, minPts, metric, origin: optLatLon(params, "origin") };
      return Response.json({ action, result: dbscanCompute(input) });
    }

    if (action === "watchlist") {
      const rawSubjects = params.subjects;
      if (!Array.isArray(rawSubjects)) throw new ValidationError("params.subjects must be an array of {id, lat, lon, lastSeenIso}");
      const subjects = rawSubjects.map((s, i) => {
        const o = asObject(s, `params.subjects[${i}]`);
        return {
          id: str(o.id, `params.subjects[${i}].id`),
          label: typeof o.label === "string" ? o.label : undefined,
          lat: num(o.lat, `params.subjects[${i}].lat`),
          lon: num(o.lon, `params.subjects[${i}].lon`),
          lastSeenIso: str(o.lastSeenIso, `params.subjects[${i}].lastSeenIso`),
        };
      });
      const rawSites = params.sites;
      if (!Array.isArray(rawSites)) throw new ValidationError("params.sites must be an array of {id, lat, lon, alertRadiusM}");
      const sites = rawSites.map((s, i) => {
        const o = asObject(s, `params.sites[${i}]`);
        return {
          id: str(o.id, `params.sites[${i}].id`),
          label: typeof o.label === "string" ? o.label : undefined,
          lat: num(o.lat, `params.sites[${i}].lat`),
          lon: num(o.lon, `params.sites[${i}].lon`),
          alertRadiusM: num(o.alertRadiusM, `params.sites[${i}].alertRadiusM`),
        };
      });
      const halfLifeMinutes = optNum(params, "halfLifeMinutes") ?? 60;
      const nowIso = params.nowIso === undefined ? new Date().toISOString() : str(params.nowIso, "params.nowIso");
      const input: WatchlistInput = { subjects, sites, halfLifeMinutes, nowIso, includeClear: optBool(params, "includeClear", false) };
      return Response.json({ action, result: watchlistCompute(input) });
    }

    if (action === "patrol") {
      const route = params.route;
      if (!Array.isArray(route)) throw new ValidationError("params.route must be an array of [lon, lat] positions (GeoJSON order)");
      const rawPois = params.pois ?? [];
      if (!Array.isArray(rawPois)) throw new ValidationError("params.pois must be an array of {id, lat, lon}");
      const pois = rawPois.map((p, i) => {
        const o = asObject(p, `params.pois[${i}]`);
        return {
          id: str(o.id, `params.pois[${i}].id`),
          label: typeof o.label === "string" ? o.label : undefined,
          lat: num(o.lat, `params.pois[${i}].lat`),
          lon: num(o.lon, `params.pois[${i}].lon`),
        };
      });
      const input: PatrolInput = {
        route: route as [number, number][],
        corridorHalfWidthM: optNum(params, "corridorHalfWidthM") ?? 150,
        waypointSpacingM: optNum(params, "waypointSpacingM") ?? 250,
        pois,
      };
      return Response.json({ action, result: patrolCompute(input) });
    }

    if (action === "response") {
      const incidents = parseIncidents(params);
      const stations = parseStations(params.stations);
      const input: ResponseInput = {
        incidents,
        stations,
        detourRatio: optNum(params, "detourRatio") ?? 1.3,
        maxResponseMin: optNum(params, "maxResponseMin") ?? 10,
      };
      return Response.json({ action, result: responseCompute(input) });
    }

    // sample
    const kind = params.kind === undefined ? "incidents" : str(params.kind, "params.kind");
    const seed = optNum(params, "seed") ?? 20250601;
    if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) {
      throw new ValidationError(`params.seed must be an integer between 0 and 4294967295; got ${JSON.stringify(seed)}`);
    }
    if (kind === "incidents") return Response.json({ action, synthetic: true, result: sampleIncidents(seed) });
    if (kind === "watchlist") return Response.json({ action, synthetic: true, result: sampleWatchlist() });
    if (kind === "patrol") return Response.json({ action, synthetic: true, result: samplePatrol() });
    if (kind === "response") return Response.json({ action, synthetic: true, result: sampleResponse() });
    return jsonError(400, `params.kind must be one of incidents, watchlist, patrol, response; got "${kind}"`);
  } catch (e) {
    if (e instanceof ValidationError) return jsonError(400, e.message);
    return jsonError(502, e instanceof Error ? e.message : String(e));
  }
}
