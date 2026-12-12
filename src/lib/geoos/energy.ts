// GEO OS energy: department Z tools. Six real capabilities, no mock data:
//   1. NOAA solar position + clear-sky irradiance (declination, equation of
//      time, hour angle, Kasten-Young air mass, Meinel beam + Haurwitz global,
//      daily clear-sky insolation integrated on a solar-day window).
//   2. Wind rose construction from Open-Meteo hourly wind speed/direction
//      (keyless API) with 8 or 16 sectors, honest calm and invalid handling.
//   3. Substation catchment assignment via in-house Voronoi cells
//      (half-plane clipped polygons in a local flat-earth meter space).
//   4. Corridor sinuosity index for transmission alignments (haversine).
//   5. Terrain profile sampling along a line from DEM elevation samples with
//      nearest or IDW interpolation and a max gradient flag.
//   6. Energy demand proxy zones from polygon area and population weights.
// Real fetchers (USGS 3DEP point elevations, Open-Meteo forecast wind and
// Copernicus DEM elevations) surface upstream failures verbatim and never
// fabricate data on failure.
import { fetchJsonVerbose } from "./http";

export const EARTH_RADIUS_M = 6371008.8;
export const M_PER_DEG_LAT = 110540;
export const M_PER_DEG_LON_EQUATOR = 111320;
export const SOLAR_CONSTANT_W_M2 = 1367;
export const SOLAR_MODEL_NOTE =
  "solar position: NOAA Global Monitoring Division solar geometry equations (fractional year declination and equation of time; the fractional-year series carries up to about 0.25 deg of declination phase error in leap years, published model behavior, not an implementation bug); clear-sky beam: Meinel and Meinel 1976 (1367 * 0.7^(AM^0.678)); clear-sky global horizontal: Haurwitz 1985 (1098 * cos(z) * exp(-0.057/cos(z))); diffuse is the residual of the two published models, clipped at 0; no external data is fetched for solar math";
export const WIND_SOURCE = "open-meteo-forecast";
export const WIND_ATTRIBUTION = "Wind data by Open-Meteo.com (CC BY 4.0), hourly wind_speed_10m and wind_direction_10m";
const WIND_URL = "https://api.open-meteo.com/v1/forecast";
const OM_ELEVATION_URL = "https://api.open-meteo.com/v1/elevation";
const USGS_EPQS_URL = "https://epqs.nationalmap.gov/v1/json";
export const OM_ELEVATION_ATTRIBUTION = "Elevations by Open-Meteo.com from Copernicus DEM GLO-90 (90 m)";
export const USGS_ELEVATION_ATTRIBUTION = "Elevations by USGS 3DEP Elevation Point Query Service (1 m source)";
export const VORONOI_METHOD_NOTE =
  "Euclidean Voronoi cells built by half-plane clipping in a local flat-earth meter space (M_PER_DEG_LAT m per degree latitude, M_PER_DEG_LON_EQUATOR * cos(latMid) m per degree longitude), clipped to the bounding box; duplicate sites are dropped keeping the first; load assignment ties break to the lowest site index; valid at city scale";
export const DEMAND_METHOD_NOTE =
  "peak demand proxy allocation: population x per-capita watts x diversity factor; average load = peak x load factor; annual energy = average load x 8760 h; areas are planar shoelace areas of the supplied polygons in a local meter space; this is a deterministic allocation, not a forecast";

export type LatLon = { lat: number; lon: number };

function finite(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function deg2rad(d: number): number {
  return (d * Math.PI) / 180;
}

function rad2deg(r: number): number {
  return (r * 180) / Math.PI;
}

function normalizeDeg(d: number): number {
  return ((d % 360) + 360) % 360;
}

function haversineM(a: LatLon, b: LatLon): number {
  const dLat = deg2rad(b.lat - a.lat);
  const dLon = deg2rad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(a.lat)) * Math.cos(deg2rad(b.lat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}
export { haversineM };

// ---------------------------------------------------------------------------
// 1. Solar position and clear-sky irradiance (NOAA solar geometry)
// ---------------------------------------------------------------------------

function parseDateUtc(dateUtcIso: string): Date {
  const d = new Date(dateUtcIso);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`invalid UTC ISO timestamp: ${dateUtcIso}`);
  }
  return d;
}

function dayOfYearUtc(d: Date): number {
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.floor((d.getTime() - start) / 86400000) + 1;
}

// NOAA fractional-year gamma, then declination (radians to degrees). Window
// checked against the NOAA published table: Feb 11 about -14.1 deg, Nov 3
// about -15.1 deg, June solstice peak about +23.44 deg.
export function solarDeclinationDeg(dateUtcIso: string): number {
  const d = parseDateUtc(dateUtcIso);
  const doy = dayOfYearUtc(d);
  const hours = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
  const gamma = (2 * Math.PI * (doy - 1 + (hours - 12) / 24)) / 365;
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  return rad2deg(decl);
}

// NOAA equation of time in minutes (apparent solar time minus mean solar
// time under the NOAA sign convention: negative in February, positive in
// early November).
export function equationOfTimeMinutes(dateUtcIso: string): number {
  const d = parseDateUtc(dateUtcIso);
  const doy = dayOfYearUtc(d);
  const hours = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
  const gamma = (2 * Math.PI * (doy - 1 + (hours - 12) / 24)) / 365;
  return (
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma))
  );
}

export type SolarPosition = {
  dateUtc: string;
  dayOfYear: number;
  declinationDeg: number;
  eqTimeMin: number;
  hourAngleDeg: number;
  trueSolarTimeMin: number;
  solarZenithDeg: number;
  solarElevationDeg: number;
  solarAzimuthDeg: number;
  sunUp: boolean;
};

