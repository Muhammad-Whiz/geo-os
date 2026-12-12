#!/usr/bin/env node
// GEO OS drone verification: department F. In-process lib checks against
// deterministic fixtures with independently recomputed expectations, route
// checks against the running dev server, and one live geometry round trip
// (there is no external drone API: the live check posts a real polygon
// through this very route and asserts the returned geometry).
// Nothing here trusts the implementation to check itself: the harness
// recomputes GSD, footprints, line spacing, photo counts, distances, times,
// battery slicing, ASPRS class values and the coverage gap integral with its
// own inline math.
// Node 24 strips TS types natively but cannot resolve drone.ts's
// extensionless import style, so the script respawns under bun (which runs
// TS and resolves it) when the direct import fails - same pattern as
// scripts/verify-energy.mjs.
// Run: node scripts/verify-drone.mjs   (BASE_URL env overrides the route host)
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const FIXTURES = join(ROOT, "tests", "fixtures", "drone");
const DRONE_LIB = join(ROOT, "src", "lib", "geoos", "drone.ts");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const NN = 71;

let idx = 0;
let failures = 0;
function check(label, cond, detail) {
  idx += 1;
  if (cond) console.log(`CHECK ${idx}/${NN}: ${label}: PASS`);
  else {
    failures++;
    console.log(`CHECK ${idx}/${NN}: ${label}: FAIL :: ${detail}`);
  }
}

function ensureFixtures() {
  const karachi = [[66.985, 24.838], [67.012, 24.83], [67.028, 24.849], [67.014, 24.844], [67.006, 24.86], [66.988, 24.855], [66.985, 24.838]];
  const mission = { camera: "m3e", gsdCm: 2.5, forwardOverlap: 80, sideOverlap: 70, speed: 5, windSpeed: 0, maxAltitudeM: 120, batteryEnduranceMin: 20, batterySwapMin: 3, turnTimeS: 4, reservePercent: 25 };
  if (
    existsSync(join(FIXTURES, "karachi-port-aoi.geojson")) &&
    existsSync(join(FIXTURES, "rect-aoi.geojson")) &&
    existsSync(join(FIXTURES, "mission-rect.json"))
  ) {
    return;
  }
  console.log("drone fixtures missing; generating deterministically ...");
  mkdirSync(FIXTURES, { recursive: true });
  const D2R = Math.PI / 180;
  const karFc = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { name: "Karachi Port sample AOI (approximate, not an official boundary)" },
        geometry: { type: "Polygon", coordinates: [karachi] },
      },
    ],
  };
  writeFileSync(join(FIXTURES, "karachi-port-aoi.geojson"), JSON.stringify(karFc, null, 1));
  const lat0 = 24.85;
  const lon0 = 67.0;
  const dLat = 150 / 110540;
  const latMid = lat0 + dLat / 2;
  const mPerLon = 111320 * Math.cos(latMid * D2R);
  const dLon = 200 / mPerLon;
  const rect = [[lon0, lat0], [lon0 + dLon, lat0], [lon0 + dLon, lat0 + dLat], [lon0, lat0 + dLat], [lon0, lat0]];
  const rectFc = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { name: "200 x 150 m rectangle sample AOI" },
        geometry: { type: "Polygon", coordinates: [rect] },
      },
    ],
  };
  writeFileSync(join(FIXTURES, "rect-aoi.geojson"), JSON.stringify(rectFc, null, 1));
  writeFileSync(join(FIXTURES, "mission-rect.json"), JSON.stringify(mission, null, 1));
}

async function importLib() {
  try {
    const lib = await import(DRONE_LIB);
    return { lib, runtime: "node" };
  } catch {
    const bunProbe = spawnSync("bun", ["--version"], { encoding: "utf8" });
    if (bunProbe.status !== 0) {
      throw new Error(`cannot import ${DRONE_LIB}: node lacks extensionless TS import resolution and bun is unavailable`);
    }
    const r = spawnSync("bun", [fileURLToPath(import.meta.url)], { stdio: "inherit", env: process.env });
    process.exit(r.status ?? 1);
  }
}

