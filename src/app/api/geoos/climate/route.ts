import { cacheGet, cacheSet, clientIp, fetchJsonVerbose, jsonError, rateLimit } from "@/lib/geoos/http";

export const dynamic = "force-dynamic";

type OpenMeteoForecast = {
  latitude: number;
  longitude: number;
  elevation: number;
  current: { time: string; temperature_2m: number; relative_humidity_2m: number; wind_speed_10m: number; weather_code: number };
  daily: {
    time: string[];
    temperature_2m_max: number[];
    temperature_2m_min: number[];
    precipitation_sum: number[];
  };
};

const WEATHER_CODES: Record<number, string> = {
  0: "clear sky", 1: "mainly clear", 2: "partly cloudy", 3: "overcast", 45: "fog", 48: "depositing rime fog",
  51: "light drizzle", 53: "moderate drizzle", 55: "dense drizzle", 61: "slight rain", 63: "moderate rain",
  65: "heavy rain", 71: "slight snow", 73: "moderate snow", 75: "heavy snow", 80: "rain showers",
  81: "moderate rain showers", 82: "violent rain showers", 95: "thunderstorm", 96: "thunderstorm with hail",
};

export async function GET(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 30, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 30 calls per minute; retry after ${rl.retryAfterSec}s`);
  const p = new URL(req.url).searchParams;
  const lat = parseFloat(p.get("lat") ?? "");
  const lon = parseFloat(p.get("lon") ?? "");
  if (Number.isNaN(lat) || Number.isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return jsonError(400, `invalid lat/lon: ${p.get("lat")}, ${p.get("lon")}`);
  }
  const key = `climate:${lat.toFixed(3)},${lon.toFixed(3)}`;
  const cached = cacheGet<unknown>(key);
  if (cached) return Response.json({ ...(cached as object), cached: true });
  try {
    const raw = (await fetchJsonVerbose(
      `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
        `&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code` +
        `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&forecast_days=7&timezone=auto`
    )) as OpenMeteoForecast;
    const out = {
      lat: raw.latitude,
      lon: raw.longitude,
      elevationM: raw.elevation,
      current: {
        time: raw.current.time,
        tempC: raw.current.temperature_2m,
        humidityPct: raw.current.relative_humidity_2m,
        windKmh: raw.current.wind_speed_10m,
        conditions: WEATHER_CODES[raw.current.weather_code] ?? `code ${raw.current.weather_code}`,
      },
      daily: raw.daily.time.map((t, i) => ({
        date: t,
        maxC: raw.daily.temperature_2m_max[i],
        minC: raw.daily.temperature_2m_min[i],
        precipMm: raw.daily.precipitation_sum[i],
      })),
      source: "Open-Meteo forecast (keyless, license CC BY 4.0)",
    };
    cacheSet(key, out, 600_000);
    return Response.json({ ...out, cached: false });
  } catch (e) {
    return jsonError(502, e instanceof Error ? e.message : String(e));
  }
}
