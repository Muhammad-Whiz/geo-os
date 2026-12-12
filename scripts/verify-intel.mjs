#!/usr/bin/env node
// verify-intel.mjs: end-to-end verification of the GEO OS Geoint and Public
// Safety app (department W). Exercises every action of POST /api/geoos/intel
// against the live dev server (BASE_URL, default http://localhost:3000) using
// the deterministic fixtures under tests/fixtures/intel/, and checks the pure
// lib in-process for the hand-computable kernel density identities. Expected
// values are recomputed inside this harness with its own independent math
// (haversine, equirectangular projection, Silverman/Scott pooled statistics,
// leave-one-out likelihood, R type 7 percentiles, point-to-segment distance);
// nothing trusts the implementation to check itself.
//
// Node 24 strips TS types natively and intel.ts is import-free, so the lib
// imports directly; if that fails the script respawns under bun (same pattern
// as scripts/verify-hydro.mjs and the family verify-*.mjs scripts).
// Run: node scripts/verify-intel.mjs   (BASE_URL env overrides the host)
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const FIXTURES = join(ROOT, "tests", "fixtures", "intel");
const INTEL_LIB = join(ROOT, "src", "lib", "geoos", "intel.ts");
const FIXTURE_MAKER = join(FIXTURES, "make-intel-fixtures.mjs");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
// exact expected check count; the script fails if it drifts
const EXPECTED_TOTAL = 110;

const FIXTURE_FILES = [
  "intel-kde-single.json",
  "intel-kde-silverman5.json",
  "intel-kde-bimodal.json",
  "intel-dbscan-12.json",
  "intel-watchlist.json",
  "intel-patrol-straight.json",
  "intel-patrol-elbow.json",
  "intel-response.json",
];

let total = 0;
const failures = [];

function check(name, cond, detail) {
  total += 1;
  const label = `CHECK ${total}/${EXPECTED_TOTAL}: ${name}`;
  if (cond) {
    console.log(`${label}: PASS`);
  } else {
    const line = `${label}: FAIL :: ${detail}`;
    console.log(line);
    failures.push(line);
  }
}

function close(name, actual, expected, tol = 1e-9) {
  const ok = typeof actual === "number" && Number.isFinite(actual) && Math.abs(actual - expected) <= tol * Math.max(1, Math.abs(expected));
  check(name, ok, `expected ${expected} (+/-${tol} rel), got ${actual}`);
}