// ---------------- independent inline math (own implementation) ----------------
const M_PER_DEG_LAT = 110540;
const M_PER_DEG_LON_EQ = 111320;
const R_EARTH = 6371008.8;
const D2R = Math.PI / 180;
function mPerLonDeg(lat) {
  return M_PER_DEG_LON_EQ * Math.cos(lat * D2R);
}
function havM(a, b) {
  const dLat = (b.lat - a.lat) * D2R;
  const dLon = (b.lon - a.lon) * D2R;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(s)));
}
function relErr(observed, expected) {
  return Math.abs(observed - expected) / Math.abs(expected);
}
function ringToLatLon(fc) {
  return fc.features[0].geometry.coordinates[0].map((c) => ({ lat: c[1], lon: c[0] }));
}
function toLocalXY(ring) {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of ring) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
  }
  const latMid = (minLat + maxLat) / 2;
  const mpl = mPerLonDeg(latMid);
  return {
    originLat: minLat,
    originLon: minLon,
    latMid,
    mPerLonDeg: mpl,
    pts: ring.map((p) => ({ x: (p.lon - minLon) * mpl, y: (p.lat - minLat) * M_PER_DEG_LAT })),
  };
}
function shoelaceXY(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    s += a.x * b.y - b.x * a.y;
  }
  return Math.abs(s) / 2;
}
// own re-derivation of the tilted pinhole trapezoid (sensor frame projected
// onto the ground plane; camera basis u=(sin t,0,-cos t), r=(0,1,0),
// v=(cos t,0,sin t); ground hit at T = H/(cos t -+ (halfH/f) sin t))
function inlineTrapezoid(sensorW, sensorH, focal, altitude, pitchDeg) {
  const t = pitchDeg * D2R;
  const sinT = Math.sin(t);
  const cosT = Math.cos(t);
  const halfW = sensorW / 2;
  const halfH = sensorH / 2;
  const tNear = altitude / (cosT + (halfH / focal) * sinT);
  const tFar = altitude / (cosT - (halfH / focal) * sinT);
  const xNear = tNear * (sinT - (halfH / focal) * cosT);
  const xFar = tFar * (sinT + (halfH / focal) * cosT);
  const wNear = tNear * ((2 * halfW) / focal);
  const wFar = tFar * ((2 * halfW) / focal);
  const center = altitude * (sinT / cosT);
  const area = ((wNear + wFar) / 2) * Math.abs(xFar - xNear);
  return { tNear, tFar, xNear, xFar, wNear, wFar, center, area };
}

ensureFixtures();
const karachiFc = JSON.parse(readFileSync(join(FIXTURES, "karachi-port-aoi.geojson"), "utf8"));
const rectFc = JSON.parse(readFileSync(join(FIXTURES, "rect-aoi.geojson"), "utf8"));
const missionFx = JSON.parse(readFileSync(join(FIXTURES, "mission-rect.json"), "utf8"));

const { lib } = await importLib();
console.log(`drone verify: fixtures loaded, runtime import ok\n`);

// ---------------- A. camera presets and GSD math ----------------
{
  const m3e = lib.CAMERA_PRESETS.m3e;
  const p1 = lib.CAMERA_PRESETS.p1;
  check(
    "M3E preset matches the published DJI specs exactly",
    m3e.sensorWidthMm === 17.3 && m3e.sensorHeightMm === 12.9 && m3e.focalLengthMm === 12.29 && m3e.imageWidthPx === 5280 && m3e.imageHeightPx === 3956,
    JSON.stringify(m3e)
  );
  check(
    "P1 preset matches the published DJI specs exactly",
    p1.sensorWidthMm === 35.9 && p1.sensorHeightMm === 24 && p1.focalLengthMm === 24 && p1.imageWidthPx === 8192 && p1.imageHeightPx === 5460,
    JSON.stringify(p1)
  );
  const gsdInline = (17.3 * 100 * 100) / (12.29 * 5280);
  check("M3E GSD at 100 m matches the inline pinhole formula", relErr(lib.gsdCmFromAltitude(m3e, 100), gsdInline) < 1e-12, `${lib.gsdCmFromAltitude(m3e, 100)} vs ${gsdInline}`);
  const altInline = (2.5 * 12.29 * 5280) / (100 * 17.3);
  check("altitude for 2.5 cm GSD matches the inline inverse formula", relErr(lib.altitudeForGsd(m3e, 2.5), altInline) < 1e-12, `${lib.altitudeForGsd(m3e, 2.5)} vs ${altInline}`);
  const rt = lib.gsdCmFromAltitude(m3e, lib.altitudeForGsd(m3e, 3.3));
  check("GSD round trip through altitudeForGsd is exact", relErr(rt, 3.3) < 1e-12, String(rt));
  const gsdP1Inline = (35.9 * 100 * 100) / (24 * 8192);
  check("P1 GSD at 100 m matches the inline pinhole formula", relErr(lib.gsdCmFromAltitude(p1, 100), gsdP1Inline) < 1e-12, `${lib.gsdCmFromAltitude(p1, 100)} vs ${gsdP1Inline}`);
}

