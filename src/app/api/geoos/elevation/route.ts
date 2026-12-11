import { cacheGet, cacheSet, clientIp, fetchJsonVerbose, jsonError, rateLimit } from "@/lib/geoos/http";

export const dynamic = "force-dynamic";

type OpenMeteoElevation = { elevation: number[] };

export async function GET(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 60, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 60 calls per minute; retry after ${rl.retryAfterSec}s`);
  const p = new URL(req.url).searchParams;
  const lat = parseFloat(p.get("lat") ?? "");
  const lon = parseFloat(p.get("lon") ?? "");
  if (Number.isNaN(lat) || Number.isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return jsonError(400, `invalid lat/lon: ${p.get("lat")}, ${p.get("lon")}`);
  }
  const key = `elev:${lat.toFixed(5)},${lon.toFixed(5)}`;
  const cached = cacheGet<number>(key);
  if (cached !== undefined) return Response.json({ lat, lon, elevationM: cached, source: "Open-Meteo elevation (Copernicus DEM GLO-90, keyless)", cached: true });
  try {
    const raw = (await fetchJsonVerbose(`https://api.open-meteo.com/v1/elevation?latitude=${lat}&longitude=${lon}`)) as OpenMeteoElevation;
    if (!Array.isArray(raw.elevation) || typeof raw.elevation[0] !== "number") {
      throw new Error(`elevation service returned an unexpected shape: ${JSON.stringify(raw).slice(0, 200)}`);
    }
    cacheSet(key, raw.elevation[0], 3600_000);
    return Response.json({ lat, lon, elevationM: raw.elevation[0], source: "Open-Meteo elevation (Copernicus DEM GLO-90, keyless)", cached: false });
  } catch (e) {
    return jsonError(502, e instanceof Error ? e.message : String(e));
  }
}
