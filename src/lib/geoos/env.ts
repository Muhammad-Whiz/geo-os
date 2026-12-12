// GEO OS environmental intelligence: air quality (Open-Meteo Air Quality API,
// keyless, CAMS model), Gaussian plume dispersion (Pasquill-Gifford + Briggs),
// point-source noise attenuation (ISO 9613-2 simplified), water quality index
// (Brown/NSF style sub-indices plus CCME WQI) and a wind-rose weighted site
// screening score. Pure math here is deterministic; the only network access is
// the keyless Open-Meteo transport shared with marine.ts. Nulls from the
// upstream grid are preserved verbatim: a null means "no model value", never a
// synthetic zero.
import { fetchJsonVerbose } from "./http";

export const ENV_SOURCE = "open-meteo-air-quality";
export const AIR_ATTRIBUTION =
  "Air quality data by Open-Meteo.com (CC BY 4.0), CAMS (Copernicus Atmosphere Monitoring Service) model";
export const WIND_ATTRIBUTION = "Wind data by Open-Meteo.com (CC BY 4.0)";

const AIR_URL = "https://air-quality-api.open-meteo.com/v1/air-quality";
const FORECAST_URL = "https://api.open-meteo.com/v1/forecast";
const TIMEOUT_MS = 15_000;

// ---------------------------------------------------------------------------
// 1. Air quality indices
// ---------------------------------------------------------------------------
// US AQI bands per US EPA AQI breakpoints (40 CFR Part 58 Appendix G; the
// PM2.5/PM10/ozone breakpoint revision of 2024 keeps the same six categories).
// Band is (previous max, max] with the first band starting at 0: an AQI of 50
// is Good, 51 is Moderate, 301+ is Hazardous.
export type UsAqiBandKey = "good" | "moderate" | "usg" | "unhealthy" | "very-unhealthy" | "hazardous";
export type UsAqiBand = { key: UsAqiBandKey; label: string; min: number; max: number };

export const US_AQI_BANDS: UsAqiBand[] = [
  { key: "good", label: "Good", min: 0, max: 50 },
  { key: "moderate", label: "Moderate", min: 51, max: 100 },
  { key: "usg", label: "Unhealthy for Sensitive Groups", min: 101, max: 150 },
  { key: "unhealthy", label: "Unhealthy", min: 151, max: 200 },
  { key: "very-unhealthy", label: "Very Unhealthy", min: 201, max: 300 },
  { key: "hazardous", label: "Hazardous", min: 301, max: Number.POSITIVE_INFINITY },
];

export function usAqiBand(aqi: number | null): UsAqiBand | null {
  if (aqi === null || !Number.isFinite(aqi) || aqi < 0) return null;
  for (const band of US_AQI_BANDS) {
    if (aqi <= band.max) return band;
  }
  return US_AQI_BANDS[US_AQI_BANDS.length - 1];
}

// European AQI band ranges per the European Environment Agency (EEA) European
// Air Quality Index (EEA air quality index documentation 2021, built on EU
// Directive 2008/50/EC and WHO 2005 guideline values). For each pollutant the
// band list holds the upper bound of each concentration range in ug/m3; a band
// is [previous max, max) half-open, so a value exactly on a bound falls in the
// higher band. The overall index is the highest sub-index (worst pollutant);
// Open-Meteo's european_aqi field is computed the same way.
export type EeaPollutant = "pm2_5" | "pm10" | "no2" | "o3" | "so2";
export type EeaBand = { top: number; index: number; band: string };

// Sub-index value convention: for a closed band the reported sub-index is the
// upper bound of the band the concentration falls in; for the open "extremely
// poor" band it is the raw value floored at 101 (documented choice: band
// classification is unaffected, only the numeric granularity of the index).
export const EEA_BANDS: Record<EeaPollutant, EeaBand[]> = {
  pm2_5: [
    { top: 10, index: 10, band: "Good" },
    { top: 20, index: 20, band: "Fair" },
    { top: 25, index: 25, band: "Moderate" },
    { top: 50, index: 50, band: "Poor" },
    { top: 75, index: 75, band: "Very poor" },
    { top: Number.POSITIVE_INFINITY, index: 0, band: "Extremely poor" },
  ],
  pm10: [
    { top: 20, index: 20, band: "Good" },
    { top: 40, index: 40, band: "Fair" },
    { top: 50, index: 50, band: "Moderate" },
    { top: 100, index: 100, band: "Poor" },
    { top: 150, index: 150, band: "Very poor" },
    { top: Number.POSITIVE_INFINITY, index: 0, band: "Extremely poor" },
  ],
  no2: [
    { top: 40, index: 40, band: "Good" },
    { top: 90, index: 90, band: "Fair" },
    { top: 120, index: 120, band: "Moderate" },
    { top: 230, index: 230, band: "Poor" },
    { top: 340, index: 340, band: "Very poor" },
    { top: Number.POSITIVE_INFINITY, index: 0, band: "Extremely poor" },
  ],
  o3: [
    { top: 50, index: 50, band: "Good" },
    { top: 100, index: 100, band: "Fair" },
    { top: 130, index: 130, band: "Moderate" },
    { top: 240, index: 240, band: "Poor" },
    { top: 380, index: 380, band: "Very poor" },
    { top: Number.POSITIVE_INFINITY, index: 0, band: "Extremely poor" },
  ],
  so2: [
    { top: 40, index: 40, band: "Good" },
    { top: 90, index: 90, band: "Fair" },
    { top: 120, index: 120, band: "Moderate" },
    { top: 230, index: 230, band: "Poor" },
    { top: 340, index: 340, band: "Very poor" },
    { top: Number.POSITIVE_INFINITY, index: 0, band: "Extremely poor" },
  ],
};

export type EeaSubIndex = { pollutant: EeaPollutant; band: string; index: number };

export function eeaSubIndex(pollutant: EeaPollutant, valueUgm3: number | null): EeaSubIndex | null {
  if (valueUgm3 === null || !Number.isFinite(valueUgm3) || valueUgm3 < 0) return null;
  const bands = EEA_BANDS[pollutant];
  for (const b of bands) {
    if (valueUgm3 < b.top) {
      const idx = Number.isFinite(b.top) ? b.index : Math.max(101, Math.ceil(valueUgm3));
      return { pollutant, band: b.band, index: idx };
    }
  }
  // Unreachable: the last band has an infinite top bound.
  const last = bands[bands.length - 1];
  return { pollutant, band: last.band, index: Math.max(101, Math.ceil(valueUgm3)) };
}

export type EeaOverall = { index: number; band: string; worst: EeaPollutant | null; subIndices: EeaSubIndex[] };

