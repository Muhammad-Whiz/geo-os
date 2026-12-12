"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.cacheGet = cacheGet;
exports.cacheSet = cacheSet;
exports.rateLimit = rateLimit;
exports.clientIp = clientIp;
exports.jsonError = jsonError;
exports.fetchJsonVerbose = fetchJsonVerbose;
// GEO OS shared server helpers: honest in-memory TTL cache, per-IP rate limit,
// and a JSON fetch wrapper that surfaces upstream errors verbatim.
const node_dns_1 = __importDefault(require("node:dns"));
// The sandbox and some serverless egress paths prefer AAAA records that black
// hole; IPv4-first keeps Open-Meteo, Nominatim and OSRM reachable from undici.
try {
    node_dns_1.default.setDefaultResultOrder("ipv4first");
}
catch {
    // older runtimes: leave default order
}
const globalForCache = globalThis;
const cache = (globalForCache.geoosCache ??= new Map());
const rateBuckets = (globalForCache.geoosRate ??= new Map());
function cacheGet(key) {
    const hit = cache.get(key);
    if (!hit)
        return undefined;
    if (hit.expires < Date.now()) {
        cache.delete(key);
        return undefined;
    }
    return hit.value;
}
function cacheSet(key, value, ttlMs) {
    cache.set(key, { value, expires: Date.now() + ttlMs });
    if (cache.size > 500) {
        const now = Date.now();
        for (const [k, v] of cache)
            if (v.expires < now)
                cache.delete(k);
    }
}
function rateLimit(ip, limit, windowMs) {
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
        for (const [k, v] of rateBuckets)
            if (v.every((t) => now - t > windowMs))
                rateBuckets.delete(k);
    }
    return { ok: true, retryAfterSec: 0 };
}
function clientIp(req) {
    const fwd = req.headers.get("x-forwarded-for");
    if (fwd)
        return fwd.split(",")[0].trim();
    return req.headers.get("x-real-ip") ?? "unknown";
}
function jsonError(status, message, extra = {}) {
    return Response.json({ error: message, ...extra }, { status });
}
const UA = "GEO-OS/1.0 (professional geospatial operating system; contact: https://muhammadwhiz.vercel.app)";
// Upstream calls go over node:https with family 4. undici fetch kept timing
// out against some hosts from this egress even with ipv4first DNS order, while
// a plain https request with family 4 connects reliably (measured this run).
const node_https_1 = __importDefault(require("node:https"));
const node_http_1 = __importDefault(require("node:http"));
function requestViaNode(url, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
        const parsed = new URL(url);
        const mod = parsed.protocol === "http:" ? node_http_1.default : node_https_1.default;
        const req = mod.request({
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
        }, (res) => {
            let text = "";
            res.setEncoding("utf8");
            res.on("data", (c) => {
                text += c;
            });
            res.on("end", () => resolve({ status: res.statusCode ?? 0, text }));
        });
        req.on("timeout", () => {
            req.destroy(new Error(`upstream connect timeout after ${timeoutMs}ms (${parsed.host})`));
        });
        req.on("error", (e) => reject(e));
        req.end();
    });
}
async function fetchJsonVerbose(url, init) {
    const { status, text } = await requestViaNode(url);
    if (status < 200 || status >= 300) {
        throw new Error(`upstream ${status} from ${new URL(url).host}: ${text.slice(0, 300)}`);
    }
    try {
        return JSON.parse(text);
    }
    catch {
        throw new Error(`upstream returned non-JSON body from ${new URL(url).host}: ${text.slice(0, 200)}`);
    }
}
