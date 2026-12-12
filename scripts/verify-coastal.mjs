#!/usr/bin/env node
// GEO OS coastal verification harness. Two layers:
//   1. Pure math: compiles src/lib/geoos/coastal.ts (plus its only dependency
//      http.ts) with the project TypeScript compiler into a temp CommonJS
//      build, requires the real compiled exports and checks them against
//      deterministic fixtures in tests/fixtures/ whose ground truth was
//      produced by INDEPENDENT formulas (law of cosines, closed form least
//      squares), not by the library under test.
//   2. Live tools: calls the real /api/geoos/coastal route on the dev server,
//      which hits the real keyless upstreams (Open-Meteo Marine, NOAA CO-OPS,
//      Natural Earth, Open-Meteo Elevation / OpenTopoData). Numbers that can
//      be recomputed fetch-back style are recomputed here from the values the
//      route returned.
// Prints CHECK n/NN lines, exits non-zero with the real error on any failure.
import { execSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import process from "node:process";

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), "..");
const FIXTURES = join(ROOT, "tests", "fixtures");
const OUTDIR = join(ROOT, "tests", ".coastal-verify-cjs");
const BASE = process.env.COASTAL_BASE ?? "http://localhost:3000";
const ROUTE = `${BASE}/api/geoos/coastal`;

let failures = 0;
let done = 0;
const CHECKS = [];

function check(name, fn) {
  CHECKS.push({ name, fn });
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function close(a, b, relTol = 1e-6, absTol = 0) {
  if (a === null || b === null || !Number.isFinite(a) || !Number.isFinite(b)) return a === b;
  return Math.abs(a - b) <= Math.max(absTol, relTol * Math.abs(b));
}

// Independent spherical distance: law of cosines (the lib uses haversine).
const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
function lawOfCosinesM(lat1, lon1, lat2, lon2) {
  const p1 = rad(lat1);
  const p2 = rad(lat2);
  const c = Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos(rad(lon2 - lon1));
  return R * Math.acos(Math.min(1, Math.max(-1, c)));
}

// Independent least squares slope over the non-null pairs.
function lsqSlope(distM, elevM) {
  const xs = [];
  const ys = [];
  for (let i = 0; i < distM.length; i++) {
    if (elevM[i] !== null && Number.isFinite(elevM[i])) {
      xs.push(distM[i]);
      ys.push(elevM[i]);
    }
  }
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let sxy = 0;
  let sxx = 0;
  for (let i = 0; i < xs.length; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) * (xs[i] - mx);
  }
  return sxy / sxx;
}

function harnessWavePowerKw(hs, tp) {
  // rho g^2 Hs^2 Te / 64pi, Te = 0.9 Tp, in kW/m
  return ((1025 * 9.80665 * 9.80665 * hs * hs * (0.9 * tp)) / (64 * Math.PI)) / 1000;
}

async function getJson(url, attempts = 4) {
  // The route rate limits at 30 calls/min per IP and reports the window in a
  // machine readable retryAfterSec; back off and retry instead of failing.
  let lastErr = null;
  for (let a = 0; a < attempts; a++) {
    let res = null;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    } catch (e) {
      lastErr = e;
      if (a < attempts - 1) await sleep(2000);
      continue;
    }
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (res.status === 429 && a < attempts - 1) {
      const wait = Math.min(100, (typeof body?.retryAfterSec === "number" ? body.retryAfterSec : 35) + 2);
      await sleep(wait * 1000);
      continue;
    }
    return { status: res.status, body };
  }
  throw new Error(`GET ${url} failed after ${attempts} attempts: ${lastErr instanceof Error ? lastErr.message : "non-final HTTP status"}`);
}

// OpenTopoData allows ~1 request/second per IP: keep that spacing for tools
// that can reach it (transect, elevation, cvi, brief).
let lastTopoCall = 0;
async function topoGap() {
  const wait = 1300 - (Date.now() - lastTopoCall);
  if (wait > 0) await sleep(wait);
  lastTopoCall = Date.now();
}

// ---------------------------------------------------------------------------
// Layer 1: compile the real library and check every export
// ---------------------------------------------------------------------------

let coastal = null;

check("compile coastal.ts + http.ts with project tsc into temp CJS", () => {
  rmSync(OUTDIR, { recursive: true, force: true });
  mkdirSync(OUTDIR, { recursive: true });
  let stderr = "";
  try {
    execSync(
      `npx tsc src/lib/geoos/coastal.ts src/lib/geoos/http.ts --outDir "${OUTDIR}" --module commonjs --target es2022 --moduleResolution node --skipLibCheck --esModuleInterop --strict false`,
      { cwd: ROOT, stdio: "pipe" }
    );
  } catch (e) {
    stderr = (e.stderr ? e.stderr.toString() : e.stdout ? e.stdout.toString() : e.message).slice(0, 800);
    throw new Error(`tsc compile failed: ${stderr}`);
  }
  if (!existsSync(join(OUTDIR, "coastal.js")) || !existsSync(join(OUTDIR, "http.js"))) {
    throw new Error(`expected coastal.js and http.js in ${OUTDIR}`);
  }
});

check("every runtime export of coastal.ts is present", () => {
  const require = createRequire(import.meta.url);
  coastal = require(join(OUTDIR, "coastal.js"));
  const expected = [
    "COASTAL_SOURCE", "OPEN_METEO_ATTRIBUTION", "NOAA_ATTRIBUTION", "NATURAL_EARTH_ATTRIBUTION",
    "OPENTOPODATA_ATTRIBUTION_SRTM", "OPENTOPODATA_ATTRIBUTION_ETOPO", "OPEN_METEO_ELEV_ATTRIBUTION",
    "NOAA_US_ONLY_NOTE", "CVI_PROTOTYPE_NOTE", "CVI_CLASS_NOTE", "NATURAL_EARTH_SCALE_NOTE",
    "TIDAL_RANGE_NOTE", "WAVE_POWER_NOTE", "TRANSECT_DEM_NOTE", "CVI_CLASS_BANDS", "COASTAL_TOOLS",
    "haversineM", "bearingDeg", "compassLabel16", "destinationPointM", "wavePowerKwPerM", "wavePowerFromPeak",
    "rankElevationM", "rankWaveExposureM", "rankTidalRangeM", "computeCVI", "cviClassLabel",
    "sampleTransectPoints", "transectMetrics", "analyzeTideEvents", "sinuosityStats", "nearestCoastVertex",
    "fetchWaveClimate", "fetchTideStationList", "fetchTideStationsNear", "fetchTidePredictions",
    "fetchPointElevation", "fetchTransectProfile", "fetchCoastlineIndex", "fetchNearestCoast",
    "fetchShorelineSinuosity", "fetchCoastalVulnerabilityIndex", "assertLatLon",
  ];
  const missing = expected.filter((k) => coastal[k] === undefined);
  if (missing.length > 0) throw new Error(`missing exports: ${missing.join(", ")}`);
});

