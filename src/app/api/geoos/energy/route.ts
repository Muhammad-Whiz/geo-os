// GEO OS energy API route: department Z tools. GET serves solar geometry,
// real Open-Meteo wind roses and real DEM terrain profiles; POST serves the
// pure deterministic tools (Voronoi catchments, demand proxies, corridor
// sinuosity). Upstream failures surface verbatim; the cache is an honest
// in-memory TTL store and every number carries its method note.
import { clientIp, jsonError } from "@/lib/geoos/http";
import { rateLimit } from "@/lib/rate-limit";
import {
  buildWindRose,
  clearSkyIrradiance,
  corridorSinuosity,
  dailyClearSkyInsolation,
  demandProxyZones,
  DEMAND_METHOD_NOTE,
  fetchElevationProfile,
  fetchWindHourly,
  OM_ELEVATION_ATTRIBUTION,
  SOLAR_MODEL_NOTE,
  solarNoonUtcIso,
  solarPosition,
  terrainProfile,
  USGS_ELEVATION_ATTRIBUTION,
  VORONOI_METHOD_NOTE,
  WIND_ATTRIBUTION,
  voronoiCatchments,
  type DemandZone,
  type ElevationSource,
  type LatLon,
  type VoronoiBBox,
  type VoronoiSite,
} from "@/lib/geoos/energy";

export const dynamic = "force-dynamic";

const CAPABILITY = {
  app: "energy",
  endpoint: "/api/geoos/energy",
  get: {
    solar: "tool=solar&lat=..&lon=..&date=YYYY-MM-DD(optional)&step=10(optional): NOAA solar position at local solar noon, clear-sky DNI/GHI/DHI, daily clear-sky insolation and a 24-point clear-sky series; model notes included, no external data fetched",
    wind: "tool=wind&lat=..&lon=..&days=1..7&sectors=8|16: real hourly wind series from the Open-Meteo forecast API (keyless) plus the constructed rose; upstream errors surface verbatim",
    terrain: "tool=terrain&lat1=..&lon1=..&lat2=..&lon2=..&count=2..24&source=auto|usgs-epqs|open-meteo: real DEM elevations (USGS 3DEP EPQS in US coverage, else Open-Meteo Copernicus 90 m) and the sampled profile with max gradient flag",
  },
  post: {
    voronoi: "body {tool:'voronoi', sites:[{name?,lat,lon}], loads:[{lat,lon}], bbox?}: in-house Voronoi catchment cells and nearest-site load assignment",
    demand: "body {tool:'demand', zones:[{name,polygon,population,perCapitaW}], loadFactor?, diversityFactor?}: demand proxy allocation from polygon area and population weights",
    sinuosity: "body {tool:'sinuosity', points:[{lat,lon}]}: corridor sinuosity index over a polyline",
  },
  nullSemantics: "nulls are preserved verbatim (missing upstream grid values); nothing is fabricated",
  cache: "in-memory: solar 6 h, wind 15 min, terrain 1 h, POST tools uncached; honest cached flag",
  rateLimit: "30 calls per minute per IP across the route",
  modelNotes: { solar: SOLAR_MODEL_NOTE, voronoi: VORONOI_METHOD_NOTE, demand: DEMAND_METHOD_NOTE },
  attribution: { wind: WIND_ATTRIBUTION, usgs: USGS_ELEVATION_ATTRIBUTION, openMeteoElevation: OM_ELEVATION_ATTRIBUTION },
};

const globalForEnergy = globalThis as unknown as {
  geoosEnergyCache?: Map<string, { value: Record<string, unknown>; expires: number }>;
};
const cache = (globalForEnergy.geoosEnergyCache ??= new Map());

function cacheGet(key: string): Record<string, unknown> | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expires < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit.value;
}

function cacheSet(key: string, value: Record<string, unknown>, ttlMs: number) {
  cache.set(key, { value, expires: Date.now() + ttlMs });
  if (cache.size > 300) {
    const now = Date.now();
    for (const [k, v] of cache) if (v.expires < now) cache.delete(k);
    while (cache.size > 300) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }
}

function parseCoord(raw: string | null, name: string): { ok: true; value: number } | { ok: false; message: string } {
  if (raw === null || raw.trim() === "") {
    return { ok: false, message: `${name} is required as a decimal degree number` };
  }
  const v = Number(raw);
  if (!Number.isFinite(v)) {
    return { ok: false, message: `${name} is not a number: ${raw}` };
  }
  return { ok: true, value: v };
}

