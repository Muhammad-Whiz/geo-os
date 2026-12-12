// GEO OS marine data: real sea conditions from the Open-Meteo Marine API
// (keyless, CC BY 4.0). Uses the shared node:https transport because undici
// fetch black-holes on this egress. Grid-cell nulls are preserved verbatim:
// open ocean and coastal cells differ in which variables the model fills, so a
// null here means "no grid value", never a synthetic zero.
import { fetchJsonVerbose } from "./http";

export const MARINE_SOURCE = "open-meteo-marine";
export const MARINE_ATTRIBUTION = "Data by Open-Meteo.com (CC BY 4.0)";
const MARINE_URL = "https://marine-api.open-meteo.com/v1/marine";
const TIMEOUT_MS = 15_000;

// Honest scope note: nearest-coastline distance / coastal census is NOT faked
// here; the Place app owns the facilities census.
export const COASTAL_CENSUS_NOTE =
  "Coastal census (ports, harbours, shoreline facilities) comes from the Place app facilities census; nearest-coastline distance is deliberately not computed here.";

export type MarineBeaufort = { scale: number; name: string };

export type MarineCurrent = {
  time: string;
  waveHeight: number | null;
  waveDirectionDeg: number | null;
  wavePeriodS: number | null;
  windWaveHeightM: number | null;
  swellWaveHeightM: number | null;
  swellWavePeriodS: number | null;
  seaSurfaceTemperatureC: number | null;
  oceanCurrentVelocity: number | null;
  oceanCurrentVelocityUnit: string;
  oceanCurrentDirectionDeg: number | null;
};

export type MarineHourlyRow = {
  time: string;
  waveHeight: number | null;
  swellHeight: number | null;
  sstC: number | null;
};

export type MarineSummary = {
  maxWaveHeightM: number | null;
  maxWaveHeightTime: string | null;
  meanSstC: number | null;
  sstSamples: number;
  dominantSwellPeriodS: number | null;
  beaufortMax: MarineBeaufort | null;
  beaufortNow: MarineBeaufort | null;
  nullCounts: { hourlyWave: number; hourlySwell: number; hourlySst: number; currentFields: number };
  hourlyRows: number;
};

export type MarineData = {
  lat: number;
  lon: number;
  gridElevationM: number | null;
  utcOffsetSeconds: number;
  timezone: string;
  current: MarineCurrent;
  currentUnits: Record<string, string>;
  hourly: MarineHourlyRow[];
  summary: MarineSummary;
  source: typeof MARINE_SOURCE;
  attribution: string;
  fetchedAt: string;
};

// WMO sea state code (table 3700) mapped from significant wave height in
// metres. Upper bound of each band is inclusive; band 9 covers anything over
// 14 m. Verified against scripts/verify-marine.mjs which recomputes this table.
const WMO_SEA_STATE: { maxM: number; scale: number; name: string }[] = [
  { maxM: 0, scale: 0, name: "Calm (glassy)" },
  { maxM: 0.1, scale: 1, name: "Calm (rippled)" },
  { maxM: 0.5, scale: 2, name: "Smooth" },
  { maxM: 1.25, scale: 3, name: "Slight" },
  { maxM: 2.5, scale: 4, name: "Moderate" },
  { maxM: 4, scale: 5, name: "Rough" },
  { maxM: 6, scale: 6, name: "Very rough" },
  { maxM: 9, scale: 7, name: "High" },
  { maxM: 14, scale: 8, name: "Very high" },
];

export function beaufortFromWaveHeight(waveHeightM: number | null): MarineBeaufort | null {
  if (waveHeightM === null || !Number.isFinite(waveHeightM) || waveHeightM < 0) return null;
  for (const band of WMO_SEA_STATE) {
    if (waveHeightM <= band.maxM) return { scale: band.scale, name: band.name };
  }
  return { scale: 9, name: "Phenomenal" };
}

type RawMarine = {
  latitude?: number;
  longitude?: number;
  elevation?: number | null;
  utc_offset_seconds?: number;
  timezone?: string;
  current?: Record<string, string | number | null>;
  current_units?: Record<string, string>;
  hourly?: Record<string, (string | number | null)[]>;
  hourly_units?: Record<string, string>;
};

function numOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function strOrNull(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

// Hard 15 s ceiling on the upstream round trip. The shared transport already
// times the socket out at 15 s; this AbortController guard races the whole
// call so a stalled response can never hang the route longer than 15 s.
function withTimeout<T>(p: Promise<T>): Promise<T> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  const guard = new Promise<never>((_, reject) => {
    ac.signal.addEventListener("abort", () =>
      reject(new Error(`marine upstream timeout after ${TIMEOUT_MS}ms (marine-api.open-meteo.com unreachable or stalled)`)),
      { once: true }
    );
  });
  return Promise.race([p, guard]).finally(() => clearTimeout(timer));
}