check("haversineM: pole to equator equals quarter circumference", () => {
  const got = coastal.haversineM(90, 0, 0, 0);
  const want = (Math.PI * R) / 2;
  if (!close(got, want, 0, 2)) throw new Error(`got ${got}, want ${want}`);
});

check("haversineM: one degree of longitude at the equator", () => {
  const got = coastal.haversineM(0, 0, 0, 1);
  const want = R * rad(1);
  if (!close(got, want, 0, 2)) throw new Error(`got ${got}, want ${want}`);
});

check("bearingDeg: four cardinal directions", () => {
  const cases = [
    [0, 0, 1, 0, 0],
    [0, 0, 0, 1, 90],
    [0, 0, -1, 0, 180],
    [0, 0, 0, -1, 270],
  ];
  for (const [la1, lo1, la2, lo2, want] of cases) {
    const got = coastal.bearingDeg(la1, lo1, la2, lo2);
    if (!close(got, want, 0, 1e-6)) throw new Error(`bearing(${la1},${lo1} to ${la2},${lo2}) got ${got}, want ${want}`);
  }
});

check("compassLabel16: sector labels", () => {
  for (const [deg, want] of [[0, "N"], [45, "NE"], [90, "E"], [225, "SW"], [337.5, "NNW"]]) {
    const got = coastal.compassLabel16(deg);
    if (got !== want) throw new Error(`compassLabel16(${deg}) got ${got}, want ${want}`);
  }
});

check("destinationPointM: round trip distance", () => {
  const cases = [
    [24.79, 67.03, 40, 12345],
    [25.79, -80.13, 178, 50000],
    [-10.5, 130.2, 300, 7500],
  ];
  for (const [lat, lon, bearing, dist] of cases) {
    const dest = coastal.destinationPointM(lat, lon, bearing, dist);
    const back = coastal.haversineM(lat, lon, dest.lat, dest.lon);
    if (!close(back, dist, 0, 1)) throw new Error(`start ${lat},${lon} bearing ${bearing} dist ${dist}: round trip ${back}`);
    if (dest.lat < -90 || dest.lat > 90 || dest.lon < -180 || dest.lon > 180) {
      throw new Error(`destination out of range: ${JSON.stringify(dest)}`);
    }
  }
});

check("wavePowerKwPerM: deep water flux matches the physics formula", () => {
  const got = coastal.wavePowerKwPerM(1, 10);
  const want = harnessWavePowerKw(1, 10) / 0.9; // harness helper folds in Te=0.9Tp; raw Te=10 here
  if (!close(got, want, 1e-3)) throw new Error(`got ${got}, want ${want}`);
  if (!close(got, 4.9028, 0, 0.05)) throw new Error(`wavePowerKwPerM(1,10) should be about 4.90 kW/m, got ${got}`);
});

check("wavePowerKwPerM: nulls and invalid inputs return null", () => {
  for (const [hs, te] of [[null, 10], [1, null], [Number.NaN, 10], [-0.5, 10], [1, 0], [1, -3]]) {
    const got = coastal.wavePowerKwPerM(hs, te);
    if (got !== null) throw new Error(`wavePowerKwPerM(${hs}, ${te}) should be null, got ${got}`);
  }
});

check("wavePowerFromPeak: Te = 0.9 Tp identity", () => {
  const a = coastal.wavePowerFromPeak(2, 8);
  const b = coastal.wavePowerKwPerM(2, 7.2);
  if (!close(a, b, 1e-12)) throw new Error(`wavePowerFromPeak(2,8)=${a} vs wavePowerKwPerM(2,7.2)=${b}`);
});

check("rankElevationM: prototype table", () => {
  for (const [elev, want] of [[0.5, 5], [1, 5], [2, 4], [4, 3], [7, 2], [10, 2], [20, 1], [-3, 5], [null, null]]) {
    const got = coastal.rankElevationM(elev);
    if (got !== want) throw new Error(`rankElevationM(${elev}) got ${got}, want ${want}`);
  }
});

check("rankWaveExposureM: prototype table", () => {
  for (const [hs, want] of [[0.5, 1], [0.85, 2], [1.1, 3], [1.5, 4], [1.55, 5], [2.2, 5], [null, null]]) {
    const got = coastal.rankWaveExposureM(hs);
    if (got !== want) throw new Error(`rankWaveExposureM(${hs}) got ${got}, want ${want}`);
  }
});

check("rankTidalRangeM: prototype table (classic USGS inverse direction)", () => {
  for (const [range, want] of [[0.8, 5], [1.5, 4], [3.0, 3], [4.5, 2], [6.0, 1], [7.5, 1], [null, null]]) {
    const got = coastal.rankTidalRangeM(range);
    if (got !== want) throw new Error(`rankTidalRangeM(${range}) got ${got}, want ${want}`);
  }
});

check("computeCVI: fixture cases with independent geometric mean", () => {
  const fx = JSON.parse(readFileSync(join(FIXTURES, "coastal-cvi-ranks.json"), "utf8"));
  for (const c of fx.cases) {
    const got = coastal.computeCVI(c.ranks);
    if (!close(got.cvi, c.cvi, 1e-9)) throw new Error(`ranks ${JSON.stringify(c.ranks)}: cvi got ${got.cvi}, want ${c.cvi}`);
    if (got.classLabel !== c.classLabel) throw new Error(`ranks ${JSON.stringify(c.ranks)}: class got ${got.classLabel}, want ${c.classLabel}`);
    if (got.usedCount !== c.usedCount || got.omittedCount !== c.omittedCount) {
      throw new Error(`ranks ${JSON.stringify(c.ranks)}: counts got ${got.usedCount}/${got.omittedCount}, want ${c.usedCount}/${c.omittedCount}`);
    }
  }
});

