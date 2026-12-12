// GEO OS environmental intelligence API: air quality (live Open-Meteo
// Air Quality API, CAMS model), Gaussian plume dispersion (Pasquill-Gifford +
// Briggs), point-source noise attenuation (ISO 9613-2 simplified), water
// quality index (NSF style sub-indices + CCME WQI) and wind-rose weighted
// environmental site screening. POST { action, params } runs one action.
// Validation errors are HTTP 400 with the verbatim message; upstream Open-Meteo
// failures surface the upstream error string verbatim with HTTP 502. GET
// returns this capability document.
import { clientIp, jsonError, rateLimit } from "@/lib/geoos/http";
import {
  AIR_ATTRIBUTION,
  WIND_ATTRIBUTION,
  ccmeWqi,
  fetchAir,
  fetchWindRose,
  gaussianPlume,
  noiseAssessment,
  screenScore,
  weightedWqi,
  type CcmeObjective,
  type CcmeObjectives,
  type NoiseBarrier,
  type PasquillClass,
  type PlumeInputs,
  type ScreenActivity,
  type Terrain,
  type WqiReadings,
} from "@/lib/geoos/env";

export const dynamic = "force-dynamic";

const ACTIONS = ["air", "plume", "noise", "wqi", "screen"] as const;
type Action = (typeof ACTIONS)[number];

const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_CAP = 200;

// Module-level (per server instance) in-memory cache, keyed separately for air
// and wind. Honest limitation: not shared across instances, not persisted.
const globalForEnv = globalThis as unknown as {
  geoosEnvCache?: Map<string, { value: Record<string, unknown>; expires: number }>;
};
const cache = (globalForEnv.geoosEnvCache ??= new Map());

function cacheGet(key: string): Record<string, unknown> | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expires < Date.now()) {
    cache.delete(key);
    return undefined;
  }
  return hit.value;
}

function cacheSet(key: string, value: Record<string, unknown>) {
  cache.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
  if (cache.size > CACHE_CAP) {
    while (cache.size > CACHE_CAP) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }
  }
}

export async function GET() {
  return Response.json({
    app: "env",
    endpoint: "/api/geoos/env",
    method: "POST",
    actions: [
      { id: "air", params: { lat: "decimal degrees, -90..90", lon: "decimal degrees, -180..180" }, description: "live Open-Meteo Air Quality API: pm2_5, pm10, ozone, NO2, SO2, CO, US AQI, European AQI, current plus 48 hourly values (past_days=1, forecast_days=1), with US EPA AQI bands and EEA European AQI band classification computed from CAMS sub-indices; nulls preserved verbatim" },
      { id: "plume", params: { emissionRateGps: "positive number, g/s", stackHeightM: "non-negative number, m", windSpeedMps: "positive number, clamped to 0.5 minimum", stabilityClass: "Pasquill-Gifford A..F", terrain: "rural or urban (Briggs sigma curve set)", stackGasExitVelocityMps: "optional number, enables Briggs plume rise", stackDiameterM: "optional number, m", gasTempC: "optional number, stack gas temperature", ambientTempC: "optional number, default 20", thresholdsUgm3: "optional array of positive thresholds in ug/m3 for contour distances" }, description: "steady-state Gaussian ground-level centreline concentrations C(x,0,0) at 50 m..5 km with Briggs sigma curves, Briggs buoyant plume rise, peak concentration and threshold contour distances" },
      { id: "noise", params: { octaveLw500Db: "number, sound power level dB re 1 pW at 500 Hz", octaveLw1000Db: "number, 1 kHz", octaveLw2000Db: "number, 2 kHz", receiverDistanceM: "positive number, m", tempC: "optional, default 20", rhPercent: "optional 0..100, default 70", barrier: "none, marginal or good" }, description: "ISO 9613-2 simplified octave band propagation (geometric divergence, ISO 9613-1 atmospheric absorption, barrier screening values), A-weighted total and WHO 55/45 dB day/night compliance verdict" },
      { id: "wqi", params: { readings: { ph: "number", doMgL: "number", doTempC: "number, water temperature for oxygen saturation", doPercentSat: "optional override, percent saturation", bod: "number, mg/L", nitrate: "number, mg/L N", phosphate: "number, mg/L PO4", turbidity: "number, NTU" }, objectives: "optional CCME objectives override (range, min or max per parameter)" }, description: "NSF-style weighted sub-indices with documented rating curves plus CCME WQI (F1 scope, F2 frequency, F3 amplitude) and a harmonic-mean variant, both categorized" },
      { id: "screen", params: { lat: "site latitude", lon: "site longitude", activities: "array of { lat, lon, kind?, id?, severity 0..10, bufferKm } (max 50)" }, description: "proximity risk screening: haversine distances, linear distance decay inside buffers, Open-Meteo wind-rose downwind weighting over 48 forecast hours, composite score with the formula disclosed" },
    ],
    nullSemantics: "null means the upstream model grid has no value for that variable; nulls are preserved verbatim, never replaced by zeros",
    cache: "in-memory, 15 min TTL, cap 200 entries, keyed air/wind lat/lon rounded to 2 decimals, honest cached flag",
    rateLimit: "60 calls per minute per IP",
    standards: {
      aqi: "US EPA AQI categories (40 CFR Part 58 App. G); EEA European Air Quality Index bands (EEA 2021)",
      dispersion: "Pasquill-Gifford sigma curves per Briggs 1973 / Turner AP-26 1970 / Hanna, Briggs, Hosker 1982; Gaussian kernel per Gifford 1961; SCREEN3 final-rise convention (EPA-454/R-92-006)",
      noise: "ISO 9613-2:2007 simplified, ISO 9613-1:1993 atmospheric absorption, WHO 1999 Guidelines for Community Noise 55/45 dB",
      water: "NSF WQI concept (Brown et al. 1970, McClelland 1974 weights), CCME WQI 1.0 (CCME 2001), Benson-Krause 1984 oxygen saturation",
    },
    attribution: AIR_ATTRIBUTION + " / " + WIND_ATTRIBUTION,
  });
}