// ---------------- B. image footprints (nadir rectangle and tilted trapezoid) ----------------
{
  const m3e = lib.CAMERA_PRESETS.m3e;
  const nad = lib.nadirFootprint(m3e, 100);
  const wInl = (100 * 17.3) / 12.29;
  const hInl = (100 * 12.9) / 12.29;
  check("nadir footprint at 100 m matches the hand calc (140.76 x 104.96 m)", relErr(nad.widthM, wInl) < 1e-12 && relErr(nad.heightM, hInl) < 1e-12, `${nad.widthM} x ${nad.heightM} vs ${wInl} x ${hInl}`);

  const tr = lib.tiltedFootprint(m3e, 100, 30);
  const inl = inlineTrapezoid(17.3, 12.9, 12.29, 100, 30);
  check(
    "tilted 30 deg trapezoid edges match the independent pinhole re-derivation",
    relErr(tr.nearEdgeAlongM, inl.xNear) < 1e-12 && relErr(tr.farEdgeAlongM, inl.xFar) < 1e-12 && relErr(tr.nearEdgeWidthM, inl.wNear) < 1e-12 && relErr(tr.farEdgeWidthM, inl.wFar) < 1e-12,
    JSON.stringify({ tr: { n: tr.nearEdgeAlongM, f: tr.farEdgeAlongM, wn: tr.nearEdgeWidthM, wf: tr.farEdgeWidthM }, inl })
  );
  check(
    "tilted far edge is wider than the near edge and center reach equals H tan(pitch)",
    tr.farEdgeWidthM > tr.nearEdgeWidthM && relErr(tr.centerAlongM, inl.center) < 1e-12,
    `${tr.farEdgeWidthM} > ${tr.nearEdgeWidthM}, center ${tr.centerAlongM} vs ${inl.center}`
  );
  check("tilted trapezoid area matches the independent area formula", relErr(tr.areaM2, inl.area) < 1e-12, `${tr.areaM2} vs ${inl.area}`);
  check(
    "trapezoid has 4 corners with symmetric across coordinates",
    tr.corners.length === 4 && relErr(tr.corners[0].yAcross, -inl.wNear / 2) < 1e-12 && relErr(tr.corners[3].yAcross, inl.wNear / 2) < 1e-12 && relErr(tr.corners[1].yAcross, -inl.wFar / 2) < 1e-12,
    JSON.stringify(tr.corners)
  );
  const nad0 = lib.tiltedFootprint(m3e, 100, 0);
  check(
    "pitch 0 degenerates exactly to the nadir rectangle",
    relErr(nad0.nearEdgeAlongM, -hInl / 2) < 1e-12 && relErr(nad0.farEdgeAlongM, hInl / 2) < 1e-12 && relErr(nad0.farEdgeWidthM, wInl) < 1e-12 && relErr(nad0.areaM2, wInl * hInl) < 1e-12,
    JSON.stringify({ near: nad0.nearEdgeAlongM, far: nad0.farEdgeAlongM, w: nad0.farEdgeWidthM, area: nad0.areaM2 })
  );
  const tr45 = lib.tiltedFootprint(m3e, 100, 45);
  check(
    "pitch 45 ordering holds: near edge below center reach below far edge",
    tr45.nearEdgeAlongM < tr45.centerAlongM && tr45.centerAlongM < tr45.farEdgeAlongM && tr45.farEdgeWidthM > tr45.nearEdgeWidthM,
    JSON.stringify({ near: tr45.nearEdgeAlongM, center: tr45.centerAlongM, far: tr45.farEdgeAlongM })
  );
}