check("computeCVI: throws on empty ranks and out-of-scale ranks", () => {
  let threw = false;
  try {
    coastal.computeCVI([null, null]);
  } catch (e) {
    threw = true;
    if (!String(e.message).includes("at least one finite rank")) throw new Error(`wrong error: ${e.message}`);
  }
  if (!threw) throw new Error("computeCVI([null,null]) should throw");
  threw = false;
  try {
    coastal.computeCVI([6]);
  } catch (e) {
    threw = true;
    if (!String(e.message).includes("1..5")) throw new Error(`wrong error: ${e.message}`);
  }
  if (!threw) throw new Error("computeCVI([6]) should throw");
});

check("sampleTransectPoints: even spacing and exact endpoints", () => {
  const pts = coastal.sampleTransectPoints(25.0, 67.0, 25.02, 67.0, 5);
  if (pts.length !== 5) throw new Error(`expected 5 points, got ${pts.length}`);
  if (pts[0].lat !== 25.0 || pts[0].lon !== 67.0) throw new Error(`first point ${JSON.stringify(pts[0])}`);
  if (pts[4].lat !== 25.02 || pts[4].lon !== 67.0) throw new Error(`last point ${JSON.stringify(pts[4])}`);
  for (let i = 1; i < pts.length; i++) {
    if (!(pts[i].distM > pts[i - 1].distM)) throw new Error(`distM not monotonic at ${i}`);
    const step = pts[i].distM - pts[i - 1].distM;
    if (!close(step, pts[1].distM - pts[0].distM, 5e-3)) throw new Error(`spacing not uniform at ${i}: ${step}`);
  }
});

check("sampleTransectPoints: rejects invalid counts and coordinates", () => {
  const badCalls = [
    () => coastal.sampleTransectPoints(25, 67, 25.02, 67, 1),
    () => coastal.sampleTransectPoints(25, 67, 25.02, 67, 101),
    () => coastal.sampleTransectPoints(25, 67, 25.02, 67, 2.5),
    () => coastal.sampleTransectPoints(91, 67, 25.02, 67, 5),
    () => coastal.sampleTransectPoints(25, 181, 25.02, 67, 5),
    () => coastal.sampleTransectPoints(25, 67, 25.02, Number.NaN, 5),
  ];
  for (const call of badCalls) {
    let threw = false;
    try {
      call();
    } catch (e) {
      threw = true;
      if (!String(e.message).includes("out of range") && !String(e.message).includes("samples")) {
        throw new Error(`wrong error: ${e.message}`);
      }
    }
    if (!threw) throw new Error("expected throw for invalid transect input");
  }
});

check("transectMetrics: linear profile matches closed form truth", () => {
  const fx = JSON.parse(readFileSync(join(FIXTURES, "coastal-transect-profile.json"), "utf8"));
  const want = JSON.parse(readFileSync(join(FIXTURES, "coastal-transect-expected.json"), "utf8")).linear;
  const got = coastal.transectMetrics(fx.distM, fx.elevationM);
  if (!close(got.slopeMPerM, want.slopeMPerM, 1e-9)) throw new Error(`slope got ${got.slopeMPerM}, want ${want.slopeMPerM}`);
  if (!close(got.slopeDeg, want.slopeDeg, 1e-9)) throw new Error(`slopeDeg got ${got.slopeDeg}, want ${want.slopeDeg}`);
  if (!close(got.r2, want.r2, 1e-9)) throw new Error(`r2 got ${got.r2}, want ${want.r2}`);
  if (got.sampleCount !== want.sampleCount || got.usedCount !== want.usedCount) throw new Error(`counts ${got.sampleCount}/${got.usedCount}`);
  for (const k of ["meanElevationM", "minElevationM", "maxElevationM", "reliefM", "netChangeM"]) {
    if (!close(got[k], want[k], 1e-9)) throw new Error(`${k} got ${got[k]}, want ${want[k]}`);
  }
});

check("transectMetrics: null sample excluded, truth preserved", () => {
  const fx = JSON.parse(readFileSync(join(FIXTURES, "coastal-transect-profile-null.json"), "utf8"));
  const want = JSON.parse(readFileSync(join(FIXTURES, "coastal-transect-expected.json"), "utf8")).withNull;
  const got = coastal.transectMetrics(fx.distM, fx.elevationM);
  if (got.usedCount !== want.usedCount) throw new Error(`usedCount got ${got.usedCount}, want ${want.usedCount}`);
  if (!close(got.slopeMPerM, want.slopeMPerM, 1e-9)) throw new Error(`slope got ${got.slopeMPerM}, want ${want.slopeMPerM}`);
  if (!close(got.meanElevationM, want.meanElevationM, 1e-9)) throw new Error(`mean got ${got.meanElevationM}, want ${want.meanElevationM}`);
});

check("transectMetrics: throws on too few samples or length mismatch", () => {
  let threw = false;
  try {
    coastal.transectMetrics([0, 1, 2], [1.0, null, null]);
  } catch (e) {
    threw = true;
    if (!String(e.message).includes("2 non-null")) throw new Error(`wrong error: ${e.message}`);
  }
  if (!threw) throw new Error("expected throw for <2 non-null samples");
  threw = false;
  try {
    coastal.transectMetrics([0, 1], [1.0]);
  } catch (e) {
    threw = true;
    if (!String(e.message).includes("length mismatch")) throw new Error(`wrong error: ${e.message}`);
  }
  if (!threw) throw new Error("expected throw for length mismatch");
});

check("analyzeTideEvents: fixture stats match arithmetic truth", () => {
  const fx = JSON.parse(readFileSync(join(FIXTURES, "coastal-tide-events.json"), "utf8"));
  const got = coastal.analyzeTideEvents(fx.events);
  const want = fx.expected;
  if (got.highs !== want.highs || got.lows !== want.lows) throw new Error(`counts ${got.highs}/${got.lows}`);
  if (got.usableEvents !== want.usableEvents) throw new Error(`usableEvents got ${got.usableEvents}`);
  for (const k of ["meanHighM", "meanLowM", "rangeM", "maxEventM", "minEventM"]) {
    if (!close(got[k], want[k], 1e-9)) throw new Error(`${k} got ${got[k]}, want ${want[k]}`);
  }
});