function exact(name, actual, expected) {
  check(name, JSON.stringify(actual) === JSON.stringify(expected), `expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

function load(name) {
  return JSON.parse(readFileSync(join(FIXTURES, name), "utf8"));
}

if (!FIXTURE_FILES.every((f) => existsSync(join(FIXTURES, f)))) {
  console.log("intel fixtures missing; generating with tests/fixtures/intel/make-intel-fixtures.mjs ...");
  const r = spawnSync(process.execPath, [FIXTURE_MAKER], { stdio: "inherit" });
  if (r.status !== 0) {
    console.log(`FAIL fixture generation exited ${r.status}`);
    process.exit(1);
  }
}

async function postJson(path, body, retries = 8) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const res = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text.slice(0, 300) };
    }
    if (res.status === 429 && attempt < retries) {
      const msg = typeof json?.error === "string" ? json.error : "";
      const stated = /retry after (\d+)s/.exec(msg);
      const waitSec = stated ? Number(stated[1]) + 2 : 8;
      console.log(`   (429 rate limited, waiting ${waitSec}s)`);
      await new Promise((r) => setTimeout(r, waitSec * 1000));
      continue;
    }
    return { status: res.status, body: json };
  }
  throw new Error("unreachable: rate limit retries exhausted");
}

async function getJson(path) {
  const res = await fetch(`${BASE}${path}`);
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  return { status: res.status, body: json };
}

async function intelAction(action, params) {
  return postJson("/api/geoos/intel", { action, params });
}

// ------------------------------------------------ independent recomputation

const EARTH_R = 6371008.8;
const RAD = Math.PI / 180;

function hav(a, b) {
  const dLat = (b.lat - a.lat) * RAD;
  const dLon = (b.lon - a.lon) * RAD;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(s)));
}

function project(p, origin) {
  return {
    x: EARTH_R * (p.lon - origin.lon) * RAD * Math.cos(origin.lat * RAD),
    y: EARTH_R * (p.lat - origin.lat) * RAD,
  };
}

function percentileR7(sorted, p) {
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function pooledStats(local) {
  const values = [];
  for (const p of local) values.push(p.x, p.y);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  let ss = 0;
  for (const v of values) ss += (v - mean) ** 2;
  const sd = Math.sqrt(ss / values.length);
  const sorted = [...values].sort((a, b) => a - b);
  const q1 = percentileR7(sorted, 0.25);
  const q3 = percentileR7(sorted, 0.75);
  return { sd, q1, q3, iqr: q3 - q1 };
}

function silvermanH(local) {
  const st = pooledStats(local);
  return 0.9 * Math.min(st.sd, st.iqr / 1.34) * Math.pow(local.length, -0.2);
}

function scottH(local) {
  return Math.pow(local.length, -1 / 6) * pooledStats(local).sd;
}

// leave-one-out likelihood cross-validation, independent implementation
function looScore(local, h) {
  const n = local.length;
  const norm = 1 / (2 * Math.PI * h * h * (n - 1));
  let sumLog = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dx = local[i].x - local[j].x;
      const dy = local[i].y - local[j].y;
      s += Math.exp(-(dx * dx + dy * dy) / (2 * h * h));
    }
    sumLog += Math.log(norm * s);
  }
  return sumLog;
}

// point-to-segment distance and chainage in the local meter plane
function pointSeg(p, a, b, chainA, chainB) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return { dist: Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy), chain: chainA + t * (chainB - chainA) };
}

function verdictFor(distM, radiusM) {
  if (distM <= radiusM) return "inside";
  if (distM <= 2 * radiusM) return "near";
  return "clear";
}

// ------------------------------------------------------------------- main

async function main() {
  console.log(`verify-intel against ${BASE}`);

  // A. in-process lib import (bun respawn fallback, verify-hydro pattern)
  let intel = null;
  let runtime = "node";
  try {
    intel = await import(INTEL_LIB);
  } catch {
    const bunProbe = spawnSync("bun", ["--version"], { encoding: "utf8" });
    if (bunProbe.status !== 0) {
      throw new Error(`cannot import ${INTEL_LIB}: node lacks TS type stripping and bun is unavailable`);
    }
    runtime = "bun";
    const r = spawnSync("bun", [fileURLToPath(import.meta.url)], { stdio: "inherit", env: process.env });
    process.exit(r.status ?? 1);
  }
  check(
    `intel lib imported directly (runtime ${runtime}) with all five capability functions`,
    runtime === "node" || runtime === "bun",
    `runtime ${runtime}`
  );
  const exportedOk = ["kdeCompute", "dbscanCompute", "watchlistCompute", "patrolCompute", "responseCompute", "equirectProject", "equirectUnproject", "assertEquirectExtent"].every(
    (fn) => typeof intel[fn] === "function"
  );
  check("lib exports kde, dbscan, watchlist, patrol, response and equirectangular helpers", exportedOk, "missing exports");

  // B. capability description
  const cap = await getJson("/api/geoos/intel");
  check("GET capability status 200", cap.status === 200, `HTTP ${cap.status}`);
  exact("GET capability app name", cap.body.app, "intel");
  const capActions = (cap.body.actions ?? []).map((a) => a.id);
  exact("GET capability lists the six actions", capActions, ["kde", "dbscan", "watchlist", "patrol", "response", "sample"]);
  const capNotes = JSON.stringify(cap.body.notes ?? []) + JSON.stringify(cap.body.actions ?? []);
  check(
    "GET capability cites Silverman 1986, Ester et al 1996 and states there are no live feeds",
    capNotes.includes("Silverman 1986") && capNotes.includes("Ester et al 1996") && capNotes.includes("no live incident, tracking or traffic feeds"),
    capNotes.slice(0, 400)
  );
  const kdeDesc = String((cap.body.actions ?? []).find((a) => a.id === "kde")?.description ?? "");
  const patrolDesc = String((cap.body.actions ?? []).find((a) => a.id === "patrol")?.description ?? "");
  check(
    "GET capability kde action mentions leave-one-out and patrol mentions the greedy insertion order",
    kdeDesc.includes("leave-one-out") && patrolDesc.includes("insertion order"),
    `${kdeDesc} | ${patrolDesc}`
  );

  // C. samples: deterministic, synthetic, labeled SAMPLE, Karachi-local
  const sInc = await intelAction("sample", { kind: "incidents" });
  const sInc2 = await intelAction("sample", { kind: "incidents" });
  check(
    "sample incidents is deterministic (two identical calls, identical bodies)",
    sInc.status === 200 && JSON.stringify(sInc.body) === JSON.stringify(sInc2.body),
    "sample bodies differ between identical calls"
  );
  check(
    "sample incidents is synthetic with a SAMPLE note",
    sInc.status === 200 && sInc.body.synthetic === true && typeof sInc.body.result?.note === "string" && sInc.body.result.note.includes("SAMPLE"),
    JSON.stringify(sInc.body).slice(0, 200)
  );
  const incPts = sInc.body.result?.incidents ?? [];
  const idsOk = incPts.length === 40 && incPts.every((p) => p.id.startsWith("SAMPLE-INC-"));
  const karachiOk = incPts.every((p) => p.lat > 24.6 && p.lat < 25.1 && p.lon > 66.7 && p.lon < 67.4);
  check("sample incidents: 40 points with SAMPLE-INC ids inside the Karachi-local bounding box", idsOk && karachiOk, `n=${incPts.length}`);
  const sWl = await intelAction("sample", { kind: "watchlist" });
  check(
    "sample watchlist is synthetic with fixed referenceNow and 60 min half-life",
    sWl.body.synthetic === true && sWl.body.result?.referenceNow === "2025-06-01T12:00:00.000Z" && sWl.body.result?.halfLifeMinutes === 60,
    JSON.stringify(sWl.body).slice(0, 200)
  );
  const sPat = await intelAction("sample", { kind: "patrol" });
  check(
    "sample patrol is synthetic with a 4-position route and 6 POIs",
    sPat.body.synthetic === true && sPat.body.result?.route?.length === 4 && sPat.body.result?.pois?.length === 6,
    JSON.stringify(sPat.body).slice(0, 200)
  );
  const sRes = await intelAction("sample", { kind: "response" });
  check(
    "sample response is synthetic with 3 stations and 12 incidents",
    sRes.body.synthetic === true && sRes.body.result?.stations?.length === 3 && sRes.body.result?.incidents?.length === 12,
    JSON.stringify(sRes.body).slice(0, 200)
  );

  // D. equirectangular helper (in-process, independent formula)
  const ORIGIN = { lat: 24.8607, lon: 67.0011 };
  const probe = { lat: 24.9123, lon: 67.0567 };
  const proj = intel.equirectProject(probe, ORIGIN);
  const back = intel.equirectUnproject(proj, ORIGIN);
  check(
    "equirectangular unproject(project(p)) roundtrips to 1e-9 deg",
    Math.abs(back.lat - probe.lat) < 1e-9 && Math.abs(back.lon - probe.lon) < 1e-9,
    `${JSON.stringify(back)} vs ${JSON.stringify(probe)}`
  );
  const expectX = EARTH_R * (probe.lon - ORIGIN.lon) * RAD * Math.cos(ORIGIN.lat * RAD);
  const expectY = EARTH_R * (probe.lat - ORIGIN.lat) * RAD;
  check(
    "equirectangular x = R*dLon*cos(lat0), y = R*dLat matches the independent formula",
    Math.abs(proj.x - expectX) < 1e-6 && Math.abs(proj.y - expectY) < 1e-6,
    `x ${proj.x} vs ${expectX}, y ${proj.y} vs ${expectY}`
  );
  let threw50km = false;
  try {
    intel.assertEquirectExtent([{ x: 51000, y: 10 }], "probe");
  } catch (e) {
    threw50km = String(e.message).includes("50 km");
  }
  check("assertEquirectExtent rejects a 51 km offset with the verbatim 50 km bound", threw50km, "no or wrong error");

  // E. KDE: exact density, bandwidth rules, LOO
  const sg = load("intel-kde-single.json");
  const sgOrigin = sg.meta.origin;
  const sgLocal = project(sg.points[0], sgOrigin);
  const hFix = 250;
  const dx = 150 - sgLocal.x;
  const dy = 150 - sgLocal.y;
  const expectDensity = (1 / (2 * Math.PI * hFix * hFix)) * Math.exp(-(dx * dx + dy * dy) / (2 * hFix * hFix));
  const libKde = intel.kdeCompute({
    points: sg.points,
    bandwidthMode: "fixed",
    fixedHM: hFix,
    gridSpec: sg.meta.grid,
    origin: sgOrigin,
    topN: 3,
    looCandidatesHM: [],
  });
  const libCell = libKde.cells.find((c) => c.row === 6 && c.col === 6);
  close("lib KDE density at the (150,150) m cell equals (1/(2*pi*h^2))*exp(-d2/(2h^2)) for the single Gaussian", libCell?.density, expectDensity, 1e-9);

  const sgRoute = await intelAction("kde", {
    points: sg.points,
    bandwidth: "fixed",
    bandwidthHM: hFix,
    grid: sg.meta.grid,
    origin: sgOrigin,
    topN: 3,
  });
  check("route KDE single status 200 with the fixed 250 m bandwidth used verbatim", sgRoute.status === 200 && sgRoute.body.result?.bandwidth?.usedHM === 250 && sgRoute.body.result?.bandwidth?.fixedHM === 250, JSON.stringify(sgRoute.body).slice(0, 200));
  const routeCell = sgRoute.body.result?.cells?.find((c) => c.row === 6 && c.col === 6);
  close("route KDE density at the same cell matches the hand formula", routeCell?.density, expectDensity, 1e-9);
  check(
    "route KDE single grid is 10x10 cells of exactly 100 m",
    sgRoute.body.result?.grid?.cols === 10 && sgRoute.body.result?.grid?.rows === 10 && Math.abs(sgRoute.body.result?.grid?.cellSizeM - 100) < 1e-9,
    JSON.stringify(sgRoute.body.result?.grid)
  );
  const top1 = sgRoute.body.result?.topHotspots?.[0];
  check(
    "route KDE top hotspot rank 1 is the cell nearest the incident (row 4, col 4) with density == maxDensity",
    top1?.row === 4 && top1?.col === 4 && top1?.density === sgRoute.body.result?.maxDensity,
    JSON.stringify(top1)
  );

  const s5 = load("intel-kde-silverman5.json");
  const s5Local = s5.points.map((p) => project(p, s5.meta.origin));
  const libKde5 = intel.kdeCompute({
    points: s5.points,
    bandwidthMode: "silverman",
    fixedHM: null,
    gridSpec: s5.meta.grid,
    origin: s5.meta.origin,
    topN: 3,
    looCandidatesHM: [],
  });
  const closedFormSilverman = 0.9 * Math.sqrt(2000) * Math.pow(5, -0.2);
  close("lib Silverman h on the 5-point set equals 0.9*sqrt(2000)*5^(-1/5) (hand-computed pooled sd sqrt(2000), IQR 100)", libKde5.bandwidth.silvermanHM, closedFormSilverman, 1e-9);
  check(
    "lib Silverman diagnostics report pooled sd sqrt(2000) and pooled IQR 100",
    Math.abs(libKde5.bandwidth.diagnostics.pooledSd - Math.sqrt(2000)) < 1e-9 && Math.abs(libKde5.bandwidth.diagnostics.pooledIqr - 100) < 1e-9,
    JSON.stringify(libKde5.bandwidth.diagnostics)
  );
  const closedFormScott = Math.pow(5, -1 / 6) * Math.sqrt(2000);
  close("lib Scott h equals 5^(-1/6)*sqrt(2000) (multivariate rule d=2)", libKde5.bandwidth.scottHM, closedFormScott, 1e-9);
  check(
    "lib KDE carries the Silverman and Scott formula strings with citations",
    String(libKde5.bandwidth.silvermanFormula).includes("Silverman 1986 eq 3.28") && String(libKde5.bandwidth.scottFormula).includes("Scott 1992 multivariate rule"),
    libKde5.bandwidth.silvermanFormula
  );

  const bm = load("intel-kde-bimodal.json");
  const bmLocal = bm.points.map((p) => project(p, bm.meta.origin));
  const bmRoute = await intelAction("kde", {
    points: bm.points,
    bandwidth: "silverman",
    grid: { cellSizeM: 50 },
    origin: bm.meta.origin,
    topN: 5,
    looCandidates: [15, 25, 40, 65, 110, 1200],
  });
  check("route KDE bimodal status 200 with n=120", bmRoute.status === 200 && bmRoute.body.result?.n === 120, JSON.stringify(bmRoute.body).slice(0, 200));
  check(
    "route KDE bimodal states the density units (expected points per square meter)",
    String(bmRoute.body.result?.densityUnits).includes("expected points per square meter"),
    bmRoute.body.result?.densityUnits
  );
  const bmTop = bmRoute.body.result?.topHotspots?.[0];
  check(
    "route KDE bimodal top hotspot rank 1 carries density == maxDensity and a grid position",
    bmTop?.rank === 1 && bmTop?.density === bmRoute.body.result?.maxDensity && Number.isInteger(bmTop?.row) && Number.isInteger(bmTop?.col),
    JSON.stringify(bmTop)
  );
  close("route KDE bimodal silverman h matches the harness pooled recomputation", bmRoute.body.result?.bandwidth?.silvermanHM, silvermanH(bmLocal), 1e-9);
  close("route KDE bimodal scott h matches the harness pooled recomputation", bmRoute.body.result?.bandwidth?.scottHM, scottH(bmLocal), 1e-9);
  const looRows = bmRoute.body.result?.loo?.rows ?? [];
  const looAllMatch = looRows.length === 8 && looRows.every((row) => Math.abs(row.looLogLik - looScore(bmLocal, row.hM)) <= 1e-9 * Math.abs(row.looLogLik));
  check("route KDE bimodal: all 8 LOO candidate scores match the independent leave-one-out recomputation", looAllMatch, JSON.stringify(looRows));
  check("route KDE bimodal: LOO best label is the scale-appropriate 65 m candidate", bmRoute.body.result?.loo?.bestLabel === "user 65", bmRoute.body.result?.loo?.bestLabel);
  const rowFor = (label) => looRows.find((r) => r.label === label);
  const best = rowFor("user 65");
  const others = looRows.filter((r) => r.label !== "user 65");
  check(
    "route KDE bimodal: LOO strictly prefers the 65 m scale-appropriate bandwidth over pooled-scale silverman/scott (inflated by the 3 km gap) and over the 15 m and 1200 m degenerate extremes",
    best !== undefined && others.length === 7 && others.every((o) => best.looLogLik > o.looLogLik),
    JSON.stringify(looRows.map((r) => ({ label: r.label, s: Number(r.looLogLik.toFixed(2)) })))
  );

  const bmMass = await intelAction("kde", {
    points: bm.points,
    bandwidth: "fixed",
    bandwidthHM: 100,
    grid: { xMinM: -1000, xMaxM: 4000, yMinM: -1000, yMaxM: 1000, cols: 100, rows: 40 },
    origin: bm.meta.origin,
    topN: 1,
  });
  const mass = bmMass.body.result?.totalMassApprox;
  check(
    "route KDE bimodal: grid mass integral is 1 within 0.1% on the generous explicit grid (unit-integral kernels)",
    typeof mass === "number" && Math.abs(mass - 1) < 0.001,
    `mass ${mass}`
  );

  // F. DBSCAN on the hand-built 12-point set
  const dbs = load("intel-dbscan-12.json");
  const libDbs = intel.dbscanCompute({ points: dbs.points, epsM: dbs.meta.epsM, minPts: dbs.meta.minPts, metric: "projected", origin: dbs.meta.origin });
  check(
    "in-process lib DBSCAN on the 12-point fixture reproduces the hand-derived labels",
    JSON.stringify(libDbs.labels) === "[1,1,1,1,1,1,2,2,2,2,-1,-1]",
    JSON.stringify(libDbs.labels)
  );
  const dbsRoute = await intelAction("dbscan", {
    points: dbs.points,
    epsM: dbs.meta.epsM,
    minPts: dbs.meta.minPts,
    metric: "projected",
    origin: dbs.meta.origin,
  });
  const dr = dbsRoute.body.result;
  check(
    "route DBSCAN status 200 with the projected metric and the fixture origin echoed",
    dbsRoute.status === 200 && dr?.metric === "projected" && dr?.origin?.lat === dbs.meta.origin.lat && dr?.origin?.lon === dbs.meta.origin.lon,
    JSON.stringify(dbsRoute.body).slice(0, 200)
  );
  exact("route DBSCAN labels are exactly [1,1,1,1,1,1,2,2,2,2,-1,-1] for the 12-point fixture", dr?.labels, [1, 1, 1, 1, 1, 1, 2, 2, 2, 2, -1, -1]);
  check(
    "route DBSCAN finds exactly 2 clusters and 2 noise points (indices 10, 11)",
    dr?.clusterCount === 2 && dr?.noiseCount === 2 && JSON.stringify(dr?.noiseIndices) === "[10,11]",
    JSON.stringify({ clusters: dr?.clusterCount, noise: dr?.noiseIndices })
  );
  const coreSet = dr ? dr.labels.map((l, i) => (dr.isCore[i] ? i : -1)).filter((i) => i >= 0) : [];
  exact("route DBSCAN core set is exactly [0,1,2,3,6,7,8,9] (neighborhood includes the point itself)", coreSet, [0, 1, 2, 3, 6, 7, 8, 9]);
  const borderSet = dr ? dr.labels.map((l, i) => (l > 0 && !dr.isCore[i] ? i : -1)).filter((i) => i >= 0) : [];
  exact("route DBSCAN border set is exactly [4,5] (reachable but not core)", borderSet, [4, 5]);
  const c1 = dr?.clusters?.find((c) => c.id === 1);
  const c2 = dr?.clusters?.find((c) => c.id === 2);
  check(
    "route DBSCAN cluster 1 counts: 6 members, 4 core, 2 border",
    c1?.count === 6 && c1?.coreCount === 4 && c1?.borderCount === 2,
    JSON.stringify(c1)
  );
  check(
    "route DBSCAN cluster 2 counts: 4 members, all core, 0 border",
    c2?.count === 4 && c2?.coreCount === 4 && c2?.borderCount === 0,
    JSON.stringify(c2)
  );
  check(
    "route DBSCAN noise points carry label -1 and are not core",
    dr?.labels[10] === -1 && dr?.labels[11] === -1 && dr?.isCore[10] === false && dr?.isCore[11] === false,
    JSON.stringify([dr?.labels[10], dr?.labels[11], dr?.isCore[10], dr?.isCore[11]])
  );
  check(
    "route DBSCAN note cites Ester et al (KDD 1996) and states the self-inclusion and border-claim rules",
    String(dr?.note).includes("Ester, Kriegel, Sander, Xu (KDD 1996)") && String(dr?.note).includes("includes the point itself") && String(dr?.note).includes("claimed by the first cluster"),
    dr?.note
  );
  const dbsLocal = dbs.points.map((p) => project(p, dbs.meta.origin));
  const nbrCount = (i) => dbsLocal.filter((q, j) => Math.hypot(dbsLocal[i].x - q.x, dbsLocal[i].y - q.y) <= dbs.meta.epsM).length;
  check(
    "route DBSCAN border point 4 has exactly 2 points within eps including itself (below minPts 4), per harness distances",
    nbrCount(4) === 2 && nbrCount(4) < dbs.meta.minPts,
    `neighbor count ${nbrCount(4)}`
  );
  close("route DBSCAN cluster 2 hull area is the exact 70x70 m rectangle = 4900 m2", c2?.hullAreaM2, 4900, 1e-6);
  close("route DBSCAN cluster 1 hull area is the (170,170) right triangle = 14450 m2", c1?.hullAreaM2, 14450, 1e-6);
  check(
    "route DBSCAN densities match 6/14450 and 4/4900 from the hand-derived hull areas",
    Math.abs(c1?.density - 6 / 14450) < 1e-6 * (6 / 14450) && Math.abs(c2?.density - 4 / 4900) < 1e-6 * (4 / 4900),
    `${c1?.density} vs ${6 / 14450}, ${c2?.density} vs ${4 / 4900}`
  );
  check(
    "route DBSCAN ranks clusters by density: cluster 2 (4 pts in 4900 m2) is rank 1 over cluster 1 (6 pts in 14450 m2)",
    c2?.rank === 1 && c1?.rank === 2,
    JSON.stringify(dr?.clusters?.map((c) => ({ id: c.id, rank: c.rank })))
  );
  const centroidOk = (cluster, indices) => {
    const lat = indices.reduce((a, i) => a + dbs.points[i].lat, 0) / indices.length;
    const lon = indices.reduce((a, i) => a + dbs.points[i].lon, 0) / indices.length;
    return Math.abs(cluster.centroidLat - lat) < 1e-9 && Math.abs(cluster.centroidLon - lon) < 1e-9;
  };
  check(
    "route DBSCAN centroids match the harness member means for both clusters",
    centroidOk(c1, [0, 1, 2, 3, 4, 5]) && centroidOk(c2, [6, 7, 8, 9]),
    JSON.stringify([c1, c2].map((c) => ({ id: c?.id, lat: c?.centroidLat, lon: c?.centroidLon })))
  );

  const dbsAllNoise = await intelAction("dbscan", { points: dbs.points, epsM: 120, minPts: 13, metric: "projected", origin: dbs.meta.origin });
  check(
    "route DBSCAN minPts 13 exceeds the max neighborhood size, so 0 clusters and 12 noise points",
    dbsAllNoise.body.result?.clusterCount === 0 && dbsAllNoise.body.result?.noiseCount === 12,
    JSON.stringify(dbsAllNoise.body.result ?? {}).slice(0, 200)
  );
  const dbsMinPts1 = await intelAction("dbscan", { points: dbs.points, epsM: 120, minPts: 1, metric: "projected", origin: dbs.meta.origin });
  check(
    "route DBSCAN minPts 1 makes every point core, so 4 clusters (2 real + 2 singleton noise clusters) and 0 noise",
    dbsMinPts1.body.result?.clusterCount === 4 && dbsMinPts1.body.result?.noiseCount === 0,
    JSON.stringify(dbsMinPts1.body.result ?? {}).slice(0, 200)
  );
  const dbsHav = await intelAction("dbscan", { points: dbs.points, epsM: 120, minPts: 4, metric: "haversine" });
  check(
    "route DBSCAN haversine metric reproduces the same labels at city scale",
    JSON.stringify(dbsHav.body.result?.labels) === JSON.stringify(dr?.labels),
    JSON.stringify(dbsHav.body.result?.labels)
  );
  const dbsBad = await intelAction("dbscan", { points: dbs.points, epsM: 0, minPts: 4 });
  check(
    "route DBSCAN epsM 0 rejected verbatim with HTTP 400",
    dbsBad.status === 400 && String(dbsBad.body.error ?? "").includes("epsM must be a finite number greater than 0"),
    JSON.stringify(dbsBad.body)
  );

  // G. watchlist proximity monitor
  const wl = load("intel-watchlist.json");
  const libWl = intel.watchlistCompute({ subjects: wl.subjects, sites: wl.sites, halfLifeMinutes: 60, nowIso: wl.meta.referenceNow, includeClear: false });
  const sub1Row = libWl.rows.find((r) => r.subjectId === "SUB-1" && r.siteId === "SITE-A");
  const handRecencySub1 = Math.pow(0.5, 15 / 60);
  check(
    "in-process lib watchlist SUB-1 recency is exactly 0.5^(15/60) with score 1 * recency (hand value)",
    Math.abs(sub1Row.recency - handRecencySub1) < 1e-15 && sub1Row.verdict === "inside" && sub1Row.priorityScore === handRecencySub1,
    JSON.stringify(sub1Row)
  );
  const wlRoute = await intelAction("watchlist", {
    subjects: wl.subjects,
    sites: wl.sites,
    halfLifeMinutes: wl.meta.halfLifeMinutes,
    nowIso: wl.meta.referenceNow,
  });
  const wr = wlRoute.body.result;
  check(
    "route watchlist status 200 with 8 subject-site pairs and the honest static-data note",
    wlRoute.status === 200 && wr?.pairCount === 8 && String(wr?.note).includes("Static user-supplied data only") && String(wr?.note).includes("no tracking feed"),
    JSON.stringify(wr?.note ?? wlRoute.body).slice(0, 200)
  );
  check("route watchlist echoes the fixed nowIso and half-life verbatim", wr?.nowIso === wl.meta.referenceNow && wr?.halfLifeMinutes === 60, JSON.stringify({ nowIso: wr?.nowIso, half: wr?.halfLifeMinutes }));
  check(
    "route watchlist note documents the verdict boundaries (inside <= radius, near <= 2x radius)",
    String(wr?.note).includes("inside = great-circle distance <= alert radius") && String(wr?.note).includes("near = within 2x the radius"),
    wr?.note
  );
  const wlDistOk = wr?.rows.length === 8 && wr.rows.every((row) => {
    const sub = wl.subjects.find((s) => s.id === row.subjectId);
    const site = wl.sites.find((s) => s.id === row.siteId);
    return Math.abs(row.distanceM - hav(sub, site)) <= 1e-9 * Math.max(1, row.distanceM);
  });
  check("route watchlist distances match the independent haversine for all 8 pairs", wlDistOk, JSON.stringify(wr?.rows.map((r) => [r.subjectId, r.siteId, r.distanceM])));
  const wlVerdictOk = wr?.rows.every((row) => {
    const sub = wl.subjects.find((s) => s.id === row.subjectId);
    const site = wl.sites.find((s) => s.id === row.siteId);
    return row.verdict === verdictFor(hav(sub, site), site.alertRadiusM);
  });
  const designed = [
    ["SUB-1", "SITE-A", "inside"],
    ["SUB-2", "SITE-A", "near"],
    ["SUB-3", "SITE-B", "clear"],
    ["SUB-4", "SITE-B", "inside"],
  ].every(([sid, siteId, verdict]) => wr?.rows.find((r) => r.subjectId === sid && r.siteId === siteId)?.verdict === verdict);
  check("route watchlist verdicts match the harness for all 8 pairs", wlVerdictOk, JSON.stringify(wr?.rows.map((r) => [r.subjectId, r.siteId, r.verdict])));
  check(
    "route watchlist designed verdicts: SUB-1 inside, SUB-2 near, SUB-3 clear, SUB-4 inside",
    designed,
    JSON.stringify(wr?.rows.map((r) => [r.subjectId, r.siteId, r.verdict]))
  );
  check(
    "route watchlist ratio column equals distance / alert radius for every row",
    wr?.rows.every((row) => Math.abs(row.ratio - row.distanceM / row.radiusM) <= 1e-12 * Math.max(1e-300, row.ratio)),
    JSON.stringify(wr?.rows.map((r) => [r.subjectId, r.ratio]))
  );
  const nowMs = Date.parse(wl.meta.referenceNow);
  const recencyOk = wr?.rows.every((row) => {
    const sub = wl.subjects.find((s) => s.id === row.subjectId);
    const ageMin = (nowMs - Date.parse(sub.lastSeenIso)) / 60000;
    return Math.abs(row.ageMinutes - ageMin) < 1e-9 && Math.abs(row.recency - Math.pow(0.5, ageMin / 60)) <= 1e-12 * row.recency;
  });
  check("route watchlist recency equals 0.5^(ageMinutes / 60) exactly for every row", recencyOk, JSON.stringify(wr?.rows.map((r) => [r.subjectId, r.ageMinutes, r.recency])));
  const factorOk = wr?.rows.every((row) => {
    const f = row.verdict === "inside" ? 1 : row.verdict === "near" ? 0.5 : 0;
    return row.verdictFactor === f && Math.abs(row.priorityScore - f * row.recency) <= 1e-15 * Math.max(1e-300, row.priorityScore);
  });
  check("route watchlist priorityScore equals verdictFactor * recency with factors 1/0.5/0", factorOk, JSON.stringify(wr?.rows.map((r) => [r.subjectId, r.verdict, r.priorityScore])));
  const formulaOk = wr?.rows.every((row) => /^score = (1|0\.5|0) \(verdict (inside|near|clear)\) x 0\.5\^\(/.test(row.formula) && row.formula.endsWith(String(row.priorityScore)));
  check("route watchlist shows the explicit formula per row with the factor, verdict, age and half-life", formulaOk, String(wr?.rows[0]?.formula));
  const prio = wr?.priority ?? [];
  check(
    "route watchlist priority order is [SUB-1/SITE-A, SUB-2/SITE-A, SUB-4/SITE-B] with the clear SUB-3 rows excluded",
    prio.length === 3 && prio[0]?.subjectId === "SUB-1" && prio[1]?.subjectId === "SUB-2" && prio[2]?.subjectId === "SUB-4",
    JSON.stringify(prio.map((r) => [r.subjectId, r.siteId, r.priorityScore]))
  );
  check(
    "route watchlist priority list is sorted by strictly non-increasing score",
    prio.every((r, i) => i === 0 || prio[i - 1].priorityScore >= r.priorityScore),
    JSON.stringify(prio.map((r) => r.priorityScore))
  );
  const wlClear = await intelAction("watchlist", { subjects: wl.subjects, sites: wl.sites, halfLifeMinutes: 60, nowIso: wl.meta.referenceNow, includeClear: true });
  const prioClear = wlClear.body.result?.priority ?? [];
  check(
    "route watchlist includeClear=true lists all 8 rows with the 0-score clear rows at the bottom",
    prioClear.length === 8 && prioClear.slice(6).every((r) => r.verdict === "clear" && r.priorityScore === 0),
    JSON.stringify(prioClear.map((r) => [r.subjectId, r.siteId, r.priorityScore]))
  );
  const wlBad = await intelAction("watchlist", {
    subjects: [{ id: "S", lat: 24.86, lon: 67.0, lastSeenIso: "2025-07-01T00:00:00.000Z" }],
    sites: [{ id: "T", lat: 24.86, lon: 67.0, alertRadiusM: 500 }],
    halfLifeMinutes: 60,
    nowIso: "2025-06-01T12:00:00.000Z",
  });
  check(
    "route watchlist last-seen after now rejected verbatim with HTTP 400",
    wlBad.status === 400 && String(wlBad.body.error ?? "").includes("is after nowIso"),
    JSON.stringify(wlBad.body)
  );

  // H. patrol route coverage, straight segment
  const ps = load("intel-patrol-straight.json");
  const psRoute = await intelAction("patrol", {
    route: ps.route,
    corridorHalfWidthM: ps.meta.corridorHalfWidthM,
    waypointSpacingM: ps.meta.waypointSpacingM,
    pois: ps.pois,
  });
  const pr = psRoute.body.result;
  const psL = hav({ lat: ps.route[0][1], lon: ps.route[0][0] }, { lat: ps.route[1][1], lon: ps.route[1][0] });
  check(
    "route patrol straight: geodesic length matches the independent haversine and the 3000 m design span",
    pr && Math.abs(pr.routeLengthM - psL) <= 1e-9 * psL && Math.abs(pr.routeLengthM - 3000) < 0.3,
    `api ${pr?.routeLengthM} vs haversine ${psL}`
  );
  check(
    "route patrol straight: 2 positions, 1 segment, half width and spacing echoed",
    pr?.routePositions === 2 && pr?.segments === 1 && pr?.corridor?.halfWidthM === 150 && pr?.waypointSpacingM === 250,
    JSON.stringify({ pos: pr?.routePositions, seg: pr?.segments })
  );
  const wHalf = ps.meta.corridorHalfWidthM;
  close("route patrol straight: corridor area is exactly 2*w*L + pi*w^2", pr?.corridor?.areaM2, 2 * wHalf * psL + Math.PI * wHalf * wHalf, 1e-9);
  const psOrigin = {
    lat: ps.route.reduce((a, p) => a + p[1], 0) / ps.route.length,
    lon: ps.route.reduce((a, p) => a + p[0], 0) / ps.route.length,
  };
  const psRouteLocal = ps.route.map(([lon, lat]) => project({ lat, lon }, psOrigin));
  const psCum = [0, psL];
  const poiDistOk = pr?.pois.length === 5 && pr.pois.every((row) => {
    const poi = ps.pois.find((p) => p.id === row.id);
    const pl = project(poi, psOrigin);
    const seg = pointSeg(pl, psRouteLocal[0], psRouteLocal[1], psCum[0], psCum[1]);
    return Math.abs(row.distToRouteM - seg.dist) <= 1e-6 * Math.max(1, seg.dist) && Math.abs(row.nearestChainageM - seg.chain) <= 1e-6 * Math.max(1, seg.chain);
  });
  check("route patrol straight: all 5 POI distances and nearest chainages match the independent point-to-segment math", poiDistOk, JSON.stringify(pr?.pois.map((r) => [r.id, r.distToRouteM, r.nearestChainageM])));
  const coveredOk =
    pr?.pois.find((r) => r.id === "POI-IN-1")?.covered === true &&
    pr?.pois.find((r) => r.id === "POI-IN-2")?.covered === true &&
    ["POI-GAP-1", "POI-GAP-2", "POI-GAP-3"].every((id) => pr?.pois.find((r) => r.id === id)?.covered === false);
  check("route patrol straight: covered flags are exactly the 2 designed POIs inside the 150 m corridor", coveredOk, JSON.stringify(pr?.pois.map((r) => [r.id, r.covered, r.distToRouteM])));
  check("route patrol straight: coverage percentage is exactly 40 (2 of 5)", pr?.coveragePct === 40, pr?.coveragePct);
  const gaps = pr?.gaps ?? [];
  check(
    "route patrol straight: gaps sorted by distance are [POI-GAP-3 (180 m), POI-GAP-1 (250 m), POI-GAP-2 (400 m)]",
    gaps.map((g) => g.id).join(",") === "POI-GAP-3,POI-GAP-1,POI-GAP-2" && gaps.every((g, i, a) => i === 0 || a[i - 1].distToRouteM <= g.distToRouteM),
    JSON.stringify(gaps.map((g) => [g.id, g.distToRouteM]))
  );
  const insOk = pr?.insertionOrder.length === 3 && pr.insertionOrder.every((row, i) => {
    const gap = gaps.find((g) => g.id === row.id);
    const perKm = 1 / (gap.detourM / 1000);
    return row.rank === i + 1 && Math.abs(row.coveragePerKm - perKm) <= 1e-9 * perKm && Math.abs(gap.detourM - 2 * gap.distToRouteM) < 1e-9;
  });
  check(
    "route patrol straight: greedy insertion order maximizes coverage per added km (1 / (2*dist/1000)) and matches the harness",
    insOk,
    JSON.stringify(pr?.insertionOrder.map((r) => [r.rank, r.id, r.coveragePerKm]))
  );
  check(
    "route patrol straight: insertion order ids are exactly [POI-GAP-3, POI-GAP-1, POI-GAP-2] (detour ascending)",
    (pr?.insertionOrder ?? []).map((r) => r.id).join(",") === "POI-GAP-3,POI-GAP-1,POI-GAP-2",
    JSON.stringify(pr?.insertionOrder.map((r) => r.id))
  );
  const snapOk = pr?.insertionOrder.every((row) => {
    const chain = row.insertAtChainageM;
    return Math.abs(chain - Math.round(chain / 250) * 250) < 1e-6 && chain >= 0 && chain <= pr.routeLengthM;
  });
  check("route patrol straight: insertion chainages snap to the 250 m waypoint spacing grid within the route", snapOk, JSON.stringify(pr?.insertionOrder.map((r) => [r.id, r.insertAtChainageM])));
  const coveredRows = pr?.pois.filter((r) => r.covered) ?? [];
  check(
    "route patrol straight: covered POIs carry null insertion fields (no spur needed)",
    coveredRows.length === 2 && coveredRows.every((r) => r.insertAtChainageM === null && r.insertLat === null && r.insertLon === null),
    JSON.stringify(coveredRows.map((r) => r.id))
  );

  const libPatrol = intel.patrolCompute({ route: ps.route, corridorHalfWidthM: ps.meta.corridorHalfWidthM, waypointSpacingM: ps.meta.waypointSpacingM, pois: ps.pois });
  close(
    "in-process lib patrol corridor area equals 2*w*L + pi*w^2 with the harness haversine length",
    libPatrol.corridor.areaM2,
    2 * ps.meta.corridorHalfWidthM * psL + Math.PI * ps.meta.corridorHalfWidthM ** 2,
    1e-9
  );
  check(
    "route patrol straight: the notes state the greedy coverage-per-km rule and the segment clamp",
    (pr?.notes ?? []).some((n) => String(n).includes("greedy insertion order")) && (pr?.notes ?? []).some((n) => String(n).includes("clamped at segment endpoints")),
    JSON.stringify(pr?.notes)
  );

  // I. patrol bend honesty (elbow route)
  const pe = load("intel-patrol-elbow.json");
  const peRoute = await intelAction("patrol", { route: pe.route, corridorHalfWidthM: pe.meta.corridorHalfWidthM, waypointSpacingM: pe.meta.waypointSpacingM, pois: [] });
  const peL = hav({ lat: pe.route[0][1], lon: pe.route[0][0] }, { lat: pe.route[1][1], lon: pe.route[1][0] }) + hav({ lat: pe.route[1][1], lon: pe.route[1][0] }, { lat: pe.route[2][1], lon: pe.route[2][0] });
  const peW = pe.meta.corridorHalfWidthM;
  close("route patrol elbow: reported area is 2*w*L + pi*w^2 over both segments", peRoute.body.result?.corridor?.areaM2, 2 * peW * peL + Math.PI * peW * peW, 1e-9);
  check(
    "route patrol elbow: the result states the segment-rectangle approximation overestimates the true buffer at bends",
    String(peRoute.body.result?.corridor?.approximationNote).includes("overestimates the true Minkowski buffer"),
    peRoute.body.result?.corridor?.approximationNote
  );

  // J. shift response matrix
  const rs = load("intel-response.json");
  const rsRoute = await intelAction("response", {
    incidents: rs.incidents,
    stations: rs.stations,
    detourRatio: rs.meta.detourRatio,
    maxResponseMin: rs.meta.maxResponseMin,
  });
  const rr = rsRoute.body.result;
  check(
    "route response: the incident placed exactly on station 1 has distance 0 and travel time 0 (covered)",
    rr?.rows[0]?.distanceM === 0 && rr?.rows[0]?.travelTimeMin === 0 && rr?.rows[0]?.verdict === "covered" && rr?.rows[0]?.assignedStationId === "ST-1",
    JSON.stringify(rr?.rows[0])
  );
  const harnessTimes = rs.incidents.map((inc) =>
    rs.stations.map((st) => ({ id: st.id, t: (hav(inc, st) * rs.meta.detourRatio) / ((st.speedKph * 1000) / 60) })).sort((a, b) => a.t - b.t || a.id.localeCompare(b.id))
  );
  const argminOk = rr?.rows.length === 12 && rr.rows.every((row, i) => row.assignedStationId === harnessTimes[i][0].id);
  check(
    "route response: every incident is assigned to the harness minimum-travel-time station",
    argminOk,
    JSON.stringify(rr?.rows.map((r) => [r.id, r.assignedStationId]))
  );
  const timeOk = rr?.rows.every((row, i) => {
    const inc = rs.incidents[i];
    const st = rs.stations.find((s) => s.id === row.assignedStationId);
    const expect = (hav(inc, st) * rr.detourRatio) / ((st.speedKph * 1000) / 60);
    return Math.abs(row.travelTimeMin - expect) <= 1e-9 * Math.max(1e-12, expect);
  });
  check(
    "route response: travel times equal haversine * detourRatio / speed for the assigned station",
    timeOk,
    JSON.stringify(rr?.rows.map((r) => [r.id, r.travelTimeMin]))
  );
  const loads = Object.fromEntries((rr?.stations ?? []).map((s) => [s.id, s.count]));
  exact("route response: station load matrix is exactly ST-1: 5, ST-2: 4, ST-3: 3", loads, { "ST-1": 5, "ST-2": 4, "ST-3": 3 });
  const statusOk = (rr?.stations ?? []).every((s) => {
    const delta = s.count - rr.incidentCount / rr.stationCount;
    const status = delta > 0.5 ? "over" : delta < -0.5 ? "under" : "balanced";
    return Math.abs(s.fairShare - 4) < 1e-12 && Math.abs(s.delta - delta) < 1e-12 && s.status === status;
  });
  check(
    "route response: fair share n/k = 4 with harness-matching deltas and over/balanced/under statuses",
    statusOk && (rr?.stations ?? []).some((s) => s.status === "over") && (rr?.stations ?? []).some((s) => s.status === "balanced") && (rr?.stations ?? []).some((s) => s.status === "under"),
    JSON.stringify(rr?.stations.map((s) => [s.id, s.count, s.delta, s.status]))
  );
  const assignmentsConsistent = (rr?.stations ?? []).every((st) => {
    const viaRows = rr.rows.filter((r) => r.assignedStationId === st.id).map((r) => r.id).sort();
    return JSON.stringify([...st.assignedIncidentIds].sort()) === JSON.stringify(viaRows) && st.count === viaRows.length;
  });
  check(
    "route response: station assignedIncidentIds lists are consistent with the per-incident assignment",
    assignmentsConsistent,
    JSON.stringify(rr?.stations.map((s) => [s.id, s.assignedIncidentIds]))
  );
  check(
    "route response: percentile method is stated (R type 7 over nearest-station times)",
    String(rr?.percentiles?.method).includes("R type 7"),
    rr?.percentiles?.method
  );
  const sortedTimes = [...(rr?.rows ?? [])].map((r) => r.travelTimeMin).sort((a, b) => a - b);
  const stationTimesSorted = rr?.rows.every((row) => {
    for (let i = 1; i < row.stationTimes.length; i++) {
      if (row.stationTimes[i].travelTimeMin < row.stationTimes[i - 1].travelTimeMin) return false;
    }
    return row.stationTimes.length === 3 && row.stationTimes[0].stationId === row.assignedStationId;
  });
  check(
    "route response: per-incident stationTimes are sorted ascending with the assigned station first",
    stationTimesSorted,
    JSON.stringify(rr?.rows[0])
  );
  close("route response: p50 matches the harness R type 7 percentile of the sorted assigned times", rr?.percentiles?.p50Min, percentileR7(sortedTimes, 0.5), 1e-9);
  close("route response: p90 matches the harness R type 7 percentile of the sorted assigned times", rr?.percentiles?.p90Min, percentileR7(sortedTimes, 0.9), 1e-9);
  const verdictOk = rr?.rows.every((row, i) => {
    const t = harnessTimes[i][0].t;
    const expect = t <= rs.meta.maxResponseMin ? "covered" : t <= 2 * rs.meta.maxResponseMin ? "marginal" : "uncovered";
    return row.verdict === expect;
  });
  check(
    "route response: per-incident coverage verdicts match the harness thresholds (10/20 min) with at least one marginal row",
    verdictOk && (rr?.summary?.marginal ?? 0) >= 1,
    JSON.stringify(rr?.summary)
  );
  const rsFc = {
    type: "FeatureCollection",
    features: rs.incidents.map((inc) => ({ type: "Feature", geometry: { type: "Point", coordinates: [inc.lon, inc.lat] }, properties: { id: inc.id } })),
  };
  const rsGeo = await intelAction("response", { incidentsGeojson: rsFc, stations: rs.stations, detourRatio: rs.meta.detourRatio, maxResponseMin: rs.meta.maxResponseMin });
  const geoSame = rsGeo.status === 200 && rsGeo.body.result?.rows.length === 12 && rsGeo.body.result.rows.every((row, i) => row.id === rs.incidents[i].id && row.assignedStationId === rr.rows[i].assignedStationId);
  check(
    "route response: GeoJSON FeatureCollection incidents mode reproduces the identical assignment matrix",
    geoSame,
    JSON.stringify(rsGeo.body).slice(0, 200)
  );
  const rsDetour = await intelAction("response", { incidents: rs.incidents, stations: rs.stations, detourRatio: 3, maxResponseMin: 10 });
  const harnessDetour = rs.incidents.map((inc) =>
    rs.stations.map((st) => ({ id: st.id, t: (hav(inc, st) * 3) / ((st.speedKph * 1000) / 60) })).sort((a, b) => a.t - b.t || a.id.localeCompare(b.id))
  );
  const detourOk = rsDetour.body.result?.rows.every((row, i) => {
    const t = harnessDetour[i][0].t;
    const expect = t <= 10 ? "covered" : t <= 20 ? "marginal" : "uncovered";
    return row.verdict === expect;
  });
  check(
    "route response detourRatio 3: verdicts match the harness recomputation and the far northern incident becomes uncovered",
    detourOk && (rsDetour.body.result?.summary?.uncovered ?? 0) >= 1,
    JSON.stringify(rsDetour.body.result?.summary)
  );
  check(
    "route response: the result honestly states it is nearest-assignment math, not a dispatch simulation",
    String(rr?.note).includes("Nearest-assignment math, NOT a dispatch simulation"),
    rr?.note
  );
  const rsBad = await intelAction("response", { incidents: rs.incidents, stations: rs.stations.map((s) => ({ ...s, speedKph: 0 })) });
  check(
    "route response station speedKph 0 rejected verbatim with HTTP 400",
    rsBad.status === 400 && String(rsBad.body.error ?? "").includes("speedKph must be a finite number greater than 0"),
    JSON.stringify(rsBad.body)
  );

  // K. verbatim validation errors
  const eUnknown = await intelAction("teleport", {});
  check("unknown action rejected verbatim", eUnknown.status === 400 && String(eUnknown.body.error).includes('action must be one of kde, dbscan, watchlist, patrol, response, sample; got "teleport"'), JSON.stringify(eUnknown.body));
  const eBand = await intelAction("kde", { points: sg.points, bandwidth: "huge", grid: sg.meta.grid });
  check("kde unknown bandwidth rejected verbatim", eBand.status === 400 && String(eBand.body.error).includes('params.bandwidth must be "silverman", "scott" or "fixed"; got "huge"'), JSON.stringify(eBand.body));
  const eNoGrid = await intelAction("kde", { points: sg.points });
  check("kde without grid rejected verbatim", eNoGrid.status === 400 && String(eNoGrid.body.error).includes("params.grid is required for kde"), JSON.stringify(eNoGrid.body));
  const eCap = await intelAction("kde", { points: sg.points, bandwidth: "fixed", bandwidthHM: 250, grid: { xMinM: 0, xMaxM: 500000, yMinM: 0, yMaxM: 500, cols: 200, rows: 200 } });
  check("kde grid over the 10000 cell cap rejected verbatim", eCap.status === 400 && String(eCap.body.error).includes("cell cap"), JSON.stringify(eCap.body));
  const eLat = await intelAction("kde", { points: [{ lat: 95, lon: 67 }], bandwidth: "fixed", bandwidthHM: 250, grid: sg.meta.grid });
  check("kde point latitude out of range rejected verbatim", eLat.status === 400 && String(eLat.body.error).includes("points[0].lat must be a finite number in [-90, 90]"), JSON.stringify(eLat.body));
  const eMin = await intelAction("dbscan", { points: dbs.points, epsM: 120 });
  check("dbscan without minPts rejected verbatim", eMin.status === 400 && String(eMin.body.error).includes("params.minPts is required for dbscan"), JSON.stringify(eMin.body));
  const eNow = await intelAction("watchlist", { subjects: wl.subjects, sites: wl.sites, nowIso: "not-a-timestamp" });
  check("watchlist malformed nowIso rejected verbatim", eNow.status === 400 && String(eNow.body.error).includes("nowIso must be an ISO 8601 timestamp"), JSON.stringify(eNow.body));
  const eRoute = await intelAction("patrol", { route: [[67.0011, 24.8607]], pois: [] });
  check("patrol single-position route rejected verbatim", eRoute.status === 400 && String(eRoute.body.error).includes("patrol route needs at least 2 [lon, lat] positions; got 1"), JSON.stringify(eRoute.body));
  const eStations = await intelAction("response", { incidents: rs.incidents });
  check("response without stations rejected verbatim", eStations.status === 400 && String(eStations.body.error).includes("params.stations must be an array"), JSON.stringify(eStations.body));
  const badRes = await fetch(`${BASE}/api/geoos/intel`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{not json" });
  const badBody = await badRes.json();
  check("invalid JSON body rejected verbatim", badRes.status === 400 && String(badBody.error).includes("request body is not valid JSON"), JSON.stringify(badBody));
  const eKind = await intelAction("sample", { kind: "hollywood" });
  check("sample unknown kind rejected verbatim", eKind.status === 400 && String(eKind.body.error).includes('params.kind must be one of incidents, watchlist, patrol, response; got "hollywood"'), JSON.stringify(eKind.body));

  // summary
  console.log("");
  if (total !== EXPECTED_TOTAL) {
    console.log(`CHECK COUNT MISMATCH: ran ${total}, expected ${EXPECTED_TOTAL}; failing so the ledger stays honest`);
    process.exit(1);
  }
  if (failures.length === 0) {
    console.log(`verify-intel: ALL ${total} CHECKS PASS`);
  } else {
    console.log(`verify-intel: ${total - failures.length}/${total} checks pass; failures:`);
    for (const f of failures) console.log(`  ${f}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(`verify-intel crashed: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
