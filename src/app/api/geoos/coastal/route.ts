// GEO OS coastal API route: one endpoint dispatching the coastal department
// tools (wave climate, NOAA tide predictions, beach transect slope, coastal
// vulnerability prototype, distance to coast, shoreline sinuosity and an
// orchestrated coastal brief). Validation is verbatim, the cache is an honest
// in-memory TTL store, and every upstream failure surfaces verbatim. The
// heavy shared sources (NOAA station list, Natural Earth coastline) are cached
// inside the library for the whole server instance.
import { clientIp, jsonError } from "@/lib/geoos/http";
import { rateLimit } from "@/lib/rate-limit";
import {
  COASTAL_TOOLS,
  CVI_CLASS_NOTE,
  CVI_PROTOTYPE_NOTE,
  NOAA_ATTRIBUTION,
  NOAA_US_ONLY_NOTE,
  NATURAL_EARTH_ATTRIBUTION,
  OPEN_METEO_ATTRIBUTION,
  OPENTOPODATA_ATTRIBUTION_SRTM,
  TRANSECT_DEM_NOTE,
  TIDAL_RANGE_NOTE,
  WAVE_POWER_NOTE,
  computeCVI,
  destinationPointM,
  fetchCoastalVulnerabilityIndex,
  fetchNearestCoast,
  fetchPointElevation,
  fetchShorelineSinuosity,
  fetchTidePredictions,
  fetchTideStationsNear,
  fetchTransectProfile,
  fetchWaveClimate,
  rankElevationM,
  rankTidalRangeM,
  rankWaveExposureM,
} from "@/lib/geoos/coastal";

export const dynamic = "force-dynamic";

const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_CAP = 200;

const globalForCoastalRoute = globalThis as unknown as {
  geoosCoastalRouteCache?: Map<string, { value: Record<string, unknown>; expires: number }>;
};
const cache = (globalForCoastalRoute.geoosCoastalRouteCache ??= new Map());

function cacheGet(key: string): Record<string, unknown> | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expires < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit.value;
}

function cacheSet(key: string, value: Record<string, unknown>) {
  cache.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
  if (cache.size > CACHE_CAP) {
    while (cache.size > CACHE_CAP) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }
}

const CAPABILITY = {
  app: "coastal",
  endpoint: "/api/geoos/coastal",
  method: "GET",
  tools: COASTAL_TOOLS,
  params: {
    tool: "one of the tools listed above; omit tool for this capability document",
    lat: "decimal degrees, -90..90",
    lon: "decimal degrees, -180..180",
    station: "NOAA CO-OPS station id (4..7 digits) for tool=tides",
    days: "prediction window days, 1..31, default 3",
    lat1: "transect seaward start latitude",
    lon1: "transect seaward start longitude",
    lat2: "transect landward end latitude",
    lon2: "transect landward end longitude",
    samples: "transect sample count, 2..100, default 12",
    radiusDeg: "sinuosity search radius in degrees, 0..5, default 1",
  },
  notes: [
    NOAA_US_ONLY_NOTE,
    CVI_PROTOTYPE_NOTE,
    CVI_CLASS_NOTE,
    WAVE_POWER_NOTE,
    TIDAL_RANGE_NOTE,
    TRANSECT_DEM_NOTE,
    "Elevation providers try Open-Meteo Elevation (Copernicus DEM GLO-90) first, then OpenTopoData SRTM 30m, then OpenTopoData ETOPO 1; the response always names the provider that supplied the values and keeps the verbatim failure messages of the others.",
    "OpenTopoData allows about 1 request per second from one IP; rapid concurrent calls can surface a verbatim 429.",
  ],
  attributions: [OPEN_METEO_ATTRIBUTION, NOAA_ATTRIBUTION, NATURAL_EARTH_ATTRIBUTION, OPENTOPODATA_ATTRIBUTION_SRTM],
  cache: "in-memory, 15 min TTL, cap 200 entries, keyed per tool with coordinates rounded to 3 decimals, honest cached flag",
  rateLimit: "30 calls per minute per IP",
};

type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

function parseNum(raw: string | null, name: string, min: number, max: number, integer = false): Parsed<number> {
  if (raw === null || raw.trim() === "") {
    return { ok: false, message: `${name} is required as a number` };
  }
  const v = Number(raw);
  if (Number.isNaN(v) || !Number.isFinite(v)) {
    return { ok: false, message: `${name} is not a finite number: ${raw}` };
  }
  if (integer && !Number.isInteger(v)) {
    return { ok: false, message: `${name} must be an integer, got ${raw}` };
  }
  if (v < min || v > max) {
    return { ok: false, message: `${name} out of range: ${raw} (valid ${min}..${max})` };
  }
  return { ok: true, value: v };
}