check("analyzeTideEvents: malformed rows skipped and counted", () => {
  const got = coastal.analyzeTideEvents([
    { t: "2026-03-01 00:55", v: 0.5, type: "H" },
    { t: "2026-03-01 06:55", v: Number.NaN, type: "L" },
    { t: "2026-03-01 12:55", v: 0.1, type: "X" },
    { t: "2026-03-01 18:55", v: "0.2", type: "L" },
  ]);
  if (got.highs !== 1 || got.lows !== 1) throw new Error(`counts got ${got.highs}/${got.lows}`);
  if (got.skippedEvents !== 2) throw new Error(`skipped got ${got.skippedEvents}`);
  if (!close(got.meanLowM, 0.2, 1e-9)) throw new Error(`meanLow got ${got.meanLowM}`);
});

check("sinuosityStats: great circle straight line gives sinuosity 1", () => {
  const fx = JSON.parse(readFileSync(join(FIXTURES, "coastal-sinuosity-line.geojson"), "utf8"));
  const rep = coastal.sinuosityStats(fx);
  const straight = rep.segments.find((s) => s.lineIndex === 0);
  if (!straight) throw new Error("straight segment missing");
  if (Math.abs(straight.sinuosity - 1) > 1e-6) throw new Error(`straight sinuosity ${straight.sinuosity}`);
  if (straight.label !== "straight") throw new Error(`label got ${straight.label}`);
  if (straight.vertices !== 21) throw new Error(`vertices got ${straight.vertices}`);
});

check("sinuosityStats: zigzag matches independent law-of-cosines truth", () => {
  const fx = JSON.parse(readFileSync(join(FIXTURES, "coastal-sinuosity-line.geojson"), "utf8"));
  const exp = JSON.parse(readFileSync(join(FIXTURES, "coastal-sinuosity-expected.json"), "utf8"));
  const rep = coastal.sinuosityStats(fx);
  const zig = rep.segments.find((s) => s.lineIndex === 1);
  if (!zig) throw new Error("zigzag segment missing");
  if (!close(zig.pathLenM, exp.zigzag.pathLenM, 1e-6)) throw new Error(`path got ${zig.pathLenM}, want ${exp.zigzag.pathLenM}`);
  if (!close(zig.chordLenM, exp.zigzag.chordLenM, 1e-6)) throw new Error(`chord got ${zig.chordLenM}, want ${exp.zigzag.chordLenM}`);
  if (!close(zig.sinuosity, exp.zigzag.sinuosity, 1e-6)) throw new Error(`sinuosity got ${zig.sinuosity}, want ${exp.zigzag.sinuosity}`);
  if (zig.sinuosity <= 1.3) throw new Error(`zigzag sinuosity ${zig.sinuosity} should exceed the 1.3 crenulated threshold`);
  if (zig.verticesLatLon.length !== 21) throw new Error(`verticesLatLon got ${zig.verticesLatLon.length}`);
});

check("sinuosityStats: aggregate, mean and skip accounting", () => {
  const fx = JSON.parse(readFileSync(join(FIXTURES, "coastal-sinuosity-line.geojson"), "utf8"));
  const exp = JSON.parse(readFileSync(join(FIXTURES, "coastal-sinuosity-expected.json"), "utf8"));
  const rep = coastal.sinuosityStats(fx);
  if (rep.segmentCount !== 2) throw new Error(`segmentCount got ${rep.segmentCount}`);
  if (!close(rep.aggregatedSinuosity, exp.aggregatedSinuosity, 1e-6)) {
    throw new Error(`aggregated got ${rep.aggregatedSinuosity}, want ${exp.aggregatedSinuosity}`);
  }
  if (rep.verticesScanned !== 42) throw new Error(`verticesScanned got ${rep.verticesScanned}`);
  if (rep.totalPathLenM <= rep.totalChordLenM) throw new Error("total path must exceed total chord");
});

check("sinuosityStats: throws on empty and non-LineString input", () => {
  let threw = false;
  try {
    coastal.sinuosityStats({ type: "FeatureCollection", features: [] });
  } catch (e) {
    threw = true;
    if (!String(e.message).includes("no LineString")) throw new Error(`wrong error: ${e.message}`);
  }
  if (!threw) throw new Error("expected throw on empty FeatureCollection");
  threw = false;
  try {
    coastal.sinuosityStats({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [1, 2] } }] });
  } catch (e) {
    threw = true;
    if (!String(e.message).includes("no LineString")) throw new Error(`wrong error: ${e.message}`);
  }
  if (!threw) throw new Error("expected throw on point-only FeatureCollection");
});

check("nearestCoastVertex: fixture vertex and distance match law of cosines", () => {
  const fx = JSON.parse(readFileSync(join(FIXTURES, "coastal-coast-vertex.geojson"), "utf8"));
  const exp = JSON.parse(readFileSync(join(FIXTURES, "coastal-coast-vertex-expected.json"), "utf8"));
  const hit = coastal.nearestCoastVertex(exp.query.lat, exp.query.lon, fx);
  if (hit.vertexIndex !== exp.nearestVertexIndex) throw new Error(`vertexIndex got ${hit.vertexIndex}, want ${exp.nearestVertexIndex}`);
  if (!close(hit.distanceM, exp.distanceM, 1e-6)) throw new Error(`distance got ${hit.distanceM}, want ${exp.distanceM}`);
  if (hit.vertexLat !== exp.nearestVertexLat || hit.vertexLon !== exp.nearestVertexLon) {
    throw new Error(`vertex got ${hit.vertexLat},${hit.vertexLon}`);
  }
  if (hit.vertexCount !== exp.vertexCount) throw new Error(`vertexCount got ${hit.vertexCount}`);
  if (!(hit.bearingFromPointDeg >= 0 && hit.bearingFromPointDeg < 360)) throw new Error(`bearing got ${hit.bearingFromPointDeg}`);
});