export async function fetchMarine(lat: number, lon: number): Promise<MarineData> {
  const url =
    `${MARINE_URL}?latitude=${lat}&longitude=${lon}` +
    `&current=wave_height,wave_direction,wave_period,wind_wave_height,swell_wave_height,swell_wave_period,sea_surface_temperature,ocean_current_velocity,ocean_current_direction` +
    `&hourly=wave_height,swell_wave_height,swell_wave_period,sea_surface_temperature` +
    `&forecast_days=3&timezone=auto`;
  const raw = (await withTimeout(fetchJsonVerbose(url))) as RawMarine;

  const cur = raw.current ?? {};
  const curUnits = raw.current_units ?? {};
  const hourlyTime = (raw.hourly?.time as string[] | undefined) ?? [];
  const hourlyWave = raw.hourly?.wave_height ?? [];
  const hourlySwell = raw.hourly?.swell_wave_height ?? [];
  const hourlySwellPeriod = raw.hourly?.swell_wave_period ?? [];
  const hourlySst = raw.hourly?.sea_surface_temperature ?? [];

  const current: MarineCurrent = {
    time: strOrNull(cur.time) ?? "",
    waveHeight: numOrNull(cur.wave_height),
    waveDirectionDeg: numOrNull(cur.wave_direction),
    wavePeriodS: numOrNull(cur.wave_period),
    windWaveHeightM: numOrNull(cur.wind_wave_height),
    swellWaveHeightM: numOrNull(cur.swell_wave_height),
    swellWavePeriodS: numOrNull(cur.swell_wave_period),
    seaSurfaceTemperatureC: numOrNull(cur.sea_surface_temperature),
    oceanCurrentVelocity: numOrNull(cur.ocean_current_velocity),
    oceanCurrentVelocityUnit: typeof curUnits.ocean_current_velocity === "string" ? curUnits.ocean_current_velocity : "",
    oceanCurrentDirectionDeg: numOrNull(cur.ocean_current_direction),
  };

  const hourly: MarineHourlyRow[] = hourlyTime.map((t, i) => ({
    time: t,
    waveHeight: numOrNull(hourlyWave[i]),
    swellHeight: numOrNull(hourlySwell[i]),
    sstC: numOrNull(hourlySst[i]),
  }));

  const summary = summarize(current, hourly, hourlySwellPeriod.map(numOrNull));

  return {
    lat: typeof raw.latitude === "number" ? raw.latitude : lat,
    lon: typeof raw.longitude === "number" ? raw.longitude : lon,
    gridElevationM: numOrNull(raw.elevation),
    utcOffsetSeconds: typeof raw.utc_offset_seconds === "number" ? raw.utc_offset_seconds : 0,
    timezone: strOrNull(raw.timezone) ?? "",
    current,
    currentUnits: curUnits,
    hourly,
    summary,
    source: MARINE_SOURCE,
    attribution: MARINE_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  };
}

export function summarize(
  current: Pick<
    MarineCurrent,
    "waveHeight" | "waveDirectionDeg" | "wavePeriodS" | "swellWaveHeightM" | "swellWavePeriodS" | "seaSurfaceTemperatureC" | "oceanCurrentVelocity" | "oceanCurrentDirectionDeg"
  >,
  hourly: MarineHourlyRow[],
  hourlySwellPeriod: (number | null)[]
): MarineSummary {
  let maxWave: number | null = null;
  let maxWaveTime: string | null = null;
  let sstSum = 0;
  let sstCount = 0;
  let nullWave = 0;
  let nullSwell = 0;
  let nullSst = 0;

  for (const row of hourly) {
    if (row.waveHeight === null) nullWave += 1;
    else if (maxWave === null || row.waveHeight > maxWave) {
      maxWave = row.waveHeight;
      maxWaveTime = row.time;
    }
    if (row.swellHeight === null) nullSwell += 1;
    if (row.sstC === null) nullSst += 1;
    else {
      sstSum += row.sstC;
      sstCount += 1;
    }
  }

  // Dominant swell period: statistical mode of the non-null hourly values.
  // Ties break to the smaller period deterministically. Values are keyed at
  // one decimal so float noise cannot split identical observations.
  let dominantSwellPeriod: number | null = null;
  const periodCounts = new Map<number, number>();
  for (const p of hourlySwellPeriod) {
    if (p === null) continue;
    const key = Math.round(p * 10) / 10;
    periodCounts.set(key, (periodCounts.get(key) ?? 0) + 1);
  }
  if (periodCounts.size > 0) {
    const ranked = [...periodCounts.entries()].sort((a, b) => (b[1] - a[1]) || (a[0] - b[0]));
    dominantSwellPeriod = ranked[0][0];
  }

  const currentFields = [
    current.waveHeight,
    current.waveDirectionDeg,
    current.wavePeriodS,
    current.swellWaveHeightM,
    current.swellWavePeriodS,
    current.seaSurfaceTemperatureC,
    current.oceanCurrentVelocity,
    current.oceanCurrentDirectionDeg,
  ];
  const currentNulls = currentFields.filter((v) => v === null).length;

  return {
    maxWaveHeightM: maxWave,
    maxWaveHeightTime: maxWaveTime,
    meanSstC: sstCount > 0 ? sstSum / sstCount : null,
    sstSamples: sstCount,
    dominantSwellPeriodS: dominantSwellPeriod,
    beaufortMax: beaufortFromWaveHeight(maxWave),
    beaufortNow: beaufortFromWaveHeight(current.waveHeight),
    nullCounts: {
      hourlyWave: nullWave,
      hourlySwell: nullSwell,
      hourlySst: nullSst,
      currentFields: currentNulls,
    },
    hourlyRows: hourly.length,
  };
}