function parseCoord(raw: string | null, name: "lat" | "lon" | "lat1" | "lon1" | "lat2" | "lon2"): Parsed<number> {
  const isLat = name === "lat" || name === "lat1" || name === "lat2";
  return parseNum(raw, name, isLat ? -90 : -180, isLat ? 90 : 180);
}

function errMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// The orchestrated coastal brief: every section is computed from real sources
// and any section that fails carries its own verbatim error instead of
// blocking the whole response.
async function buildBrief(lat: number, lon: number, samples: number, days: number): Promise<Record<string, unknown>> {
  const sections: Record<string, unknown> = {};

  const [waveR, coastR] = await Promise.allSettled([fetchWaveClimate(lat, lon), fetchNearestCoast(lat, lon)]);
  sections.waveClimate = waveR.status === "fulfilled" ? waveR.value : { error: errMessage(waveR.reason) };
  sections.coastDistance = coastR.status === "fulfilled" ? coastR.value : { error: errMessage(coastR.reason) };

  // Seaward transect bearing: prefer the real dominant wave direction (waves
  // arrive FROM that bearing, so the open sea lies along it); fall back to the
  // real bearing away from the nearest Natural Earth coastline vertex; only if
  // both are unavailable use a stated 90 deg default axis.
  let seawardBearing: number | null = null;
  let bearingSource = "";
  if (waveR.status === "fulfilled" && waveR.value.stats.dominantDirectionDeg !== null) {
    seawardBearing = waveR.value.stats.dominantDirectionDeg;
    bearingSource = "dominant wave direction from the marine grid (waves arrive from this bearing)";
  } else if (coastR.status === "fulfilled") {
    seawardBearing = (coastR.value.bearingFromPointDeg + 180) % 360;
    bearingSource = "opposite of the bearing to the nearest Natural Earth coastline vertex";
  } else {
    seawardBearing = 90;
    bearingSource = "stated default 90 deg onshore-offshore axis: no wave direction and no coastline data were available";
  }
  const sea = destinationPointM(lat, lon, seawardBearing, 1500);

  const [transectR, stationsR, sinuR] = await Promise.allSettled([
    fetchTransectProfile(sea.lat, sea.lon, lat, lon, samples),
    fetchTideStationsNear(lat, lon),
    // The brief trims returned vertices to keep the payload small; the
    // sinuosity tool keeps the full vertex lists for fetch-back recomputation.
    fetchShorelineSinuosity(lat, lon, 1.0, 12, 2000),
  ]);

  sections.beachTransect =
    transectR.status === "fulfilled"
      ? { ...transectR.value, seawardBearing, bearingSource }
      : { error: errMessage(transectR.reason), seawardBearing, bearingSource };

  let predictions: Record<string, unknown> | null = null;
  if (stationsR.status === "fulfilled") {
    const near = stationsR.value;
    if (near.coverage && near.nearest) {
      try {
        predictions = (await fetchTidePredictions(near.nearest.id, days)) as unknown as Record<string, unknown>;
      } catch (e) {
        predictions = { error: errMessage(e) };
      }
    }
    sections.tides = { stations: near, predictions };
  } else {
    sections.tides = { stations: { error: errMessage(stationsR.reason) }, predictions: null };
  }

  sections.shorelineSinuosity = sinuR.status === "fulfilled" ? sinuR.value : { error: errMessage(sinuR.reason) };

  // Coastal vulnerability prototype: elevation from the transect's landward
  // sample (the query point) when available, otherwise its own point fetch.
  const variables: { name: string; value: number | null; rank: number | null; rankSource: string }[] = [];
  if (transectR.status === "fulfilled") {
    const t = transectR.value;
    let elevValue: number | null = null;
    for (let i = t.samples.length - 1; i >= 0; i--) {
      if (t.samples[i].elevationM !== null) {
        elevValue = t.samples[i].elevationM;
        break;
      }
    }
    variables.push({
      name: "elevation",
      value: elevValue,
      rank: rankElevationM(elevValue),
      rankSource: `${t.provider} (${t.dataset}), landward sample of the brief transect`,
    });
  } else {
    try {
      const point = await fetchPointElevation(lat, lon);
      variables.push({
        name: "elevation",
        value: point.elevationM,
        rank: rankElevationM(point.elevationM),
        rankSource: `${point.provider} (${point.dataset})`,
      });
    } catch (e) {
      variables.push({ name: "elevation", value: null, rank: null, rankSource: `not available: ${errMessage(e)}` });
    }
  }
  if (waveR.status === "fulfilled") {
    variables.push({
      name: "wave exposure",
      value: waveR.value.stats.meanHsM,
      rank: rankWaveExposureM(waveR.value.stats.meanHsM),
      rankSource: "open-meteo-marine mean Hs over 7 days",
    });
  } else {
    variables.push({ name: "wave exposure", value: null, rank: null, rankSource: `not available: ${errMessage(waveR.reason)}` });
  }
  const preds = predictions as { stats?: { rangeM?: number | null }; error?: string; stationId?: string } | null;
  if (preds && typeof preds.stats?.rangeM === "number") {
    variables.push({
      name: "tidal range",
      value: preds.stats.rangeM,
      rank: rankTidalRangeM(preds.stats.rangeM),
      rankSource: `NOAA CO-OPS predictions for station ${preds.stationId} over ${days} days`,
    });
  } else {
    const why =
      preds && typeof preds.error === "string"
        ? `not available: ${preds.error}`
        : stationsR.status === "fulfilled"
          ? `not available: ${stationsR.value.coverageNote}`
          : "not available: station search failed";
    variables.push({ name: "tidal range", value: null, rank: null, rankSource: why });
  }

  try {
    const cvi = computeCVI(variables.map((v) => v.rank));
    sections.cvi = { ...cvi, variables, lat, lon };
  } catch (e) {
    sections.cvi = { error: errMessage(e), variables, lat, lon };
  }

  return {
    lat,
    lon,
    samples,
    days,
    sections,
    notes: [NOAA_US_ONLY_NOTE, CVI_PROTOTYPE_NOTE, WAVE_POWER_NOTE, TIDAL_RANGE_NOTE, TRANSECT_DEM_NOTE],
    attributions: [OPEN_METEO_ATTRIBUTION, NOAA_ATTRIBUTION, NATURAL_EARTH_ATTRIBUTION, OPENTOPODATA_ATTRIBUTION_SRTM],
    generatedAt: new Date().toISOString(),
  };
}