check("nearestCoastVertex: rejects out of range coordinates", () => {
  const fx = JSON.parse(readFileSync(join(FIXTURES, "coastal-coast-vertex.geojson"), "utf8"));
  for (const [lat, lon] of [[95, 0], [0, 195], [Number.NaN, 0]]) {
    let threw = false;
    try {
      coastal.nearestCoastVertex(lat, lon, fx);
    } catch (e) {
      threw = true;
      if (!String(e.message).includes("out of range")) throw new Error(`wrong error: ${e.message}`);
    }
    if (!threw) throw new Error(`expected throw for ${lat},${lon}`);
  }
});

// ---------------------------------------------------------------------------
// Layer 2: live route over the dev server with real upstreams
// ---------------------------------------------------------------------------

check("capability document lists all tools, notes and attributions", async () => {
  const { status, body } = await getJson(ROUTE);
  if (status !== 200) throw new Error(`status ${status}`);
  if (body.app !== "coastal") throw new Error(`app got ${body.app}`);
  const tools = ["waveclimate", "tides", "transect", "elevation", "cvi", "coastdist", "sinuosity", "brief"];
  for (const t of tools) {
    if (!body.tools.includes(t)) throw new Error(`tool ${t} missing from capability`);
  }
  if (!Array.isArray(body.notes) || body.notes.length < 5) throw new Error(`notes got ${body.notes?.length}`);
  if (!Array.isArray(body.attributions) || body.attributions.length < 3) throw new Error(`attributions got ${body.attributions?.length}`);
});

check("waveclimate Gwadar: real series and recomputable statistics", async () => {
  const { status, body } = await getJson(`${ROUTE}?tool=waveclimate&lat=25.13&lon=62.32`);
  if (status !== 200) throw new Error(`status ${status} error ${JSON.stringify(body).slice(0, 200)}`);
  if (body.source !== "open-meteo-marine") throw new Error(`source got ${body.source}`);
  if (body.stats.rowCount < 100) throw new Error(`rowCount got ${body.stats.rowCount}`);
  if (body.rows.length !== body.stats.rowCount) throw new Error("rows length mismatch");
  if (body.stats.meanHsM === null || body.stats.maxHsM === null) throw new Error("wave series empty");
  if (body.stats.maxHsM < body.stats.meanHsM) throw new Error("max < mean");
  if (body.stats.meanHsM < 0) throw new Error("negative wave height");
  // recompute mean power from the returned rows
  const powers = body.rows
    .filter((r) => r.hsM !== null && r.periodS !== null)
    .map((r) => harnessWavePowerKw(r.hsM, r.periodS));
  const meanPower = powers.reduce((a, b) => a + b, 0) / powers.length;
  if (!close(body.stats.meanPowerKwPerM, meanPower, 1e-6)) throw new Error(`meanPower got ${body.stats.meanPowerKwPerM}, recomputed ${meanPower}`);
  if (body.stats.dominantDirectionDeg === null || body.stats.dominantDirectionDeg < 0 || body.stats.dominantDirectionDeg >= 360) {
    throw new Error(`dominantDirectionDeg got ${body.stats.dominantDirectionDeg}`);
  }
  const dirSamples = body.rows.filter((r) => r.directionDeg !== null).length;
  const sectorSum = body.stats.sectors.reduce((a, s) => a + s.count, 0);
  if (sectorSum !== dirSamples) throw new Error(`sector counts ${sectorSum} vs direction samples ${dirSamples}`);
  if (typeof body.attribution !== "string" || !body.attribution.includes("Open-Meteo")) throw new Error("attribution missing");
});

check("waveclimate nulls are preserved honestly (no zero filling)", async () => {
  const { body } = await getJson(`${ROUTE}?tool=waveclimate&lat=-10.5&lon=130.2`);
  if (body.stats.rowCount < 100) throw new Error(`rowCount got ${body.stats.rowCount}`);
  for (const k of ["hs", "period", "direction", "sst"]) {
    if (typeof body.stats.nullCounts[k] !== "number") throw new Error(`nullCounts.${k} missing`);
  }
  const nullsInRows = body.rows.filter((r) => r.hsM === null).length;
  if (nullsInRows !== body.stats.nullCounts.hs) throw new Error(`nullCounts.hs ${body.stats.nullCounts.hs} vs rows ${nullsInRows}`);
});

check("tides Miami: nearest US station with real hi/lo predictions", async () => {
  const { status, body } = await getJson(`${ROUTE}?tool=tides&lat=25.791&lon=-80.134&days=3`);
  if (status !== 200) throw new Error(`status ${status} error ${JSON.stringify(body).slice(0, 200)}`);
  const st = body.stations;
  if (!st.nearest) throw new Error("no nearest station");
  if (st.nearest.distanceM > 25000) throw new Error(`nearest ${st.nearest.distanceM} m away`);
  if (!st.coverage) throw new Error(`coverage false: ${st.coverageNote}`);
  if (st.stationsScanned < 200) throw new Error(`stationsScanned got ${st.stationsScanned}`);
  const preds = body.predictions;
  if (!preds || !Array.isArray(preds.events) || preds.events.length < 4) throw new Error(`events got ${preds?.events?.length}`);
  if (preds.datum !== "MLLW" || preds.unit !== "m") throw new Error(`datum/unit ${preds.datum}/${preds.unit}`);
  if (!["api.tidesandcurrents.noaa.gov", "api.tideandcurrents.noaa.gov"].includes(preds.host)) {
    throw new Error(`unexpected host ${preds.host}`);
  }
  // fetch-back recompute of the tide statistics from returned events
  const highs = preds.events.filter((e) => e.type === "H").map((e) => e.v);
  const lows = preds.events.filter((e) => e.type === "L").map((e) => e.v);
  const meanHigh = highs.reduce((a, b) => a + b, 0) / highs.length;
  const meanLow = lows.reduce((a, b) => a + b, 0) / lows.length;
  if (!close(preds.stats.rangeM, meanHigh - meanLow, 1e-9)) throw new Error(`range got ${preds.stats.rangeM}`);
  if (!close(preds.stats.meanHighM, meanHigh, 1e-9)) throw new Error(`meanHigh got ${preds.stats.meanHighM}`);
  if (preds.attribution.includes("NOAA") === false) throw new Error("attribution missing NOAA");
});

