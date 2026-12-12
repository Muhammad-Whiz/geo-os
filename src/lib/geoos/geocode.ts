// GEO OS geocoding client over the public OpenStreetMap Nominatim API.
// Keyless. Nominatim requires an identifying User-Agent; we also pin
// Accept-Language to en so display names are stable across the UI.
//
// Transport note: undici fetch intermittently black-holes against some hosts
// from this sandbox egress, while node:https with family 4 connects reliably
// (same finding as src/lib/geoos/http.ts). We therefore use node:https with
// family 4 here too, with an AbortController enforcing the overall timeout.

import dns from "node:dns";
import https from "node:https";

try {
  dns.setDefaultResultOrder("ipv4first");
} catch {
  // older runtimes: leave default order
}

export const NOMINATIM_BASE = "https://nominatim.openstreetmap.org";
export const NOMINATIM_UA = "GEO-OS/1.3 (contact: muhammadwhiz.vercel.app)";
export const NOMINATIM_ATTRIBUTION = "Search by OpenStreetMap Nominatim";

const REQUEST_TIMEOUT_MS = 12_000;

export type GeocodeAddress = Record<string, string>;

export type GeocodeResult = {
  placeId: number;
  displayName: string;
  /** first comma-separated part of display_name */
  shortName: string;
  lat: number;
  lon: number;
  type: string;
  class: string;
  importance: number;
  /** [west, south, east, north] */
  bbox: [number, number, number, number];
  address: GeocodeAddress;
};

export type ReverseGeocodeResult = {
  displayName: string;
  address: GeocodeAddress;
  lat: number;
  lon: number;
};

/** Validation failures surface to clients as 400; upstream failures as 502. */
export class GeocodeValidationError extends Error {}

export type GeocodeOptions = {
  limit?: number;
};

type NominatimHit = {
  place_id?: number | string;
  display_name?: string;
  lat?: string;
  lon?: string;
  /** jsonv2 renames the osm class field to category */
  category?: string;
  /** legacy fallback for other formats */
  class?: string;
  type?: string;
  importance?: number;
  /** nominatim order: [south, north, west, east] */
  boundingbox?: string[];
  address?: Record<string, string>;
  error?: string;
};

function requestText(url: string, timeoutMs: number): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    const parsed = new URL(url);
    const req = https.request(
      {
        host: parsed.host,
        hostname: parsed.hostname,
        port: parsed.port || 443,
        servername: parsed.hostname,
        path: parsed.pathname + parsed.search,
        method: "GET",
        family: 4,
        timeout: timeoutMs,
        headers: {
          "User-Agent": NOMINATIM_UA,
          Accept: "application/json",
          "Accept-Language": "en",
        },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (c: string) => {
          text += c;
        });
        res.on("end", () => {
          clearTimeout(timer);
          ac.signal.removeEventListener("abort", onAbort);
          resolve({ status: res.statusCode ?? 0, text });
        });
      }
    );
    function onAbort() {
      req.destroy(new Error(`Nominatim timeout: no response within ${timeoutMs}ms`));
    }
    ac.signal.addEventListener("abort", onAbort, { once: true });
    req.on("error", (e) => {
      clearTimeout(timer);
      reject(e instanceof Error ? e : new Error(String(e)));
    });
    req.on("timeout", () => {
      req.destroy(new Error(`Nominatim timeout: no response within ${timeoutMs}ms`));
    });
    req.end();
  });
}

function parseBbox(hit: NominatimHit, lat: number, lon: number, index: number): [number, number, number, number] {
  const bb = Array.isArray(hit.boundingbox) && hit.boundingbox.length === 4 ? hit.boundingbox.map((v) => parseFloat(v)) : [];
  if (bb.length === 4 && bb.every((v) => Number.isFinite(v))) {
    // nominatim gives [south, north, west, east]; the app standard is west, south, east, north
    return [bb[2], bb[0], bb[3], bb[1]];
  }
  // defensive fallback: a degenerate box pinned to the point itself
  if (Array.isArray(hit.boundingbox)) {
    console.warn(`geocode: result ${index} had malformed boundingbox, pinned bbox to point`);
  }
  return [lon, lat, lon, lat];
}