function parseIntParam(
  raw: string | null,
  name: string,
  min: number,
  max: number,
  dflt: number
): { ok: true; value: number } | { ok: false; message: string } {
  if (raw === null || raw.trim() === "") return { ok: true, value: dflt };
  const v = Number(raw);
  if (!Number.isFinite(v) || Math.floor(v) !== v || v < min || v > max) {
    return { ok: false, message: `${name} must be an integer between ${min} and ${max}, got ${raw}` };
  }
  return { ok: true, value: v };
}

function solarPayload(lat: number, lon: number, dateStr: string, step: number): Record<string, unknown> {
  const noonIso = solarNoonUtcIso(dateStr, lon);
  const posNoon = solarPosition(noonIso, lat, lon);
  const csNoon = clearSkyIrradiance(posNoon.solarZenithDeg);
  const ins = dailyClearSkyInsolation(dateStr, lat, lon, step);
  const baseMs = Date.parse(noonIso) - 12 * 3600000;
  const hourly: Record<string, unknown>[] = [];
  for (let i = 0; i < 24; i++) {
    const iso = new Date(baseMs + i * 3600000).toISOString();
    const pos = solarPosition(iso, lat, lon);
    const cs = clearSkyIrradiance(pos.solarZenithDeg);
    hourly.push({
      utcIso: iso,
      elevationDeg: pos.solarElevationDeg,
      zenithDeg: pos.solarZenithDeg,
      azimuthDeg: pos.solarAzimuthDeg,
      dni: cs.dni,
      ghi: cs.ghi,
      dhi: cs.dhi,
    });
  }
  return {
    tool: "solar",
    lat,
    lon,
    date: dateStr,
    stepMinutes: step,
    solarNoonUtcIso: noonIso,
    declinationDeg: posNoon.declinationDeg,
    eqTimeMin: posNoon.eqTimeMin,
    atSolarNoon: {
      zenithDeg: posNoon.solarZenithDeg,
      elevationDeg: posNoon.solarElevationDeg,
      azimuthDeg: posNoon.solarAzimuthDeg,
      hourAngleDeg: posNoon.hourAngleDeg,
      airMass: csNoon.airMass,
      dni: csNoon.dni,
      ghi: csNoon.ghi,
      dhi: csNoon.dhi,
    },
    insolation: ins,
    hourlyClearSky: hourly,
    modelNote: SOLAR_MODEL_NOTE,
    note: "clear-sky values are model outputs from NOAA geometry plus published clear-sky models, not measurements",
  };
}

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const tool = p.get("tool");

  if (tool === null) {
    return Response.json(CAPABILITY);
  }

  const ip = clientIp(req);
  const rl = rateLimit(`energy:${ip}`, 30, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 30 calls per minute; retry after ${rl.retryAfterSec}s`);

  if (tool === "solar") {
    const latP = parseCoord(p.get("lat"), "lat");
    if (!latP.ok) return jsonError(400, latP.message);
    const lonP = parseCoord(p.get("lon"), "lon");
    if (!lonP.ok) return jsonError(400, lonP.message);
    const lat = latP.value;
    const lon = lonP.value;
    if (lat < -90 || lat > 90) return jsonError(400, `lat out of range: ${lat} (valid -90..90)`);
    if (lon < -180 || lon > 180) return jsonError(400, `lon out of range: ${lon} (valid -180..180)`);
    const dateStr = p.get("date") ?? new Date().toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return jsonError(400, `date must be YYYY-MM-DD: ${dateStr}`);
    const stepP = parseIntParam(p.get("step"), "step", 1, 60, 10);
    if (!stepP.ok) return jsonError(400, stepP.message);
    const key = `solar:${lat.toFixed(3)},${lon.toFixed(3)},${dateStr},${stepP.value}`;
    const cached = cacheGet(key);
    if (cached) return Response.json({ ...cached, cached: true });
    try {
      const out = solarPayload(lat, lon, dateStr, stepP.value);
      cacheSet(key, out, 6 * 3600 * 1000);
      return Response.json({ ...out, cached: false });
    } catch (e) {
      return jsonError(400, e instanceof Error ? e.message : String(e));
    }
  }

  if (tool === "wind") {
    const latP = parseCoord(p.get("lat"), "lat");
    if (!latP.ok) return jsonError(400, latP.message);
    const lonP = parseCoord(p.get("lon"), "lon");
    if (!lonP.ok) return jsonError(400, lonP.message);
    const lat = latP.value;
    const lon = lonP.value;
    if (lat < -90 || lat > 90) return jsonError(400, `lat out of range: ${lat} (valid -90..90)`);
    if (lon < -180 || lon > 180) return jsonError(400, `lon out of range: ${lon} (valid -180..180)`);
    const daysP = parseIntParam(p.get("days"), "days", 1, 7, 3);
    if (!daysP.ok) return jsonError(400, daysP.message);
    const sectorsP = parseIntParam(p.get("sectors"), "sectors", 8, 16, 8);
    if (!sectorsP.ok) return jsonError(400, sectorsP.message);
    if (sectorsP.value !== 8 && sectorsP.value !== 16) {
      return jsonError(400, `sectors must be 8 or 16, got ${sectorsP.value}`);
    }
    const key = `wind:${lat.toFixed(2)},${lon.toFixed(2)},${daysP.value},${sectorsP.value}`;
    const cached = cacheGet(key);
    if (cached) return Response.json({ ...cached, cached: true });
    try {
      const wind = await fetchWindHourly(lat, lon, daysP.value);
      const rose = buildWindRose(
        wind.rows.map((r) => r.speedMs),
        wind.rows.map((r) => r.dirDeg),
        { sectors: sectorsP.value === 16 ? 16 : 8 }
      );
      const out: Record<string, unknown> = {
        tool: "wind",
        lat: wind.lat,
        lon: wind.lon,
        days: wind.days,
        sectors: sectorsP.value,
        rows: wind.rows,
        nulls: wind.nulls,
        rose,
        source: wind.source,
        attribution: wind.attribution,
        fetchedAt: wind.fetchedAt,
      };
      cacheSet(key, out, 15 * 60 * 1000);
      return Response.json({ ...out, cached: false });
    } catch (e) {
      return jsonError(502, e instanceof Error ? e.message : String(e), { attribution: WIND_ATTRIBUTION });
    }
  }

  if (tool === "terrain") {
    const lat1P = parseCoord(p.get("lat1"), "lat1");
    if (!lat1P.ok) return jsonError(400, lat1P.message);
    const lon1P = parseCoord(p.get("lon1"), "lon1");
    if (!lon1P.ok) return jsonError(400, lon1P.message);
    const lat2P = parseCoord(p.get("lat2"), "lat2");
    if (!lat2P.ok) return jsonError(400, lat2P.message);
    const lon2P = parseCoord(p.get("lon2"), "lon2");
    if (!lon2P.ok) return jsonError(400, lon2P.message);
    const countP = parseIntParam(p.get("count"), "count", 2, 24, 10);
    if (!countP.ok) return jsonError(400, countP.message);
    const sourceRaw = p.get("source") ?? "auto";
    if (sourceRaw !== "auto" && sourceRaw !== "usgs-epqs" && sourceRaw !== "open-meteo") {
      return jsonError(400, `source must be "auto", "usgs-epqs" or "open-meteo", got ${sourceRaw}`);
    }
    const start = { lat: lat1P.value, lon: lon1P.value };
    const end = { lat: lat2P.value, lon: lon2P.value };
    const key = `terrain:${start.lat.toFixed(4)},${start.lon.toFixed(4)},${end.lat.toFixed(4)},${end.lon.toFixed(4)},${countP.value},${sourceRaw}`;
    const cached = cacheGet(key);
    if (cached) return Response.json({ ...cached, cached: true });
    try {
      const elev = await fetchElevationProfile(start, end, countP.value, sourceRaw as ElevationSource);
      const line: LatLon[] = [start, end];
      const profile = terrainProfile(line, elev.samples, { interp: "nearest", steps: countP.value });
      const out: Record<string, unknown> = {
        tool: "terrain",
        start,
        end,
        count: countP.value,
        source: elev.source,
        requestedSource: elev.requestedSource,
        attribution: elev.attribution,
        fetchedAt: elev.fetchedAt,
        notes: elev.notes,
        samples: elev.samples,
        profile,
      };
      cacheSet(key, out, 3600 * 1000);
      return Response.json({ ...out, cached: false });
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      return jsonError(502, message, {
        attribution: sourceRaw === "open-meteo" ? OM_ELEVATION_ATTRIBUTION : USGS_ELEVATION_ATTRIBUTION,
      });
    }
  }

  return jsonError(400, `unknown tool: ${tool} (valid GET tools: solar, wind, terrain)`);
}

function asLatLonArray(v: unknown, label: string): LatLon[] {
  if (!Array.isArray(v)) throw new Error(`${label} must be an array, got ${typeof v}`);
  return v.map((r, i) => {
    const o = r as Record<string, unknown>;
    if (typeof o.lat !== "number" || typeof o.lon !== "number") {
      throw new Error(`${label}[${i}] must carry numeric lat and lon, got ${JSON.stringify(r).slice(0, 120)}`);
    }
    return { lat: o.lat, lon: o.lon };
  });
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`energy:${ip}`, 30, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 30 calls per minute; retry after ${rl.retryAfterSec}s`);

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch (e) {
    return jsonError(400, `invalid JSON body: ${e instanceof Error ? e.message : String(e)}`);
  }
  const tool = body.tool;
  try {
    if (tool === "voronoi") {
      const sitesRaw = body.sites;
      if (!Array.isArray(sitesRaw) || sitesRaw.length === 0) {
        return jsonError(400, "sites must be a non-empty array of {name?, lat, lon}");
      }
      const sites: VoronoiSite[] = sitesRaw.map((r, i) => {
        const o = r as Record<string, unknown>;
        if (typeof o.lat !== "number" || typeof o.lon !== "number") {
          throw new Error(`sites[${i}] must carry numeric lat and lon, got ${JSON.stringify(r).slice(0, 120)}`);
        }
        return { name: typeof o.name === "string" && o.name.trim() !== "" ? o.name : undefined, lat: o.lat, lon: o.lon };
      });
      const loads: LatLon[] = body.loads === undefined ? [] : asLatLonArray(body.loads, "loads");
      let bbox: VoronoiBBox | undefined;
      if (body.bbox !== undefined) {
        const b = body.bbox as Record<string, unknown>;
        if (
          typeof b.minLat !== "number" ||
          typeof b.maxLat !== "number" ||
          typeof b.minLon !== "number" ||
          typeof b.maxLon !== "number"
        ) {
          throw new Error(`bbox must carry numeric minLat, maxLat, minLon, maxLon, got ${JSON.stringify(b).slice(0, 160)}`);
        }
        bbox = { minLat: b.minLat, maxLat: b.maxLat, minLon: b.minLon, maxLon: b.maxLon };
      }
      const result = voronoiCatchments(sites, loads, bbox);
      return Response.json({ tool: "voronoi", ...result });
    }
    if (tool === "demand") {
      const zonesRaw = body.zones;
      if (!Array.isArray(zonesRaw) || zonesRaw.length === 0) {
        return jsonError(400, "zones must be a non-empty array of {name, polygon, population, perCapitaW}");
      }
      const zones: DemandZone[] = zonesRaw.map((r, i) => {
        const o = r as Record<string, unknown>;
        if (typeof o.name !== "string" || typeof o.population !== "number" || typeof o.perCapitaW !== "number") {
          throw new Error(
            `zones[${i}] must carry name (string), population and perCapitaW (numbers), got ${JSON.stringify(r).slice(0, 160)}`
          );
        }
        const polygon: LatLon[] = asLatLonArray(o.polygon, `zones[${i}].polygon`);
        return { name: o.name, polygon, population: o.population, perCapitaW: o.perCapitaW };
      });
      const result = demandProxyZones(zones, {
        loadFactor: typeof body.loadFactor === "number" ? body.loadFactor : undefined,
        diversityFactor: typeof body.diversityFactor === "number" ? body.diversityFactor : undefined,
      });
      return Response.json({ tool: "demand", ...result });
    }
    if (tool === "sinuosity") {
      const points = asLatLonArray(body.points, "points");
      const result = corridorSinuosity(points);
      return Response.json({ tool: "sinuosity", ...result });
    }
    return jsonError(400, `unknown tool: ${String(tool)} (valid POST tools: voronoi, demand, sinuosity)`);
  } catch (e) {
    return jsonError(400, e instanceof Error ? e.message : String(e));
  }
}
