// GEO OS shared server helpers: honest in-memory TTL cache, per-IP rate limit,
// and a JSON fetch wrapper that surfaces upstream errors verbatim.
import dns from "node:dns";
type CacheEntry = { value: unknown; expires: number };

// The sandbox and some serverless egress paths prefer AAAA records that black
// hole; IPv4-first keeps Open-Meteo, Nominatim and OSRM reachable from undici.
try {
  dns.setDefaultResultOrder("ipv4first");
} catch {
  // older runtimes: leave default order
}

const globalForCache = globalThis as unknown as {
  geoosCache?: Map<string, CacheEntry>;
  geoosRate?: Map<string, number[]>;
};

const cache = (globalForCache.geoosCache ??= new Map<string, CacheEntry>());
const rateBuckets = (globalForCache.geoosRate ??= new Map<string, number[]>());

export function cacheGet<T>(key: string): T | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expires < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit.value as T;
}

export function cacheSet(key: string, value: unknown, ttlMs: number) {
  cache.set(key, { value, expires: Date.now() + ttlMs });
  if (cache.size > 500) {
    const now = Date.now();
    for (const [k, v] of cache) if (v.expires < now) cache.delete(k);
  }
}

export function rateLimit(ip: string, limit: number, windowMs: number): { ok: boolean; retryAfterSec: number } {
  const now = Date.now();
  const bucket = (rateBuckets.get(ip) ?? []).filter((t) => now - t < windowMs);
  if (bucket.length >= limit) {
    rateBuckets.set(ip, bucket);
    const oldest = bucket[0];
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)) };
  }
  bucket.push(now);
  rateBuckets.set(ip, bucket);
  if (rateBuckets.size > 2000) {
    for (const [k, v] of rateBuckets) if (v.every((t) => now - t > windowMs)) rateBuckets.delete(k);
  }
  return { ok: true, retryAfterSec: 0 };
}

export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

export function jsonError(status: number, message: string, extra: Record<string, unknown> = {}) {
  return Response.json({ error: message, ...extra }, { status });
}

const UA = "GEO-OS/1.0 (professional geospatial operating system; contact: https://muhammadwhiz.vercel.app)";

// Upstream calls go over node:https with family 4. undici fetch kept timing
// out against some hosts from this egress even with ipv4first DNS order, while
// a plain https request with family 4 connects reliably (measured this run).
import https from "node:https";
import http from "node:http";

function requestViaNode(url: string, timeoutMs = 15000): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const mod = parsed.protocol === "http:" ? http : https;
    const req = mod.request(
      {
        host: parsed.host,
        // parsed.host may include the port; split safely
        servername: parsed.hostname,
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === "http:" ? 80 : 443),
        path: parsed.pathname + parsed.search,
        method: "GET",
        family: 4,
        timeout: timeoutMs,
        headers: { "User-Agent": UA, Accept: "application/json" },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (c: string) => {
          text += c;
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
      }
    );
    req.on("timeout", () => {
      req.destroy(new Error(`upstream connect timeout after ${timeoutMs}ms (${parsed.host})`));
    });
    req.on("error", (e) => reject(e));
    req.end();
  });
}

export async function fetchJsonVerbose(url: string, init?: RequestInit): Promise<unknown> {
  const { status, text } = await requestViaNode(url);
  if (status < 200 || status >= 300) {
    throw new Error(`upstream ${status} from ${new URL(url).host}: ${text.slice(0, 300)}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`upstream returned non-JSON body from ${new URL(url).host}: ${text.slice(0, 200)}`);
  }
}
