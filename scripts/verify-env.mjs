#!/usr/bin/env node
// GEO OS verify-env: environmental intelligence vertical over deterministic
// fixtures and live data. Deterministic parts recompute every expectation
// inline with independent re-typed implementations (US EPA AQI bands, EEA
// sub-index breakpoints, Briggs sigma curves, the Gaussian kernel, ISO 9613-1
// absorption, NSF rating curves, CCME WQI, haversine screening) and compare
// them against the lib (src/lib/geoos/env.ts) and the fixtures under
// tests/fixtures/env/. Live parts hit the real keyless Open-Meteo Air Quality
// API directly and the dev-server route POST /api/geoos/env (BASE_URL env
// overrides the host). Node 24 cannot resolve the lib's extensionless imports,
// so the script respawns under bun when the direct import fails (same pattern
// as scripts/verify-geohaz.mjs). Run: node scripts/verify-env.mjs
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const FIXTURES = join(ROOT, "tests", "fixtures", "env");
const LIB = join(ROOT, "src", "lib", "geoos", "env.ts");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const ROUTE = `${BASE}/api/geoos/env`;

let pass = 0;
let fail = 0;
const failures = [];

function check(name, cond, detail) {
  const d = detail === undefined ? "" : ` :: ${String(detail).slice(0, 300)}`;
  if (cond) {
    pass += 1;
    console.log(`CHECK ${pass + fail}: ${name}: PASS${d}`);
  } else {
    fail += 1;
    const line = `CHECK ${pass + fail}: ${name}: FAIL${d}`;
    failures.push(name);
    console.log(line);
  }
}