check("tides Karachi: honest no-coverage answer, no fabricated predictions", async () => {
  const { status, body } = await getJson(`${ROUTE}?tool=tides&lat=24.789&lon=67.016`);
  if (status !== 200) throw new Error(`status ${status}`);
  const st = body.stations;
  if (st.coverage !== false) throw new Error(`coverage got ${st.coverage}`);
  if (body.predictions !== null && body.predictions !== undefined) {
    if (Array.isArray(body.predictions.events) && body.predictions.events.length > 0) {
      throw new Error("fabricated predictions present for a non-US point");
    }
  }
  if (!st.coverageNote.includes("km")) throw new Error(`coverageNote: ${st.coverageNote}`);
  if (!st.scopeNote.includes("US")) throw new Error(`scopeNote: ${st.scopeNote}`);
  if (st.nearest.distanceM <= 300000) throw new Error(`Karachi nearest station only ${st.nearest.distanceM} m away?`);
});

check("tides by station id: 8723214 over 2 days", async () => {
  const { status, body } = await getJson(`${ROUTE}?tool=tides&station=8723214&days=2`);
  if (status !== 200) throw new Error(`status ${status} error ${JSON.stringify(body).slice(0, 200)}`);
  const preds = body.predictions;
  if (preds.stationId !== "8723214") throw new Error(`stationId got ${preds.stationId}`);
  if (!Array.isArray(preds.events) || preds.events.length < 2) throw new Error(`events got ${preds.events?.length}`);
  const vals = preds.events.map((e) => e.v).filter((v) => Number.isFinite(v));
  if (!close(preds.stats.maxEventM, Math.max(...vals), 1e-9)) throw new Error("max mismatch");
  if (preds.events.length !== preds.stats.usableEvents) throw new Error(`usable ${preds.stats.usableEvents} vs ${preds.events.length}`);
});

check("tides bogus station: verbatim NOAA failure surfaces as 502", async () => {
  const { status, body } = await getJson(`${ROUTE}?tool=tides&station=8720000&days=2`);
  if (status !== 502) throw new Error(`status ${status}, body ${JSON.stringify(body).slice(0, 200)}`);
  if (!String(body.error).includes("station is not a valid station")) {
    throw new Error(`error not verbatim NOAA message: ${String(body.error).slice(0, 200)}`);
  }
});

check("transect Miami Beach: real DEM samples and recomputable slope", async () => {
  await topoGap();
  const { status, body } = await getJson(`${ROUTE}?tool=transect&lat1=25.778&lon1=-80.145&lat2=25.791&lon2=-80.134&samples=10`);
  if (status !== 200) throw new Error(`status ${status} error ${JSON.stringify(body).slice(0, 300)}`);
  const providers = ["open-meteo-elevation", "opentopodata-srtm30m", "opentopodata-etopo1"];
  if (!providers.includes(body.provider)) throw new Error(`provider got ${body.provider}`);
  if (body.sampleCount !== 10 || body.samples.length !== 10) throw new Error(`samples got ${body.samples.length}`);
  if (!close(body.metrics.lengthM, 1817, 0.02)) throw new Error(`length got ${body.metrics.lengthM}`);
  if (body.metrics.slopeDeg === null || body.metrics.slopeDeg < -5 || body.metrics.slopeDeg > 60) {
    throw new Error(`slopeDeg got ${body.metrics.slopeDeg}`);
  }
  const dists = body.samples.map((s) => s.distM);
  const elevs = body.samples.map((s) => s.elevationM);
  const slope = lsqSlope(dists, elevs);
  if (!close(body.metrics.slopeMPerM, slope, 1e-6)) throw new Error(`slope got ${body.metrics.slopeMPerM}, recomputed ${slope}`);
  const finiteElevs = elevs.filter((v) => v !== null);
  const meanElev = finiteElevs.reduce((a, b) => a + b, 0) / finiteElevs.length;
  if (!close(body.metrics.meanElevationM, meanElev, 1e-9)) throw new Error(`meanElevation got ${body.metrics.meanElevationM}`);
  if (typeof body.attribution !== "string" || body.attribution.length < 10) throw new Error("attribution missing");
  if (!Array.isArray(body.attemptErrors)) throw new Error("attemptErrors missing (provider honesty trail)");
});

check("transect validation: 400 paths are verbatim", async () => {
  const a = await getJson(`${ROUTE}?tool=transect&lat1=25.7&lon1=-80.1&lat2=25.8`);
  if (a.status !== 400 || !String(a.body.error).includes("lon2")) throw new Error(`missing lon2 path: ${a.status} ${JSON.stringify(a.body).slice(0, 120)}`);
  const b = await getJson(`${ROUTE}?tool=transect&lat1=25.7&lon1=-80.1&lat2=25.8&lon2=-80.0&samples=1`);
  if (b.status !== 400 || !String(b.body.error).includes("samples")) throw new Error(`bad samples path: ${b.status} ${JSON.stringify(b.body).slice(0, 120)}`);
});

check("elevation point Miami: named provider and finite value", async () => {
  await topoGap();
  const { status, body } = await getJson(`${ROUTE}?tool=elevation&lat=25.791&lon=-80.134`);
  if (status !== 200) throw new Error(`status ${status} error ${JSON.stringify(body).slice(0, 200)}`);
  const providers = ["open-meteo-elevation", "opentopodata-srtm30m", "opentopodata-etopo1"];
  if (!providers.includes(body.provider)) throw new Error(`provider got ${body.provider}`);
  if (body.elevationM === null || body.elevationM < -10 || body.elevationM > 50) throw new Error(`elevation got ${body.elevationM}`);
  if (!Array.isArray(body.attemptErrors)) throw new Error("attemptErrors missing");
});

check("cvi Miami: three real variables, recomputable geometric mean", async () => {
  await topoGap();
  const { status, body } = await getJson(`${ROUTE}?tool=cvi&lat=25.791&lon=-80.134&days=3`);
  if (status !== 200) throw new Error(`status ${status} error ${JSON.stringify(body).slice(0, 200)}`);
  if (body.cvi < 1 || body.cvi > 5) throw new Error(`cvi out of scale: ${body.cvi}`);
  const labels = ["very low", "low", "moderate", "high", "very high"];
  if (!labels.includes(body.classLabel)) throw new Error(`class got ${body.classLabel}`);
  if (body.usedCount < 3) throw new Error(`usedCount got ${body.usedCount}`);
  const ranks = body.variables.map((v) => v.rank);
  const gm = Math.exp(ranks.filter((r) => r !== null).reduce((a, r) => a + Math.log(r), 0) / body.usedCount);
  if (!close(body.cvi, gm, 1e-9)) throw new Error(`cvi got ${body.cvi}, recomputed ${gm}`);
  for (const name of ["elevation", "wave exposure", "tidal range"]) {
    const v = body.variables.find((x) => x.name === name);
    if (!v) throw new Error(`variable ${name} missing`);
    if (v.rank === null) throw new Error(`variable ${name} rank null at a US coastal point`);
  }
  if (!body.note.includes("Prototype")) throw new Error(`note: ${body.note.slice(0, 120)}`);
});