// NOAA solar position for one UTC instant. Azimuth is degrees clockwise from
// north (NOAA appendix convention). trueSolarTime = UTC minutes + eqtime +
// 4 * longitude (timezone offset 0 because input is a UTC instant).
export function solarPosition(dateUtcIso: string, latDeg: number, lonDeg: number): SolarPosition {
  if (!finite(latDeg) || latDeg < -90 || latDeg > 90) {
    throw new Error(`latitude out of range: ${latDeg} (valid -90..90)`);
  }
  if (!finite(lonDeg) || lonDeg < -180 || lonDeg > 180) {
    throw new Error(`longitude out of range: ${lonDeg} (valid -180..180)`);
  }
  const d = parseDateUtc(dateUtcIso);
  const decl = solarDeclinationDeg(dateUtcIso);
  const eq = equationOfTimeMinutes(dateUtcIso);
  const utcMinutes = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
  const tst = utcMinutes + eq + 4 * lonDeg;
  const ha = tst / 4 - 180;
  const latR = deg2rad(latDeg);
  const declR = deg2rad(decl);
  const haR = deg2rad(ha);
  const cosZen = Math.min(1, Math.max(-1, Math.sin(latR) * Math.sin(declR) + Math.cos(latR) * Math.cos(declR) * Math.cos(haR)));
  const zenith = rad2deg(Math.acos(cosZen));
  const az = rad2deg(Math.atan2(Math.sin(haR), Math.cos(haR) * Math.sin(latR) - Math.tan(declR) * Math.cos(latR)));
  const azimuth = normalizeDeg(az + 180);
  return {
    dateUtc: d.toISOString(),
    dayOfYear: dayOfYearUtc(d),
    declinationDeg: decl,
    eqTimeMin: eq,
    hourAngleDeg: ha,
    trueSolarTimeMin: tst,
    solarZenithDeg: zenith,
    solarElevationDeg: 90 - zenith,
    solarAzimuthDeg: azimuth,
    sunUp: zenith < 90,
  };
}

