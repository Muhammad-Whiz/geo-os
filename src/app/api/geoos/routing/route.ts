import { cacheGet, cacheSet, clientIp, fetchJsonVerbose, jsonError, rateLimit } from "@/lib/geoos/http";

export const dynamic = "force-dynamic";

type OsrmResponse = {
  code: string;
  routes?: {
    distance: number;
    duration: number;
    geometry: { coordinates: [number, number][] };
  }[];
};

function parseLonLat(s: string | null, label: string): [number, number] {
  if (!s) throw new Error(`${label} is required (format: lon,lat)`);
  const parts = s.split(",").map((v) => parseFloat(v.trim()));
  if (parts.length !== 2 || parts.some(Number.isNaN)) throw new Error(`${label} must be two comma separated numbers lon,lat; got "${s}"`);
  const [lon, lat] = parts;
  if (lat < -90 || lat > 90) throw new Error(`${label} latitude out of range: ${lat}`);
  if (lon < -180 || lon > 180) throw new Error(`${label} longitude out of range: ${lon}`);
  return [lon, lat];
}

export async function GET(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 20, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 20 routes per minute; retry after ${rl.retryAfterSec}s`);
  const p = new URL(req.url).searchParams;
  try {
    const from = parseLonLat(p.get("from"), "from");
    const to = parseLonLat(p.get("to"), "to");
    const key = `route:${from.join(",")}->${to.join(",")}`;
    const cached = cacheGet<unknown>(key);
    if (cached) return Response.json({ ...(cached as object), cached: true });
    const raw = (await fetchJsonVerbose(
      `https://router.project-osrm.org/route/v1/driving/${from[0]},${from[1]};${to[0]},${to[1]}?overview=full&geometries=geojson`
    )) as OsrmResponse;
    if (raw.code !== "Ok" || !raw.routes?.length) {
      throw new Error(`OSRM could not route (${raw.code}): no road path between the two points`);
    }
    const r = raw.routes[0];
    const out = {
      from: { lon: from[0], lat: from[1] },
      to: { lon: to[0], lat: to[1] },
      distanceKm: Math.round(r.distance) / 1000,
      durationMin: Math.round(r.duration / 60),
      geometry: r.geometry,
      profile: "driving",
      source: "OSRM public demo server (keyless)",
    };
    cacheSet(key, out, 600_000);
    return Response.json({ ...out, cached: false });
  } catch (e) {
    return jsonError(502, e instanceof Error ? e.message : String(e));
  }
}
