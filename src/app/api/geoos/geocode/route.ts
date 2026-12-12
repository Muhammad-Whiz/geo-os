// GEO OS geocode API: forward and reverse geocoding over OpenStreetMap
// Nominatim. GET never throws HTML errors; every outcome is JSON.
//
// Overlap note: /api/geoos/places also proxies Nominatim search (basic fields,
// no address details, no reverse). This route is the fuller geocoding surface
// (addressdetails, bbox, reverse, normalized cache) and both stay independent.

import { clientIp } from "@/lib/geoos/http";
import { rateLimit } from "@/lib/rate-limit";
import {
  GeocodeValidationError,
  NOMINATIM_ATTRIBUTION,
  geocode,
  reverseGeocode,
  type GeocodeResult,
} from "@/lib/geoos/geocode";

export const dynamic = "force-dynamic";

const RATE_LIMIT_PER_MIN = 30;
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const CACHE_CAP = 200; // max entries, oldest evicted first

type CacheEntry = { payload: unknown; expires: number };

const globalForGeocodeCache = globalThis as unknown as {
  geoosGeocodeCache?: Map<string, CacheEntry>;
};

const cache = (globalForGeocodeCache.geoosGeocodeCache ??= new Map<string, CacheEntry>());

function cacheGetEntry(key: string): unknown | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expires <= Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit.payload;
}

function cacheStore(key: string, payload: unknown) {
  if (cache.size >= CACHE_CAP) {
    const now = Date.now();
    for (const [k, v] of cache) {
      if (v.expires <= now) cache.delete(k);
    }
    while (cache.size >= CACHE_CAP) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }
  cache.set(key, { payload, expires: Date.now() + CACHE_TTL_MS });
}

function respond(payload: Record<string, unknown>, status = 200) {
  return Response.json(payload, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

function fail(status: number, message: string) {
  return respond({ error: message, source: "nominatim", attribution: NOMINATIM_ATTRIBUTION }, status);
}

export async function GET(req: Request) {
  try {
    const ip = clientIp(req);
    const rl = rateLimit(ip, RATE_LIMIT_PER_MIN, 60_000);
    if (!rl.ok) {
      return fail(429, `rate limit: ${RATE_LIMIT_PER_MIN} requests per minute per IP; retry after ${rl.retryAfterSec}s`);
    }

    const sp = new URL(req.url).searchParams;
    const reverse = sp.get("reverse");

    if (reverse === "1") {
      const latRaw = sp.get("lat") ?? "";
      const lonRaw = sp.get("lon") ?? "";
      if (!latRaw.trim() || !lonRaw.trim()) {
        return fail(400, "lat and lon are required for reverse geocoding");
      }
      const lat = Number(latRaw);
      const lon = Number(lonRaw);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return fail(400, `lat and lon must be finite numbers, got lat=${latRaw}, lon=${lonRaw}`);
      }
      const zoomRaw = sp.get("zoom");
      let zoom: number | undefined;
      if (zoomRaw !== null && zoomRaw.trim() !== "") {
        const z = Number(zoomRaw);
        if (!Number.isInteger(z) || z < 0 || z > 21) {
          return fail(400, `zoom must be an integer between 0 and 21, got ${zoomRaw}`);
        }
        zoom = z;
      }
      const key = `r:${lat.toFixed(6)},${lon.toFixed(6)}:z${zoom === undefined ? "" : zoom}`;
      const cachedPayload = cacheGetEntry(key);
      if (cachedPayload !== undefined) {
        return respond({ ...(cachedPayload as Record<string, unknown>), cached: true });
      }
      try {
        const result = await reverseGeocode(lat, lon, zoom);
        const payload = {
          results: [result],
          count: 1,
          source: "nominatim",
          attribution: NOMINATIM_ATTRIBUTION,
          cached: false,
        };
        cacheStore(key, payload);
        return respond(payload);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return fail(e instanceof GeocodeValidationError ? 400 : 502, message);
      }
    }

    // forward search mode
    const q = sp.get("q");
    if (q === null || q.trim() === "") {
      return fail(400, "q (search text) is required");
    }
    const limitRaw = sp.get("limit");
    let limit = 10;
    if (limitRaw !== null && limitRaw.trim() !== "") {
      const n = Number(limitRaw);
      if (!Number.isInteger(n) || n < 1 || n > 50) {
        return fail(400, `limit must be an integer between 1 and 50, got ${limitRaw}`);
      }
      limit = n;
    }
    const key = `s:${q.trim().toLowerCase()}:${limit}`;
    const cachedPayload = cacheGetEntry(key);
    if (cachedPayload !== undefined) {
      return respond({ ...(cachedPayload as Record<string, unknown>), cached: true });
    }
    try {
      const results: GeocodeResult[] = await geocode(q, { limit });
      const payload = {
        results,
        count: results.length,
        source: "nominatim",
        attribution: NOMINATIM_ATTRIBUTION,
        cached: false,
      };
      // never cache an empty result set: a transient upstream hiccup would
      // poison the query for the whole TTL; empty stays uncached and retryable
      if (results.length > 0) cacheStore(key, payload);
      return respond(payload);
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return fail(e instanceof GeocodeValidationError ? 400 : 502, message);
    }
  } catch (e) {
    // last-resort guard: the GET contract is JSON only, never an HTML error page
    const message = e instanceof Error ? e.message : String(e);
    return fail(500, `geocode route failure: ${message}`);
  }
}