check("cvi Karachi: tidal range honestly omitted", async () => {
  await topoGap();
  const { status, body } = await getJson(`${ROUTE}?tool=cvi&lat=24.789&lon=67.016`);
  if (status !== 200) throw new Error(`status ${status} error ${JSON.stringify(body).slice(0, 200)}`);
  if (body.usedCount < 2) throw new Error(`usedCount got ${body.usedCount}`);
  const tidal = body.variables.find((v) => v.name === "tidal range");
  if (!tidal) throw new Error("tidal range variable missing");
  if (tidal.rank !== null) throw new Error(`tidal rank got ${tidal.rank} outside NOAA coverage`);
  if (!String(tidal.rankSource).includes("not available")) throw new Error(`rankSource: ${tidal.rankSource}`);
  const ranks = body.variables.map((v) => v.rank).filter((r) => r !== null);
  const gm = Math.exp(ranks.reduce((a, r) => a + Math.log(r), 0) / ranks.length);
  if (!close(body.cvi, gm, 1e-9)) throw new Error(`cvi got ${body.cvi}, recomputed ${gm}`);
});

check("coastdist Miami: nearest Natural Earth vertex recomputes fetch-back", async () => {
  const { status, body } = await getJson(`${ROUTE}?tool=coastdist&lat=25.791&lon=-80.134`);
  if (status !== 200) throw new Error(`status ${status} error ${JSON.stringify(body).slice(0, 200)}`);
  if (body.vertexCount < 40000) throw new Error(`vertexCount got ${body.vertexCount}`);
  if (body.distanceM < 0 || body.distanceM > 6000) throw new Error(`distance got ${body.distanceM}`);
  const recompute = lawOfCosinesM(25.791, -80.134, body.vertexLat, body.vertexLon);
  if (!close(body.distanceM, recompute, 1e-6)) throw new Error(`distance got ${body.distanceM}, recomputed ${recompute}`);
  if (!body.attribution.includes("Natural Earth")) throw new Error("attribution missing");
  if (!body.scaleNote.includes("vertex")) throw new Error("scale note missing");
});

check("coastdist Dallas: inland distance is large and consistent", async () => {
  const { status, body } = await getJson(`${ROUTE}?tool=coastdist&lat=32.7767&lon=-96.797`);
  if (status !== 200) throw new Error(`status ${status}`);
  if (body.distanceM < 100000) throw new Error(`inland distance suspiciously small: ${body.distanceM}`);
  const recompute = lawOfCosinesM(32.7767, -96.797, body.vertexLat, body.vertexLon);
  if (!close(body.distanceM, recompute, 1e-6)) throw new Error(`distance got ${body.distanceM}, recomputed ${recompute}`);
});

check("coastdist validation: out of range lat is a verbatim 400", async () => {
  const { status, body } = await getJson(`${ROUTE}?tool=coastdist&lat=95&lon=0`);
  if (status !== 400 || !String(body.error).includes("out of range")) throw new Error(`${status} ${JSON.stringify(body).slice(0, 120)}`);
});

check("sinuosity Miami: real segments and recomputable sinuosity", async () => {
  // lon shifted by half a thousandth of a degree so this check always uses its
  // own cache key and fresh data rather than an older cached payload.
  const { status, body } = await getJson(`${ROUTE}?tool=sinuosity&lat=25.791&lon=-80.1335`);
  if (status !== 200) throw new Error(`status ${status} error ${JSON.stringify(body).slice(0, 200)}`);
  if (body.report.segmentCount < 1) throw new Error("no segments");
  for (const s of body.report.segments) {
    if (s.sinuosity < 1) throw new Error(`sinuosity ${s.sinuosity} < 1`);
    if (s.label !== undefined && !["straight", "low", "crenulated", "highly irregular"].includes(s.label)) {
      throw new Error(`label ${s.label}`);
    }
  }
  const usable = body.report.segments.find((s) => !s.truncated && s.verticesLatLon.length >= 2);
  if (!usable) throw new Error("no untruncated segment with returned vertices");
  let path = 0;
  for (let i = 1; i < usable.verticesLatLon.length; i++) {
    const [la1, lo1] = usable.verticesLatLon[i - 1];
    const [la2, lo2] = usable.verticesLatLon[i];
    path += lawOfCosinesM(la1, lo1, la2, lo2);
  }
  const [sla, slo] = usable.verticesLatLon[0];
  const [ela, elo] = usable.verticesLatLon[usable.verticesLatLon.length - 1];
  const chord = lawOfCosinesM(sla, slo, ela, elo);
  const recomputed = path / chord;
  if (!close(usable.sinuosity, recomputed, 1e-6)) throw new Error(`sinuosity got ${usable.sinuosity}, recomputed ${recomputed}`);
  if (!body.attribution.includes("Natural Earth")) throw new Error("attribution missing");
  if (!body.note.includes("pre-split")) throw new Error("note missing");
});