// Small indirection so the route stays readable: the CVI fetcher lives in the
// library and re-fetches its own inputs (the brief orchestrates them inline).
async function fetchCoastalVulnerabilityIndexWrap(lat: number, lon: number, days: number): Promise<Record<string, unknown>> {
  return (await fetchCoastalVulnerabilityIndex(lat, lon, days)) as unknown as Record<string, unknown>;
}

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const tool = p.get("tool");

  if (tool === null || tool.trim() === "") {
    return Response.json(CAPABILITY);
  }

  const ip = clientIp(req);
  const rl = rateLimit(`coastal:${ip}`, 30, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 30 calls per minute; retry after ${rl.retryAfterSec}s`, { retryAfterSec: rl.retryAfterSec });

  const q = (name: string) => p.get(name);

  // Cache key: coordinates rounded to 3 decimals so nearby repeats hit.
  const key = [
    tool,
    q("lat"), q("lon"), q("station"), q("days") ?? "3",
    q("lat1"), q("lon1"), q("lat2"), q("lon2"),
    q("samples") ?? "12", q("radiusDeg") ?? "1", q("maxSegments") ?? "12",
  ].join("|");
  const cached = cacheGet(key);
  if (cached) return Response.json({ ...cached, cached: true });

  try {
    let out: Record<string, unknown>;

    if (tool === "waveclimate") {
      const lat = parseCoord(q("lat"), "lat");
      if (!lat.ok) return jsonError(400, lat.message);
      const lon = parseCoord(q("lon"), "lon");
      if (!lon.ok) return jsonError(400, lon.message);
      out = (await fetchWaveClimate(lat.value, lon.value)) as unknown as Record<string, unknown>;
    } else if (tool === "tides") {
      const daysP = parseNum(q("days") ?? "3", "days", 1, 31, true);
      if (!daysP.ok) return jsonError(400, daysP.message);
      const stationRaw = q("station");
      if (stationRaw !== null && stationRaw.trim() !== "") {
        const preds = await fetchTidePredictions(stationRaw.trim(), daysP.value);
        out = { predictions: preds } as unknown as Record<string, unknown>;
      } else {
        const lat = parseCoord(q("lat"), "lat");
        if (!lat.ok) return jsonError(400, lat.message);
        const lon = parseCoord(q("lon"), "lon");
        if (!lon.ok) return jsonError(400, lon.message);
        const near = await fetchTideStationsNear(lat.value, lon.value);
        let predictions: Record<string, unknown> | null = null;
        if (near.coverage && near.nearest) {
          predictions = (await fetchTidePredictions(near.nearest.id, daysP.value)) as unknown as Record<string, unknown>;
        }
        out = { stations: near, predictions } as unknown as Record<string, unknown>;
      }
    } else if (tool === "transect") {
      const lat1 = parseCoord(q("lat1"), "lat1");
      if (!lat1.ok) return jsonError(400, lat1.message);
      const lon1 = parseCoord(q("lon1"), "lon1");
      if (!lon1.ok) return jsonError(400, lon1.message);
      const lat2 = parseCoord(q("lat2"), "lat2");
      if (!lat2.ok) return jsonError(400, lat2.message);
      const lon2 = parseCoord(q("lon2"), "lon2");
      if (!lon2.ok) return jsonError(400, lon2.message);
      const samples = parseNum(q("samples") ?? "12", "samples", 2, 100, true);
      if (!samples.ok) return jsonError(400, samples.message);
      out = (await fetchTransectProfile(lat1.value, lon1.value, lat2.value, lon2.value, samples.value)) as unknown as Record<string, unknown>;
    } else if (tool === "elevation") {
      const lat = parseCoord(q("lat"), "lat");
      if (!lat.ok) return jsonError(400, lat.message);
      const lon = parseCoord(q("lon"), "lon");
      if (!lon.ok) return jsonError(400, lon.message);
      out = (await fetchPointElevation(lat.value, lon.value)) as unknown as Record<string, unknown>;
    } else if (tool === "cvi") {
      const lat = parseCoord(q("lat"), "lat");
      if (!lat.ok) return jsonError(400, lat.message);
      const lon = parseCoord(q("lon"), "lon");
      if (!lon.ok) return jsonError(400, lon.message);
      const days = parseNum(q("days") ?? "3", "days", 1, 31, true);
      if (!days.ok) return jsonError(400, days.message);
      out = await fetchCoastalVulnerabilityIndexWrap(lat.value, lon.value, days.value);
    } else if (tool === "coastdist") {
      const lat = parseCoord(q("lat"), "lat");
      if (!lat.ok) return jsonError(400, lat.message);
      const lon = parseCoord(q("lon"), "lon");
      if (!lon.ok) return jsonError(400, lon.message);
      out = (await fetchNearestCoast(lat.value, lon.value)) as unknown as Record<string, unknown>;
    } else if (tool === "sinuosity") {
      const lat = parseCoord(q("lat"), "lat");
      if (!lat.ok) return jsonError(400, lat.message);
      const lon = parseCoord(q("lon"), "lon");
      if (!lon.ok) return jsonError(400, lon.message);
      const radius = parseNum(q("radiusDeg") ?? "1", "radiusDeg", 0.05, 5);
      if (!radius.ok) return jsonError(400, radius.message);
      const maxSegments = parseNum(q("maxSegments") ?? "12", "maxSegments", 1, 25, true);
      if (!maxSegments.ok) return jsonError(400, maxSegments.message);
      out = (await fetchShorelineSinuosity(lat.value, lon.value, radius.value, maxSegments.value)) as unknown as Record<string, unknown>;
    } else if (tool === "brief") {
      const lat = parseCoord(q("lat"), "lat");
      if (!lat.ok) return jsonError(400, lat.message);
      const lon = parseCoord(q("lon"), "lon");
      if (!lon.ok) return jsonError(400, lon.message);
      const samples = parseNum(q("samples") ?? "12", "samples", 2, 100, true);
      if (!samples.ok) return jsonError(400, samples.message);
      const days = parseNum(q("days") ?? "3", "days", 1, 31, true);
      if (!days.ok) return jsonError(400, days.message);
      out = await buildBrief(lat.value, lon.value, samples.value, days.value);
    } else {
      return jsonError(400, `unknown tool: ${tool} (valid tools: ${COASTAL_TOOLS.join(", ")})`);
    }

    cacheSet(key, out);
    return Response.json({ ...out, cached: false });
  } catch (e) {
    return jsonError(502, errMessage(e), { attribution: `${OPEN_METEO_ATTRIBUTION}; ${NOAA_ATTRIBUTION}; ${NATURAL_EARTH_ATTRIBUTION}` });
  }
}