// Local solar noon for the given UTC calendar date and longitude (minutes of
// UTC after midnight), single self-consistent pass over the NOAA equations
// (error against a full iteration is below one minute).
export function solarNoonUtcMinutes(dateStr: string, lonDeg: number): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) throw new Error(`date must be YYYY-MM-DD: ${dateStr}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const da = Number(m[3]);
  const noonIso = new Date(Date.UTC(y, mo - 1, da, 12, 0, 0)).toISOString();
  const eq = equationOfTimeMinutes(noonIso);
  return 720 - eq - 4 * lonDeg;
}

export function solarNoonUtcIso(dateStr: string, lonDeg: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) throw new Error(`date must be YYYY-MM-DD: ${dateStr}`);
  const base = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(base + Math.round(solarNoonUtcMinutes(dateStr, lonDeg) * 60000)).toISOString();
}

// Kasten and Young (1989) relative optical air mass; null when the sun is
// below the horizon (zenith > 90) because the formula is undefined there.
export function airMassKastenYoung(zenithDeg: number): number | null {
  if (!finite(zenithDeg) || zenithDeg < 0 || zenithDeg > 90) return null;
  const cosZ = Math.cos(deg2rad(zenithDeg));
  return 1 / (cosZ + 0.50572 * Math.pow(96.07995 - zenithDeg, -1.6364));
}

export type ClearSky = {
  sunUp: boolean;
  dni: number;
  ghi: number;
  dhi: number;
  airMass: number | null;
  note: string;
};

// Clear-sky irradiance at a given solar zenith angle. Beam from Meinel and
// Meinel (1976), global horizontal from Haurwitz (1985); the two published
// models are composed here and the diffuse is their residual, clipped at 0
// (the residual is small and can go slightly negative at low sun). Below the
// horizon every value is an honest 0 because no clear-sky model applies.
export function clearSkyIrradiance(zenithDeg: number): ClearSky {
  if (!finite(zenithDeg) || zenithDeg < 0) {
    throw new Error(`zenith angle must be a finite number >= 0, got ${zenithDeg}`);
  }
  if (zenithDeg >= 90) {
    return {
      sunUp: false,
      dni: 0,
      ghi: 0,
      dhi: 0,
      airMass: null,
      note: "sun below horizon: clear-sky models not applicable, zeros are honest zeros",
    };
  }
  const cosZ = Math.cos(deg2rad(zenithDeg));
  const am = airMassKastenYoung(zenithDeg) as number;
  const dni = SOLAR_CONSTANT_W_M2 * Math.pow(0.7, Math.pow(am, 0.678));
  const ghi = 1098 * cosZ * Math.exp(-0.057 / cosZ);
  const dhi = Math.max(0, ghi - dni * cosZ);
  return { sunUp: true, dni, ghi, dhi, airMass: am, note: SOLAR_MODEL_NOTE };
}

export type InsolationResult = {
  dateStr: string;
  latDeg: number;
  lonDeg: number;
  totalWhPerM2: number;
  sunUpHours: number;
  stepMinutes: number;
  solarNoonUtcIso: string;
  note: string;
};

// Daily clear-sky insolation: Haurwitz GHI integrated at step midpoints over
// the 24-hour solar-day window centered on local solar noon (correct at any
// longitude, unlike a fixed UTC-day window). Deterministic.
export function dailyClearSkyInsolation(dateStr: string, latDeg: number, lonDeg: number, stepMinutes = 10): InsolationResult {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!m) throw new Error(`date must be YYYY-MM-DD: ${dateStr}`);
  if (!finite(stepMinutes) || stepMinutes < 1 || stepMinutes > 60) {
    throw new Error(`stepMinutes must be between 1 and 60, got ${stepMinutes}`);
  }
  const base = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const noonMs = base + solarNoonUtcMinutes(dateStr, lonDeg) * 60000;
  const steps = Math.round((24 * 60) / stepMinutes);
  const stepMs = stepMinutes * 60000;
  let total = 0;
  let sunSteps = 0;
  for (let i = 0; i < steps; i++) {
    const t = new Date(noonMs - 12 * 3600000 + (i + 0.5) * stepMs).toISOString();
    const pos = solarPosition(t, latDeg, lonDeg);
    if (pos.sunUp) {
      sunSteps += 1;
      total += clearSkyIrradiance(pos.solarZenithDeg).ghi * (stepMinutes / 60);
    }
  }
  return {
    dateStr,
    latDeg,
    lonDeg,
    totalWhPerM2: total,
    sunUpHours: (sunSteps * stepMinutes) / 60,
    stepMinutes,
    solarNoonUtcIso: solarNoonUtcIso(dateStr, lonDeg),
    note: "solar-day window centered on local solar noon; Haurwitz clear-sky GHI integrated at step midpoints",
  };
}

// ---------------------------------------------------------------------------
// 2. Wind rose from Open-Meteo hourly wind speed and direction
// ---------------------------------------------------------------------------

export type WindRoseOptions = { sectors?: 8 | 16; calmThresholdMs?: number };
export type WindSector = {
  centerDeg: number;
  fromDeg: number;
  toDeg: number;
  count: number;
  frequencyPct: number;
  meanSpeedMs: number | null;
  maxSpeedMs: number | null;
  meanDirectionDeg: number | null;
};
export type WindRose = {
  sectors: WindSector[];
  sectorSpanDeg: number;
  rows: number;
  validTotal: number;
  calmCount: number;
  calmPct: number;
  invalidCount: number;
  noDirectionCount: number;
  noSpeedCount: number;
  overallMeanSpeedMs: number | null;
  overallMaxSpeedMs: number | null;
  calmThresholdMs: number;
  note: string;
};

// Sector binning convention: sector i (centered at i * span) covers
// [i*span - span/2, i*span + span/2) with wrap-around, so 22.5 deg with 8
// sectors belongs to NE, not N. Calms (speed < threshold) are counted
// separately and excluded from sector bins; rows with null direction or null
// speed are counted as invalid, never silently dropped. Sector frequencies
// plus the calm percentage sum to 100 percent of valid rows.
export function buildWindRose(speeds: (number | null)[], dirs: (number | null)[], opts: WindRoseOptions = {}): WindRose {
  if (speeds.length !== dirs.length) {
    throw new Error(`wind rose input mismatch: ${speeds.length} speeds vs ${dirs.length} directions`);
  }
  const sectors = opts.sectors ?? 8;
  if (sectors !== 8 && sectors !== 16) {
    throw new Error(`sectors must be 8 or 16, got ${sectors}`);
  }
  const calmThresholdMs = opts.calmThresholdMs ?? 0.5;
  if (!finite(calmThresholdMs) || calmThresholdMs <= 0) {
    throw new Error(`calmThresholdMs must be a positive finite number, got ${calmThresholdMs}`);
  }
  const span = 360 / sectors;
  const counts = new Array<number>(sectors).fill(0);
  const speedSums = new Array<number>(sectors).fill(0);
  const speedMaxes = new Array<number>(sectors).fill(0);
  const sinSums = new Array<number>(sectors).fill(0);
  const cosSums = new Array<number>(sectors).fill(0);
  let calm = 0;
  let noDir = 0;
  let noSpeed = 0;
  let validSpeedSum = 0;
  let validSpeedCount = 0;
  let validSpeedMax = 0;

  for (let i = 0; i < speeds.length; i++) {
    const s = speeds[i];
    const d = dirs[i];
    if (!finite(d)) {
      noDir += 1;
      continue;
    }
    if (!finite(s) || (s as number) < 0) {
      noSpeed += 1;
      continue;
    }
    const sp = s as number;
    validSpeedSum += sp;
    validSpeedCount += 1;
    if (sp > validSpeedMax) validSpeedMax = sp;
    if (sp < calmThresholdMs) {
      calm += 1;
      continue;
    }
    const idx = Math.floor((normalizeDeg(d + span / 2) % 360) / span) % sectors;
    counts[idx] += 1;
    speedSums[idx] += sp;
    if (sp > speedMaxes[idx]) speedMaxes[idx] = sp;
    const r = deg2rad(d);
    sinSums[idx] += Math.sin(r);
    cosSums[idx] += Math.cos(r);
  }

  const validTotal = speeds.length - noDir - noSpeed;
  const sectorsOut: WindSector[] = [];
  for (let i = 0; i < sectors; i++) {
    const center = i * span;
    const meanDir =
      counts[i] > 0 ? normalizeDeg(rad2deg(Math.atan2(sinSums[i] / counts[i], cosSums[i] / counts[i]))) : null;
    sectorsOut.push({
      centerDeg: center,
      fromDeg: normalizeDeg(center - span / 2),
      toDeg: normalizeDeg(center + span / 2),
      count: counts[i],
      frequencyPct: validTotal > 0 ? (counts[i] / validTotal) * 100 : 0,
      meanSpeedMs: counts[i] > 0 ? speedSums[i] / counts[i] : null,
      maxSpeedMs: counts[i] > 0 ? speedMaxes[i] : null,
      meanDirectionDeg: meanDir,
    });
  }

  return {
    sectors: sectorsOut,
    sectorSpanDeg: span,
    rows: speeds.length,
    validTotal,
    calmCount: calm,
    calmPct: validTotal > 0 ? (calm / validTotal) * 100 : 0,
    invalidCount: noDir + noSpeed,
    noDirectionCount: noDir,
    noSpeedCount: noSpeed,
    overallMeanSpeedMs: validSpeedCount > 0 ? validSpeedSum / validSpeedCount : null,
    overallMaxSpeedMs: validSpeedCount > 0 ? validSpeedMax : null,
    calmThresholdMs,
    note:
      "directions are meteorological FROM directions; sector i covers [center - span/2, center + span/2) with wrap; calms are excluded from sectors and reported separately; rows with null direction or null speed are invalid, never dropped silently",
  };
}

export type WindHourlyRow = { time: string; speedMs: number | null; dirDeg: number | null };
export type WindHourlyData = {
  lat: number;
  lon: number;
  days: number;
  rows: WindHourlyRow[];
  nulls: { speed: number; direction: number };
  source: typeof WIND_SOURCE;
  attribution: string;
  fetchedAt: string;
};

type RawWind = {
  latitude?: number;
  longitude?: number;
  hourly?: Record<string, (string | number | null)[]>;
};

function numOrNull(v: unknown): number | null {
  return finite(v) ? (v as number) : null;
}

function strOrNull(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function withTimeout<T>(p: Promise<T>, label: string): Promise<T> {
  const TIMEOUT_MS = 15_000;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  const guard = new Promise<never>((_, reject) => {
    ac.signal.addEventListener(
      "abort",
      () => reject(new Error(`upstream timeout after ${TIMEOUT_MS}ms (${label} unreachable or stalled)`)),
      { once: true }
    );
  });
  return Promise.race([p, guard]).finally(() => clearTimeout(timer));
}

// Real hourly wind series from the Open-Meteo forecast API (keyless). Upstream
// failures (HTTP errors, quota blocks, timeouts) propagate verbatim.
export async function fetchWindHourly(lat: number, lon: number, days = 3): Promise<WindHourlyData> {
  if (!finite(lat) || lat < -90 || lat > 90) throw new Error(`latitude out of range: ${lat} (valid -90..90)`);
  if (!finite(lon) || lon < -180 || lon > 180) throw new Error(`longitude out of range: ${lon} (valid -180..180)`);
  if (!finite(days) || days < 1 || days > 7 || Math.floor(days) !== days) {
    throw new Error(`days must be an integer between 1 and 7, got ${days}`);
  }
  const url =
    `${WIND_URL}?latitude=${lat}&longitude=${lon}` +
    `&hourly=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&forecast_days=${days}&timezone=UTC`;
  const raw = (await withTimeout(fetchJsonVerbose(url), "api.open-meteo.com")) as RawWind;
  const time = (raw.hourly?.time as string[] | undefined) ?? [];
  const sp = raw.hourly?.wind_speed_10m ?? [];
  const dir = raw.hourly?.wind_direction_10m ?? [];
  const rows: WindHourlyRow[] = time.map((t, i) => ({
    time: strOrNull(t) ?? "",
    speedMs: numOrNull(sp[i]),
    dirDeg: numOrNull(dir[i]),
  }));
  let nullSpeed = 0;
  let nullDir = 0;
  for (const r of rows) {
    if (r.speedMs === null) nullSpeed += 1;
    if (r.dirDeg === null) nullDir += 1;
  }
  return {
    lat: finite(raw.latitude) ? (raw.latitude as number) : lat,
    lon: finite(raw.longitude) ? (raw.longitude as number) : lon,
    days,
    rows,
    nulls: { speed: nullSpeed, direction: nullDir },
    source: WIND_SOURCE,
    attribution: WIND_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 3. Substation catchment assignment (in-house Voronoi on small point sets)
// ---------------------------------------------------------------------------

export type VoronoiSite = { name?: string; lat: number; lon: number };
export type VoronoiBBox = { minLat: number; maxLat: number; minLon: number; maxLon: number };
export type VoronoiCell = {
  name: string;
  lat: number;
  lon: number;
  cellPolygon: LatLon[];
  areaM2: number;
  loadCount: number;
  loadIndexes: number[];
};
export type VoronoiResult = {
  sites: VoronoiCell[];
  ties: number;
  notes: string[];
  methodNote: string;
};

function meterXy(lat: number, lon: number, latMid: number, lonMid: number, lonScale: number): [number, number] {
  return [(lon - lonMid) * lonScale, (lat - latMid) * M_PER_DEG_LAT];
}

function xyLatLon(x: number, y: number, latMid: number, lonMid: number, lonScale: number): LatLon {
  return { lat: latMid + y / M_PER_DEG_LAT, lon: lonMid + x / lonScale };
}

function shoelaceAreaXY(poly: [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    sum += x1 * y2 - x2 * y1;
  }
  return Math.abs(sum) / 2;
}

// Sutherland-Hodgman clip of polygon against the half plane n.x <= c.
function clipHalfPlane(poly: [number, number][], nx: number, ny: number, c: number): [number, number][] {
  const out: [number, number][] = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % n];
    const dp = nx * p[0] + ny * p[1] - c;
    const dq = nx * q[0] + ny * q[1] - c;
    if (dp <= 0) out.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
      const t = dp / (dp - dq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return out;
}

// Voronoi partition of the bbox among the sites, plus nearest-site load
// assignment. Duplicate sites (same position to 9 decimals) are dropped
// keeping the first; a site outside the bbox is a verbatim error because the
// partition would not cover it honestly.
export function voronoiCatchments(sites: VoronoiSite[], loads: LatLon[], bbox?: VoronoiBBox): VoronoiResult {
  if (!Array.isArray(sites) || sites.length === 0) {
    throw new Error(`voronoi catchments need at least 1 site, got ${sites?.length ?? 0}`);
  }
  const notes: string[] = [];
  for (const [i, s] of sites.entries()) {
    if (!finite(s.lat) || !finite(s.lon)) {
      throw new Error(`site ${s.name ?? i} has non-finite coordinates: ${s.lat}, ${s.lon}`);
    }
  }
  let box = bbox ?? null;
  if (box) {
    if (!(box.maxLat > box.minLat && box.maxLon > box.minLon)) {
      throw new Error(`bbox must satisfy maxLat > minLat and maxLon > minLon: ${JSON.stringify(box)}`);
    }
  } else {
    const all = [...sites, ...loads];
    const minLat = Math.min(...all.map((p) => p.lat));
    const maxLat = Math.max(...all.map((p) => p.lat));
    const minLon = Math.min(...all.map((p) => p.lon));
    const maxLon = Math.max(...all.map((p) => p.lon));
    const padLat = Math.max(0.01, (maxLat - minLat) * 0.1);
    const padLon = Math.max(0.01, (maxLon - minLon) * 0.1);
    box = { minLat: minLat - padLat, maxLat: maxLat + padLat, minLon: minLon - padLon, maxLon: maxLon + padLon };
    notes.push("bbox auto-derived from sites and loads with a 10 percent pad");
  }
  for (const [i, s] of sites.entries()) {
    if (s.lat < box.minLat || s.lat > box.maxLat || s.lon < box.minLon || s.lon > box.maxLon) {
      throw new Error(`site ${s.name ?? i} (${s.lat}, ${s.lon}) lies outside bbox ${JSON.stringify(box)}`);
    }
  }
  // dedupe by rounded position
  const seen = new Map<string, number>();
  const uniq: { name: string; lat: number; lon: number }[] = [];
  let dupes = 0;
  for (const [i, s] of sites.entries()) {
    const key = `${s.lat.toFixed(9)},${s.lon.toFixed(9)}`;
    if (seen.has(key)) {
      dupes += 1;
      continue;
    }
    seen.set(key, i);
    uniq.push({ name: s.name ?? `S${uniq.length + 1}`, lat: s.lat, lon: s.lon });
  }
  if (dupes > 0) notes.push(`${dupes} duplicate site(s) dropped, first occurrence kept`);

  const latMid = (box.minLat + box.maxLat) / 2;
  const lonMid = (box.minLon + box.maxLon) / 2;
  const lonScale = M_PER_DEG_LON_EQUATOR * Math.cos(deg2rad(latMid));
  const rect: [number, number][] = [
    [(box.minLon - lonMid) * lonScale, (box.minLat - latMid) * M_PER_DEG_LAT],
    [(box.maxLon - lonMid) * lonScale, (box.minLat - latMid) * M_PER_DEG_LAT],
    [(box.maxLon - lonMid) * lonScale, (box.maxLat - latMid) * M_PER_DEG_LAT],
    [(box.minLon - lonMid) * lonScale, (box.maxLat - latMid) * M_PER_DEG_LAT],
  ];

  const cells = uniq.map((a) => {
    const [ax, ay] = meterXy(a.lat, a.lon, latMid, lonMid, lonScale);
    let poly = rect;
    for (const b of uniq) {
      if (b === a) continue;
      const [bx, by] = meterXy(b.lat, b.lon, latMid, lonMid, lonScale);
      poly = clipHalfPlane(poly, bx - ax, by - ay, ((bx * bx + by * by) - (ax * ax + ay * ay)) / 2);
    }
    // drop consecutive duplicate vertices (within 1e-9 m)
    const clean: [number, number][] = [];
    for (const v of poly) {
      const last = clean[clean.length - 1];
      if (last && Math.abs(last[0] - v[0]) < 1e-9 && Math.abs(last[1] - v[1]) < 1e-9) continue;
      clean.push(v);
    }
    if (clean.length >= 2) {
      const first = clean[0];
      const last = clean[clean.length - 1];
      if (Math.abs(first[0] - last[0]) < 1e-9 && Math.abs(first[1] - last[1]) < 1e-9) clean.pop();
    }
    return {
      site: a,
      polyXY: clean,
      areaM2: clean.length >= 3 ? shoelaceAreaXY(clean) : 0,
    };
  });

  let ties = 0;
  let outsideLoads = 0;
  const loadCounts = new Array<number>(cells.length).fill(0);
  const loadIndexes: number[][] = cells.map(() => []);
  for (const [li, p] of loads.entries()) {
    if (!finite(p.lat) || !finite(p.lon)) {
      throw new Error(`load ${li} has non-finite coordinates: ${p.lat}, ${p.lon}`);
    }
    if (p.lat < box.minLat || p.lat > box.maxLat || p.lon < box.minLon || p.lon > box.maxLon) outsideLoads += 1;
    const [px, py] = meterXy(p.lat, p.lon, latMid, lonMid, lonScale);
    const dists = cells.map((c) => {
      const [sx, sy] = meterXy(c.site.lat, c.site.lon, latMid, lonMid, lonScale);
      return Math.sqrt((px - sx) * (px - sx) + (py - sy) * (py - sy));
    });
    const bestD = Math.min(...dists);
    // every site within 1e-6 m of the minimum is "tied"; assignment goes to
    // the lowest tied site index so the result is deterministic even when
    // floating-point noise makes near-ties unequal
    const tied = dists.map((d, di) => (d <= bestD + 1e-6 ? di : -1)).filter((di) => di >= 0);
    const best = tied[0];
    if (tied.length > 1) ties += 1;
    loadCounts[best] += 1;
    loadIndexes[best].push(li);
  }
  if (ties > 0) notes.push(`${ties} load point(s) equidistant between sites, assigned to the lowest site index`);
  if (outsideLoads > 0) {
    notes.push(`${outsideLoads} load point(s) outside the bbox; assigned by nearest site anyway`);
  }
  if (uniq.length === 1) notes.push("single distinct site: its cell is the whole bbox");

  return {
    sites: cells.map((c, ci) => ({
      name: c.site.name,
      lat: c.site.lat,
      lon: c.site.lon,
      cellPolygon: c.polyXY.map(([x, y]) => xyLatLon(x, y, latMid, lonMid, lonScale)),
      areaM2: c.areaM2,
      loadCount: loadCounts[ci],
      loadIndexes: loadIndexes[ci],
    })),
    ties,
    notes,
    methodNote: VORONOI_METHOD_NOTE,
  };
}

// Planar shoelace area of a lat/lon ring in a local flat-earth meter space
// with the origin at vertex 0 (documented approximation, city-scale rings).
export function polygonAreaM2(ring: LatLon[]): number {
  if (!Array.isArray(ring) || ring.length < 3) {
    throw new Error(`polygon area needs at least 3 vertices, got ${ring?.length ?? 0}`);
  }
  const lat0 = ring[0].lat;
  const lon0 = ring[0].lon;
  const lonScale = M_PER_DEG_LON_EQUATOR * Math.cos(deg2rad(lat0));
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const ax = (a.lon - lon0) * lonScale;
    const ay = (a.lat - lat0) * M_PER_DEG_LAT;
    const bx = (b.lon - lon0) * lonScale;
    const by = (b.lat - lat0) * M_PER_DEG_LAT;
    sum += ax * by - bx * ay;
  }
  return Math.abs(sum) / 2;
}

// ---------------------------------------------------------------------------
// 4. Corridor sinuosity index for transmission alignments
// ---------------------------------------------------------------------------

export type SinuosityResult = {
  points: number;
  segments: number;
  pathLengthM: number;
  endpointDistanceM: number;
  sinuosity: number | null;
  classification: string;
  maxBearingChangeDeg: number | null;
  note: string;
};

function bearingDeg(a: LatLon, b: LatLon): number {
  const lat1 = deg2rad(a.lat);
  const lat2 = deg2rad(b.lat);
  const dLon = deg2rad(b.lon - a.lon);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return normalizeDeg(rad2deg(Math.atan2(y, x)));
}

export function corridorSinuosity(points: LatLon[]): SinuosityResult {
  if (!Array.isArray(points) || points.length < 2) {
    throw new Error(`corridor sinuosity needs at least 2 points, got ${points?.length ?? 0}`);
  }
  for (const [i, p] of points.entries()) {
    if (!finite(p.lat) || !finite(p.lon)) {
      throw new Error(`point ${i} has non-finite coordinates: ${p.lat}, ${p.lon}`);
    }
  }
  let path = 0;
  const bearings: number[] = [];
  for (let i = 1; i < points.length; i++) {
    path += haversineM(points[i - 1], points[i]);
    bearings.push(bearingDeg(points[i - 1], points[i]));
  }
  const endpointDistance = haversineM(points[0], points[points.length - 1]);
  const closed = endpointDistance < 1e-6;
  const sinuosity = closed ? null : path / endpointDistance;
  let classification = "undefined (closed loop)";
  if (sinuosity !== null) {
    if (sinuosity <= 1.000001) classification = "straight";
    else if (sinuosity <= 1.02) classification = "near straight";
    else if (sinuosity <= 1.15) classification = "gently sinuous";
    else if (sinuosity <= 1.4) classification = "sinuous";
    else classification = "strongly sinuous";
  }
  let maxBearingChange: number | null = null;
  for (let i = 1; i < bearings.length; i++) {
    const d = Math.abs(bearings[i] - bearings[i - 1]);
    const change = Math.min(d, 360 - d);
    if (maxBearingChange === null || change > maxBearingChange) maxBearingChange = change;
  }
  return {
    points: points.length,
    segments: points.length - 1,
    pathLengthM: path,
    endpointDistanceM: endpointDistance,
    sinuosity,
    classification,
    maxBearingChangeDeg: maxBearingChange,
    note: closed
      ? "coincident endpoints (closed loop): sinuosity is undefined, path length is still reported"
      : "sinuosity = haversine path length / haversine endpoint distance on the mean Earth radius R = 6371008.8 m",
  };
}

// ---------------------------------------------------------------------------
// 5. Terrain profile sampling along a line from DEM elevation samples
// ---------------------------------------------------------------------------

export type ElevationSample = { lat: number; lon: number; elevM: number };
export type ProfileStep = {
  index: number;
  lat: number;
  lon: number;
  distM: number;
  elevM: number;
  segDistM: number | null;
  gradientPct: number | null;
};
export type TerrainProfile = {
  steps: ProfileStep[];
  totalDistM: number;
  cumUpM: number;
  cumDownM: number;
  maxGradientPct: number | null;
  maxGradientIndex: number | null;
  methodNote: string;
};

export type TerrainProfileOptions = { interp?: "nearest" | "idw"; idwPower?: number; steps?: number };

export function terrainProfile(line: LatLon[], samples: ElevationSample[], opts: TerrainProfileOptions = {}): TerrainProfile {
  if (!Array.isArray(line) || line.length < 2) {
    throw new Error(`terrain profile needs at least 2 line points, got ${line?.length ?? 0}`);
  }
  if (!Array.isArray(samples) || samples.length === 0) {
    throw new Error(`terrain profile needs at least 1 elevation sample, got ${samples?.length ?? 0}`);
  }
  const interp = opts.interp ?? "nearest";
  if (interp !== "nearest" && interp !== "idw") {
    throw new Error(`interp must be "nearest" or "idw", got ${String(interp)}`);
  }
  const idwPower = opts.idwPower ?? 2;
  if (!finite(idwPower) || idwPower <= 0) {
    throw new Error(`idwPower must be a positive finite number, got ${idwPower}`);
  }
  const steps = opts.steps ?? 24;
  if (!finite(steps) || steps < 2 || steps > 400 || Math.floor(steps) !== steps) {
    throw new Error(`steps must be an integer between 2 and 400, got ${steps}`);
  }
  for (const [i, s] of samples.entries()) {
    if (!finite(s.lat) || !finite(s.lon) || !finite(s.elevM)) {
      throw new Error(`elevation sample ${i} has non-finite fields: ${JSON.stringify(s)}`);
    }
  }

  // cumulative haversine chainage along the polyline
  const cum: number[] = [0];
  for (let i = 1; i < line.length; i++) {
    cum.push(cum[i - 1] + haversineM(line[i - 1], line[i]));
  }
  const total = cum[cum.length - 1];

  function positionAt(frac: number): LatLon {
    const target = frac * total;
    for (let i = 1; i < line.length; i++) {
      if (target <= cum[i] || i === line.length - 1) {
        const segLen = cum[i] - cum[i - 1];
        const t = segLen > 0 ? (target - cum[i - 1]) / segLen : 0;
        return {
          lat: line[i - 1].lat + t * (line[i].lat - line[i - 1].lat),
          lon: line[i - 1].lon + t * (line[i].lon - line[i - 1].lon),
        };
      }
    }
    return line[line.length - 1];
  }

  function elevAt(p: LatLon): number {
    const ranked = samples
      .map((s, idx) => ({ idx, d: haversineM(p, s) }))
      .sort((a, b) => a.d - b.d || a.idx - b.idx);
    if (interp === "nearest") {
      return samples[ranked[0].idx].elevM;
    }
    const near = ranked.slice(0, 8);
    if (near[0].d < 0.01) return samples[near[0].idx].elevM;
    let wSum = 0;
    let eSum = 0;
    for (const r of near) {
      const w = 1 / Math.pow(r.d, idwPower);
      wSum += w;
      eSum += w * samples[r.idx].elevM;
    }
    return eSum / wSum;
  }

  const out: ProfileStep[] = [];
  for (let i = 0; i < steps; i++) {
    const frac = steps === 1 ? 0 : i / (steps - 1);
    const p = positionAt(frac);
    const e = elevAt(p);
    const prev = out[i - 1];
    let segDistM: number | null = null;
    let gradientPct: number | null = null;
    if (prev) {
      segDistM = haversineM({ lat: prev.lat, lon: prev.lon }, p);
      if (segDistM > 1e-9) {
        gradientPct = ((e - prev.elevM) / segDistM) * 100;
      }
    }
    out.push({
      index: i,
      lat: p.lat,
      lon: p.lon,
      distM: frac * total,
      elevM: e,
      segDistM,
      gradientPct,
    });
  }

  let cumUp = 0;
  let cumDown = 0;
  let maxGrad: number | null = null;
  let maxIdx: number | null = null;
  for (let i = 1; i < out.length; i++) {
    const g = out[i].gradientPct;
    const sd = out[i].segDistM;
    if (g === null || sd === null || sd <= 0) continue;
    const deltaM = (g / 100) * sd;
    if (deltaM > 0) cumUp += deltaM;
    else cumDown += -deltaM;
    if (maxGrad === null || Math.abs(g) > Math.abs(maxGrad)) {
      maxGrad = g;
      maxIdx = i;
    }
  }

  const methodNote =
    `${interp} interpolation over ${samples.length} DEM samples` +
    (interp === "idw" ? `, inverse distance power ${idwPower} over the 8 nearest samples` : "") +
    `; station positions linearly interpolated along the polyline; distances are haversine on R = ${EARTH_RADIUS_M} m`;

  return {
    steps: out,
    totalDistM: total,
    cumUpM: cumUp,
    cumDownM: cumDown,
    maxGradientPct: maxGrad,
    maxGradientIndex: maxIdx,
    methodNote,
  };
}

// ---------------------------------------------------------------------------
// 6. Energy demand proxy zones from polygon area and population weights
// ---------------------------------------------------------------------------

export type DemandZone = { name: string; polygon: LatLon[]; population: number; perCapitaW: number };
export type DemandZoneResult = {
  name: string;
  areaM2: number;
  population: number;
  densityPerKm2: number;
  perCapitaW: number;
  sharePct: number;
  peakKw: number;
  annualMWh: number;
};
export type DemandResult = {
  zones: DemandZoneResult[];
  totals: { population: number; areaM2: number; peakKw: number; annualMWh: number; sharePct: number };
  loadFactor: number;
  diversityFactor: number;
  methodNote: string;
};

export function demandProxyZones(
  zones: DemandZone[],
  opts: { loadFactor?: number; diversityFactor?: number } = {}
): DemandResult {
  if (!Array.isArray(zones) || zones.length === 0) {
    throw new Error(`demand proxy needs at least 1 zone, got ${zones?.length ?? 0}`);
  }
  const loadFactor = opts.loadFactor ?? 0.65;
  const diversityFactor = opts.diversityFactor ?? 1;
  if (!finite(loadFactor) || loadFactor <= 0 || loadFactor > 1) {
    throw new Error(`loadFactor must be in (0, 1], got ${loadFactor}`);
  }
  if (!finite(diversityFactor) || diversityFactor <= 0 || diversityFactor > 1) {
    throw new Error(`diversityFactor must be in (0, 1], got ${diversityFactor}`);
  }
  for (const [i, z] of zones.entries()) {
    if (typeof z.name !== "string" || z.name.trim() === "") throw new Error(`zone ${i}: name must be a non-empty string`);
    if (!Array.isArray(z.polygon) || z.polygon.length < 3) {
      throw new Error(`zone ${z.name}: polygon needs at least 3 vertices, got ${z.polygon?.length ?? 0}`);
    }
    if (!finite(z.population) || z.population <= 0) {
      throw new Error(`zone ${z.name}: population must be a positive finite number, got ${z.population}`);
    }
    if (!finite(z.perCapitaW) || z.perCapitaW <= 0) {
      throw new Error(`zone ${z.name}: perCapitaW must be a positive finite number (watts per person), got ${z.perCapitaW}`);
    }
  }
  const totalPop = zones.reduce((s, z) => s + z.population, 0);
  const results: DemandZoneResult[] = zones.map((z) => {
    const areaM2 = polygonAreaM2(z.polygon);
    const peakKw = (z.population * z.perCapitaW * diversityFactor) / 1000;
    const avgKw = peakKw * loadFactor;
    return {
      name: z.name,
      areaM2,
      population: z.population,
      densityPerKm2: areaM2 > 0 ? z.population / (areaM2 / 1e6) : 0,
      perCapitaW: z.perCapitaW,
      sharePct: totalPop > 0 ? (z.population / totalPop) * 100 : 0,
      peakKw,
      annualMWh: (avgKw * 8760) / 1000,
    };
  });
  return {
    zones: results,
    totals: {
      population: totalPop,
      areaM2: results.reduce((s, r) => s + r.areaM2, 0),
      peakKw: results.reduce((s, r) => s + r.peakKw, 0),
      annualMWh: results.reduce((s, r) => s + r.annualMWh, 0),
      sharePct: results.reduce((s, r) => s + r.sharePct, 0),
    },
    loadFactor,
    diversityFactor,
    methodNote: DEMAND_METHOD_NOTE,
  };
}

// ---------------------------------------------------------------------------
// Real elevation fetchers (keyless): USGS 3DEP EPQS and Open-Meteo elevation
// ---------------------------------------------------------------------------

export type ElevationSource = "auto" | "usgs-epqs" | "open-meteo";

// Approximate 3DEP coverage windows (CONUS, Alaska, Hawaii, Puerto Rico).
const US_BOUNDS: { latMin: number; latMax: number; lonMin: number; lonMax: number; label: string }[] = [
  { latMin: 24.0, latMax: 49.5, lonMin: -124.9, lonMax: -66.6, label: "CONUS" },
  { latMin: 51.0, latMax: 72.0, lonMin: -180.0, lonMax: -129.0, label: "Alaska" },
  { latMin: 18.0, latMax: 23.5, lonMin: -161.0, lonMax: -154.0, label: "Hawaii" },
  { latMin: 17.8, latMax: 18.7, lonMin: -67.6, lonMax: -65.2, label: "Puerto Rico" },
];

function pointInUsBounds(p: LatLon): boolean {
  return US_BOUNDS.some((b) => p.lat >= b.latMin && p.lat <= b.latMax && p.lon >= b.lonMin && p.lon <= b.lonMax);
}

type RawUsgsElev = { value?: string | number | null };
type RawOmElev = { elevation?: (number | null)[] };

export type ElevationProfileData = {
  samples: ElevationSample[];
  source: "usgs-epqs" | "open-meteo";
  requestedSource: ElevationSource;
  attribution: string;
  fetchedAt: string;
  notes: string[];
};

// Fetch real DEM elevations at count points linearly interpolated between
// start and end. "auto" prefers USGS 3DEP (1 m source) when every requested
// point lies in US coverage, otherwise Open-Meteo Copernicus DEM 90 m. A
// failure from the selected upstream propagates verbatim; auto never silently
// retries the other source.
export async function fetchElevationProfile(
  start: LatLon,
  end: LatLon,
  count = 10,
  source: ElevationSource = "auto"
): Promise<ElevationProfileData> {
  for (const [label, p] of [
    ["start", start],
    ["end", end],
  ] as [string, LatLon][]) {
    if (!finite(p.lat) || p.lat < -90 || p.lat > 90) throw new Error(`${label} latitude out of range: ${p.lat} (valid -90..90)`);
    if (!finite(p.lon) || p.lon < -180 || p.lon > 180) throw new Error(`${label} longitude out of range: ${p.lon} (valid -180..180)`);
  }
  if (!finite(count) || count < 2 || count > 24 || Math.floor(count) !== count) {
    throw new Error(`count must be an integer between 2 and 24, got ${count}`);
  }
  if (source !== "auto" && source !== "usgs-epqs" && source !== "open-meteo") {
    throw new Error(`source must be "auto", "usgs-epqs" or "open-meteo", got ${String(source)}`);
  }
  const notes: string[] = [];
  const pts: LatLon[] = [];
  for (let i = 0; i < count; i++) {
    const f = i / (count - 1);
    pts.push({ lat: start.lat + f * (end.lat - start.lat), lon: start.lon + f * (end.lon - start.lon) });
  }
  const allInUs = pts.every(pointInUsBounds);
  let resolved: "usgs-epqs" | "open-meteo";
  if (source === "auto") {
    resolved = allInUs ? "usgs-epqs" : "open-meteo";
    notes.push(`auto selected ${resolved} (${allInUs ? "all points in 3DEP coverage" : "outside 3DEP coverage"})`);
  } else {
    resolved = source;
    if (source === "usgs-epqs" && !allInUs) {
      notes.push("warning: some points appear to lie outside 3DEP coverage; the upstream may return no value");
    }
  }

  if (resolved === "open-meteo") {
    const latList = pts.map((p) => p.lat.toFixed(6)).join(",");
    const lonList = pts.map((p) => p.lon.toFixed(6)).join(",");
    const url = `${OM_ELEVATION_URL}?latitude=${latList}&longitude=${lonList}`;
    const raw = (await withTimeout(fetchJsonVerbose(url), "api.open-meteo.com elevation")) as RawOmElev;
    const elev = raw.elevation;
    if (!Array.isArray(elev) || elev.length !== count) {
      throw new Error(`open-meteo elevation returned ${Array.isArray(elev) ? elev.length : "no"} values for ${count} points: ${JSON.stringify(raw).slice(0, 200)}`);
    }
    const samples = pts.map((p, i) => {
      const e = elev[i];
      if (!finite(e)) {
        throw new Error(`open-meteo elevation returned null at point ${i} (${p.lat}, ${p.lon})`);
      }
      return { lat: p.lat, lon: p.lon, elevM: e as number };
    });
    return { samples, source: resolved, requestedSource: source, attribution: OM_ELEVATION_ATTRIBUTION, fetchedAt: new Date().toISOString(), notes };
  }

  // USGS EPQS: one point per request, politely spaced.
  const samples: ElevationSample[] = [];
  for (const [i, p] of pts.entries()) {
    if (i > 0) await new Promise((r) => setTimeout(r, 300));
    const url = `${USGS_EPQS_URL}?x=${p.lon.toFixed(6)}&y=${p.lat.toFixed(6)}&units=Meters&wkid=4326`;
    let raw: RawUsgsElev;
    try {
      raw = (await withTimeout(fetchJsonVerbose(url), "epqs.nationalmap.gov")) as RawUsgsElev;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(`usgs epqs request ${i + 1}/${count} at (${p.lat}, ${p.lon}) failed: ${msg}`);
    }
    const v = typeof raw.value === "string" ? Number(raw.value) : raw.value;
    if (!finite(v)) {
      throw new Error(`usgs epqs returned no elevation value at (${p.lat}, ${p.lon}): ${JSON.stringify(raw).slice(0, 200)}`);
    }
    samples.push({ lat: p.lat, lon: p.lon, elevM: v });
  }
  return { samples, source: resolved, requestedSource: source, attribution: USGS_ELEVATION_ATTRIBUTION, fetchedAt: new Date().toISOString(), notes };
}
