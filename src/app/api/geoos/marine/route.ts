// GEO OS marine API route: real Open-Meteo Marine conditions at any
// coordinate, keyless. Validation is verbatim, the cache is an honest
// in-memory TTL store with a cap, and upstream failures surface verbatim.
import { clientIp, jsonError } from "@/lib/geoos/http";
import { rateLimit } from "@/lib/rate-limit";
import { COASTAL_CENSUS_NOTE, fetchMarine, MARINE_ATTRIBUTION } from "@/lib/geoos/marine";

export const dynamic = "force-dynamic";

const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_CAP = 200;

// Module-level (per server instance) in-memory cache. Honest limitation: not
// shared across instances, not persisted.
const globalForMarine = globalThis as unknown as {
  geoosMarineCache?: Map<string, { value: Record<string, unknown>; expires: number }>;
};
const cache = (globalForMarine.geoosMarineCache ??= new Map());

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
    // Map preserves insertion order: evict the oldest entries first.
    while (cache.size > CACHE_CAP) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }
}

const CAPABILITY = {
  app: "marine",
  endpoint: "/api/geoos/marine",
  method: "GET",
  params: { lat: "decimal degrees, -90..90", lon: "decimal degrees, -180..180" },
  currentVariables: [
    "wave_height",
    "wave_direction",
    "wave_period",
    "wind_wave_height",
    "swell_wave_height",
    "swell_wave_period",
    "sea_surface_temperature",
    "ocean_current_velocity",
    "ocean_current_direction",
  ],
  hourlyVariables: ["wave_height", "swell_wave_height", "swell_wave_period", "sea_surface_temperature"],
  forecastDays: 3,
  nullSemantics: "null means the marine grid cell has no value for that variable; nulls are preserved verbatim",
  cache: "in-memory, 15 min TTL, cap 200 entries, keyed lat/lon rounded to 2 decimals, honest cached flag",
  rateLimit: "30 calls per minute per IP",
  coastalCensus: COASTAL_CENSUS_NOTE,
  attribution: MARINE_ATTRIBUTION,
};

function parseCoord(raw: string | null, name: "lat" | "lon"): { ok: true; value: number } | { ok: false; message: string } {
  if (raw === null || raw.trim() === "") {
    return { ok: false, message: `${name} is required as a decimal degree number` };
  }
  const v = Number(raw);
  if (Number.isNaN(v)) {
    return { ok: false, message: `${name} is not a number: ${raw}` };
  }
  const min = name === "lat" ? -90 : -180;
  const max = name === "lat" ? 90 : 180;
  if (v < min || v > max) {
    return { ok: false, message: `${name} out of range: ${raw} (valid ${min}..${max})` };
  }
  return { ok: true, value: v };
}

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const latRaw = p.get("lat");
  const lonRaw = p.get("lon");

  // Capability JSON when the route is probed without coordinates.
  if (latRaw === null && lonRaw === null) {
    return Response.json(CAPABILITY);
  }

  const latP = parseCoord(latRaw, "lat");
  if (!latP.ok) return jsonError(400, latP.message);
  const lonP = parseCoord(lonRaw, "lon");
  if (!lonP.ok) return jsonError(400, lonP.message);
  const lat = latP.value;
  const lon = lonP.value;

  const ip = clientIp(req);
  const rl = rateLimit(`marine:${ip}`, 30, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 30 calls per minute; retry after ${rl.retryAfterSec}s`);

  const key = `marine:${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = cacheGet(key);
  if (cached) return Response.json({ ...cached, cached: true });

  try {
    const marine = await fetchMarine(lat, lon);
    const out: Record<string, unknown> = {
      lat: marine.lat,
      lon: marine.lon,
      gridElevationM: marine.gridElevationM,
      utcOffsetSeconds: marine.utcOffsetSeconds,
      timezone: marine.timezone,
      current: marine.current,
      currentUnits: marine.currentUnits,
      hourly: marine.hourly,
      summary: marine.summary,
      source: marine.source,
      attribution: marine.attribution,
      fetchedAt: marine.fetchedAt,
    };
    cacheSet(key, out);
    return Response.json({ ...out, cached: false });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return jsonError(502, message, { attribution: MARINE_ATTRIBUTION });
  }
}