function note(msg) {
  console.log(`NOTE ${msg}`);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function loadLib() {
  try {
    return await import(LIB);
  } catch {
    const probe = spawnSync("bun", ["--version"], { encoding: "utf8" });
    if (probe.status !== 0) {
      throw new Error(`cannot import ${LIB}: node failed and bun is unavailable`);
    }
    const r = spawnSync("bun", [fileURLToPath(import.meta.url)], { stdio: "inherit", env: process.env });
    process.exit(r.status ?? 1);
  }
}

function relErr(observed, expected) {
  return Math.abs(observed - expected) / Math.max(Math.abs(expected), 1e-30);
}

function approx(observed, expected, tolRel = 1e-9) {
  return Number.isFinite(observed) && relErr(observed, expected) <= tolRel;
}

// ---------------------------------------------------------------------------
// Independent re-implementations (fresh re-typed code, never the lib itself)
// ---------------------------------------------------------------------------

// US EPA AQI categories, 40 CFR Part 58 App. G.
function usAqiBandRecompute(aqi) {
  if (aqi === null || !Number.isFinite(aqi) || aqi < 0) return null;
  if (aqi <= 50) return "good";
  if (aqi <= 100) return "moderate";
  if (aqi <= 150) return "usg";
  if (aqi <= 200) return "unhealthy";
  if (aqi <= 300) return "very-unhealthy";
  return "hazardous";
}

// EEA European Air Quality Index bands: half-open [prev, max) per pollutant,
// sub-index = top of matched band (101 minimum in the open band).
const EEA_TOPS = {
  pm2_5: [10, 20, 25, 50, 75, Infinity],
  pm10: [20, 40, 50, 100, 150, Infinity],
  no2: [40, 90, 120, 230, 340, Infinity],
  o3: [50, 100, 130, 240, 380, Infinity],
  so2: [40, 90, 120, 230, 340, Infinity],
};
const EEA_NAMES = ["Good", "Fair", "Moderate", "Poor", "Very poor", "Extremely poor"];

function eeaSubRecompute(pollutant, value) {
  if (value === null || !Number.isFinite(value) || value < 0) return null;
  const tops = EEA_TOPS[pollutant];
  for (let i = 0; i < tops.length; i++) {
    if (value < tops[i]) {
      return { band: EEA_NAMES[i], index: Number.isFinite(tops[i]) ? tops[i] : Math.max(101, Math.ceil(value)) };
    }
  }
  return { band: "Extremely poor", index: Math.max(101, Math.ceil(value)) };
}

function eeaIndexBandRecompute(index) {
  if (index < 20) return "Good";
  if (index < 40) return "Fair";
  if (index < 60) return "Moderate";
  if (index < 80) return "Poor";
  if (index < 100) return "Very poor";
  return "Extremely poor";
}

// Briggs 1973 sigma curves (Turner AP-26 1970; Hanna, Briggs, Hosker 1982).
function sigmaYRuralRecompute(cls, x) {
  const coef = { A: 0.22, B: 0.16, C: 0.11, D: 0.08, E: 0.06, F: 0.04 };
  return coef[cls] * x * Math.pow(1 + 0.0001 * x, -0.5);
}
function sigmaZRuralRecompute(cls, x) {
  switch (cls) {
    case "A": return 0.20 * x;
    case "B": return 0.12 * x;
    case "C": return 0.08 * x * Math.pow(1 + 0.0002 * x, -0.5);
    case "D": return 0.06 * x * Math.pow(1 + 0.0015 * x, -0.5);
    case "E": return 0.03 * x * Math.pow(1 + 0.0003 * x, -0.5);
    case "F": return 0.016 * x * Math.pow(1 + 0.0003 * x, -0.5);
    default: return NaN;
  }
}
function sigmaYUrbanRecompute(cls, x) {
  const coef = cls === "A" || cls === "B" ? 0.32 : cls === "C" ? 0.22 : cls === "D" ? 0.16 : 0.11;
  return coef * x * Math.pow(1 + 0.0004 * x, -0.5);
}
function sigmaZUrbanRecompute(cls, x) {
  const paired = cls === "A" ? "B" : cls === "E" || cls === "F" ? "E" : cls;
  switch (paired) {
    case "B": return 0.24 * x * Math.pow(1 + 0.001 * x, -0.5);
    case "C": return 0.20 * x;
    case "D": return 0.14 * x * Math.pow(1 + 0.0003 * x, -0.5);
    default: return 0.08 * x * Math.pow(1 + 0.0015 * x, -0.5);
  }
}

// Ground-level centreline concentration in ug/m3.
function centerlineUgm3Recompute(q, u, sy, sz, h) {
  return ((q / (Math.PI * sy * sz * u)) * Math.exp(-(h * h) / (2 * sz * sz))) * 1e6;
}

// ISO 9613-1:1993 eq. (3) pure-air absorption, dB/m.
function alphaRecompute(freqHz, tempC, rhPercent, pressureKpa = 101.325) {
  const pr = 101.325;
  const pa = pressureKpa;
  const T = tempC + 273.15;
  const T0 = 293.15;
  const T01 = 273.16;
  const psat = pr * Math.pow(10, -6.8346 * Math.pow(T01 / T, 1.261) + 4.6151);
  const h = ((psat * (rhPercent / 100)) / pa) * 100;
  const frO = (pa / pr) * (24 + (4.04e4 * h * (0.02 + h)) / (0.391 + h));
  const frN = (pa / pr) * Math.pow(T / T0, -0.5) * (9 + 280 * h * Math.exp(-4.17 * (Math.pow(T / T0, -1 / 3) - 1)));
  const f2 = freqHz * freqHz;
  const classical = 1.84e-11 * Math.pow(pa / pr, -1) * Math.pow(T / T0, 0.5);
  const oxygen = (0.01275 * Math.exp(-2239.1 / T)) / (frO + f2 / frO);
  const nitrogen = (0.1068 * Math.exp(-3352.0 / T)) / (frN + f2 / frN);
  return 8.686 * f2 * (classical + oxygen + nitrogen);
}

function adivRecompute(d) {
  return 20 * Math.log10(d) + 11;
}

const A_WEIGHT = { 500: -3.2, 1000: 0.0, 2000: 1.2 };

function totalDbRecompute(levels) {
  let s = 0;
  for (const l of levels) s += Math.pow(10, l / 10);
  return 10 * Math.log10(s);
}

// NSF-style rating curve knots, re-typed (see env.ts for the documentation).
const CURVES = {
  ph: [[2, 0], [5, 15], [6, 50], [6.5, 75], [7, 100], [7.5, 85], [8, 65], [8.5, 50], [9, 30], [10, 15], [12, 5], [14, 0]],
  do: [[0, 0], [20, 20], [40, 40], [60, 60], [70, 75], [80, 82], [90, 90], [100, 100], [110, 98], [120, 92], [140, 80], [160, 60], [200, 30]],
  bod: [[0, 100], [1, 90], [2, 75], [3, 60], [5, 40], [8, 25], [12, 10], [20, 5], [50, 0]],
  nitrate: [[0, 100], [1, 95], [2, 90], [4, 75], [6, 60], [10, 40], [20, 20], [50, 5], [100, 0]],
  phosphate: [[0, 100], [0.1, 90], [0.2, 80], [0.5, 60], [1, 40], [2, 25], [5, 10], [10, 0]],
  turbidity: [[0, 100], [1, 95], [2, 90], [5, 75], [10, 60], [20, 45], [50, 25], [100, 10], [200, 5], [1000, 0]],
};
function qRecompute(param, value) {
  const knots = CURVES[param];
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

// Benson and Krause 1984 oxygen saturation (APHA 4500-O / USGS).
function doSatRecompute(tempC) {
  const tk = tempC + 273.15;
  const lnDo = -139.34411 + 1.575701e5 / tk - 6.642308e7 / (tk * tk) + 1.243800e10 / (tk * tk * tk) - 8.621949e11 / (tk * tk * tk * tk);
  return Math.exp(lnDo);
}

const NSF_WEIGHTS = { do: 0.17, ph: 0.11, bod: 0.11, nitrate: 0.10, phosphate: 0.10, turbidity: 0.08 };

function nsfWqiRecompute(r) {
  const doSat = r.doMgL !== undefined && r.doTempC !== undefined ? doSatRecompute(r.doTempC) : null;
  const doPct = r.doPercentSat !== undefined ? r.doPercentSat : doSat !== null ? (100 * r.doMgL) / doSat : null;
  const rows = [
    ["ph", r.ph ?? null],
    ["do", doPct],
    ["bod", r.bod ?? null],
    ["nitrate", r.nitrate ?? null],
    ["phosphate", r.phosphate ?? null],
    ["turbidity", r.turbidity ?? null],
  ].filter(([, v]) => v !== null && v !== undefined);
  const wsum = rows.reduce((acc, [p]) => acc + NSF_WEIGHTS[p], 0);
  let acc = 0;
  for (const [p, v] of rows) acc += qRecompute(p, v) * (NSF_WEIGHTS[p] / wsum);
  return { wqi: acc, doSat, doPct, q: Object.fromEntries(rows.map(([p, v]) => [p, qRecompute(p, v)])) };
}

function ccmeRecompute(r, objs = {}) {
  const defs = {
    ph: { kind: "range", lo: 6.5, hi: 8.5 },
    doMgL: { kind: "min", value: 5 },
    bod: { kind: "max", value: 5 },
    nitrate: { kind: "max", value: 10 },
    phosphate: { kind: "max", value: 0.5 },
    turbidity: { kind: "max", value: 5 },
    ...(objs ?? {}),
  };
  const tests = [
    ["ph", r.ph ?? null, defs.ph],
    ["doMgL", r.doMgL ?? null, defs.doMgL],
    ["bod", r.bod ?? null, defs.bod],
    ["nitrate", r.nitrate ?? null, defs.nitrate],
    ["phosphate", r.phosphate ?? null, defs.phosphate],
    ["turbidity", r.turbidity ?? null, defs.turbidity],
  ].filter(([, v]) => v !== null && v !== undefined);
  let failedTests = 0;
  let nseSum = 0;
  const failedParams = new Set();
  const nseList = [];
  for (const [p, v, o] of tests) {
    let nse = null;
    if (o.kind === "range") {
      if (v > o.hi) nse = (v - o.hi) / o.hi;
      else if (v < o.lo) nse = (o.lo - v) / o.lo;
    } else if (o.kind === "max" && v > o.value) nse = (v - o.value) / o.value;
    else if (o.kind === "min" && v < o.value) nse = (o.value - v) / o.value;
    if (nse !== null) {
      failedTests += 1;
      failedParams.add(p);
      nseSum += nse;
      nseList.push([p, nse]);
    }
  }
  const f1 = (100 * failedParams.size) / tests.length;
  const f2 = (100 * failedTests) / tests.length;
  const f3 = (nseSum / (nseSum + tests.length)) * 100;
  const wqi = 100 - Math.sqrt(f1 * f1 + f2 * f2 + f3 * f3) / 1.732;
  const subs = [100 - f1, 100 - f2, 100 - f3];
  const hm = subs.some((s) => s <= 0) ? 0 : 3 / subs.reduce((a, s) => a + 1 / s, 0);
  return { f1, f2, f3, wqi, hm, nseList, failedParams: failedParams.size, failedTests, totalParams: tests.length };
}

function ccmeCategoryRecompute(wqi) {
  if (wqi >= 95) return "Excellent";
  if (wqi >= 80) return "Good";
  if (wqi >= 65) return "Fair";
  if (wqi >= 45) return "Marginal";
  return "Poor";
}

// Screening math, re-typed.
const R_EARTH = 6371008.8;
function havRecompute(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(s)));
}
function bearingRecompute(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const p1 = lat1 * rad;
  const p2 = lat2 * rad;
  const dl = (lon2 - lon1) * rad;
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return ((Math.atan2(y, x) / rad + 360) % 360 + 360) % 360;
}
function angDiffRecompute(a, b) {
  return Math.abs(((a - b + 540) % 360) - 180);
}
function downwindRecompute(rows, bearingDeg) {
  let total = 0;
  let hit = 0;
  for (const row of rows) {
    const v = Math.max(0, row.speedMs);
    total += v;
    if (angDiffRecompute(bearingDeg, row.dirDeg) <= 45) hit += v;
  }
  return total <= 0 ? null : hit / total;
}
function screenRecompute(site, activities, windRows) {
  const rows = activities.map((a, i) => {
    const d = havRecompute(site.lat, site.lon, a.lat, a.lon);
    const bufferM = Math.min(50000, Math.max(100, (a.bufferKm ?? 5) * 1000));
    const severity = Math.min(10, Math.max(0, a.severity ?? 5));
    const decay = d >= bufferM ? 0 : Math.max(0, 1 - d / bufferM);
    const brg = bearingRecompute(a.lat, a.lon, site.lat, site.lon);
    const dw = downwindRecompute(windRows, brg);
    const mix = dw === null ? 0.5 : 0.3 + 0.7 * dw;
    return { id: a.id ?? `activity-${i + 1}`, distanceM: d, bearingDeg: brg, decayWeight: decay, downwindFraction: dw, windMixFactor: mix, contribution: severity * decay * mix, severity };
  });
  const severitySum = rows.reduce((a, r) => a + r.severity, 0);
  const composite = severitySum > 0 ? (100 * rows.reduce((a, r) => a + r.contribution, 0)) / severitySum : null;
  return { rows, composite };
}

// ---------------------------------------------------------------------------
// Live upstream fetch (node:https, family 4, same as src/lib/geoos/http.ts)
// ---------------------------------------------------------------------------
import https from "node:https";
const UA = "GEO-OS/1.0 (professional geospatial operating system; contact: https://muhammadwhiz.vercel.app)";