// Overall European AQI = maximum of the pollutant sub-indices that have values.
export function eeaOverall(input: { pm2_5?: number | null; pm10?: number | null; no2?: number | null; o3?: number | null; so2?: number | null }): EeaOverall | null {
  const subs: EeaSubIndex[] = [];
  const pairs: [EeaPollutant, number | null | undefined][] = [
    ["pm2_5", input.pm2_5],
    ["pm10", input.pm10],
    ["no2", input.no2],
    ["o3", input.o3],
    ["so2", input.so2],
  ];
  for (const [pollutant, value] of pairs) {
    const sub = eeaSubIndex(pollutant, value === undefined ? null : value);
    if (sub) subs.push(sub);
  }
  if (subs.length === 0) return null;
  let worst = subs[0];
  for (const s of subs) if (s.index > worst.index) worst = s;
  return { index: worst.index, band: worst.band, worst: worst.pollutant, subIndices: subs };
}

export type AirCurrent = {
  time: string;
  pm25: number | null;
  pm10: number | null;
  ozone: number | null;
  no2: number | null;
  so2: number | null;
  co: number | null;
  usAqi: number | null;
  eaqi: number | null;
};

export type AirHourlyRow = {
  time: string;
  pm25: number | null;
  pm10: number | null;
  ozone: number | null;
  no2: number | null;
  so2: number | null;
  co: number | null;
  usAqi: number | null;
  eaqi: number | null;
};

export type AirSummary = {
  maxPm25Ugm3: number | null;
  maxPm25Time: string | null;
  maxUsAqi: number | null;
  maxEaqi: number | null;
  hourlyRows: number;
  nullCounts: { pm25: number; pm10: number; usAqi: number; eaqi: number };
};

export type AirComputed = {
  usAqiBand: UsAqiBand | null;
  eea: EeaOverall | null;
  upstreamEaqiBand: string | null;
  bandAgreesWithUpstreamEaqi: boolean | null;
};

export type AirData = {
  lat: number;
  lon: number;
  timezone: string;
  utcOffsetSeconds: number;
  current: AirCurrent;
  currentUnits: Record<string, string>;
  hourly: AirHourlyRow[];
  summary: AirSummary;
  computed: AirComputed;
  source: typeof ENV_SOURCE;
  attribution: string;
  fetchedAt: string;
};

type RawAir = {
  latitude?: number;
  longitude?: number;
  utc_offset_seconds?: number;
  timezone?: string;
  current?: Record<string, string | number | null>;
  current_units?: Record<string, string>;
  hourly?: Record<string, (string | number | null)[]>;
};

function numOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function strOrNull(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function withTimeout<T>(p: Promise<T>): Promise<T> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  const guard = new Promise<never>((_, reject) => {
    ac.signal.addEventListener("abort", () =>
      reject(new Error(`env upstream timeout after ${TIMEOUT_MS}ms (open-meteo air-quality endpoint unreachable or stalled)`)),
      { once: true }
    );
  });
  return Promise.race([p, guard]).finally(() => clearTimeout(timer));
}

export function normalizeCurrent(cur: Record<string, string | number | null> | undefined): AirCurrent {
  const c = cur ?? {};
  return {
    time: strOrNull(c.time) ?? "",
    pm25: numOrNull(c.pm2_5),
    pm10: numOrNull(c.pm10),
    ozone: numOrNull(c.ozone),
    no2: numOrNull(c.nitrogen_dioxide),
    so2: numOrNull(c.sulphur_dioxide),
    co: numOrNull(c.carbon_monoxide),
    usAqi: numOrNull(c.us_aqi),
    eaqi: numOrNull(c.european_aqi),
  };
}

export function normalizeHourly(hourly: Record<string, (string | number | null)[]> | undefined): AirHourlyRow[] {
  const time = (hourly?.time as string[] | undefined) ?? [];
  const pm25 = hourly?.pm2_5 ?? [];
  const pm10 = hourly?.pm10 ?? [];
  const o3 = hourly?.ozone ?? [];
  const no2 = hourly?.nitrogen_dioxide ?? [];
  const so2 = hourly?.sulphur_dioxide ?? [];
  const co = hourly?.carbon_monoxide ?? [];
  const usAqi = hourly?.us_aqi ?? [];
  const eaqi = hourly?.european_aqi ?? [];
  return time.map((t, i) => ({
    time: t,
    pm25: numOrNull(pm25[i]),
    pm10: numOrNull(pm10[i]),
    ozone: numOrNull(o3[i]),
    no2: numOrNull(no2[i]),
    so2: numOrNull(so2[i]),
    co: numOrNull(co[i]),
    usAqi: numOrNull(usAqi[i]),
    eaqi: numOrNull(eaqi[i]),
  }));
}

export function summarizeAir(current: AirCurrent, hourly: AirHourlyRow[]): AirSummary {
  let maxPm25: number | null = null;
  let maxPm25Time: string | null = null;
  let maxUsAqi: number | null = null;
  let maxEaqi: number | null = null;
  let nullPm25 = 0;
  let nullPm10 = 0;
  let nullUsAqi = 0;
  let nullEaqi = 0;
  for (const row of hourly) {
    if (row.pm25 === null) nullPm25 += 1;
    else if (maxPm25 === null || row.pm25 > maxPm25) {
      maxPm25 = row.pm25;
      maxPm25Time = row.time;
    }
    if (row.pm10 === null) nullPm10 += 1;
    if (row.usAqi === null) nullUsAqi += 1;
    else if (maxUsAqi === null || row.usAqi > maxUsAqi) maxUsAqi = row.usAqi;
    if (row.eaqi === null) nullEaqi += 1;
    else if (maxEaqi === null || row.eaqi > maxEaqi) maxEaqi = row.eaqi;
  }
  void current;
  return {
    maxPm25Ugm3: maxPm25,
    maxPm25Time,
    maxUsAqi,
    maxEaqi,
    hourlyRows: hourly.length,
    nullCounts: { pm25: nullPm25, pm10: nullPm10, usAqi: nullUsAqi, eaqi: nullEaqi },
  };
}

export function computeAirIndices(current: AirCurrent): AirComputed {
  const band = usAqiBand(current.usAqi);
  const eea = eeaOverall({ pm2_5: current.pm25, pm10: current.pm10, no2: current.no2, o3: current.ozone, so2: current.so2 });
  // Band of the upstream index value, using the same EEA band ladder the index
  // itself is built on (the overall index runs on the 0..100+ EEA scale).
  const upstreamEaqiBand = current.eaqi === null ? null : eeaIndexBand(current.eaqi);
  // Honest divergence note: Open-Meteo's own european_aqi/us_aqi fields are
  // computed upstream from rolling PM means with linear interpolation inside
  // the breakpoint ranges, while this computation follows the official EEA
  // band-top sub-index method on the instantaneous CAMS concentrations, so the
  // bands can legitimately differ; the disagreement is surfaced, never hidden.
  const agrees = eea && upstreamEaqiBand ? eea.band === upstreamEaqiBand : null;
  return { usAqiBand: band, eea, upstreamEaqiBand, bandAgreesWithUpstreamEaqi: agrees };
}