function parseHit(hit: NominatimHit, index: number): GeocodeResult {
  const displayName = typeof hit.display_name === "string" ? hit.display_name : "";
  if (!displayName) {
    throw new Error(`Nominatim result ${index} has no display_name`);
  }
  const lat = parseFloat(hit.lat ?? "NaN");
  const lon = parseFloat(hit.lon ?? "NaN");
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error(`Nominatim result ${index} has non-numeric lat/lon: ${String(hit.lat)}, ${String(hit.lon)}`);
  }
  return {
    placeId: typeof hit.place_id === "number" ? hit.place_id : Number.isFinite(Number(hit.place_id)) ? Number(hit.place_id) : 0,
    displayName,
    shortName: displayName.split(",")[0].trim() || displayName,
    lat,
    lon,
    type: typeof hit.type === "string" ? hit.type : "unknown",
    class: typeof hit.category === "string" ? hit.category : typeof hit.class === "string" ? hit.class : "unknown",
    importance: typeof hit.importance === "number" && Number.isFinite(hit.importance) ? hit.importance : 0,
    bbox: parseBbox(hit, lat, lon, index),
    address: hit.address && typeof hit.address === "object" && !Array.isArray(hit.address) ? hit.address : {},
  };
}

/**
 * Forward geocoding: place name or address to coordinates.
 * Throws GeocodeValidationError for caller mistakes and Error with verbatim
 * upstream detail (HTTP status/body or JSON parse failure) otherwise.
 */
export async function geocode(q: string, opts: GeocodeOptions = {}): Promise<GeocodeResult[]> {
  const query = typeof q === "string" ? q.trim() : "";
  if (!query) {
    throw new GeocodeValidationError("q (search text) is required");
  }
  const limitRaw = opts.limit ?? 10;
  const limit = typeof limitRaw === "number" && Number.isFinite(limitRaw) ? Math.floor(limitRaw) : Number.NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
    throw new GeocodeValidationError(`limit must be an integer between 1 and 50, got ${String(opts.limit)}`);
  }
  const url = `${NOMINATIM_BASE}/search?q=${encodeURIComponent(query)}&format=jsonv2&limit=${limit}&addressdetails=1`;
  const { status, text } = await requestText(url, REQUEST_TIMEOUT_MS);
  if (status < 200 || status >= 300) {
    throw new Error(`Nominatim HTTP ${status}: ${text.slice(0, 300)}`);
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`Nominatim returned a non-JSON body (HTTP ${status}): ${text.slice(0, 200)}`);
  }
  if (!Array.isArray(body)) {
    throw new Error(`Nominatim returned an unexpected JSON body (expected an array): ${text.slice(0, 200)}`);
  }
  return (body as NominatimHit[]).map(parseHit);
}

/**
 * Reverse geocoding: coordinates to the nearest address. Out-of-range
 * coordinates are rejected with a verbatim message; Nominatim "Unable to
 * geocode" responses surface verbatim as errors, not as empty results.
 */
export async function reverseGeocode(lat: number, lon: number, zoom?: number): Promise<ReverseGeocodeResult> {
  const latN = typeof lat === "number" ? lat : Number(lat);
  const lonN = typeof lon === "number" ? lon : Number(lon);
  if (!Number.isFinite(latN) || !Number.isFinite(lonN)) {
    throw new GeocodeValidationError(`lat and lon must be finite numbers, got lat=${String(lat)}, lon=${String(lon)}`);
  }
  if (latN < -90 || latN > 90) {
    throw new GeocodeValidationError(`lat out of range: ${latN} (valid range [-90, 90])`);
  }
  if (lonN < -180 || lonN > 180) {
    throw new GeocodeValidationError(`lon out of range: ${lonN} (valid range [-180, 180])`);
  }
  let url = `${NOMINATIM_BASE}/reverse?lat=${latN}&lon=${lonN}&format=jsonv2&addressdetails=1`;
  if (zoom !== undefined) {
    if (!Number.isInteger(zoom) || zoom < 0 || zoom > 21) {
      throw new GeocodeValidationError(`zoom must be an integer between 0 and 21, got ${String(zoom)}`);
    }
    url += `&zoom=${zoom}`;
  }
  const { status, text } = await requestText(url, REQUEST_TIMEOUT_MS);
  if (status < 200 || status >= 300) {
    throw new Error(`Nominatim HTTP ${status}: ${text.slice(0, 300)}`);
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`Nominatim returned a non-JSON body (HTTP ${status}): ${text.slice(0, 200)}`);
  }
  const obj = body as NominatimHit;
  if (obj && typeof obj.error === "string") {
    throw new Error(`Nominatim error: ${obj.error}`);
  }
  const displayName = typeof obj.display_name === "string" ? obj.display_name : "";
  if (!displayName) {
    throw new Error(`Nominatim reverse response has no display_name: ${text.slice(0, 200)}`);
  }
  const respLat = parseFloat(obj.lat ?? "NaN");
  const respLon = parseFloat(obj.lon ?? "NaN");
  return {
    displayName,
    address: obj.address && typeof obj.address === "object" && !Array.isArray(obj.address) ? obj.address : {},
    lat: Number.isFinite(respLat) ? respLat : latN,
    lon: Number.isFinite(respLon) ? respLon : lonN,
  };
}