function httpsGetJson(url) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = https.request(
      {
        host: parsed.host,
        hostname: parsed.hostname,
        port: parsed.port || 443,
        path: parsed.pathname + parsed.search,
        method: "GET",
        family: 4,
        timeout: 20000,
        headers: { "User-Agent": UA, Accept: "application/json" },
      },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (c) => {
          text += c;
        });
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode ?? 0, body: JSON.parse(text) });
          } catch {
            resolve({ status: res.statusCode ?? 0, body: { parseError: text.slice(0, 200) } });
          }
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error(`upstream connect timeout (air-quality-api.open-meteo.com)`)));
    req.on("error", (e) => reject(e));
    req.end();
  });
}

async function postJson(url, payload) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(40000),
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = { parseError: `response was not JSON (HTTP ${res.status})` };
  }
  return { status: res.status, body };
}

function numOrNullOk(v) {
  return v === null || (typeof v === "number" && Number.isFinite(v));
}

const AIR_FIELDS_KARACHI = { lat: 24.86, lon: 67.01 };

async function main() {
  console.log(`verify-env against lib ${LIB}`);
  console.log(`verify-env route ${ROUTE}`);
  const lib = await loadLib();

  // ---------------- A. AQI band fixtures + lib ----------------
  const aqifix = JSON.parse(readFileSync(join(FIXTURES, "env-aqi-bands.json"), "utf8"));
  for (const c of aqifix.usAqi) {
    const band = lib.usAqiBand(c.aqi);
    check(`fixture usAqi ${c.aqi} -> ${c.band} (recompute agrees)`, band !== null && band.key === c.band && band.key === usAqiBandRecompute(c.aqi) && band.label === c.label, JSON.stringify(band));
  }
  for (const v of aqifix.usAqiNull) {
    check(`fixture usAqi ${v} -> null`, lib.usAqiBand(v) === null, JSON.stringify(lib.usAqiBand(v)));
  }
  for (const c of aqifix.eea) {
    const sub = lib.eeaSubIndex(c.pollutant, c.value);
    const rc = eeaSubRecompute(c.pollutant, c.value);
    check(`fixture eea ${c.pollutant} ${c.value} -> ${c.band}/${c.index} (recompute agrees)`, sub !== null && sub.band === c.band && sub.index === c.index && rc !== null && rc.band === c.band && rc.index === c.index, JSON.stringify(sub));
  }
  for (const v of aqifix.eeaNulls) {
    check(`fixture eea ${v} -> null`, lib.eeaSubIndex("pm2_5", v) === null, JSON.stringify(lib.eeaSubIndex("pm2_5", v)));
  }
  {
    const inp = aqifix.eeaOverall.input;
    const overall = lib.eeaOverall(inp);
    const rcSubs = Object.entries(inp).map(([p, v]) => eeaSubRecompute(p, v));
    const rcMax = Math.max(...rcSubs.map((s) => s.index));
    check(
      `fixture eeaOverall max sub-index = ${aqifix.eeaOverall.index} (${aqifix.eeaOverall.band}), worst ${aqifix.eeaOverall.worst} (recompute agrees)`,
      overall !== null && overall.index === aqifix.eeaOverall.index && overall.band === aqifix.eeaOverall.band && overall.worst === aqifix.eeaOverall.worst && overall.index === rcMax,
      JSON.stringify(overall)
    );
  }
  for (const c of aqifix.eeaIndexBands) {
    check(`fixture eeaIndexBand ${c.index} -> ${c.band}`, lib.eeaIndexBand(c.index) === c.band && eeaIndexBandRecompute(c.index) === c.band, lib.eeaIndexBand(c.index));
  }

  // ---------------- B. null preservation fixture ----------------
  const nullfix = JSON.parse(readFileSync(join(FIXTURES, "env-air-nulls.json"), "utf8"));
  {
    const cur = lib.normalizeCurrent(nullfix.raw.current);
    const exp = nullfix.expectedCurrent;
    check(
      "fixture air-nulls current normalized verbatim (nulls preserved, never zeros)",
      cur.time === exp.time && cur.pm25 === exp.pm25 && cur.pm10 === exp.pm10 && cur.ozone === exp.ozone && cur.no2 === exp.no2 && cur.so2 === exp.so2 && cur.co === exp.co && cur.usAqi === exp.usAqi && cur.eaqi === exp.eaqi,
      JSON.stringify(cur)
    );
    const rows = lib.normalizeHourly(nullfix.raw.hourly);
    const e0 = nullfix.expectedHourlyRow0;
    const e1 = nullfix.expectedHourlyRow1;
    check(
      "fixture air-nulls hourly row 0 verbatim",
      rows.length === 2 && rows[0].time === e0.time && rows[0].pm25 === e0.pm25 && rows[0].pm10 === e0.pm10 && rows[0].co === e0.co && rows[0].usAqi === e0.usAqi && rows[0].eaqi === e0.eaqi,
      JSON.stringify(rows[0])
    );
    check(
      "fixture air-nulls hourly row 1 verbatim",
      rows[1].time === e1.time && rows[1].pm25 === e1.pm25 && rows[1].pm10 === e1.pm10 && rows[1].co === e1.co && rows[1].usAqi === e1.usAqi && rows[1].eaqi === e1.eaqi,
      JSON.stringify(rows[1])
    );
    const sum = lib.summarizeAir(cur, rows);
    const es = nullfix.expectedSummary;
    check(
      "fixture air-nulls summary null counts and maxima",
      sum.maxPm25Ugm3 === es.maxPm25Ugm3 && sum.maxPm25Time === es.maxPm25Time && sum.maxUsAqi === es.maxUsAqi && sum.maxEaqi === es.maxEaqi && sum.hourlyRows === es.hourlyRows && sum.nullCounts.pm25 === es.nullCounts.pm25 && sum.nullCounts.pm10 === es.nullCounts.pm10 && sum.nullCounts.usAqi === es.nullCounts.usAqi && sum.nullCounts.eaqi === es.nullCounts.eaqi,
      JSON.stringify(sum)
    );
    const computed = lib.computeAirIndices(cur);
    const ec = nullfix.expectedComputed;
    check(
      "fixture air-nulls computed bands (US band from value, EEA from the pollutants that do have values)",
      computed.usAqiBand !== null && computed.usAqiBand.key === ec.usAqiBandKey && computed.usAqiBand.label === ec.usAqiBandLabel && (computed.eea === null) === ec.eeaIsNull && computed.eea && computed.eea.index === ec.eea.index && computed.eea.band === ec.eea.band && computed.eea.worst === ec.eea.worst,
      JSON.stringify({ usAqiBand: computed.usAqiBand, eea: computed.eea })
    );
  }

  // ---------------- C. plume fixture + lib ----------------
  const plumeFx = JSON.parse(readFileSync(join(FIXTURES, "env-plume-textbook.json"), "utf8"));
  const inp = plumeFx.inputs;
  for (const cls of ["B", "D", "F"]) {
    const syLib = lib.briggsSigmaY(cls, "rural", 1000);
    const szLib = lib.briggsSigmaZ(cls, "rural", 1000);
    const syRc = sigmaYRuralRecompute(cls, 1000);
    const szRc = sigmaZRuralRecompute(cls, 1000);
    const fx = plumeFx.sigmaAt1000m[cls];
    check(
      `plume rural class ${cls} sigmaY(1000 m) = ${fx.sigmaYM.toFixed(3)} m matches published coefficient table and recompute`,
      approx(syLib, fx.sigmaYM) && approx(syRc, fx.sigmaYM),
      `lib=${syLib} recompute=${syRc}`
    );
    check(
      `plume rural class ${cls} sigmaZ(1000 m) = ${fx.sigmaZM.toFixed(3)} m matches published coefficient table and recompute`,
      approx(szLib, fx.sigmaZM) && approx(szRc, fx.sigmaZM),
      `lib=${szLib} recompute=${szRc}`
    );
  }
  {
    const syU = lib.briggsSigmaY("D", "urban", 1000);
    const szU = lib.briggsSigmaZ("D", "urban", 1000);
    check(
      "plume urban class D sigmaY(1000 m) matches recompute and fixture",
      approx(syU, sigmaYUrbanRecompute("D", 1000)) && approx(syU, plumeFx.urbanSigmaAt1000m.sigmaYM),
      `lib=${syU}`
    );
    check(
      "plume urban class D sigmaZ(1000 m) matches recompute and fixture",
      approx(szU, sigmaZUrbanRecompute("D", 1000)) && approx(szU, plumeFx.urbanSigmaAt1000m.sigmaZM),
      `lib=${szU}`
    );
  }
  {
    const result = lib.gaussianPlume(inp);
    const sy1k = result.grid.find((r) => r.xM === 1000);
    const rcC = centerlineUgm3Recompute(inp.emissionRateGps, inp.windSpeedMps, sigmaYRuralRecompute("D", 1000), sigmaZRuralRecompute("D", 1000), inp.stackHeightM);
    check(
      "plume textbook C(1000 m) matches independent kernel recompute and fixture",
      approx(sy1k.cUgm3, rcC) && approx(sy1k.cUgm3, plumeFx.centerline.at1000mUgm3),
      `lib=${sy1k.cUgm3} recompute=${rcC}`
    );
    check(
      "plume textbook effective height equals physical stack height when no rise inputs",
      approx(result.effectiveHeightM, inp.stackHeightM) && result.plumeRiseMode === "none",
      `effH=${result.effectiveHeightM} mode=${result.plumeRiseMode}`
    );
    check(
      "plume textbook peak within fixture distance band and order of magnitude 1e-5..1e-2 g/m3",
      result.peak.xM >= plumeFx.peak.xWithinM[0] && result.peak.xM <= plumeFx.peak.xWithinM[1] && result.peak.cUgm3 >= plumeFx.peak.cUgm3Within[0] && result.peak.cUgm3 <= plumeFx.peak.cUgm3Within[1] && result.peak.cUgm3 / 1e6 >= 1e-5 && result.peak.cUgm3 / 1e6 <= 1e-2,
      `peak=${JSON.stringify(result.peak)}`
    );
    let monotonic = true;
    for (const [xa, xb] of plumeFx.monotonicAfterPeak) {
      const ra = result.grid.find((r) => r.xM === xa);
      const rb = result.grid.find((r) => r.xM === xb);
      if (!ra || !rb || !(rb.cUgm3 < ra.cUgm3)) monotonic = false;
    }
    check("plume textbook monotonic decay after the peak", monotonic, JSON.stringify(plumeFx.monotonicAfterPeak));
    const c150 = result.contours.find((c) => c.thresholdUgm3 === 150);
    const c5000 = result.contours.find((c) => c.thresholdUgm3 === 5000);
    check(
      "plume textbook 150 ug/m3 contour between 3000 and 4000 m",
      c150 && c150.contourXM >= plumeFx.contours[0].contourXMWithin[0] && c150.contourXM <= plumeFx.contours[0].contourXMWithin[1],
      JSON.stringify(c150)
    );
    check(
      "plume textbook 5000 ug/m3 contour honest null (never exceeded, not clamped)",
      c5000 && c5000.contourXM === null && c5000.exceededThroughGridEnd === false,
      JSON.stringify(c5000)
    );
  }
  {
    // Briggs buoyant plume rise, neutral vs stable vs momentum.
    const neutral = { emissionRateGps: 100, stackHeightM: 80, windSpeedMps: 5, stabilityClass: "D", terrain: "rural", stackGasExitVelocityMps: 10, stackDiameterM: 1, gasTempC: 180, ambientTempC: 20 };
    const f = lib.buoyancyFlux(neutral);
    const fRc = (9.80665 * 10 * 1 * ((180 + 273.15) - (20 + 273.15))) / (4 * (180 + 273.15));
    check("briggs buoyancy flux matches recompute", f !== null && approx(f, fRc, 1e-12), `lib=${f} recompute=${fRc}`);
    const riseFinal = lib.plumeRiseFinalM(neutral);
    const xstar = 14 * Math.pow(fRc, 0.625);
    const xf = 3.5 * xstar;
    const riseFinalRc = (1.6 * Math.pow(fRc, 1 / 3) * Math.pow(xf, 2 / 3)) / 5;
    check("briggs neutral final rise matches 1.6 F^(1/3) xf^(2/3) / u recompute", riseFinal.mode === "buoyant-neutral" && approx(riseFinal.riseM, riseFinalRc, 1e-12), `lib=${riseFinal.riseM} recompute=${riseFinalRc}`);
    const rise50 = lib.plumeRiseAt(neutral, f, 5, 50);
    const rise50Rc = (1.6 * Math.pow(fRc, 1 / 3) * Math.pow(50, 2 / 3)) / 5;
    check("briggs trajectory rise at 50 m below final rise, matches recompute", rise50 < riseFinal.riseM && approx(rise50, rise50Rc, 1e-12), `rise50=${rise50} final=${riseFinal.riseM}`);
    const stable = { ...neutral, stabilityClass: "E" };
    const riseStable = lib.plumeRiseFinalM(stable);
    const sRc = (9.80665 / (20 + 273.15)) * 0.02;
    const riseStableRc = 2.6 * Math.pow(fRc / (5 * sRc), 1 / 3);
    check("briggs stable final rise matches 2.6 (F/(u s))^(1/3) recompute", riseStable.mode === "buoyant-stable" && approx(riseStable.riseM, riseStableRc, 1e-12), `lib=${riseStable.riseM} recompute=${riseStableRc}`);
    const momentum = { emissionRateGps: 100, stackHeightM: 80, windSpeedMps: 5, stabilityClass: "D", terrain: "rural", stackGasExitVelocityMps: 10, stackDiameterM: 1, gasTempC: 15, ambientTempC: 20 };
    const riseMomentum = lib.plumeRiseFinalM(momentum);
    check("briggs momentum fallback (Ts <= Ta) = 3 d_s v_s / u", riseMomentum.mode === "momentum" && approx(riseMomentum.riseM, (3 * 1 * 10) / 5, 1e-12), JSON.stringify(riseMomentum));
    const noRise = { emissionRateGps: 100, stackHeightM: 80, windSpeedMps: 5, stabilityClass: "D", terrain: "rural" };
    const riseNone = lib.plumeRiseFinalM(noRise);
    check("no rise inputs -> honest mode none, rise 0", riseNone.mode === "none" && riseNone.riseM === 0, JSON.stringify(riseNone));
    const clamped = lib.gaussianPlume({ emissionRateGps: 1, stackHeightM: 10, windSpeedMps: 0.1, stabilityClass: "D", terrain: "rural" });
    check("wind speed clamp to 0.5 m/s floor documented and applied", approx(clamped.windSpeedMpsUsed, 0.5), String(clamped.windSpeedMpsUsed));
  }

  // ---------------- D. noise fixture + lib ----------------
  const noiseFx = JSON.parse(readFileSync(join(FIXTURES, "env-noise-case.json"), "utf8"));
  {
    const a500 = lib.airAbsorptionCoefficient(500, 20, 70) * 100;
    const a1k = lib.airAbsorptionCoefficient(1000, 20, 70) * 100;
    const a2k = lib.airAbsorptionCoefficient(2000, 20, 70) * 100;
    check("iso 9613-1 alpha 500 Hz at 20C/70% matches recompute and fixture", approx(a500, alphaRecompute(500, 20, 70) * 100) && approx(a500, noiseFx.alphaDbPer100m["500"]), `lib=${a500}`);
    check("iso 9613-1 alpha 1 kHz at 20C/70% matches recompute and fixture", approx(a1k, alphaRecompute(1000, 20, 70) * 100) && approx(a1k, noiseFx.alphaDbPer100m["1000"]), `lib=${a1k}`);
    check("iso 9613-1 alpha 2 kHz at 20C/70% matches recompute and fixture", approx(a2k, alphaRecompute(2000, 20, 70) * 100) && approx(a2k, noiseFx.alphaDbPer100m["2000"]), `lib=${a2k}`);
    check("iso 9613-1 alpha order alpha(2k) > alpha(1k) > alpha(500)", a2k > a1k && a1k > a500, `${a500.toFixed(3)} < ${a1k.toFixed(3)} < ${a2k.toFixed(3)} dB/100m`);
    check("iso 9613-1 alpha(1 kHz) within published 0.35..0.65 dB/100m band", a1k >= noiseFx.airAbsorptionMonotonic.alpha1000DbPer100mRange[0] && a1k <= noiseFx.airAbsorptionMonotonic.alpha1000DbPer100mRange[1], String(a1k));
    const a1kDry = lib.airAbsorptionCoefficient(1000, 20, 20) * 100;
    const a1kWet = lib.airAbsorptionCoefficient(1000, 20, 80) * 100;
    check("iso 9613-1 humidity dependence: alpha(1 kHz) dry 20% > wet 80%", a1kDry > a1kWet, `dry=${a1kDry} wet=${a1kWet}`);

    const n = lib.noiseAssessment(noiseFx.inputs);
    const b1000 = n.bands.find((b) => b.hz === 1000);
    check(
      "noise Lp(1 kHz) at 100 m matches Lw - Adiv - Aatm recompute and fixture",
      approx(b1000.lpDb, noiseFx.expectedBands["1000"].lpDb) && approx(b1000.lpDb, noiseFx.inputs.octaveLw1000Db - adivRecompute(100) - alphaRecompute(1000, 20, 70) * 100),
      `lib=${b1000.lpDb}`
    );
    check("noise Adiv(100 m) = 20 lg(100) + 11 = 51 dB", approx(n.bands[0].adivDb, 51) && approx(adivRecompute(100), 51), String(n.bands[0].adivDb));
    check(
      "noise total LpA matches energy sum recompute and fixture",
      approx(n.totalLpADb, noiseFx.expected.totalLpADb) && approx(n.totalLpADb, totalDbRecompute(n.bands.map((b) => b.lpADb))),
      `lib=${n.totalLpADb}`
    );
    check(
      "noise geometric drop per doubling identity 20 lg 2 = 6.0206 dB",
      approx(n.geometricDropPerDoublingDb, noiseFx.geometricDropPerDoublingDb) && approx(n.geometricDropPerDoublingDb, 20 * Math.log10(2)),
      String(n.geometricDropPerDoublingDb)
    );
    check(
      "noise observed doubling drop >= pure geometric (air absorption adds)",
      n.doublingDropDb >= n.geometricDropPerDoublingDb && n.doublingDropDb <= noiseFx.expected.doublingDropDbMax,
      `drop=${n.doublingDropDb}`
    );
    check(
      "noise WHO verdicts: day complies, night exceeds by fixture amount",
      n.who.dayVerdict === noiseFx.expected.whoDay && n.who.nightVerdict === noiseFx.expected.whoNight && approx(n.who.nightExceedDb, noiseFx.expected.whoNightExceedDb, 1e-9) && n.who.dayThresholdDb === 55 && n.who.nightThresholdDb === 45,
      JSON.stringify(n.who)
    );
    const quiet = lib.noiseAssessment({ octaveLw500Db: 60, octaveLw1000Db: 58, octaveLw2000Db: 55, receiverDistanceM: 300, tempC: 20, rhPercent: 70, barrier: "good" });
    check("noise quiet case complies with both WHO thresholds", quiet.who.dayVerdict === "complies" && quiet.who.nightVerdict === "complies", JSON.stringify(quiet.who));
    const barrierCase = lib.noiseAssessment({ ...noiseFx.inputs, barrier: "good" });
    check("noise barrier good subtracts exactly 10 dB per band", barrierCase.bands.every((b) => b.abarDb === 10) && approx(barrierCase.totalLpADb - n.totalLpADb, -10, 1e-9), `delta=${barrierCase.totalLpADb - n.totalLpADb}`);
    const marginalCase = lib.noiseAssessment({ ...noiseFx.inputs, barrier: "marginal" });
    check("noise barrier marginal subtracts exactly 5 dB per band", marginalCase.bands.every((b) => b.abarDb === 5) && approx(marginalCase.totalLpADb - n.totalLpADb, -5, 1e-9), `delta=${marginalCase.totalLpADb - n.totalLpADb}`);
  }

  // ---------------- E. water quality fixture + lib ----------------
  const wqiFx = JSON.parse(readFileSync(join(FIXTURES, "env-wqi-case.json"), "utf8"));
  {
    const w = lib.weightedWqi(wqiFx.nsf.readings);
    const rc = nsfWqiRecompute(wqiFx.nsf.readings);
    const e = wqiFx.nsf.expected;
    check("wqi DO saturation (Benson-Krause 1984) at 20 C matches fixture and recompute", approx(w.doSaturationMgL, e.doSaturationMgL) && approx(w.doSaturationMgL, rc.doSat), `lib=${w.doSaturationMgL}`);
    check("wqi DO percent saturation matches recompute", approx(w.doPercentSat, e.doPercentSat) && approx(w.doPercentSat, rc.doPct, 1e-9), `lib=${w.doPercentSat}`);
    const qPh = w.subIndices.find((s) => s.param === "ph");
    check("wqi pH 7.2 sub-index q = 94 (hand interpolation of the documented curve)", approx(qPh.q, e.qPh) && approx(qPh.q, rc.q.ph), `lib=${qPh.q}`);
    const qDo = w.subIndices.find((s) => s.param === "do");
    check("wqi DO sub-index q matches recompute", approx(qDo.q, e.qDo) && approx(qDo.q, rc.q.do), `lib=${qDo.q}`);
    for (const spot of wqiFx.nsf.curveSpots) {
      check(`wqi rating curve spot ${spot.param}(${spot.value}) = ${spot.q}`, approx(lib.ratingCurveQ(spot.param, spot.value), spot.q) && approx(qRecompute(spot.param, spot.value), spot.q), String(lib.ratingCurveQ(spot.param, spot.value)));
    }
    check(
      "wqi weighted aggregation matches independent recompute and fixture",
      approx(w.wqi, e.wqi) && approx(w.wqi, rc.wqi, 1e-9),
      `lib=${w.wqi} recompute=${rc.wqi}`
    );
    check("wqi class Good", w.wqiClass === e.wqiClass && w.wqiClass === "Good", String(w.wqiClass));
    for (const spot of wqiFx.nsf.doSaturationSpots) {
      const d = lib.doSaturationMgL(spot.tempC);
      check(`wqi DO saturation at ${spot.tempC} C within APHA textbook band ${spot.minMgL}..${spot.maxMgL} mg/L`, d >= spot.minMgL && d <= spot.maxMgL, String(d));
    }
    const c = lib.ccmeWqi(wqiFx.ccme.readings);
    const ce = wqiFx.ccme.expected;
    const crc = ccmeRecompute(wqiFx.ccme.readings);
    check("ccme F1 scope = 1/3 failed params", c !== null && approx(c.f1, ce.f1) && approx(c.f1, crc.f1), `lib=${c.f1}`);
    check("ccme F2 frequency = 1/3 failed tests", approx(c.f2, ce.f2) && approx(c.f2, crc.f2), `lib=${c.f2}`);
    check("ccme F3 amplitude = 0.2/(0.2+3) x 100 = 6.25", approx(c.f3, ce.f3) && approx(c.f3, crc.f3), `lib=${c.f3}`);
    check("ccme WQI = 100 - sqrt(F1^2+F2^2+F3^2)/1.732 matches recompute and fixture", approx(c.wqi, ce.wqi) && approx(c.wqi, crc.wqi), `lib=${c.wqi} recompute=${crc.wqi}`);
    check("ccme category Fair", c.category === ce.category && c.category === ccmeCategoryRecompute(c.wqi), String(c.category));
    check("ccme harmonic-mean variant matches recompute", approx(c.harmonicVariantWqi, ce.harmonicVariantWqi) && approx(c.harmonicVariantWqi, crc.hm), `lib=${c.harmonicVariantWqi}`);
    const cr = lib.ccmeWqi(wqiFx.ccmeRange.readings);
    check(
      "ccme range objective pH 9.2 against [6.5, 8.5] fails with nse (9.2-8.5)/8.5, two params fail",
      cr.failedParams === wqiFx.ccmeRange.expected.failedParams && approx(cr.f1, wqiFx.ccmeRange.expected.f1) && cr.nse.some((n) => n.param === "ph" && approx(n.nse, (9.2 - 8.5) / 8.5)),
      JSON.stringify(cr.nse)
    );
    check("ccme range dataset category Marginal or worse", ["Marginal", "Poor"].includes(cr.category), String(cr.category));
    for (const cat of wqiFx.ccmeCategories) {
      check(`ccme category band ${cat.wqi} -> ${cat.category}`, lib.ccmeCategory(cat.wqi) === cat.category && ccmeCategoryRecompute(cat.wqi) === cat.category, String(lib.ccmeCategory(cat.wqi)));
    }
    check("ccme honest null when no readings", lib.ccmeWqi({}) === null, String(lib.ccmeWqi({})));
  }

  // ---------------- F. screening fixture + lib ----------------
  const screenFx = JSON.parse(readFileSync(join(FIXTURES, "env-screen-wind.json"), "utf8"));
  {
    const wind = Array.from({ length: screenFx.windAllFromNorth.hours }, () => ({ speedMs: screenFx.windAllFromNorth.speedMs, dirDeg: screenFx.windAllFromNorth.dirDeg }));
    const s = lib.screenScore(screenFx.site, screenFx.activities, wind);
    const rc = screenRecompute(screenFx.site, screenFx.activities, wind);
    const northLib = s.activities.find((a) => a.id === "north industry");
    const northFx = screenFx.expected["north industry"];
    const northRc = rc.rows.find((r) => r.id === "north industry");
    check("screen north industry distance matches haversine recompute and fixture band", northLib.distanceM >= northFx.distanceMWithin[0] && northLib.distanceM <= northFx.distanceMWithin[1] && approx(northLib.distanceM, northRc.distanceM, 1e-9), String(northLib.distanceM));
    check("screen north industry bearing activity->site = 180 (due south)", approx(northLib.bearingDeg, northFx.bearingDeg, 1e-9) && approx(northLib.bearingDeg, northRc.bearingDeg, 1e-9), String(northLib.bearingDeg));
    check("screen north industry downwindFraction 0 (wind from north cannot carry south source northward)", northLib.downwindFraction === northFx.downwindFraction, String(northLib.downwindFraction));
    check("screen north industry linear decay matches recompute and fixture", approx(northLib.decayWeight, northFx.decayWeight, 1e-9) && approx(northLib.decayWeight, northRc.decayWeight, 1e-9), String(northLib.decayWeight));
    check("screen north industry windMix floor 0.3", approx(northLib.windMixFactor, northFx.windMixFactor), String(northLib.windMixFactor));
    const southLib = s.activities.find((a) => a.id === "south landfill");
    const southFx = screenFx.expected["south landfill"];
    check("screen south landfill downwindFraction 1 (all wind blows toward the site)", southLib.downwindFraction === southFx.downwindFraction && approx(southLib.windMixFactor, southFx.windMixFactor), JSON.stringify({ dw: southLib.downwindFraction, mix: southLib.windMixFactor }));
    check(
      "screen composite matches independent recompute and fixture",
      approx(s.compositeScore, screenFx.expected.compositeScore, 1e-9) && approx(s.compositeScore, rc.composite, 1e-9),
      `lib=${s.compositeScore} recompute=${rc.composite}`
    );
    check("screen band low for composite 23.7", s.band === screenFx.expected.band, String(s.band));
    const noWind = lib.screenScore(screenFx.site, screenFx.activities, null);
    check("screen without wind rows: honest 0.5 neutral mix and null fraction", noWind.activities.every((a) => a.downwindFraction === null && approx(a.windMixFactor, screenFx.noWindRows.windMixFactor)), JSON.stringify(noWind.activities.map((a) => a.windMixFactor)));
    const far = lib.screenScore(screenFx.site, [screenFx.decayOutsideBuffer.activity], wind);
    check("screen activity beyond buffer has decay 0 and zero contribution", approx(far.activities[0].decayWeight, screenFx.decayOutsideBuffer.decayWeight) && far.activities[0].contribution === 0, JSON.stringify(far.activities[0]));
    const fullWindNorth = lib.screenScore(screenFx.site, [{ lat: 24.842, lon: 67.01, severity: 10 }], wind);
    const farD = havRecompute(screenFx.site.lat, screenFx.site.lon, 24.842, 67.01);
    const fullWindRc = 100 * (10 * (1 - farD / 5000) * 1.0) / 10;
    check("screen upper bound sanity: severity 10 at 2 km fully downwind scores the linear-decay value (default 5 km buffer)", approx(fullWindNorth.compositeScore, fullWindRc, 1e-9) && fullWindNorth.compositeScore < 100, `lib=${fullWindNorth.compositeScore} recompute=${fullWindRc}`);
    check("screen formula string disclosed verbatim", typeof lib.SCREEN_FORMULA === "string" && lib.SCREEN_FORMULA.includes("composite = 100 * sum(contributions) / sum(severities)"), lib.SCREEN_FORMULA.slice(0, 80));
    check("screen WHO constants untouched and bands documented", lib.WHO_DAY_DB === 55 && lib.WHO_NIGHT_DB === 45, `${lib.WHO_DAY_DB}/${lib.WHO_NIGHT_DB}`);
  }

  // ---------------- G. live upstream air quality (direct, keyless) ----------------
  {
    const fields = "pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,us_aqi,european_aqi";
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${AIR_FIELDS_KARACHI.lat}&longitude=${AIR_FIELDS_KARACHI.lon}&current=${fields}&hourly=${fields}&past_days=1&forecast_days=1&timezone=auto`;
    let r = null;
    try {
      r = await httpsGetJson(url);
    } catch (e) {
      note(`direct upstream air-quality fetch failed once (${e.message}), retrying in 4s`);
      await sleep(4000);
      r = await httpsGetJson(url);
    }
    check("live upstream air-quality http 200", r.status === 200, `status=${r.status} body=${JSON.stringify(r.body).slice(0, 160)}`);
    if (r.status === 200) {
      const raw = r.body;
      const cur = raw.current ?? {};
      const fieldNames = ["pm2_5", "pm10", "ozone", "nitrogen_dioxide", "sulphur_dioxide", "carbon_monoxide", "us_aqi", "european_aqi"];
      const typedOk = fieldNames.every((f) => numOrNullOk(cur[f]));
      check("live upstream current fields all number-or-null (typed)", typedOk, JSON.stringify(cur));
      const pm = cur.pm2_5;
      check(
        "live upstream pm2_5 within 0..1000 when present",
        pm === null || (typeof pm === "number" && pm >= 0 && pm <= 1000),
        String(pm)
      );
      check(
        "live upstream us_aqi within 0..1000 when present",
        cur.us_aqi === null || (typeof cur.us_aqi === "number" && cur.us_aqi >= 0 && cur.us_aqi <= 1000),
        String(cur.us_aqi)
      );
      const times = (raw.hourly?.time ?? []);
      check("live upstream hourly series present (past_days=1 + forecast_days=1 = 48 rows)", times.length === 48, `n=${times.length}`);
      const usBand = cur.us_aqi !== null ? usAqiBandRecompute(cur.us_aqi) : null;
      const libBand = cur.us_aqi !== null ? lib.usAqiBand(cur.us_aqi)?.key ?? null : null;
      check("live upstream us_aqi band matches recompute through the lib", usBand === libBand, `us_aqi=${cur.us_aqi} recompute=${usBand} lib=${libBand}`);
      const nz = fieldNames.filter((f) => cur[f] !== null).length;
      note(`live upstream Karachi current: non-null ${nz}/8 fields, pm2_5=${JSON.stringify(cur.pm2_5)} us_aqi=${JSON.stringify(cur.us_aqi)} european_aqi=${JSON.stringify(cur.european_aqi)}`);
    } else {
      note(`live upstream air-quality unavailable (status ${r.status}); verbatim: ${JSON.stringify(r.body).slice(0, 200)}`);
      check("live upstream air-quality reachable", false, `status=${r.status}`);
    }
  }

  // ---------------- H. route checks ----------------
  {
    // Capability
    const cap = await fetch(ROUTE, { signal: AbortSignal.timeout(30000) });
    let capBody = null;
    try {
      capBody = await cap.json();
    } catch {
      capBody = {};
    }
    check("route capability GET http 200", cap.status === 200, `status=${cap.status}`);
    check("route capability app env with 5 actions", capBody.app === "env" && Array.isArray(capBody.actions) && capBody.actions.length === 5, JSON.stringify((capBody.actions ?? []).map((a) => a.id)));
    check("route capability documents attribution and null semantics", typeof capBody.attribution === "string" && typeof capBody.nullSemantics === "string" && capBody.nullSemantics.includes("verbatim"), JSON.stringify({ attribution: capBody.attribution, nullSemantics: capBody.nullSemantics }));

    // Live air via route
    let r = await postJson(ROUTE, { action: "air", params: AIR_FIELDS_KARACHI });
    if (r.status === 429) {
      note("route air 429, backing off 15s and retrying once");
      await sleep(15000);
      r = await postJson(ROUTE, { action: "air", params: AIR_FIELDS_KARACHI });
    }
    if (r.status === 502) {
      note(`route air upstream failure 502 (${String(r.body && r.body.error).slice(0, 200)}), retrying once in 5s`);
      await sleep(5000);
      r = await postJson(ROUTE, { action: "air", params: AIR_FIELDS_KARACHI });
    }
    check("route air http 200", r.status === 200, `status=${r.status} body=${JSON.stringify(r.body).slice(0, 200)}`);
    if (r.status === 200) {
      const body = r.body;
      const cur = body.current ?? {};
      const typedOk = ["pm25", "pm10", "ozone", "no2", "so2", "co", "usAqi", "eaqi"].every((f) => numOrNullOk(cur[f]));
      check("route air current fields typed number-or-null", typedOk, JSON.stringify(cur));
      check("route air attribution is the Open-Meteo CAMS line", body.attribution === "Air quality data by Open-Meteo.com (CC BY 4.0), CAMS (Copernicus Atmosphere Monitoring Service) model", body.attribution);
      check("route air hourly series present (48 rows expected)", Array.isArray(body.hourly) && body.hourly.length === 48, `n=${Array.isArray(body.hourly) ? body.hourly.length : 0}`);
      check("route air summary matches hourly maxima recompute", body.summary && (body.summary.maxPm25Ugm3 === null || approx(body.summary.maxPm25Ugm3, Math.max(...body.hourly.map((h) => h.pm25).filter((v) => v !== null)))), JSON.stringify(body.summary ?? {}));
      const computed = body.computed ?? {};
      const usAqi = cur.usAqi;
      check(
        "route air US AQI band matches recompute of the upstream value",
        usAqi === null ? computed.usAqiBand === null : computed.usAqiBand && computed.usAqiBand.key === usAqiBandRecompute(usAqi),
        JSON.stringify({ usAqi, usAqiBand: computed.usAqiBand })
      );
      if (computed.eea) {
        const maxIdx = Math.max(...computed.eea.subIndices.map((s) => s.index));
        check("route air computed European AQI equals max of its own sub-indices", computed.eea.index === maxIdx, `index=${computed.eea.index} maxSub=${maxIdx}`);
        check("route air computed EEA band in the EEA ladder", ["Good", "Fair", "Moderate", "Poor", "Very poor", "Extremely poor"].includes(computed.eea.band), computed.eea.band);
        if (computed.bandAgreesWithUpstreamEaqi === false) note(`route air computed EEA band ${computed.eea.band} differs from upstream band ${computed.upstreamEaqiBand}; noted honestly, not asserted`);
      }
      check("route air cached flag boolean", typeof body.cached === "boolean", String(body.cached));
      if (body.cached === true) note("route air first call was a cache hit (key warmed by an earlier call within the 15 min TTL); fresh-flag path covered by the strict hit transition below");
      // Cache identity: same key twice, second call must be a hit with the
      // identical payload and the identical fetchedAt (cache skips upstream).
      const r2 = await postJson(ROUTE, { action: "air", params: AIR_FIELDS_KARACHI });
      check("route air cache second call http 200", r2.status === 200, `status=${r2.status}`);
      check("route air cache second call cached true", r2.body.cached === true, String(r2.body.cached));
      const strip = (b) => JSON.stringify({ ...b, cached: undefined });
      check("route air cache payload identical apart from cached flag", strip(r2.body) === strip(body), "identical");
      check("route air cache does not re-fetch upstream (fetchedAt unchanged)", r2.body.fetchedAt === body.fetchedAt, `${body.fetchedAt} vs ${r2.body.fetchedAt}`);
    } else {
      check("route air honest upstream error JSON surfaced verbatim", typeof r.body?.error === "string" && r.body.error.length > 0, JSON.stringify(r.body));
    }

    // Plume via route
    const rp = await postJson(ROUTE, { action: "plume", params: plumeFx.inputs });
    check("route plume http 200", rp.status === 200, `status=${rp.status} body=${JSON.stringify(rp.body).slice(0, 200)}`);
    if (rp.status === 200) {
      const row = rp.body.grid.find((g) => g.xM === 1000);
      check(
        "route plume sigmaY/sigmaZ/C at 1000 m identical to fixture and independent recompute",
        row && approx(row.sigmaYM, plumeFx.sigmaAt1000m.D.sigmaYM) && approx(row.sigmaZM, plumeFx.sigmaAt1000m.D.sigmaZM) && approx(row.cUgm3, plumeFx.centerline.at1000mUgm3),
        JSON.stringify(row)
      );
      const c150 = rp.body.contours.find((c) => c.thresholdUgm3 === 150);
      check("route plume 150 ug/m3 contour in 3000..4000 m", c150 && c150.contourXM >= 3000 && c150.contourXM <= 4000, JSON.stringify(c150));
    }

    // Noise via route
    const rn = await postJson(ROUTE, { action: "noise", params: noiseFx.inputs });
    check("route noise http 200", rn.status === 200, `status=${rn.status}`);
    if (rn.status === 200) {
      check(
        "route noise total LpA identical to independent recompute",
        approx(rn.body.totalLpADb, noiseFx.expected.totalLpADb) && approx(rn.body.totalLpADb, totalDbRecompute(rn.body.bands.map((b) => b.lpADb))),
        String(rn.body.totalLpADb)
      );
      check(
        "route noise WHO verdicts match fixture",
        rn.body.who.dayVerdict === noiseFx.expected.whoDay && rn.body.who.nightVerdict === noiseFx.expected.whoNight,
        JSON.stringify(rn.body.who)
      );
      check("route noise doubling drop >= geometric identity", rn.body.doublingDropDb >= rn.body.geometricDropPerDoublingDb && approx(rn.body.geometricDropPerDoublingDb, 20 * Math.log10(2)), String(rn.body.doublingDropDb));
    }

    // WQI via route
    const rw = await postJson(ROUTE, { action: "wqi", params: { readings: wqiFx.nsf.readings } });
    check("route wqi http 200", rw.status === 200, `status=${rw.status}`);
    if (rw.status === 200) {
      check(
        "route wqi NSF weighted index identical to independent recompute",
        approx(rw.body.nsf.wqi, wqiFx.nsf.expected.wqi) && approx(rw.body.nsf.wqi, nsfWqiRecompute(wqiFx.nsf.readings).wqi, 1e-9),
        String(rw.body.nsf.wqi)
      );
      check("route wqi class Good on the full reading set", rw.body.nsf.wqiClass === "Good", String(rw.body.nsf.wqiClass));
      check("route wqi CCME on the full reading set: all objectives met, WQI 100 Excellent", rw.body.ccme && approx(rw.body.ccme.wqi, 100) && rw.body.ccme.category === "Excellent", JSON.stringify(rw.body.ccme && { wqi: rw.body.ccme.wqi, category: rw.body.ccme.category }));
    }
    const rw2 = await postJson(ROUTE, { action: "wqi", params: { readings: wqiFx.ccme.readings } });
    check("route wqi ccme dataset http 200", rw2.status === 200, `status=${rw2.status}`);
    if (rw2.status === 200) {
      check(
        "route wqi CCME WQI on the failing dataset identical to recompute and fixture",
        rw2.body.ccme && approx(rw2.body.ccme.wqi, wqiFx.ccme.expected.wqi) && approx(rw2.body.ccme.wqi, ccmeRecompute(wqiFx.ccme.readings).wqi),
        String(rw2.body.ccme?.wqi)
      );
      check("route wqi CCME category Fair on the failing dataset", rw2.body.ccme && rw2.body.ccme.category === "Fair", String(rw2.body.ccme?.category));
    }

    // Screen via route (live wind; 502 tolerated as an honest upstream failure)
    let rs = await postJson(ROUTE, { action: "screen", params: { lat: screenFx.site.lat, lon: screenFx.site.lon, activities: screenFx.activities } });
    if (rs.status === 429) {
      note("route screen 429, backing off 15s and retrying once");
      await sleep(15000);
      rs = await postJson(ROUTE, { action: "screen", params: { lat: screenFx.site.lat, lon: screenFx.site.lon, activities: screenFx.activities } });
    }
    if (rs.status === 502) {
      note(`route screen upstream wind failure 502 (${String(rs.body && rs.body.error).slice(0, 160)}); honest path`);
      check("route screen honest upstream error JSON", typeof rs.body?.error === "string" && rs.body.error.length > 0, JSON.stringify(rs.body));
    } else {
      check("route screen http 200", rs.status === 200, `status=${rs.status} body=${JSON.stringify(rs.body).slice(0, 200)}`);
      if (rs.status === 200) {
        const typed = rs.body.activities.every((a) => Number.isFinite(a.distanceM) && Number.isFinite(a.bearingDeg) && (a.downwindFraction === null || Number.isFinite(a.downwindFraction)) && Number.isFinite(a.contribution));
        check("route screen activity rows typed", typed && rs.body.activities.length === screenFx.activities.length, JSON.stringify(rs.body.activities));
        check("route screen composite in 0..100 with band", rs.body.compositeScore !== null && rs.body.compositeScore >= 0 && rs.body.compositeScore <= 100 && ["low", "moderate", "elevated", "high"].includes(rs.body.band), JSON.stringify({ score: rs.body.compositeScore, band: rs.body.band }));
        check("route screen wind hours plausible (24..48) and cached flag boolean", rs.body.windHours >= 24 && rs.body.windHours <= 48 && typeof rs.body.cached === "boolean", `hours=${rs.body.windHours} cached=${rs.body.cached}`);
        check("route screen formula disclosed", typeof rs.body.formula === "string" && rs.body.formula.includes("composite"), String(rs.body.formula).slice(0, 80));
        const north = rs.body.activities.find((a) => a.id === "north industry");
        check("route screen north industry distance consistent with fixture haversine band", north && north.distanceM >= 2090 && north.distanceM <= 2115, north ? String(north.distanceM) : "missing");
        note(`route screen observed composite=${rs.body.compositeScore} band=${rs.body.band} windHours=${rs.body.windHours}`);
      }
    }

    // Validation paths, verbatim 400s
    const eUnknown = await postJson(ROUTE, { action: "bogus", params: {} });
    check("route unknown action 400", eUnknown.status === 400, `status=${eUnknown.status}`);
    check("route unknown action verbatim message", eUnknown.body.error === `field "action" must be one of: air, plume, noise, wqi, screen; received "bogus"`, eUnknown.body.error);
    const eNoLat = await postJson(ROUTE, { action: "air", params: { lon: 67.01 } });
    check("route air missing lat 400 verbatim", eNoLat.status === 400 && eNoLat.body.error === "params.lat must be a number; received null", eNoLat.body.error);
    const eRange = await postJson(ROUTE, { action: "air", params: { lat: 999, lon: 67.01 } });
    check("route air lat out of range 400 verbatim", eRange.status === 400 && eRange.body.error === "params.lat out of range: 999 (valid -90..90)", eRange.body.error);
    const eClass = await postJson(ROUTE, { action: "plume", params: { emissionRateGps: 1, stackHeightM: 1, windSpeedMps: 1, stabilityClass: "Z", terrain: "rural" } });
    check("route plume bad stability class 400 verbatim", eClass.status === 400 && eClass.body.error === `params.stabilityClass must be one of A, B, C, D, E, F; received "Z"`, eClass.body.error);
    const eRh = await postJson(ROUTE, { action: "noise", params: { octaveLw500Db: 90, octaveLw1000Db: 90, octaveLw2000Db: 90, receiverDistanceM: 100, rhPercent: 150 } });
    check("route noise rh out of range 400 verbatim", eRh.status === 400 && eRh.body.error === "params.rhPercent out of range: 150 (valid 0..100)", eRh.body.error);
    const eReadings = await postJson(ROUTE, { action: "wqi", params: {} });
    check("route wqi missing readings 400 verbatim", eReadings.status === 400 && eReadings.body.error.startsWith("params.readings must be a JSON object"), eReadings.body.error);
    const eActivities = await postJson(ROUTE, { action: "screen", params: { lat: 24.86, lon: 67.01, activities: [] } });
    check("route screen empty activities 400 verbatim", eActivities.status === 400 && eActivities.body.error === "params.activities must contain at least one activity", eActivities.body.error);
    const eBadJson = await postJson(ROUTE + "?x=1", { action: "plume" });
    check("route missing params 400 verbatim", eBadJson.status === 400 && eBadJson.body.error.startsWith('field "params" must be a JSON object'), eBadJson.body.error);
  }

  console.log(`\n${pass}/${pass + fail} checks passed`);
  if (fail > 0) {
    console.log(`FAILED: ${failures.join(", ")}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(`verify-env fatal: ${e.message}`);
  process.exit(1);
});