check("brief Miami: every section present with recomputable numbers", async () => {
  await topoGap();
  const { status, body } = await getJson(`${ROUTE}?tool=brief&lat=25.791&lon=-80.134&samples=10&days=3`);
  if (status !== 200) throw new Error(`status ${status} error ${JSON.stringify(body).slice(0, 300)}`);
  const s = body.sections;
  for (const k of ["waveClimate", "coastDistance", "beachTransect", "tides", "shorelineSinuosity", "cvi"]) {
    if (s[k] === undefined) throw new Error(`section ${k} missing`);
  }
  if (s.waveClimate.error) throw new Error(`waveClimate section error: ${s.waveClimate.error}`);
  if (s.coastDistance.error) throw new Error(`coastDistance section error: ${s.coastDistance.error}`);
  if (s.beachTransect.error) throw new Error(`beachTransect section error: ${s.beachTransect.error}`);
  if (!Array.isArray(s.waveClimate.rows) || s.waveClimate.rows.length < 100) throw new Error("wave rows missing");
  if (!s.tides.predictions || !Array.isArray(s.tides.predictions.events) || s.tides.predictions.events.length < 1) {
    throw new Error(`tide predictions missing: ${JSON.stringify(s.tides.predictions).slice(0, 150)}`);
  }
  if (!s.tides.stations.coverage) throw new Error("brief should have NOAA coverage at Miami");
  if (s.cvi.error) throw new Error(`cvi section error: ${s.cvi.error}`);
  if (typeof body.generatedAt !== "string" || Number.isNaN(Date.parse(body.generatedAt))) throw new Error("generatedAt invalid");
  if (!Array.isArray(body.attributions) || body.attributions.length < 3) throw new Error("attributions missing");
  if (s.beachTransect.metrics.slopeMPerM === null) throw new Error("transect slope null in brief");
  const cd = s.coastDistance;
  const recompute = lawOfCosinesM(25.791, -80.134, cd.vertexLat, cd.vertexLon);
  if (!close(cd.distanceM, recompute, 1e-6)) throw new Error(`brief coastDistance got ${cd.distanceM}, recomputed ${recompute}`);
});

check("brief Karachi: tides section is honest, no fabricated predictions", async () => {
  await topoGap();
  const { status, body } = await getJson(`${ROUTE}?tool=brief&lat=24.789&lon=67.016&samples=10&days=3`);
  if (status !== 200) throw new Error(`status ${status} error ${JSON.stringify(body).slice(0, 300)}`);
  const s = body.sections;
  if (s.tides.stations.error) throw new Error(`stations error: ${s.tides.stations.error}`);
  if (s.tides.stations.coverage !== false) throw new Error(`coverage got ${s.tides.stations.coverage}`);
  if (s.tides.predictions !== null) throw new Error(`predictions should be null, got ${JSON.stringify(s.tides.predictions).slice(0, 120)}`);
  if (!s.tides.stations.scopeNote.includes("US")) throw new Error("scope note missing");
  if (s.cvi.error) throw new Error(`cvi error: ${s.cvi.error}`);
  const tidal = (s.cvi.variables ?? []).find((v) => v.name === "tidal range");
  if (!tidal || tidal.rank !== null) throw new Error(`tidal rank ${tidal?.rank} should be null at Karachi`);
});

check("brief error honesty: a section can fail without sinking the brief", async () => {
  // A valid point where sinuosity has no coastline within the default radius:
  // deep inland. The brief must still return the other real sections.
  await topoGap();
  const { status, body } = await getJson(`${ROUTE}?tool=brief&lat=32.7767&lon=-96.797&samples=6&days=2`);
  if (status !== 200) throw new Error(`status ${status} error ${JSON.stringify(body).slice(0, 300)}`);
  const s = body.sections;
  if (!s.shorelineSinuosity.error) throw new Error(`inland sinuosity should carry an error, got ${JSON.stringify(s.shorelineSinuosity).slice(0, 150)}`);
  if (!String(s.shorelineSinuosity.error).includes("no Natural Earth")) throw new Error(`error text: ${s.shorelineSinuosity.error}`);
  if (!s.waveClimate || s.waveClimate.error) throw new Error("wave climate should still work inland offshore grid cell");
  if (typeof s.coastDistance.distanceM !== "number") throw new Error("coast distance missing");
});

check("route cache flag: repeat coastdist hits the honest 15 min TTL cache", async () => {
  const a = await getJson(`${ROUTE}?tool=coastdist&lat=25.791&lon=-80.134`);
  const b = await getJson(`${ROUTE}?tool=coastdist&lat=25.791&lon=-80.134`);
  if (b.body.cached !== true) throw new Error(`second call cached got ${b.body.cached}`);
  if (a.body.distanceM !== b.body.distanceM) throw new Error("cached value differs");
});

check("unknown tool: verbatim 400 listing valid tools", async () => {
  const { status, body } = await getJson(`${ROUTE}?tool=nonsense`);
  if (status !== 400) throw new Error(`status ${status}`);
  if (!String(body.error).includes("waveclimate") || !String(body.error).includes("brief")) {
    throw new Error(`error does not list tools: ${JSON.stringify(body).slice(0, 150)}`);
  }
});

check("repo hygiene: owned files have no em dash and no store imports", () => {
  const files = [
    join(ROOT, "src", "lib", "geoos", "coastal.ts"),
    join(ROOT, "src", "components", "geoos", "coastal-app.tsx"),
    join(ROOT, "src", "app", "api", "geoos", "coastal", "route.ts"),
    join(ROOT, "scripts", "verify-coastal.mjs"),
    join(ROOT, "tests", "fixtures", "coastal-make-fixtures.mjs"),
  ];
  for (const f of files) {
    const txt = readFileSync(f, "utf8");
    if (txt.includes("\u2014")) throw new Error(`em dash found in ${f}`);
  }
  const app = readFileSync(join(ROOT, "src", "components", "geoos", "coastal-app.tsx"), "utf8");
  for (const banned of ["from \"./store\"", "from './store'", "from \"./types\"", "from './types'", "from \"./desktop\"", "from './desktop\""]) {
    if (app.includes(banned)) throw new Error(`coastal-app.tsx must not import ${banned}`);
  }
});

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

const NN = CHECKS.length;
for (let i = 0; i < NN; i++) {
  const { name, fn } = CHECKS[i];
  try {
    await fn();
    done += 1;
    console.log(`CHECK ${i + 1}/${NN}: ${name}: PASS`);
  } catch (e) {
    failures += 1;
    console.log(`CHECK ${i + 1}/${NN}: ${name}: FAIL :: ${e instanceof Error ? e.message : String(e)}`);
  }
}

console.log("");
if (failures === 0) {
  console.log(`ALL CHECKS PASS (${done}/${NN})`);
  process.exit(0);
} else {
  console.log(`${failures} CHECK(S) FAILED (${done}/${NN} passed)`);
  process.exit(1);
}