// ---------------- C. flight plan on the hand-computed rectangle ----------------
const m3eCam = lib.CAMERA_PRESETS.m3e;
let planC = null;
let distanceC = 0;
let timeC = 0;
{
  const ringRect = ringToLatLon(rectFc);
  planC = lib.buildFlightPlan({
    aoiRing: ringRect,
    camera: m3eCam,
    cameraPreset: "m3e",
    gsdCm: missionFx.gsdCm,
    forwardOverlapPct: missionFx.forwardOverlap,
    sideOverlapPct: missionFx.sideOverlap,
    speedMs: missionFx.speed,
    windSpeedMs: missionFx.windSpeed,
    maxAltitudeM: missionFx.maxAltitudeM,
    batteryEnduranceMin: missionFx.batteryEnduranceMin,
    batterySwapMin: missionFx.batterySwapMin,
    turnTimeS: missionFx.turnTimeS,
    reservePercent: missionFx.reservePercent,
    lineDirectionDeg: null,
  });
  const altC = (2.5 * 12.29 * 5280) / (100 * 17.3);
  const fpWC = (altC * 17.3) / 12.29;
  const fpHC = (altC * 12.9) / 12.29;
  const lineSpacingC = fpWC * (1 - 70 / 100);
  const photoSpacingC = fpHC * (1 - 80 / 100);
  const linesC = Math.floor(150 / lineSpacingC + 1e-9) + 1;
  const geoPerLineC = Math.floor(200 / photoSpacingC + 1e-9) + 1;
  const plannedC = geoPerLineC + 2;
  const triggerC = 200 / (plannedC - 1);
  check("line count on the 200 x 150 m rectangle matches the hand count", planC.totals.flightLines === linesC, `${planC.totals.flightLines} vs ${linesC}`);
  check("line spacing matches footprintWidth x (1 - sideOverlap)", relErr(planC.spacing.lineSpacingM, lineSpacingC) < 1e-12, `${planC.spacing.lineSpacingM} vs ${lineSpacingC}`);
  check("photo spacing matches footprintHeight x (1 - forwardOverlap)", relErr(planC.spacing.photoSpacingM, photoSpacingC) < 1e-12, `${planC.spacing.photoSpacingM} vs ${photoSpacingC}`);
  check(
    "photos per line equal the geometric minimum plus the 2 photo safety margin",
    planC.lines.every((l) => l.photoCount === plannedC && l.photoCountGeometric === geoPerLineC),
    `${planC.lines[0].photoCount} vs ${plannedC}, geo ${planC.lines[0].photoCountGeometric} vs ${geoPerLineC}`
  );
  check("planned trigger spacing matches the tightened interval", relErr(planC.lines[0].triggerSpacingM, triggerC) < 1e-9, `${planC.lines[0].triggerSpacingM} vs ${triggerC}`);
  check(
    "planned forward overlap sits above the requested 80 percent floor",
    planC.spacing.plannedForwardOverlapPct >= 80 && planC.spacing.plannedForwardOverlapPct > 80,
    String(planC.spacing.plannedForwardOverlapPct)
  );
  check("total photos and waypoints match lines x photos per line", planC.totals.photos === linesC * plannedC && planC.totals.waypoints === planC.totals.photos, JSON.stringify({ photos: planC.totals.photos, waypoints: planC.totals.waypoints }));
  distanceC = 4 * 200 + 3 * lineSpacingC;
  check("total distance matches 4 lines of 200 m plus 3 serpentine connectors", relErr(planC.totals.distanceM, distanceC) < 1e-9, `${planC.totals.distanceM} vs ${distanceC}`);
  timeC = 4 * (200 / 5) + 3 * (lineSpacingC / 5) + 3 * 4;
  check("flight time matches lines, connectors and 3 turns of 4 s", relErr(planC.totals.flightTimeMin * 60, timeC) < 1e-9, `${planC.totals.flightTimeMin * 60} vs ${timeC}`);
  check(
    "battery plan is one feasible leg with the 25 percent reserve applied",
    planC.battery.legs.length === 1 && planC.battery.swaps === 0 && planC.battery.feasible && relErr(planC.battery.usableEnduranceMin, 20 * 0.75) < 1e-12,
    JSON.stringify({ legs: planC.battery.legs.length, swaps: planC.battery.swaps, usable: planC.battery.usableEnduranceMin })
  );
  check(
    "coverage is exactly 100 percent with zero uncovered area and no gaps",
    planC.coverage.coveragePct === 100 && planC.coverage.uncoveredM2 < 1e-6 && planC.coverage.gaps.length === 0,
    JSON.stringify({ pct: planC.coverage.coveragePct, uncovered: planC.coverage.uncoveredM2, gaps: planC.coverage.gaps.length })
  );
  check(
    "GCP heuristic on 3 ha gives 5 targets, 2 checkpoints and sqrt(area/count) spacing",
    planC.gcp.recommended.gcpCount === 5 && planC.gcp.recommended.checkpoints === 2 && relErr(planC.gcp.recommended.spacingM, Math.sqrt(30000 / 5)) < 1e-9,
    JSON.stringify(planC.gcp.recommended)
  );
  check("AOI area matches the independent shoelace of the rectangle", relErr(planC.aoi.areaM2, 30000) < 1e-9, `${planC.aoi.areaM2} vs 30000`);
}

// ---------------- D. honest altitude cap ----------------
{
  const ringRect = ringToLatLon(rectFc);
  const planD = lib.buildFlightPlan({
    aoiRing: ringRect,
    camera: m3eCam,
    cameraPreset: "m3e",
    gsdCm: 2.5,
    forwardOverlapPct: 80,
    sideOverlapPct: 70,
    speedMs: 5,
    windSpeedMs: 0,
    maxAltitudeM: 50,
    batteryEnduranceMin: 20,
    batterySwapMin: 3,
    turnTimeS: 4,
    reservePercent: 25,
    lineDirectionDeg: null,
  });
  const gsd50Inl = (17.3 * 50 * 100) / (12.29 * 5280);
  const altInl = (2.5 * 12.29 * 5280) / (100 * 17.3);
  check("capped mission reports capped=true and flies exactly at the cap", planD.altitude.capped === true && planD.altitude.usedAltitudeM === 50, JSON.stringify(planD.altitude));
  check("GSD at the cap matches the inline formula (finer than requested)", relErr(planD.altitude.usedGsdCm, gsd50Inl) < 1e-12, `${planD.altitude.usedGsdCm} vs ${gsd50Inl}`);
  check("required altitude for the requested GSD is reported", relErr(planD.altitude.altitudeForRequestedGsdM, altInl) < 1e-12, `${planD.altitude.altitudeForRequestedGsdM} vs ${altInl}`);
  check(
    "altitude note says the cap was hit and that the achieved GSD is finer than requested",
    String(planD.altitude.note).includes("cap") && String(planD.altitude.note).includes("finer than requested"),
    planD.altitude.note
  );
  const fpW50 = (50 * 17.3) / 12.29;
  const linesD = Math.floor(150 / (fpW50 * 0.3) + 1e-9) + 1;
  check("line count at the capped altitude matches the hand recount", planD.totals.flightLines === linesD, `${planD.totals.flightLines} vs ${linesD}`);
}