type Params = Record<string, unknown>;

function needParams(body: { params?: unknown }): Params {
  if (!body.params || typeof body.params !== "object" || Array.isArray(body.params)) {
    throw new Error(`field "params" must be a JSON object of action parameters; received ${body.params === undefined ? "nothing" : Array.isArray(body.params) ? "an array" : typeof body.params}`);
  }
  return body.params as Params;
}

function num(params: Params, key: string): number {
  const v = params[key];
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n)) {
    throw new Error(`params.${key} must be a number; received ${JSON.stringify(v ?? null)}`);
  }
  return n;
}

function optNum(params: Params, key: string): number | undefined {
  return params[key] === undefined || params[key] === null ? undefined : num(params, key);
}

function coord(params: Params, key: string, min: number, max: number): number {
  const v = num(params, key);
  if (v < min || v > max) {
    throw new Error(`params.${key} out of range: ${v} (valid ${min}..${max})`);
  }
  return v;
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(`env:${ip}`, 60, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 60 calls per minute; retry after ${rl.retryAfterSec}s`, { retryAfterSec: rl.retryAfterSec });
  try {
    const body = (await req.json().catch(() => {
      throw new Error("request body is not valid JSON");
    })) as { action?: unknown; params?: unknown };
    if (typeof body.action !== "string" || !(ACTIONS as readonly string[]).includes(body.action)) {
      return jsonError(400, `field "action" must be one of: ${ACTIONS.join(", ")}; received ${JSON.stringify(body.action ?? null)}`);
    }
    const action = body.action as Action;
    const params = needParams(body);

    if (action === "air") {
      const lat = coord(params, "lat", -90, 90);
      const lon = coord(params, "lon", -180, 180);
      const key = `env:air:${lat.toFixed(2)},${lon.toFixed(2)}`;
      const cached = cacheGet(key);
      if (cached) return Response.json({ ...cached, cached: true });
      try {
        const air = await fetchAir(lat, lon);
        const out: Record<string, unknown> = { ...air };
        cacheSet(key, out);
        return Response.json({ ...out, cached: false });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return jsonError(502, message, { attribution: AIR_ATTRIBUTION });
      }
    }

    if (action === "plume") {
      const emissionRateGps = num(params, "emissionRateGps");
      if (emissionRateGps <= 0) throw new Error(`params.emissionRateGps must be positive, received ${emissionRateGps}`);
      const stackHeightM = num(params, "stackHeightM");
      if (stackHeightM < 0) throw new Error(`params.stackHeightM must be non-negative, received ${stackHeightM}`);
      const windSpeedMps = num(params, "windSpeedMps");
      if (windSpeedMps <= 0) throw new Error(`params.windSpeedMps must be positive, received ${windSpeedMps}`);
      const clsRaw = params.stabilityClass;
      if (typeof clsRaw !== "string" || !/^[A-F]$/.test(clsRaw)) {
        throw new Error(`params.stabilityClass must be one of A, B, C, D, E, F; received ${JSON.stringify(clsRaw ?? null)}`);
      }
      const terrainRaw = params.terrain === undefined ? "rural" : params.terrain;
      if (terrainRaw !== "rural" && terrainRaw !== "urban") {
        throw new Error(`params.terrain must be "rural" or "urban"; received ${JSON.stringify(terrainRaw)}`);
      }
      const exitV = optNum(params, "stackGasExitVelocityMps");
      if (exitV !== undefined && exitV < 0) throw new Error(`params.stackGasExitVelocityMps must be non-negative, received ${exitV}`);
      const diam = optNum(params, "stackDiameterM");
      if (diam !== undefined && diam <= 0) throw new Error(`params.stackDiameterM must be positive, received ${diam}`);
      const gasT = optNum(params, "gasTempC");
      const ambT = optNum(params, "ambientTempC");
      let thresholds: number[] | null = null;
      if (params.thresholdsUgm3 !== undefined) {
        if (!Array.isArray(params.thresholdsUgm3)) throw new Error("params.thresholdsUgm3 must be an array of positive numbers");
        thresholds = (params.thresholdsUgm3 as unknown[]).map((t) => {
          const n = typeof t === "number" ? t : NaN;
          if (!Number.isFinite(n) || n <= 0) throw new Error(`params.thresholdsUgm3 entries must be positive numbers; received ${JSON.stringify(t)}`);
          return n;
        });
        if (thresholds.length === 0) throw new Error("params.thresholdsUgm3 must contain at least one positive number");
      }
      const inputs: PlumeInputs = {
        emissionRateGps,
        stackHeightM,
        windSpeedMps,
        stabilityClass: clsRaw as PasquillClass,
        terrain: terrainRaw as Terrain,
        stackGasExitVelocityMps: exitV ?? null,
        stackDiameterM: diam ?? null,
        gasTempC: gasT ?? null,
        ambientTempC: ambT ?? null,
        thresholdsUgm3: thresholds,
      };
      return Response.json({ ok: true, action, ...gaussianPlume(inputs) });
    }

    if (action === "noise") {
      const lw500 = num(params, "octaveLw500Db");
      const lw1000 = num(params, "octaveLw1000Db");
      const lw2000 = num(params, "octaveLw2000Db");
      const d = num(params, "receiverDistanceM");
      if (d <= 0) throw new Error(`params.receiverDistanceM must be positive, received ${d}`);
      const tempC = optNum(params, "tempC") ?? 20;
      const rh = optNum(params, "rhPercent") ?? 70;
      if (rh < 0 || rh > 100) throw new Error(`params.rhPercent out of range: ${rh} (valid 0..100)`);
      const barrierRaw = params.barrier === undefined ? "none" : params.barrier;
      if (barrierRaw !== "none" && barrierRaw !== "marginal" && barrierRaw !== "good") {
        throw new Error(`params.barrier must be "none", "marginal" or "good"; received ${JSON.stringify(barrierRaw)}`);
      }
      return Response.json({
        ok: true,
        action,
        ...noiseAssessment({
          octaveLw500Db: lw500,
          octaveLw1000Db: lw1000,
          octaveLw2000Db: lw2000,
          receiverDistanceM: d,
          tempC,
          rhPercent: rh,
          barrier: barrierRaw as NoiseBarrier,
        }),
      });
    }

    if (action === "wqi") {
      const readingsRaw = params.readings;
      if (!readingsRaw || typeof readingsRaw !== "object" || Array.isArray(readingsRaw)) {
        throw new Error(`params.readings must be a JSON object with numeric readings (ph, doMgL, doTempC, bod, nitrate, phosphate, turbidity); received ${readingsRaw === undefined ? "nothing" : Array.isArray(readingsRaw) ? "an array" : typeof readingsRaw}`);
      }
      const r = readingsRaw as Record<string, unknown>;
      const readings: WqiReadings = {
        ph: optNum(r, "ph") ?? null,
        doMgL: optNum(r, "doMgL") ?? null,
        doTempC: optNum(r, "doTempC") ?? null,
        doPercentSat: optNum(r, "doPercentSat") ?? null,
        bod: optNum(r, "bod") ?? null,
        nitrate: optNum(r, "nitrate") ?? null,
        phosphate: optNum(r, "phosphate") ?? null,
        turbidity: optNum(r, "turbidity") ?? null,
      };
      let objectives: CcmeObjectives | undefined;
      if (params.objectives !== undefined) {
        if (!params.objectives || typeof params.objectives !== "object" || Array.isArray(params.objectives)) {
          throw new Error("params.objectives must be a JSON object mapping parameter names to { kind: range, lo, hi } or { kind: min|max, value }");
        }
        objectives = params.objectives as CcmeObjectives;
      }
      const nsf = weightedWqi(readings);
      const ccme = ccmeWqi(readings, objectives);
      return Response.json({ ok: true, action, nsf, ccme });
    }

    // screen
    const lat = coord(params, "lat", -90, 90);
    const lon = coord(params, "lon", -180, 180);
    const activitiesRaw = params.activities;
    if (!Array.isArray(activitiesRaw)) throw new Error("params.activities must be an array of activity objects");
    if (activitiesRaw.length === 0) throw new Error("params.activities must contain at least one activity");
    if (activitiesRaw.length > 50) throw new Error(`params.activities exceeds the cap of 50 activities, received ${activitiesRaw.length}`);
    const activities: ScreenActivity[] = activitiesRaw.map((a, i) => {
      if (!a || typeof a !== "object" || Array.isArray(a)) throw new Error(`params.activities[${i}] must be an object with lat and lon`);
      const obj = a as Record<string, unknown>;
      const aLat = coord(obj, "lat", -90, 90);
      const aLon = coord(obj, "lon", -180, 180);
      const severity = obj.severity === undefined ? undefined : num(obj, "severity");
      if (severity !== undefined && (severity < 0 || severity > 10)) throw new Error(`params.activities[${i}].severity out of range: ${severity} (valid 0..10)`);
      const bufferKm = obj.bufferKm === undefined ? undefined : num(obj, "bufferKm");
      if (bufferKm !== undefined && bufferKm <= 0) throw new Error(`params.activities[${i}].bufferKm must be positive, received ${bufferKm}`);
      return {
        id: typeof obj.id === "string" ? obj.id : undefined,
        kind: typeof obj.kind === "string" ? obj.kind : undefined,
        lat: aLat,
        lon: aLon,
        severity,
        bufferKm,
      };
    });
    const windKey = `env:wind:${lat.toFixed(2)},${lon.toFixed(2)}`;
    const windCached = cacheGet(windKey);
    let windRows: { speedMs: number; dirDeg: number }[];
    let windAttr: string;
    if (windCached) {
      windRows = windCached.rows as { speedMs: number; dirDeg: number }[];
      windAttr = windCached.attribution as string;
    } else {
      try {
        const wind = await fetchWindRose(lat, lon);
        windRows = wind.rows;
        windAttr = wind.attribution;
        cacheSet(windKey, { rows: windRows, attribution: windAttr });
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        return jsonError(502, message, { attribution: WIND_ATTRIBUTION });
      }
    }
    const result = screenScore({ lat, lon }, activities, windRows);
    return Response.json({
      ok: true,
      action,
      ...result,
      wind: { hours: windRows.length, attribution: windAttr },
      cached: Boolean(windCached),
    });
  } catch (e) {
    return jsonError(400, e instanceof Error ? e.message : String(e));
  }
}