// Band ladder of the overall European AQI value itself (0-20 Good, 20-40 Fair,
// 40-60 Moderate, 60-80 Poor, 80-100 Very poor, >100 Extremely poor), same
// half-open convention as the pollutant bands.
export function eeaIndexBand(index: number): string | null {
  if (!Number.isFinite(index) || index < 0) return null;
  if (index < 20) return "Good";
  if (index < 40) return "Fair";
  if (index < 60) return "Moderate";
  if (index < 80) return "Poor";
  if (index < 100) return "Very poor";
  return "Extremely poor";
}

export async function fetchAir(lat: number, lon: number): Promise<AirData> {
  const fields = "pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,us_aqi,european_aqi";
  const url =
    `${AIR_URL}?latitude=${lat}&longitude=${lon}` +
    `&current=${fields}&hourly=${fields}&past_days=1&forecast_days=1&timezone=auto`;
  const raw = (await withTimeout(fetchJsonVerbose(url))) as RawAir;
  const current = normalizeCurrent(raw.current);
  const hourly = normalizeHourly(raw.hourly);
  const summary = summarizeAir(current, hourly);
  const computed = computeAirIndices(current);
  return {
    lat: typeof raw.latitude === "number" ? raw.latitude : lat,
    lon: typeof raw.longitude === "number" ? raw.longitude : lon,
    timezone: strOrNull(raw.timezone) ?? "",
    utcOffsetSeconds: typeof raw.utc_offset_seconds === "number" ? raw.utc_offset_seconds : 0,
    current,
    currentUnits: raw.current_units ?? {},
    hourly,
    summary,
    computed,
    source: ENV_SOURCE,
    attribution: AIR_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// 2. Gaussian plume dispersion (Pasquill-Gifford stability classes + Briggs)
// ---------------------------------------------------------------------------
// Sigma curves: Briggs 1973, "Diffusion estimation for small emissions",
// ATDL-1973 Annual Report (NOAA/ATDL); tables reproduced in Turner, "Workbook
// of Atmospheric Dispersion Estimates", US EPA AP-26 (1970) and Hanna, Briggs
// and Hosker, "Handbook on Atmospheric Diffusion", DOE/TIC-11223 (1982).
// x is downwind distance in metres, sigma in metres.
export type PasquillClass = "A" | "B" | "C" | "D" | "E" | "F";
export type Terrain = "rural" | "urban";

const RURAL_SIGMA_Y: Record<PasquillClass, number> = { A: 0.22, B: 0.16, C: 0.11, D: 0.08, E: 0.06, F: 0.04 };

export function briggsSigmaY(cls: PasquillClass, terrain: Terrain, x: number): number {
  if (terrain === "rural") {
    return RURAL_SIGMA_Y[cls] * x * Math.pow(1 + 0.0001 * x, -0.5);
  }
  // Urban vertical spread classes pair A with B and E with F (Briggs urban
  // curves, Hanna et al. 1982).
  const coef = cls === "A" || cls === "B" ? 0.32 : cls === "C" ? 0.22 : cls === "D" ? 0.16 : 0.11;
  return coef * x * Math.pow(1 + 0.0004 * x, -0.5);
}

export function briggsSigmaZ(cls: PasquillClass, terrain: Terrain, x: number): number {
  if (terrain === "rural") {
    switch (cls) {
      case "A":
        return 0.20 * x;
      case "B":
        return 0.12 * x;
      case "C":
        return 0.08 * x * Math.pow(1 + 0.0002 * x, -0.5);
      case "D":
        return 0.06 * x * Math.pow(1 + 0.0015 * x, -0.5);
      case "E":
        return 0.03 * x * Math.pow(1 + 0.0003 * x, -0.5);
      case "F":
        return 0.016 * x * Math.pow(1 + 0.0003 * x, -0.5);
    }
  }
  const paired: PasquillClass = cls === "A" ? "B" : cls === "E" || cls === "F" ? "E" : cls;
  switch (paired) {
    case "B":
      return 0.24 * x * Math.pow(1 + 0.001 * x, -0.5);
    case "C":
      return 0.20 * x;
    case "D":
      return 0.14 * x * Math.pow(1 + 0.0003 * x, -0.5);
    default:
      return 0.08 * x * Math.pow(1 + 0.0015 * x, -0.5);
  }
}

export type PlumeInputs = {
  emissionRateGps: number; // Q, g/s
  stackHeightM: number; // physical stack height, m
  windSpeedMps: number; // wind speed at stack height, m/s (clamped to >= 0.5)
  stabilityClass: PasquillClass;
  terrain: Terrain;
  stackGasExitVelocityMps?: number | null;
  stackDiameterM?: number | null;
  gasTempC?: number | null;
  ambientTempC?: number | null;
  thresholdsUgm3?: number[] | null;
};

// Standard gravity 9.80665 m/s2 (ISO 80000-3).
export const STANDARD_GRAVITY = 9.80665;

// Buoyancy flux parameter F = g * v_s * d_s^2 * (Ts - Ta) / (4 * Ts), m4/s3
// (Hanna, Briggs and Hosker 1982, eq. 2.3 style; Turner AP-26 p. 40). Ts and
// Ta in kelvin. Returns null when the inputs needed for buoyancy are missing
// or when the stack gas is not buoyant (Ts <= Ta).
export function buoyancyFlux(inputs: PlumeInputs): number | null {
  const { stackGasExitVelocityMps: vs, stackDiameterM: ds, gasTempC, ambientTempC } = inputs;
  if (vs === null || vs === undefined || ds === null || ds === undefined || gasTempC === null || gasTempC === undefined) return null;
  const ta = (ambientTempC === null || ambientTempC === undefined ? 20 : ambientTempC) + 273.15;
  const ts = gasTempC + 273.15;
  if (!Number.isFinite(vs) || !Number.isFinite(ds) || vs <= 0 || ds <= 0 || ts <= ta) return null;
  return (STANDARD_GRAVITY * vs * ds * ds * (ts - ta)) / (4 * ts);
}

export type PlumeRiseMode = "buoyant-neutral" | "buoyant-stable" | "momentum" | "none";

// Briggs buoyant plume rise (Hanna, Briggs and Hosker 1982, section on plume
// rise; Turner AP-26). Neutral/unstable (classes A-D): the 1.6 F^(1/3) x^(2/3)
// / u trajectory until the final rise is reached at xf = 3.5 x* where
// x* = 14 F^(5/8) for F < 55 m4/s3 and x* = 34 F^(2/5) otherwise; beyond xf
// the final rise 1.6 F^(1/3) xf^(2/3) / u holds. Stable (E, F): asymptotic
// final rise 2.6 (F / (u s))^(1/3) with s = (g/Ta) dTheta/dz and dTheta/dz =
// 0.02 K/m for E and 0.035 K/m for F (Hanna et al. 1982). Momentum fallback
// when the gas is not buoyant: final rise 3 d_s v_s / u (Briggs 1969, "Plume
// Rise", USAEC TID-25075, momentum-dominated plume, neutral atmosphere).
export function plumeRiseAt(inputs: PlumeInputs, f: number | null, u: number, x: number): number {
  if (f === null) {
    // Momentum-dominated rise is distance independent in the simplified form.
    const vs = inputs.stackGasExitVelocityMps;
    const ds = inputs.stackDiameterM;
    if (vs !== null && vs !== undefined && ds !== null && ds !== undefined && vs > 0 && ds > 0) {
      return (3 * ds * vs) / u;
    }
    return 0;
  }
  const cls = inputs.stabilityClass;
  if (cls === "E" || cls === "F") {
    const ta = (inputs.ambientTempC === null || inputs.ambientTempC === undefined ? 20 : inputs.ambientTempC) + 273.15;
    const dTheta = cls === "E" ? 0.02 : 0.035;
    const s = (STANDARD_GRAVITY / ta) * dTheta;
    return 2.6 * Math.pow(f / (u * s), 1 / 3);
  }
  const xstar = f < 55 ? 14 * Math.pow(f, 0.625) : 34 * Math.pow(f, 0.4);
  const xf = 3.5 * xstar;
  if (x <= xf) return (1.6 * Math.pow(f, 1 / 3) * Math.pow(x, 2 / 3)) / u;
  return (1.6 * Math.pow(f, 1 / 3) * Math.pow(xf, 2 / 3)) / u;
}

export function plumeRiseFinalM(inputs: PlumeInputs): { riseM: number; mode: PlumeRiseMode } {
  const f = buoyancyFlux(inputs);
  const u = Math.max(0.5, inputs.windSpeedMps);
  if (f !== null) {
    return { riseM: plumeRiseAt(inputs, f, u, Number.POSITIVE_INFINITY), mode: inputs.stabilityClass === "E" || inputs.stabilityClass === "F" ? "buoyant-stable" : "buoyant-neutral" };
  }
  const vs = inputs.stackGasExitVelocityMps;
  const ds = inputs.stackDiameterM;
  if (vs !== null && vs !== undefined && ds !== null && ds !== undefined && vs > 0 && ds > 0) {
    return { riseM: (3 * ds * vs) / u, mode: "momentum" };
  }
  return { riseM: 0, mode: "none" };
}

// Ground-level centreline concentration, C(x,0,0) = Q / (pi * sigmaY * sigmaZ
// * U) * exp(-H^2 / (2 sigmaZ^2)) in g/m3 (Gifford 1961 / Turner AP-26 eq. 22
// evaluated at y = z = 0; H is the effective stack height). Q in g/s, U in
// m/s, sigma in m. Effective height convention: final plume rise applied at
// every distance, the same convention as the US EPA SCREEN3 screening model
// (EPA-454/R-92-006); near-field rise trajectories are reported separately.
export function centerlineConcentrationGpm3(q: number, u: number, sigmaY: number, sigmaZ: number, effectiveH: number): number {
  if (sigmaY <= 0 || sigmaZ <= 0) return 0;
  return (q / (Math.PI * sigmaY * sigmaZ * u)) * Math.exp(-(effectiveH * effectiveH) / (2 * sigmaZ * sigmaZ));
}

export type PlumeGridRow = { xM: number; sigmaYM: number; sigmaZM: number; cUgm3: number };
export type PlumeContour = { thresholdUgm3: number; contourXM: number | null; exceededThroughGridEnd: boolean };

export type PlumeResult = {
  inputs: PlumeInputs;
  windSpeedMpsUsed: number;
  buoyancyFluxM4S3: number | null;
  plumeRiseFinalM: number;
  plumeRiseMode: PlumeRiseMode;
  riseTrajectory: { xM: number; riseM: number }[];
  effectiveHeightM: number;
  grid: PlumeGridRow[];
  peak: { xM: number; cUgm3: number };
  contours: PlumeContour[];
  notes: string[];
};

// Deterministic screening run: 25 m grid from 50 m to 5000 m, contours resolved
// on a 10 m scan. Steady-state Gaussian only; no terrain, no deposition, no
// building downwash, no transient chemistry (honest scope).
export function gaussianPlume(inputs: PlumeInputs): PlumeResult {
  const u = Math.max(0.5, inputs.windSpeedMps);
  const f = buoyancyFlux(inputs);
  const riseFinal = plumeRiseFinalM(inputs);
  const effectiveH = inputs.stackHeightM + riseFinal.riseM;
  const trajectoryXs = [50, 100, 200, 500, 1000, 2000, 5000];
  const riseTrajectory = trajectoryXs.map((xM) => ({ xM, riseM: plumeRiseAt(inputs, f, u, xM) }));

  const grid: PlumeGridRow[] = [];
  let peak = { xM: 50, cUgm3: -1 };
  for (let x = 50; x <= 5000; x += 25) {
    const sy = briggsSigmaY(inputs.stabilityClass, inputs.terrain, x);
    const sz = briggsSigmaZ(inputs.stabilityClass, inputs.terrain, x);
    const c = centerlineConcentrationGpm3(inputs.emissionRateGps, u, sy, sz, effectiveH) * 1e6; // ug/m3
    grid.push({ xM: x, sigmaYM: sy, sigmaZM: sz, cUgm3: c });
    if (c > peak.cUgm3) peak = { xM: x, cUgm3: c };
  }

  const thresholds = (inputs.thresholdsUgm3 ?? []).filter((t) => Number.isFinite(t) && t > 0).slice(0, 20);
  const contours: PlumeContour[] = thresholds.map((thresholdUgm3) => {
    let contourXM: number | null = null;
    for (let x = 50; x <= 5000; x += 10) {
      const sy = briggsSigmaY(inputs.stabilityClass, inputs.terrain, x);
      const sz = briggsSigmaZ(inputs.stabilityClass, inputs.terrain, x);
      const c = centerlineConcentrationGpm3(inputs.emissionRateGps, u, sy, sz, effectiveH) * 1e6;
      if (c >= thresholdUgm3) contourXM = x;
    }
    return { thresholdUgm3, contourXM, exceededThroughGridEnd: contourXM === 5000 };
  });

  const notes = [
    "Steady-state Gaussian point source, ground-level centreline C(x,0,0) = Q / (pi sigmaY sigmaZ U) exp(-H^2 / (2 sigmaZ^2)) (Gifford 1961; Turner AP-26).",
    "Sigma curves: Briggs 1973 (ATDL-1973) as tabulated in Turner AP-26 (1970) and Hanna, Briggs, Hosker DOE/TIC-11223 (1982).",
    "Effective stack height uses the final Briggs plume rise at every distance, the SCREEN3 convention (US EPA EPA-454/R-92-006); the trajectory rise is reported for transparency.",
    "Wind speed clamped to a minimum of 0.5 m/s: the Gaussian kernel diverges as U approaches 0.",
    "No terrain, building downwash, deposition, plume depletion or chemistry. Not a CFD or regulatory model.",
  ];

  return {
    inputs,
    windSpeedMpsUsed: u,
    buoyancyFluxM4S3: f,
    plumeRiseFinalM: riseFinal.riseM,
    plumeRiseMode: riseFinal.mode,
    riseTrajectory,
    effectiveHeightM: effectiveH,
    grid,
    peak: peak.cUgm3 >= 0 ? peak : { xM: 50, cUgm3: 0 },
    contours,
    notes,
  };
}

// ---------------------------------------------------------------------------
// 3. Point-source noise attenuation (ISO 9613-2 simplified)
// ---------------------------------------------------------------------------
// Atmospheric absorption: ISO 9613-1:1993 eq. (3) pure-air absorption with
// oxygen and nitrogen relaxation frequencies (eqs. below), standard pressure
// pr = 101.325 kPa. psat from the ISO 9613-1 saturation vapour pressure formula
// referenced to the triple point of water T01 = 273.16 K. alpha in dB/m.
export function airAbsorptionCoefficient(freqHz: number, tempC: number, rhPercent: number, pressureKpa = 101.325): number {
  const pr = 101.325;
  const pa = pressureKpa;
  const T = tempC + 273.15;
  const T0 = 293.15;
  const T01 = 273.16;
  const psat = pr * Math.pow(10, -6.8346 * Math.pow(T01 / T, 1.261) + 4.6151);
  // h: molar concentration of water vapour, percent (ISO 9613-1, eq. 2 setup).
  const h = ((psat * (rhPercent / 100)) / pa) * 100;
  const frO = (pa / pr) * (24 + (4.04e4 * h * (0.02 + h)) / (0.391 + h));
  const frN = (pa / pr) * Math.pow(T / T0, -0.5) * (9 + 280 * h * Math.exp(-4.17 * (Math.pow(T / T0, -1 / 3) - 1)));
  const f2 = freqHz * freqHz;
  const classical = 1.84e-11 * Math.pow(pa / pr, -1) * Math.pow(T / T0, 0.5);
  const oxygen = (0.01275 * Math.exp(-2239.1 / T)) / (frO + f2 / frO);
  const nitrogen = (0.1068 * Math.exp(-3352.0 / T)) / (frN + f2 / frN);
  return 8.686 * f2 * (classical + oxygen + nitrogen);
}

// Geometric divergence for an omnidirectional point source over a reflecting
// plane: Adiv = 20 lg(d) + 11, d in metres (ISO 9613-2:2007 eq. (3)).
export function geometricDivergenceDb(distanceM: number): number {
  return 20 * Math.log10(Math.max(distanceM, 1e-6)) + 11;
}

export type NoiseBarrier = "none" | "marginal" | "good";

// Barrier attenuation, simplified screening values: a barrier that just breaks
// the line of sight gives about 5 dB and a well-shielding barrier about 10 dB.
// ISO 9613-2 clause 7.5 (double diffraction) guides 5 to 15 dB; the two-value
// screening simplification is documented honestly here, ground effect and
// meteorological correction Cmet are not modelled.
export function barrierAttenuationDb(barrier: NoiseBarrier): number {
  if (barrier === "marginal") return 5;
  if (barrier === "good") return 10;
  return 0;
}

export type NoiseBand = { hz: 500 | 1000 | 2000; lwDb: number; adivDb: number; aatmDb: number; abarDb: number; lpDb: number; aWeightDb: number; lpADb: number };

// A-weighting corrections at the octave band centres (IEC 61672-1 A-weighting:
// 500 Hz -3.2 dB, 1 kHz 0.0 dB, 2 kHz +1.2 dB).
export const A_WEIGHT_DB: Record<500 | 1000 | 2000, number> = { 500: -3.2, 1000: 0.0, 2000: 1.2 };

export type NoiseInputs = {
  octaveLw500Db: number;
  octaveLw1000Db: number;
  octaveLw2000Db: number;
  receiverDistanceM: number;
  tempC: number;
  rhPercent: number;
  barrier: NoiseBarrier;
};

export type NoiseWhoVerdict = {
  dayThresholdDb: number;
  nightThresholdDb: number;
  dayVerdict: "complies" | "exceeds";
  nightVerdict: "complies" | "exceeds";
  dayExceedDb: number;
  nightExceedDb: number;
};

export type NoiseResult = {
  inputs: NoiseInputs;
  bands: NoiseBand[];
  totalLpADb: number;
  geometricDropPerDoublingDb: number;
  doubling: { distanceM: number; totalLpADb: number }[];
  doublingDropDb: number;
  who: NoiseWhoVerdict;
  notes: string[];
};

export function totalLevelDb(levels: number[]): number {
  let sum = 0;
  for (const l of levels) sum += Math.pow(10, l / 10);
  return 10 * Math.log10(sum);
}

// WHO 1999 "Guidelines for Community Noise" (Berglund, Lindvall, Schwela eds.,
// WHO, Geneva 1999, Table 4.1): dwelling outdoors at the facade, 55 dB LAeq
// over the 16 h daytime and 45 dB LAeq over the 8 h night-time. The outdoor
// living area guideline is 50/40 dB; the verdicts here use the 55/45 facade
// values. The model computes a steady-state level, not a measured LAeq.
export const WHO_DAY_DB = 55;
export const WHO_NIGHT_DB = 45;

export function noiseAssessment(inputs: NoiseInputs): NoiseResult {
  const bandHzs: (500 | 1000 | 2000)[] = [500, 1000, 2000];
  const lwMap: Record<number, number> = {
    500: inputs.octaveLw500Db,
    1000: inputs.octaveLw1000Db,
    2000: inputs.octaveLw2000Db,
  };
  const abar = barrierAttenuationDb(inputs.barrier);
  const bands: NoiseBand[] = bandHzs.map((hz) => {
    const adiv = geometricDivergenceDb(inputs.receiverDistanceM);
    const aatm = airAbsorptionCoefficient(hz, inputs.tempC, inputs.rhPercent) * inputs.receiverDistanceM;
    const lp = lwMap[hz] - adiv - aatm - abar;
    return { hz, lwDb: lwMap[hz], adivDb: adiv, aatmDb: aatm, abarDb: abar, lpDb: lp, aWeightDb: A_WEIGHT_DB[hz], lpADb: lp + A_WEIGHT_DB[hz] };
  });
  const total = totalLevelDb(bands.map((b) => b.lpADb));

  const levelAt = (d: number): number => {
    const levels = bandHzs.map((hz) => {
      const lp = lwMap[hz] - geometricDivergenceDb(d) - airAbsorptionCoefficient(hz, inputs.tempC, inputs.rhPercent) * d - abar;
      return lp + A_WEIGHT_DB[hz];
    });
    return totalLevelDb(levels);
  };
  const doubled = levelAt(inputs.receiverDistanceM * 2);

  const dayExceed = Math.max(0, total - WHO_DAY_DB);
  const nightExceed = Math.max(0, total - WHO_NIGHT_DB);
  const who: NoiseWhoVerdict = {
    dayThresholdDb: WHO_DAY_DB,
    nightThresholdDb: WHO_NIGHT_DB,
    dayVerdict: dayExceed > 0 ? "exceeds" : "complies",
    nightVerdict: nightExceed > 0 ? "exceeds" : "complies",
    dayExceedDb: dayExceed,
    nightExceedDb: nightExceed,
  };

  return {
    inputs,
    bands,
    totalLpADb: total,
    geometricDropPerDoublingDb: 20 * Math.log10(2),
    doubling: [
      { distanceM: inputs.receiverDistanceM, totalLpADb: total },
      { distanceM: inputs.receiverDistanceM * 2, totalLpADb: doubled },
    ],
    doublingDropDb: total - doubled,
    who,
    notes: [
      "ISO 9613-2:2007 simplified: Adiv = 20 lg(d) + 11 (eq. 3), atmospheric absorption per ISO 9613-1:1993 eq. (3) with O2/N2 relaxation frequencies, barrier as a 5 dB (marginal) or 10 dB (good) screening value per ISO 9613-2 clause 7.",
      "WHO guideline values: 55 dB LAeq,16h day and 45 dB LAeq,8h night outdoors at dwelling facades (WHO 1999 Guidelines for Community Noise, Table 4.1); the outdoor living area values are 50/40 dB.",
      "Ground effect, reflections and the long-term meteorological correction Cmet are not modelled; the output is a steady-state level, not a measured LAeq.",
    ],
  };
}

// ---------------------------------------------------------------------------
// 4. Water quality index (Brown/NSF style sub-indices and CCME WQI)
// ---------------------------------------------------------------------------
// Sub-index concept: NSF Water Quality Index rating curves (Brown et al. 1970,
// "A water quality index: do we dare?", Water Sewage Works 117(10); weights
// per McClelland 1974 revision). The original NSF curves are graphical charts;
// the piecewise-linear knots below are the documented curves implemented here,
// anchored on standard water quality screening values (WHO drinking guidelines
// for pH and nitrate, APHA/USGS oxygen saturation). q runs 0 (worst) to 100.
export type WqiParam = "ph" | "do" | "bod" | "nitrate" | "phosphate" | "turbidity";

type Knot = [number, number];

const RATING_CURVES: Record<WqiParam, Knot[]> = {
  ph: [
    [2, 0],
    [5, 15],
    [6, 50],
    [6.5, 75],
    [7, 100],
    [7.5, 85],
    [8, 65],
    [8.5, 50],
    [9, 30],
    [10, 15],
    [12, 5],
    [14, 0],
  ],
  // DO curve runs on percent of oxygen saturation (computed below from mg/L
  // and water temperature via the Benson-Krause saturation equation).
  do: [
    [0, 0],
    [20, 20],
    [40, 40],
    [60, 60],
    [70, 75],
    [80, 82],
    [90, 90],
    [100, 100],
    [110, 98],
    [120, 92],
    [140, 80],
    [160, 60],
    [200, 30],
  ],
  bod: [
    [0, 100],
    [1, 90],
    [2, 75],
    [3, 60],
    [5, 40],
    [8, 25],
    [12, 10],
    [20, 5],
    [50, 0],
  ],
  nitrate: [
    [0, 100],
    [1, 95],
    [2, 90],
    [4, 75],
    [6, 60],
    [10, 40],
    [20, 20],
    [50, 5],
    [100, 0],
  ],
  phosphate: [
    [0, 100],
    [0.1, 90],
    [0.2, 80],
    [0.5, 60],
    [1, 40],
    [2, 25],
    [5, 10],
    [10, 0],
  ],
  turbidity: [
    [0, 100],
    [1, 95],
    [2, 90],
    [5, 75],
    [10, 60],
    [20, 45],
    [50, 25],
    [100, 10],
    [200, 5],
    [1000, 0],
  ],
};

// NSF WQI raw weights (McClelland 1974 revision of Brown et al. 1970). The
// full NSF index has 9 parameters; with this 6-parameter subset the weights
// are renormalized over the parameters actually present, which is documented
// honestly in every response.
export const NSF_WEIGHTS: Record<WqiParam, number> = {
  do: 0.17,
  ph: 0.11,
  bod: 0.11,
  nitrate: 0.10,
  phosphate: 0.10,
  turbidity: 0.08,
};

export function ratingCurveQ(param: WqiParam, value: number): number {
  const knots = RATING_CURVES[param];
  if (!Number.isFinite(value)) return 0;
  if (value <= knots[0][0]) return knots[0][1];
  if (value >= knots[knots.length - 1][0]) return knots[knots.length - 1][1];
  for (let i = 1; i < knots.length; i++) {
    const [x1, y1] = knots[i];
    if (value <= x1) {
      const [x0, y0] = knots[i - 1];
      return y0 + ((value - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return knots[knots.length - 1][1];
}

// Oxygen saturation in mg/L for fresh water at 1 atm: the Benson and Krause
// (1984) fourth-order equation adopted by APHA Standard Methods 4500-O and
// used across USGS practice. Tk in kelvin.
export function doSaturationMgL(tempC: number): number {
  const tk = tempC + 273.15;
  const lnDo =
    -139.34411 +
    (1.575701e5 / tk) -
    (6.642308e7 / (tk * tk)) +
    (1.243800e10 / (tk * tk * tk)) -
    (8.621949e11 / (tk * tk * tk * tk));
  return Math.exp(lnDo);
}

export type WqiReadings = {
  ph?: number | null;
  doMgL?: number | null;
  doTempC?: number | null;
  doPercentSat?: number | null;
  bod?: number | null;
  nitrate?: number | null;
  phosphate?: number | null;
  turbidity?: number | null;
};

export type WqiSubIndexRow = {
  param: WqiParam;
  label: string;
  value: number | null;
  unit: string;
  q: number | null;
  weightNorm: number;
};

export type WqiResult = {
  readings: WqiReadings;
  doSaturationMgL: number | null;
  doPercentSat: number | null;
  subIndices: WqiSubIndexRow[];
  wqi: number | null;
  wqiClass: string | null;
  weightsRenormalized: boolean;
  notes: string[];
};

export function nsfWqiClass(wqi: number): string {
  if (wqi >= 90) return "Excellent";
  if (wqi >= 70) return "Good";
  if (wqi >= 50) return "Medium";
  if (wqi >= 25) return "Bad";
  return "Very bad";
}

export function weightedWqi(readings: WqiReadings): WqiResult {
  const doSat = readings.doMgL !== null && readings.doMgL !== undefined && readings.doTempC !== null && readings.doTempC !== undefined ? doSaturationMgL(readings.doTempC) : null;
  const doPct = readings.doPercentSat !== null && readings.doPercentSat !== undefined ? readings.doPercentSat : doSat !== null && readings.doMgL ? (100 * readings.doMgL) / doSat : null;

  const rows: { param: WqiParam; label: string; value: number | null; unit: string }[] = [
    { param: "ph", label: "pH", value: readings.ph ?? null, unit: "pH units" },
    { param: "do", label: "Dissolved oxygen", value: doPct, unit: "% saturation" },
    { param: "bod", label: "BOD", value: readings.bod ?? null, unit: "mg/L" },
    { param: "nitrate", label: "Nitrate (as N)", value: readings.nitrate ?? null, unit: "mg/L N" },
    { param: "phosphate", label: "Phosphate (as PO4)", value: readings.phosphate ?? null, unit: "mg/L PO4" },
    { param: "turbidity", label: "Turbidity", value: readings.turbidity ?? null, unit: "NTU" },
  ];

  const present = rows.filter((r) => r.value !== null && Number.isFinite(r.value));
  const weightSum = present.reduce((acc, r) => acc + NSF_WEIGHTS[r.param], 0);
  const subIndices: WqiSubIndexRow[] = rows.map((r) => {
    const q = r.value !== null && Number.isFinite(r.value) ? ratingCurveQ(r.param, r.value) : null;
    const raw = NSF_WEIGHTS[r.param];
    return {
      param: r.param,
      label: r.label,
      value: r.value,
      unit: r.unit,
      q,
      weightNorm: present.length > 0 && weightSum > 0 && r.value !== null && Number.isFinite(r.value) ? raw / weightSum : 0,
    };
  });
  const wqi = present.length > 0 && weightSum > 0 ? subIndices.reduce((acc, r) => acc + (r.q ?? 0) * r.weightNorm, 0) : null;

  return {
    readings,
    doSaturationMgL: doSat,
    doPercentSat: doPct,
    subIndices,
    wqi,
    wqiClass: wqi === null ? null : nsfWqiClass(wqi),
    weightsRenormalized: present.length < 6,
    notes: [
      "Sub-index concept: NSF Water Quality Index (Brown et al. 1970; weights per McClelland 1974 revision). The original q-charts are graphical; these piecewise-linear knots are the documented curves implemented here.",
      "Weights are renormalized over the parameters actually present; with fewer than the 9 NSF parameters the result is a subset index, not certified NSF output.",
      "DO saturation: Benson and Krause (1984) equation as adopted by APHA 4500-O / USGS.",
    ],
  };
}

// ---------------------------------------------------------------------------
// CCME Water Quality Index 1.0 (CCME 2001, "Canadian water quality guidelines
// for the protection of aquatic life: CCME Water Quality Index", user's
// manual). F1 scope = percent of failed parameters, F2 frequency = percent of
// failed tests, F3 amplitude from normalized excursions (nse) with the
// asymptotic formula F3 = (sum nse / (sum nse + tests)) * 100, and
// WQI = 100 - sqrt(F1^2 + F2^2 + F3^2) / 1.732.
// Categories: Excellent 95-100, Good 80-94, Fair 65-79, Marginal 45-64,
// Poor 0-44.
export type CcmeObjective =
  | { kind: "range"; lo: number; hi: number }
  | { kind: "min"; value: number }
  | { kind: "max"; value: number };

export type CcmeObjectives = {
  ph?: CcmeObjective;
  doMgL?: CcmeObjective;
  bod?: CcmeObjective;
  nitrate?: CcmeObjective;
  phosphate?: CcmeObjective;
  turbidity?: CcmeObjective;
};

// CCME keys include the dissolved oxygen reading name used in the API payload.
export type CcmeParam = WqiParam | "doMgL";

export const CCME_DEFAULT_OBJECTIVES: Required<CcmeObjectives> = {
  ph: { kind: "range", lo: 6.5, hi: 8.5 },
  doMgL: { kind: "min", value: 5 },
  bod: { kind: "max", value: 5 },
  nitrate: { kind: "max", value: 10 },
  phosphate: { kind: "max", value: 0.5 },
  turbidity: { kind: "max", value: 5 },
};

export type CcmeResult = {
  objectives: Required<CcmeObjectives>;
  totalParams: number;
  failedParams: number;
  totalTests: number;
  failedTests: number;
  f1: number;
  f2: number;
  f3: number;
  wqi: number;
  category: string;
  harmonicVariantWqi: number;
  nse: { param: CcmeParam; nse: number }[];
  notes: string[];
};

export function ccmeCategory(wqi: number): string {
  if (wqi >= 95) return "Excellent";
  if (wqi >= 80) return "Good";
  if (wqi >= 65) return "Fair";
  if (wqi >= 45) return "Marginal";
  return "Poor";
}

function excursionNse(value: number, objective: CcmeObjective): number | null {
  if (objective.kind === "range") {
    if (value > objective.hi) return (value - objective.hi) / objective.hi;
    if (value < objective.lo) return (objective.lo - value) / objective.lo;
    return null;
  }
  if (objective.kind === "max" && value > objective.value) return (value - objective.value) / objective.value;
  if (objective.kind === "min" && value < objective.value) return (objective.value - value) / objective.value;
  return null;
}

export function ccmeWqi(readings: WqiReadings, objectives?: CcmeObjectives): CcmeResult | null {
  const objs: Required<CcmeObjectives> = { ...CCME_DEFAULT_OBJECTIVES, ...(objectives ?? {}) };
  const tests: { param: CcmeParam; value: number | null; objective: CcmeObjective }[] = [
    { param: "ph", value: readings.ph ?? null, objective: objs.ph },
    { param: "doMgL", value: readings.doMgL ?? null, objective: objs.doMgL },
    { param: "bod", value: readings.bod ?? null, objective: objs.bod },
    { param: "nitrate", value: readings.nitrate ?? null, objective: objs.nitrate },
    { param: "phosphate", value: readings.phosphate ?? null, objective: objs.phosphate },
    { param: "turbidity", value: readings.turbidity ?? null, objective: objs.turbidity },
  ];
  const withValue = tests.filter((t) => t.value !== null && Number.isFinite(t.value));
  if (withValue.length === 0) return null;

  const nseList: { param: CcmeParam; nse: number }[] = [];
  const failedParams = new Set<CcmeParam>();
  let failedTests = 0;
  let nseSum = 0;
  for (const t of withValue) {
    const nse = excursionNse(t.value as number, t.objective);
    if (nse !== null) {
      failedTests += 1;
      failedParams.add(t.param);
      nseSum += nse;
      nseList.push({ param: t.param, nse });
    }
  }
  const f1 = (100 * failedParams.size) / withValue.length;
  const f2 = (100 * failedTests) / withValue.length;
  const f3 = ((nseSum / (nseSum + withValue.length)) * 100);
  const wqi = 100 - Math.sqrt(f1 * f1 + f2 * f2 + f3 * f3) / 1.732;

  // Harmonic-mean aggregation variant of the three sub-scores (100 - F1,
  // 100 - F2, 100 - F3). Documented as a non-standard alternative implemented
  // for comparison, not part of CCME 2001.
  const subs = [100 - f1, 100 - f2, 100 - f3];
  const harmonicVariantWqi = subs.some((s) => s <= 0) ? 0 : 3 / subs.reduce((acc, s) => acc + 1 / s, 0);

  return {
    objectives: objs,
    totalParams: withValue.length,
    failedParams: failedParams.size,
    totalTests: withValue.length,
    failedTests,
    f1,
    f2,
    f3,
    wqi,
    category: ccmeCategory(wqi),
    harmonicVariantWqi,
    nse: nseList,
    notes: [
      "CCME Water Quality Index 1.0 (CCME 2001 user's manual): WQI = 100 - sqrt(F1^2 + F2^2 + F3^2) / 1.732; F1 scope, F2 frequency, F3 amplitude.",
      "The harmonic-mean aggregation of (100 - F1, 100 - F2, 100 - F3) is a documented non-standard variant, not part of CCME 2001.",
      "Default objectives are screening values (WHO drinking pH 6.5-8.5, EPA nitrate MCL 10 mg/L N, typical 5 mg/L BOD and 5 NTU turbidity screening, 0.5 mg/L PO4 eutrophication screening, 5 mg/L DO aquatic life); override them for a real determination.",
    ],
  };
}

// ---------------------------------------------------------------------------
// 5. Wind-rose weighted site screening
// ---------------------------------------------------------------------------
const EARTH_R = 6371008.8; // mean Earth radius, m (IUGG mean radius R1)

export function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(s)));
}

export function initialBearingDeg(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = Math.PI / 180;
  const p1 = lat1 * toRad;
  const p2 = lat2 * toRad;
  const dl = (lon2 - lon1) * toRad;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (Math.atan2(y, x) / toRad + 360) % 360;
}

function angDiffDeg(a: number, b: number): number {
  return Math.abs(((a - b + 540) % 360) - 180);
}

export type WindRow = { speedMs: number; dirDeg: number };

// Fraction of wind energy blowing from the source toward the receiver: the
// bearing source -> receiver must lie within 45 degrees of the meteorological
// "from" direction (Open-Meteo wind_direction_10m convention), weighted by
// wind speed. Returns null when there is no usable wind data.
export function downwindFraction(windRows: WindRow[] | null, bearingDeg: number): number | null {
  if (!windRows || windRows.length === 0) return null;
  let total = 0;
  let hit = 0;
  for (const row of windRows) {
    const v = Math.max(0, row.speedMs);
    total += v;
    if (angDiffDeg(bearingDeg, row.dirDeg) <= 45) hit += v;
  }
  if (total <= 0) return null;
  return hit / total;
}

export type ScreenActivity = {
  id?: string;
  kind?: string;
  lat: number;
  lon: number;
  severity?: number; // 0..10, default 5
  bufferKm?: number; // default 5 km
};

export type ScreenActivityRow = {
  id: string;
  kind: string;
  lat: number;
  lon: number;
  severity: number;
  bufferM: number;
  distanceM: number;
  bearingDeg: number;
  decayWeight: number;
  downwindFraction: number | null;
  windMixFactor: number;
  contribution: number;
};

export type ScreenResult = {
  site: { lat: number; lon: number };
  activities: ScreenActivityRow[];
  compositeScore: number | null;
  band: string | null;
  windHours: number;
  meanWindSpeedMs: number | null;
  windDataAvailable: boolean;
  formula: string;
  notes: string[];
};

export const SCREEN_FORMULA =
  "contribution_i = severity_i * decay_i * windMix_i; decay_i = max(0, 1 - distance_i / bufferM_i) (linear distance decay inside the buffer); windMix_i = 0.3 + 0.7 * downwindFraction_i (0.5 when no wind data); composite = 100 * sum(contributions) / sum(severities); bands: 0-25 low, 25-50 moderate, 50-75 elevated, 75-100 high";

// Pure deterministic scorer: the route fetches wind rows and calls this.
export function screenScore(site: { lat: number; lon: number }, activities: ScreenActivity[], windRows: WindRow[] | null): ScreenResult {
  const rows: ScreenActivityRow[] = activities.map((a, i) => {
    const distanceM = haversineM(site.lat, site.lon, a.lat, a.lon);
    const bufferM = Math.min(50000, Math.max(100, (a.bufferKm === undefined ? 5 : a.bufferKm) * 1000));
    const severity = Math.min(10, Math.max(0, a.severity === undefined ? 5 : a.severity));
    const decayWeight = distanceM >= bufferM ? 0 : Math.max(0, 1 - distanceM / bufferM);
    const bearingDeg = initialBearingDeg(a.lat, a.lon, site.lat, site.lon);
    const dw = downwindFraction(windRows, bearingDeg);
    const windMixFactor = dw === null ? 0.5 : 0.3 + 0.7 * dw;
    return {
      id: a.id ?? `activity-${i + 1}`,
      kind: a.kind ?? "unspecified",
      lat: a.lat,
      lon: a.lon,
      severity,
      bufferM,
      distanceM,
      bearingDeg,
      decayWeight,
      downwindFraction: dw,
      windMixFactor,
      contribution: severity * decayWeight * windMixFactor,
    };
  });
  const severitySum = rows.reduce((acc, r) => acc + r.severity, 0);
  const compositeScore = severitySum > 0 ? (100 * rows.reduce((acc, r) => acc + r.contribution, 0)) / severitySum : null;
  const band = compositeScore === null ? null : compositeScore < 25 ? "low" : compositeScore < 50 ? "moderate" : compositeScore < 75 ? "elevated" : "high";
  const windHours = windRows ? windRows.length : 0;
  const meanWindSpeedMs = windRows && windRows.length > 0 ? windRows.reduce((acc, r) => acc + Math.max(0, r.speedMs), 0) / windRows.length : null;
  return {
    site,
    activities: rows,
    compositeScore,
    band,
    windHours,
    meanWindSpeedMs,
    windDataAvailable: windRows !== null && windRows.length > 0,
    formula: SCREEN_FORMULA,
    notes: [
      "Prototype proximity screening index with distance-decay and wind-rose weighting; not a regulatory determination and not a dispersion model.",
      "Wind directions follow the meteorological 'from' convention of Open-Meteo wind_direction_10m; the 45 degree cone approximates one 8-sector wind rose bin.",
      "The 0.3 baseline windMix factor keeps a floor exposure for calm and shifting winds; this is a documented modelling choice, not measured exposure.",
    ],
  };
}

export async function fetchWindRose(lat: number, lon: number): Promise<{ rows: WindRow[]; attribution: string }> {
  const url =
    `${FORECAST_URL}?latitude=${lat}&longitude=${lon}` +
    `&hourly=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms&forecast_days=2&timezone=auto`;
  const raw = (await withTimeout(fetchJsonVerbose(url))) as {
    hourly?: Record<string, (string | number | null)[]>;
  };
  const speed = raw.hourly?.wind_speed_10m ?? [];
  const dir = raw.hourly?.wind_direction_10m ?? [];
  const time = (raw.hourly?.time as string[] | undefined) ?? [];
  const rows: WindRow[] = [];
  for (let i = 0; i < time.length; i++) {
    const s = numOrNull(speed[i]);
    const d = numOrNull(dir[i]);
    if (s === null || d === null) continue;
    rows.push({ speedMs: s, dirDeg: d });
  }
  return { rows, attribution: WIND_ATTRIBUTION };
}