// ---------------- E. coverage gap on a hand-computed rectangle ----------------
{
  const customCam = { name: "custom trapezoid test camera", sensorWidthMm: 20, sensorHeightMm: 10, focalLengthMm: 20, imageWidthPx: 5000, imageHeightPx: 2500 };
  const ringGap = ringToLatLon({
    features: [
      {
        geometry: {
          coordinates: [
            (() => {
              const lat0 = 24.85;
              const lon0 = 67.0;
              const dLat = 125 / 110540;
              const mpl = 111320 * Math.cos((lat0 + dLat / 2) * D2R);
              const dLon = 200 / mpl;
              return [[lon0, lat0], [lon0 + dLon, lat0], [lon0 + dLon, lat0 + dLat], [lon0, lat0 + dLat], [lon0, lat0]];
            })(),
          ],
        },
      },
    ],
  });
  const planE = lib.buildFlightPlan({
    aoiRing: ringGap,
    camera: customCam,
    cameraPreset: null,
    gsdCm: 2,
    forwardOverlapPct: 50,
    sideOverlapPct: 30,
    speedMs: 5,
    windSpeedMs: 0,
    maxAltitudeM: 120,
    batteryEnduranceMin: 30,
    batterySwapMin: 3,
    turnTimeS: 4,
    reservePercent: 25,
    lineDirectionDeg: null,
  });
  const altE = (2 * 20 * 5000) / (100 * 20);
  check("uncapped custom camera flies at the exact hand altitude of 100 m", planE.altitude.capped === false && relErr(planE.altitude.usedAltitudeM, altE) < 1e-12, JSON.stringify(planE.altitude));
  check("gap rectangle produces exactly 2 flight lines", planE.totals.flightLines === 2, String(planE.totals.flightLines));
  check("uncovered area matches the hand integral of 1000 m2", relErr(planE.coverage.uncoveredM2, 1000) < 1e-6, `${planE.coverage.uncoveredM2} vs 1000`);
  check("coverage percentage matches 96 percent exactly", relErr(planE.coverage.coveragePct, 96) < 1e-9, String(planE.coverage.coveragePct));
  const gap = planE.coverage.gaps[0];
  check(
    "one gap slab is reported from v 120 to 125 m",
    planE.coverage.gaps.length === 1 && relErr(gap.fromVM, 120) < 1e-6 && relErr(gap.toVM, 125) < 1e-6,
    JSON.stringify(planE.coverage.gaps)
  );
  check(
    "gap cause names the nearest line at v 70 m and the half-footprint reach",
    relErr(gap.nearestLineVM, 70) < 1e-6 && String(gap.cause).includes("nearest line"),
    gap.cause
  );
  const plannedE = Math.floor(200 / 25 + 1e-9) + 1 + 2;
  check(
    "photo count and distance match the hand computation (22 photos, 470 m)",
    planE.totals.photos === 2 * plannedE && relErr(planE.totals.distanceM, 470) < 1e-9,
    JSON.stringify({ photos: planE.totals.photos, expected: 2 * plannedE, distance: planE.totals.distanceM })
  );
}

// ---------------- F. battery slicing unit checks on a tiny route ----------------
{
  const evts = (times, photos) =>
    times.map((t, i) => ({ kind: "segment", refIndex: i, distanceM: t * 5, timeS: t, photoCount: photos ? photos[i] : 0 }));
  const r1 = lib.sliceBatteryLegs(evts([20, 20, 20, 20], [3, 4, 5, 6]), { enduranceMin: 1, reservePercent: 25, swapMin: 2 });
  check(
    "20+20+20+20 s route with 45 s usable endurance splits into 2 legs (40 s then 40 s)",
    r1.legs.length === 2 && relErr(r1.legs[0].flightTimeS, 40) < 1e-12 && relErr(r1.legs[1].flightTimeS, 40) < 1e-12,
    JSON.stringify(r1.legs.map((l) => l.flightTimeS))
  );
  check("per-leg photo counts are 7 and 11", r1.legs[0].photos === 7 && r1.legs[1].photos === 11, JSON.stringify(r1.legs.map((l) => l.photos)));
  check("one swap and wall time includes the 2 min swap exactly", r1.swaps === 1 && relErr(r1.wallTimeMin, (40 + 40 + 120) / 60) < 1e-12, `${r1.swaps} swaps, wall ${r1.wallTimeMin}`);
  const r2 = lib.sliceBatteryLegs(evts([50, 20]), { enduranceMin: 1, reservePercent: 25, swapMin: 2 });
  check(
    "a segment longer than usable endurance flags its leg infeasible with a warning",
    r2.legs.length === 2 && r2.legs[0].feasible === false && r2.legs[1].feasible === true && r2.warnings.length >= 1 && r2.feasible === false,
    JSON.stringify({ legs: r2.legs.map((l) => l.feasible), warnings: r2.warnings.length })
  );
  const r3 = lib.sliceBatteryLegs(evts([100]), { enduranceMin: 1, reservePercent: 25, swapMin: 2 });
  check(
    "a single over-endurance event yields one infeasible leg naming the usable time",
    r3.legs.length === 1 && r3.legs[0].feasible === false && String(r3.warnings[0]).includes("usable"),
    JSON.stringify(r3.warnings)
  );
}

