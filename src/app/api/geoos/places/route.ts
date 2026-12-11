import { cacheGet, cacheSet, clientIp, fetchJsonVerbose, jsonError, rateLimit } from "@/lib/geoos/http";

export const dynamic = "force-dynamic";

type NominatimHit = {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  type: string;
  class: string;
  importance: number;
  boundingbox: string[];
};

export async function GET(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 15, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 15 searches per minute; retry after ${rl.retryAfterSec}s`);
  const q = new URL(req.url).searchParams.get("q")?.trim();
  if (!q) return jsonError(400, "q (search text) is required");
  if (q.length > 120) return jsonError(400, "q is limited to 120 characters");
  const key = `places:${q.toLowerCase()}`;
  const cached = cacheGet<NominatimHit[]>(key);
  if (cached) return Response.json({ results: cached, cached: true });
  try {
    const hits = (await fetchJsonVerbose(
      `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=5&addressdetails=0`
    )) as NominatimHit[];
    const results = hits.map((h) => ({
      id: h.place_id,
      name: h.display_name,
      lat: parseFloat(h.lat),
      lon: parseFloat(h.lon),
      type: h.type,
      class: h.class,
      importance: h.importance,
    }));
    // never cache an empty result set: a transient upstream hiccup would poison
    // the search for the whole TTL; empty results stay uncached and retryable
    if (results.length) cacheSet(key, results, 3600_000);
    return Response.json({ results, cached: false });
  } catch (e) {
    return jsonError(502, e instanceof Error ? e.message : String(e));
  }
}