// ---------------- G. ASPRS 2014 classes and the GCP accuracy budget ----------------
{
  const tbl = lib.asprsAccuracyTable();
  check("ASPRS table first row is 1:1200 with horizontal 95 percent of exactly 12.5 cm", tbl[0].scaleDenom === 1200 && tbl[0].horizontal95Cm === 12.5, JSON.stringify(tbl[0]));
  const hExp = [12.5, 25, 50, 100];
  const scalesExp = [1200, 2400, 4800, 9600];
  const rowsOk = tbl.every(
    (r, i) => r.scaleDenom === scalesExp[i] && r.horizontal95Cm === hExp[i] && relErr(r.rmseHCm, hExp[i] / 1.7308) < 1e-12 && relErr(r.vertical95Cm, 1.96 * (hExp[i] / 1.7308 / Math.SQRT2)) < 1e-12
  );
  check("all four class rows match the scale/96 rule and the 1.7308 / 1.96 RMSE factors", rowsOk, JSON.stringify(tbl));
  check("accuracyFromScale(2000) equals 2000/96", relErr(lib.accuracyFromScale(2000), 2000 / 96) < 1e-12, String(lib.accuracyFromScale(2000)));
  const perAxisInl = Math.sqrt(2 * 2 + 3 * 3 + 2 * 2); // 1.0xGSD=2, 1.5xGSD=3, control=2
  const h95Inl = 1.7308 * Math.SQRT2 * perAxisInl;
  const g4 = lib.gcpPlan({ areaM2: 30000, gsdCmPx: 2, controlAccuracyCm: 2, targetAccuracyCm: 12.5 });
  check(
    "2 cm GSD budget meets the 12.5 cm target with the inline per-axis composition",
    relErr(g4.budget.horizontal95Cm, h95Inl) < 1e-12 && g4.budget.verdict.includes("achievable") && !g4.budget.verdict.includes("not achievable"),
    `${g4.budget.horizontal95Cm} vs ${h95Inl}, verdict: ${g4.budget.verdict}`
  );
  const maxGsdInl = Math.sqrt((Math.pow(12.5 / (1.7308 * Math.SQRT2), 2) - 4) / 3.25);
  const g5 = lib.gcpPlan({ areaM2: 30000, gsdCmPx: 10, controlAccuracyCm: 2, targetAccuracyCm: 12.5 });
  check(
    "10 cm GSD cannot meet 12.5 cm and the max feasible GSD matches the inline solve",
    g5.budget.verdict.includes("not achievable") && relErr(g5.budget.maxGsdForTargetCm, maxGsdInl) < 1e-9,
    `${g5.budget.verdict}, maxGsd ${g5.budget.maxGsdForTargetCm} vs ${maxGsdInl}`
  );
  const g6 = lib.gcpPlan({ areaM2: 400000 });
  check(
    "40 ha block recommends 10 GCPs, 2 checkpoints and sqrt(40000) m spacing",
    g6.recommended.gcpCount === 10 && g6.recommended.checkpoints === 2 && relErr(g6.recommended.spacingM, Math.sqrt(400000 / 10)) < 1e-9,
    JSON.stringify(g6.recommended)
  );
  const g7 = lib.gcpPlan({ areaM2: 1e7 });
  check("1000 ha block caps the heuristic at 200 GCPs and says so", g7.recommended.gcpCount === 200 && String(g7.recommended.note).includes("capped"), g7.recommended.note);
}

// ---------------- H. dev-server route checks ----------------
{
  const cap = await fetch(`${BASE}/api/geoos/drone`);
  const capBody = await cap.json();
  check(
    "route capability JSON advertises the drone app and all four POST tools",
    cap.status === 200 && capBody.app === "drone" && ["plan", "footprint", "gcp", "battery"].every((t) => t in capBody.post),
    JSON.stringify(capBody).slice(0, 200)
  );

  const planRes = await fetch(`${BASE}/api/geoos/drone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool: "plan", aoi: rectFc, ...missionFx, camera: { preset: "m3e" } }),
  });
  const planBody = await planRes.json();
  check("route plan on the rectangle returns 200 with 4 lines and 52 photos", planRes.status === 200 && planBody.totals?.flightLines === 4 && planBody.totals?.photos === 52, JSON.stringify({ status: planRes.status, err: planBody.error, totals: planBody.totals }));
  check("route plan distance matches the inline 918.8 m computation", relErr(planBody.totals.distanceM, distanceC) < 1e-9, `${planBody.totals?.distanceM} vs ${distanceC}`);
  check("route plan flight time matches the inline 195.76 s computation", relErr(planBody.totals.flightTimeMin * 60, timeC) < 1e-9, `${planBody.totals?.flightTimeMin} vs ${timeC / 60}`);
  check("route plan coverage is exactly 100 percent", planBody.coverage?.coveragePct === 100, String(planBody.coverage?.coveragePct));
  check(
    "route plan carries the GCP recommendation and the warnings array",
    planBody.gcp?.recommended?.gcpCount === 5 && Array.isArray(planBody.warnings),
    JSON.stringify({ gcp: planBody.gcp?.recommended, warnings: planBody.warnings?.length })
  );

  const fpRes = await fetch(`${BASE}/api/geoos/drone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool: "footprint", camera: { preset: "m3e" }, altitudeM: 100, gimbalPitchDeg: 30 }),
  });
  const fpBody = await fpRes.json();
  const inl30 = inlineTrapezoid(17.3, 12.9, 12.29, 100, 30);
  check(
    "route footprint tool returns the same trapezoid as the independent re-derivation",
    fpRes.status === 200 && relErr(fpBody.trapezoid.farEdgeAlongM, inl30.xFar) < 1e-12 && relErr(fpBody.trapezoid.areaM2, inl30.area) < 1e-12,
    JSON.stringify({ status: fpRes.status, far: fpBody.trapezoid?.farEdgeAlongM, err: fpBody.error })
  );

  const gcpRes = await fetch(`${BASE}/api/geoos/drone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool: "gcp", areaM2: 30000, targetScaleDenom: 1200 }),
  });
  const gcpBody = await gcpRes.json();
  check(
    "route gcp tool maps 1:1200 to the 12.5 cm class with 4 table rows",
    gcpRes.status === 200 && gcpBody.target?.horizontal95Cm === 12.5 && gcpBody.classes?.length === 4,
    JSON.stringify({ status: gcpRes.status, target: gcpBody.target, err: gcpBody.error })
  );

  const mpl = mPerLonDeg(24.85);
  const routePts = [0, 1, 2, 3].map((i) => ({ lat: 24.85, lon: 67.0 + (i * 100) / mpl }));
  const segInl = havM(routePts[0], routePts[1]);
  const batRes = await fetch(`${BASE}/api/geoos/drone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tool: "battery",
      route: routePts,
      speed: 5,
      batteryEnduranceMin: 1,
      batterySwapMin: 2,
      reservePercent: 25,
      photosPerSegment: [3, 4, 5],
    }),
  });
  const batBody = await batRes.json();
  const wallInl = (2 * (segInl / 5) + 1 * (segInl / 5) + 120) / 60;
  check(
    "route battery tool splits the tiny route into 2 legs with photos 7 and 5",
    batRes.status === 200 && batBody.legs?.length === 2 && batBody.legs[0].photos === 7 && batBody.legs[1].photos === 5 && batBody.swaps === 1,
    JSON.stringify({ status: batRes.status, legs: batBody.legs?.length, photos: batBody.legs?.map((l) => l.photos), err: batBody.error })
  );
  check(
    "route battery wall time matches the inline haversine computation including the swap",
    relErr(batBody.wallTimeMin, wallInl) < 1e-9 && relErr(batBody.legs[0].flightTimeS, 2 * (segInl / 5)) < 1e-9,
    `${batBody.wallTimeMin} vs ${wallInl}, leg0 ${batBody.legs?.[0]?.flightTimeS} vs ${2 * (segInl / 5)}`
  );

  const badCam = await fetch(`${BASE}/api/geoos/drone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool: "plan", aoi: rectFc, camera: {}, gsdCm: 2.5, forwardOverlap: 80, sideOverlap: 70, speed: 5, windSpeed: 0, batteryEnduranceMin: 20, batterySwapMin: 3, turnTimeS: 4, reservePercent: 25 }),
  });
  const badCamBody = await badCam.json();
  check("route plan with an empty camera is a verbatim 400 naming camera.sensorWidthMm", badCam.status === 400 && String(badCamBody.error).includes("camera.sensorWidthMm"), JSON.stringify(badCamBody).slice(0, 240));

  const badAoi = await fetch(`${BASE}/api/geoos/drone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool: "plan", aoi: 42, camera: { preset: "m3e" }, gsdCm: 2.5, forwardOverlap: 80, sideOverlap: 70, speed: 5, windSpeed: 0, batteryEnduranceMin: 20, batterySwapMin: 3, turnTimeS: 4, reservePercent: 25 }),
  });
  const badAoiBody = await badAoi.json();
  check("route plan with aoi 42 is a verbatim 400 prefixed aoi", badAoi.status === 400 && String(badAoiBody.error).includes("aoi:"), JSON.stringify(badAoiBody).slice(0, 240));

  const badOverlap = await fetch(`${BASE}/api/geoos/drone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool: "plan", aoi: rectFc, camera: { preset: "m3e" }, gsdCm: 2.5, forwardOverlap: 80, sideOverlap: 150, speed: 5, windSpeed: 0, batteryEnduranceMin: 20, batterySwapMin: 3, turnTimeS: 4, reservePercent: 25 }),
  });
  const badOverlapBody = await badOverlap.json();
  check(
    "route plan with sideOverlap 150 is a verbatim 400 with the range message",
    badOverlap.status === 400 && String(badOverlapBody.error).includes("sideOverlap must be between 0 and 95"),
    JSON.stringify(badOverlapBody).slice(0, 240)
  );

  const bogus = await fetch(`${BASE}/api/geoos/drone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool: "bogus" }),
  });
  const bogusBody = await bogus.json();
  check("route POST unknown tool is a verbatim 400", bogus.status === 400 && String(bogusBody.error).includes("unknown tool"), JSON.stringify(bogusBody));

  const notJson = await fetch(`${BASE}/api/geoos/drone`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "this is not json" });
  const notJsonBody = await notJson.json();
  check("route POST invalid JSON is a verbatim 400", notJson.status === 400 && String(notJsonBody.error).includes("invalid JSON"), JSON.stringify(notJsonBody));

  const multi = await fetch(`${BASE}/api/geoos/drone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tool: "plan",
      aoi: { type: "MultiPolygon", coordinates: [[[[66.985, 24.838], [67.012, 24.83], [67.028, 24.849], [66.985, 24.838]]]] },
      camera: { preset: "m3e" },
      gsdCm: 2.5,
      forwardOverlap: 80,
      sideOverlap: 70,
      speed: 5,
      windSpeed: 0,
      batteryEnduranceMin: 20,
      batterySwapMin: 3,
      turnTimeS: 4,
      reservePercent: 25,
    }),
  });
  const multiBody = await multi.json();
  check("route plan with a MultiPolygon AOI is a verbatim 400 naming Polygon", multi.status === 400 && String(multiBody.error).includes("must be Polygon"), JSON.stringify(multiBody).slice(0, 240));
}

// ---------------- I. live geometry round trip through the route ----------------
{
  const karachiRing = ringToLatLon(karachiFc);
  const res = await fetch(`${BASE}/api/geoos/drone`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      tool: "plan",
      aoi: karachiFc,
      camera: { preset: "m3e" },
      gsdCm: 3,
      forwardOverlap: 80,
      sideOverlap: 70,
      speed: 6,
      windSpeed: 3,
      batteryEnduranceMin: 25,
      batterySwapMin: 3,
      turnTimeS: 5,
      reservePercent: 25,
    }),
  });
  const body = await res.json();
  const altInl = Math.min(120, (3 * 12.29 * 5280) / (100 * 17.3));
  check(
    "live Karachi port plan returns real lines and a consistent line count",
    res.status === 200 && body.totals?.flightLines > 0 && body.totals?.flightLines === body.lines?.length,
    JSON.stringify({ status: res.status, lines: body.totals?.flightLines, err: String(body.error).slice(0, 160) })
  );
  const local = toLocalXY(karachiRing);
  const areaInl = shoelaceXY(local.pts);
  check(
    "live AOI area matches the independent shoelace of the fixture ring",
    res.status === 200 && relErr(body.aoi?.areaM2, areaInl) < 1e-9,
    `${body.aoi?.areaM2} vs ${areaInl}`
  );
  const l0 = body.lines?.[0];
  const dirDeg = body.viz?.directionDeg ?? 0;
  const u = (p) => {
    const x = (p.lon - local.originLon) * local.mPerLonDeg;
    const y = (p.lat - local.originLat) * M_PER_DEG_LAT;
    return { u: x * Math.cos(dirDeg * D2R) + y * Math.sin(dirDeg * D2R), v: -x * Math.sin(dirDeg * D2R) + y * Math.cos(dirDeg * D2R) };
  };
  const a = u(l0?.startLatLon ?? { lat: 0, lon: 0 });
  const b = u(l0?.endLatLon ?? { lat: 0, lon: 0 });
  const lenInl = Math.hypot(b.u - a.u, b.v - a.v);
  check(
    "live line 0 length round trips lat/lon back through the inline local frame",
    res.status === 200 && relErr(l0?.lengthM, lenInl) < 1e-9,
    `${l0?.lengthM} vs ${lenInl}`
  );
  const fpWInl = (altInl * 17.3) / 12.29;
  check(
    "live footprint width and used altitude match the inline camera math",
    relErr(body.footprint?.nadirWidthM, fpWInl) < 1e-9 && relErr(body.altitude?.usedAltitudeM, altInl) < 1e-12,
    `${body.footprint?.nadirWidthM} vs ${fpWInl}, alt ${body.altitude?.usedAltitudeM} vs ${altInl}`
  );
  const photoSum = (body.lines ?? []).reduce((acc, l) => acc + l.photoCount, 0);
  check(
    "live photo counts are internally consistent, coverage is sane and the over-endurance line is flagged honestly",
    photoSum === body.totals?.photos && body.coverage?.coveragePct > 0 && body.coverage?.coveragePct <= 100 && body.battery?.legs?.length >= 1 && body.battery?.feasible === false && body.battery?.warnings?.some((w) => String(w).includes("flight line") && String(w).includes("usable")),
    JSON.stringify({ photos: body.totals?.photos, sum: photoSum, coverage: body.coverage?.coveragePct, legs: body.battery?.legs?.length, feasible: body.battery?.feasible, warnings: body.battery?.warnings?.slice(0, 2) })
  );
}

console.log(failures === 0 ? `\nALL PASS (${idx}/${NN})` : `\n${failures} CHECK(S) FAILED (${idx}/${NN})`);
process.exit(failures === 0 ? 0 : 1);
