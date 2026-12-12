#!/usr/bin/env node
// GEO OS energy verification: in-process lib checks against deterministic
// fixtures with independently computed expectations, plus live checks against
// real keyless upstreams (USGS 3DEP EPQS, Open-Meteo forecast and elevation)
// and the running dev-server route. Solar anchors use NOAA published table
// values (Feb 11 and Nov 3 equation of time and declination) and the Karachi
// equinox noon sanity bounds. Nothing here trusts the implementation to check
// itself: the harness recomputes haversine distances, bisector geometry and
// rectangle areas with its own inline code.
// Node 24 strips TS types natively but cannot resolve energy.ts's
// extensionless "./http" import, so the script respawns under bun (which runs
// TS and resolves it) when the direct import fails - same pattern as
// scripts/verify-hydro.mjs.
// Run: node scripts/verify-energy.mjs   (BASE_URL env overrides the route host)
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const FIXTURES = join(ROOT, "tests", "fixtures");
const ENERGY_LIB = join(ROOT, "src", "lib", "geoos", "energy.ts");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const NN = 92;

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
  const needed = [
    "energy-wind-rose-input.json",
    "energy-voronoi-input.json",
    "energy-demand-zones.json",
    "energy-corridors.json",
    "energy-terrain.json",
  ];
  if (needed.every((f) => existsSync(join(FIXTURES, f)))) return;
  console.log("energy fixtures missing; generating deterministically ...");
  const r = spawnSync(process.execPath, [join(FIXTURES, "energy-make-fixtures.mjs")], { stdio: "inherit" });
  if (r.status !== 0) {
    console.log(`FAIL fixture generation exited ${r.status}`);
    process.exit(1);
  }
}

async function importLib() {
  try {
    const lib = await import(ENERGY_LIB);
    return { lib, runtime: "node" };
  } catch {
    const bunProbe = spawnSync("bun", ["--version"], { encoding: "utf8" });
    if (bunProbe.status !== 0) {
      throw new Error(`cannot import ${ENERGY_LIB}: node lacks extensionless TS import resolution and bun is unavailable`);
    }
    const r = spawnSync("bun", [fileURLToPath(import.meta.url)], { stdio: "inherit", env: process.env });
    process.exit(r.status ?? 1);
  }
}

// independent haversine (published spherical formula, mean Earth radius)
const R = 6371008.8;
const D2R = Math.PI / 180;
function havM(a, b) {
  const dLat = (b.lat - a.lat) * D2R;
  const dLon = (b.lon - a.lon) * D2R;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}
function relErr(observed, expected) {
  return Math.abs(observed - expected) / Math.abs(expected);
}

ensureFixtures();
const windFx = JSON.parse(readFileSync(join(FIXTURES, "energy-wind-rose-input.json"), "utf8"));
const vorFx = JSON.parse(readFileSync(join(FIXTURES, "energy-voronoi-input.json"), "utf8"));
const demFx = JSON.parse(readFileSync(join(FIXTURES, "energy-demand-zones.json"), "utf8"));
const corFx = JSON.parse(readFileSync(join(FIXTURES, "energy-corridors.json"), "utf8"));
const terFx = JSON.parse(readFileSync(join(FIXTURES, "energy-terrain.json"), "utf8"));

const { lib } = await importLib();
console.log(`energy verify: fixtures loaded, runtime import ok\n`);

// ---------------- A. solar geometry (NOAA anchors and bounds) ----------------
{
  const declFeb = lib.solarDeclinationDeg("2024-02-11T00:00:00Z");
  const declNov = lib.solarDeclinationDeg("2024-11-03T00:00:00Z");
  const eqFeb = lib.equationOfTimeMinutes("2024-02-11T00:00:00Z");
  const eqNov = lib.equationOfTimeMinutes("2024-11-03T00:00:00Z");
  check("declination Feb 11 in NOAA band [-14.7, -13.6] deg", declFeb >= -14.7 && declFeb <= -13.6, String(declFeb));
  check("declination Nov 3 in NOAA band [-15.7, -14.6] deg", declNov >= -15.7 && declNov <= -14.6, String(declNov));
  check("equation of time Feb 11 in NOAA band [-14.9, -13.5] min", eqFeb >= -14.9 && eqFeb <= -13.5, String(eqFeb));
  check("equation of time Nov 3 in NOAA band [15.8, 16.9] min", eqNov >= 15.8 && eqNov <= 16.9, String(eqNov));

  const noonPos = lib.solarPosition("2024-03-20T07:39:30Z", 24.86, 67.0);
  check(
    "Karachi equinox solar noon zenith in [24.0, 25.9] deg",
    noonPos.solarZenithDeg >= 24.0 && noonPos.solarZenithDeg <= 25.9,
    String(noonPos.solarZenithDeg)
  );
  check(
    "Karachi equinox solar noon azimuth in [178.4, 181.6] deg",
    noonPos.solarAzimuthDeg >= 178.4 && noonPos.solarAzimuthDeg <= 181.6,
    String(noonPos.solarAzimuthDeg)
  );
  const midnightPos = lib.solarPosition("2024-03-20T00:00:00Z", 24.86, 67.0);
  check("Karachi midnight sun below horizon", !midnightPos.sunUp && midnightPos.solarZenithDeg > 90, String(midnightPos.solarZenithDeg));

  const amLow = lib.airMassKastenYoung(24.8);
  check("air mass at zenith 24.8 deg in [1.05, 1.15]", amLow !== null && amLow >= 1.05 && amLow <= 1.15, String(amLow));
  const amZen = lib.airMassKastenYoung(0);
  check("air mass at zenith 0 deg in [0.999, 1.001]", amZen !== null && amZen >= 0.999 && amZen <= 1.001, String(amZen));
  check("air mass null below horizon (zenith 95)", lib.airMassKastenYoung(95) === null, String(lib.airMassKastenYoung(95)));

  const csNoon = lib.clearSkyIrradiance(noonPos.solarZenithDeg);
  check("clear-sky DNI at Karachi noon in [880, 990] W/m2", csNoon.dni >= 880 && csNoon.dni <= 990, String(csNoon.dni));
  check("clear-sky GHI at Karachi noon in [880, 990] W/m2", csNoon.ghi >= 880 && csNoon.ghi <= 990, String(csNoon.ghi));
  check("clear-sky DHI at Karachi noon in [30, 140] W/m2", csNoon.dhi >= 30 && csNoon.dhi <= 140, String(csNoon.dhi));
  const csBelow = lib.clearSkyIrradiance(95);
  check("clear-sky below horizon: honest zeros and sunUp false", !csBelow.sunUp && csBelow.dni === 0 && csBelow.ghi === 0 && csBelow.dhi === 0, JSON.stringify(csBelow));
  const csZen = lib.clearSkyIrradiance(0);
  check("clear-sky DNI at zenith 0 in [940, 975] W/m2", csZen.dni >= 940 && csZen.dni <= 975, String(csZen.dni));
  check("clear-sky GHI at zenith 0 in [1020, 1050] W/m2", csZen.ghi >= 1020 && csZen.ghi <= 1050, String(csZen.ghi));

  const insEq = lib.dailyClearSkyInsolation("2024-03-20", 0, 0, 10);
  check(
    "insolation equator equinox in [7.0, 8.4] kWh/m2/day",
    insEq.totalWhPerM2 / 1000 >= 7.0 && insEq.totalWhPerM2 / 1000 <= 8.4,
    String(insEq.totalWhPerM2)
  );
  check("insolation polar night lat 89.5 Dec is exactly 0", lib.dailyClearSkyInsolation("2024-12-21", 89.5, 0, 10).totalWhPerM2 === 0, "expected 0");
  const insJun = lib.dailyClearSkyInsolation("2024-06-21", 45, 15, 10).totalWhPerM2;
  const insDec = lib.dailyClearSkyInsolation("2024-12-21", 45, 15, 10).totalWhPerM2;
  check("insolation lat 45 June exceeds December", insJun > insDec, `Jun ${insJun} Dec ${insDec}`);
  check("sun up hours equator equinox in [11.8, 12.2] h", insEq.sunUpHours >= 11.8 && insEq.sunUpHours <= 12.2, String(insEq.sunUpHours));
  const noonMin = lib.solarNoonUtcMinutes("2024-03-20", 67.0);
  check("Karachi solar noon UTC minutes in [458.5, 460.5]", noonMin >= 458.5 && noonMin <= 460.5, String(noonMin));
}

// ---------------- B. wind rose on the deterministic fixture ----------------
{
  const rose = lib.buildWindRose(windFx.speeds, windFx.dirs, { sectors: 8, calmThresholdMs: windFx.calmThresholdMs });
  const ne = rose.sectors.find((s) => s.centerDeg === 45);
  const sw = rose.sectors.find((s) => s.centerDeg === 225);
  const e = rose.sectors.find((s) => s.centerDeg === 90);
  check("8-sector NE frequency 8/22 exactly", ne && Math.abs(ne.frequencyPct - (8 / 22) * 100) < 0.01, JSON.stringify(ne));
  check("8-sector SW frequency 8/22 exactly", sw && Math.abs(sw.frequencyPct - (8 / 22) * 100) < 0.01, JSON.stringify(sw));
  check("8-sector E frequency 4/22 exactly", e && Math.abs(e.frequencyPct - (4 / 22) * 100) < 0.01, JSON.stringify(e));
  check(
    "calm count 2 and calmPct 2/22 exactly",
    rose.calmCount === 2 && Math.abs(rose.calmPct - (2 / 22) * 100) < 0.01,
    JSON.stringify({ calmCount: rose.calmCount, calmPct: rose.calmPct })
  );
  check(
    "invalid rows 2 (no direction) and no silent drops",
    rose.invalidCount === 2 && rose.noDirectionCount === 2 && rose.noSpeedCount === 0 && rose.validTotal === 22,
    JSON.stringify({ inv: rose.invalidCount, noDir: rose.noDirectionCount, noSpeed: rose.noSpeedCount, valid: rose.validTotal })
  );
  const sum = rose.sectors.reduce((acc, s) => acc + s.frequencyPct, 0) + rose.calmPct;
  check("sector frequencies plus calm sum to 100 percent", Math.abs(sum - 100) < 1e-9, String(sum));

  const b = lib.buildWindRose([3], [22.5], { sectors: 8 });
  check("boundary 22.5 deg lands in NE with 8 sectors", b.sectors.find((s) => s.centerDeg === 45).count === 1, JSON.stringify(b.sectors.filter((s) => s.count > 0)));

  const r16 = lib.buildWindRose(windFx.speeds, windFx.dirs, { sectors: 16 });
  const ne16 = r16.sectors.find((s) => s.centerDeg === 45);
  check("16-sector span 22.5 deg and NE holds the 45 deg rows", r16.sectorSpanDeg === 22.5 && ne16.count === 8, JSON.stringify({ span: r16.sectorSpanDeg, ne: ne16 }));

  check(
    "per-sector mean speeds exact 6.0 / 4.0 / 2.0",
    Math.abs(ne.meanSpeedMs - 6.0) < 1e-12 && Math.abs(sw.meanSpeedMs - 4.0) < 1e-12 && Math.abs(e.meanSpeedMs - 2.0) < 1e-12,
    JSON.stringify({ ne: ne.meanSpeedMs, sw: sw.meanSpeedMs, e: e.meanSpeedMs })
  );
  const expectedMean = (8 * 6 + 8 * 4 + 4 * 2 + 2 * 0.3) / 22;
  check(
    "overall mean speed (4.0273) and max (6.0)",
    Math.abs(rose.overallMeanSpeedMs - expectedMean) < 1e-9 && rose.overallMaxSpeedMs === 6.0,
    JSON.stringify({ mean: rose.overallMeanSpeedMs, max: rose.overallMaxSpeedMs })
  );
  check("circular mean direction NE sector is 45 deg", Math.abs(ne.meanDirectionDeg - 45) < 0.01, String(ne.meanDirectionDeg));

  let threw = "";
  try {
    lib.buildWindRose([1, 2], [10]);
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("mismatched speed/direction arrays throw verbatim", threw.includes("mismatch"), threw);

  const allNull = lib.buildWindRose(windFx.speeds.map(() => 2), windFx.dirs.map(() => null), { sectors: 8 });
  check(
    "all-null directions: everything invalid, zero frequencies, no crash",
    allNull.invalidCount === 24 && allNull.validTotal === 0 && allNull.sectors.every((s) => s.frequencyPct === 0) && allNull.calmPct === 0,
    JSON.stringify({ inv: allNull.invalidCount, valid: allNull.validTotal })
  );

  threw = "";
  try {
    lib.buildWindRose([1], [10], { sectors: 12 });
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("sectors must be 8 or 16 throws verbatim", threw.includes("8 or 16"), threw);
}

// ---------------- C. Voronoi catchments ----------------
{
  const res = lib.voronoiCatchments(vorFx.sites, vorFx.loads, vorFx.bbox);
  const cellA = res.sites.find((s) => s.name === "A");
  const expectedCorners = [
    [24.84, 66.98],
    [24.87, 66.98],
    [24.87, 67.025],
    [24.84, 67.025],
  ];
  const got = cellA.cellPolygon.map((p) => [p.lat, p.lon]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const exp = [...expectedCorners].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cornersOk =
    got.length === 4 &&
    got.every((g, i) => Math.abs(g[0] - exp[i][0]) < 1e-6 && Math.abs(g[1] - exp[i][1]) < 1e-6);
  check("cell A polygon is the exact expected rectangle", cornersOk, JSON.stringify(got));

  const latMid = (vorFx.bbox.minLat + vorFx.bbox.maxLat) / 2;
  const lonScale = 111320 * Math.cos(latMid * D2R);
  const bboxArea = (vorFx.bbox.maxLon - vorFx.bbox.minLon) * lonScale * (vorFx.bbox.maxLat - vorFx.bbox.minLat) * 110540;
  const areaSum = res.sites.reduce((acc, s) => acc + s.areaM2, 0);
  check("three cells partition the bbox area within 0.1 percent", relErr(areaSum, bboxArea) < 0.001, `sum ${areaSum} bbox ${bboxArea}`);

  // every cell vertex is nearest its own site (ties allowed within 1e-6 m)
  let vertexOk = true;
  for (const site of res.sites) {
    const [ax, ay] = [(site.lon - lonMid(vorFx.bbox)) * lonScale, (site.lat - latMid) * 110540];
    for (const v of site.cellPolygon) {
      const [vx, vy] = [(v.lon - lonMid(vorFx.bbox)) * lonScale, (v.lat - latMid) * 110540];
      let minD = Infinity;
      for (const s2 of res.sites) {
        const [bx, by] = [(s2.lon - lonMid(vorFx.bbox)) * lonScale, (s2.lat - latMid) * 110540];
        minD = Math.min(minD, Math.hypot(vx - bx, vy - by));
      }
      if (Math.hypot(vx - ax, vy - ay) > minD + 1e-6) vertexOk = false;
    }
  }
  check("every cell vertex is nearest (or tied) to its own site", vertexOk, "vertex ownership violated");

  const assigned = res.sites.map((s) => s.name).join(",");
  const aLoad = res.sites.find((s) => s.name === "A").loadIndexes;
  const bLoad = res.sites.find((s) => s.name === "B").loadIndexes;
  const cLoad = res.sites.find((s) => s.name === "C").loadIndexes;
  check(
    "loads assigned to nearest sites (A gets 0,3,4; B gets 1; C gets 2,5)",
    JSON.stringify(aLoad.sort()) === "[0,3,4]" && JSON.stringify(bLoad) === "[1]" && JSON.stringify(cLoad) === "[2,5]",
    JSON.stringify({ assigned, aLoad, bLoad, cLoad })
  );
  check(
    "tie on the A/B bisector reported and resolved to lowest index",
    res.ties >= 1 && res.notes.some((n) => n.includes("equidistant")),
    JSON.stringify({ ties: res.ties, notes: res.notes })
  );

  const withDup = lib.voronoiCatchments([...vorFx.sites, { name: "A2", lat: 24.86, lon: 67.01 }], [], vorFx.bbox);
  check(
    "duplicate site dropped with an honest note",
    withDup.sites.length === 3 && withDup.notes.some((n) => n.includes("duplicate")),
    JSON.stringify(withDup.notes)
  );

  const halves = lib.voronoiCatchments(
    [
      { name: "D", lat: 24.85, lon: 67.01 },
      { name: "E", lat: 24.89, lon: 67.01 },
    ],
    [],
    vorFx.bbox
  );
  const halfArea = bboxArea / 2;
  check(
    "collinear sites split the bbox into equal halves within 0.5 percent",
    halves.sites.length === 2 && relErr(halves.sites[0].areaM2, halfArea) < 0.005 && relErr(halves.sites[1].areaM2, halfArea) < 0.005,
    JSON.stringify(halves.sites.map((s) => s.areaM2))
  );

  let threw = "";
  try {
    lib.voronoiCatchments([], [], vorFx.bbox);
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("empty sites throw verbatim", threw.includes("at least 1 site"), threw);

  threw = "";
  try {
    lib.voronoiCatchments([{ name: "X", lat: 10, lon: 10 }], [], vorFx.bbox);
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("site outside bbox throws verbatim", threw.includes("outside bbox"), threw);
}
function lonMid(bbox) {
  return (bbox.minLon + bbox.maxLon) / 2;
}

// ---------------- D. corridor sinuosity ----------------
{
  const straight = lib.corridorSinuosity(corFx.straight);
  check("straight corridor sinuosity is exactly 1", Math.abs(straight.sinuosity - 1.0) < 1e-12, String(straight.sinuosity));

  const zig = lib.corridorSinuosity(corFx.zigzag);
  const pathExp = havM(corFx.zigzag[0], corFx.zigzag[1]) + havM(corFx.zigzag[1], corFx.zigzag[2]);
  const endExp = havM(corFx.zigzag[0], corFx.zigzag[2]);
  check("zigzag path length matches independent haversine within 1e-6", relErr(zig.pathLengthM, pathExp) < 1e-6, `${zig.pathLengthM} vs ${pathExp}`);
  check("zigzag sinuosity matches independent ratio within 1e-9", Math.abs(zig.sinuosity - pathExp / endExp) < 1e-9, `${zig.sinuosity} vs ${pathExp / endExp}`);

  const loop = lib.corridorSinuosity(corFx.loop);
  check(
    "closed loop sinuosity undefined with honest note",
    loop.sinuosity === null && loop.note.includes("coincident endpoints"),
    JSON.stringify({ sin: loop.sinuosity, note: loop.note })
  );

  let threw = "";
  try {
    lib.corridorSinuosity([{ lat: 24.86, lon: 67.0 }]);
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("single point throws verbatim", threw.includes("at least 2 points"), threw);
}

// ---------------- E. terrain profile ----------------
{
  const ramp = lib.terrainProfile(terFx.line, terFx.rampSamples, { interp: "nearest", steps: 11 });
  check("ramp nearest interpolation returns exact sample elevations at stations", Math.abs(ramp.steps[1].elevM - 110) < 1e-9 && Math.abs(ramp.steps[10].elevM - 200) < 1e-9, JSON.stringify(ramp.steps.map((s) => s.elevM)));
  const grads = ramp.steps.slice(1).map((s) => s.gradientPct);
  check("ramp gradients all equal the first within 1e-9 relative", grads.every((g) => relErr(g, grads[0]) < 1e-9), JSON.stringify(grads));
  const segExp = havM(terFx.rampSamples[0], terFx.rampSamples[1]);
  check("ramp max gradient matches 10 m over independent haversine segment", relErr(ramp.maxGradientPct, (10 / segExp) * 100) < 1e-6, `${ramp.maxGradientPct} vs ${(10 / segExp) * 100} (seg ${segExp})`);

  const step = lib.terrainProfile(terFx.line, terFx.stepSamples, { interp: "nearest", steps: 11 });
  check("planted step flagged at segment 6 exactly", step.maxGradientIndex === 6, String(step.maxGradientIndex));
  check("step gradient matches 40 m over independent haversine segment", relErr(step.maxGradientPct, (40 / segExp) * 100) < 1e-6, `${step.maxGradientPct} vs ${(40 / segExp) * 100}`);
  check("step fixture cumulative up is exactly 130 m", Math.abs(step.cumUpM - 130) < 1e-6, String(step.cumUpM));

  const idw = lib.terrainProfile(terFx.line, [terFx.rampSamples[0], terFx.rampSamples[10]], { interp: "idw", steps: 3 });
  check("idw midpoint between 100 m and 200 m samples is exactly 150 m", Math.abs(idw.steps[1].elevM - 150) < 1e-9, String(idw.steps[1].elevM));

  let threw = "";
  try {
    lib.terrainProfile(terFx.line, []);
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("terrain profile with no samples throws verbatim", threw.includes("at least 1 elevation sample"), threw);

  threw = "";
  try {
    lib.terrainProfile([terFx.line[0]], terFx.rampSamples);
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("terrain profile with a single line point throws verbatim", threw.includes("at least 2 line points"), threw);
}

// ---------------- F. demand proxy zones ----------------
{
  const dem = lib.demandProxyZones(demFx.zones, { loadFactor: demFx.loadFactor, diversityFactor: demFx.diversityFactor });
  const shareSum = dem.zones.reduce((acc, z) => acc + z.sharePct, 0);
  check("population shares sum to 100 percent within 1e-9", Math.abs(shareSum - 100) < 1e-9, String(shareSum));
  const z0 = dem.zones[0];
  const peakExp = (demFx.zones[0].population * demFx.zones[0].perCapitaW * demFx.diversityFactor) / 1000;
  check("zone peak kW matches the documented allocation exactly", relErr(z0.peakKw, peakExp) < 1e-12, `${z0.peakKw} vs ${peakExp}`);
  const mwhExp = (peakExp * demFx.loadFactor * 8760) / 1000;
  check("zone annual MWh matches peak x loadFactor x 8760 exactly", relErr(z0.annualMWh, mwhExp) < 1e-12, `${z0.annualMWh} vs ${mwhExp}`);
  const demZ0 = demFx.zones[0];
  const lat0 = demZ0.polygon[0].lat;
  const lonScale0 = 111320 * Math.cos(lat0 * D2R);
  const xspan = Math.abs(demZ0.polygon[1].lon - demZ0.polygon[0].lon) * lonScale0;
  const yspan = Math.abs(demZ0.polygon[2].lat - demZ0.polygon[1].lat) * 110540;
  const areaExp = xspan * yspan;
  check("zone polygon area matches independent shoelace rectangle within 1e-6", relErr(z0.areaM2, areaExp) < 1e-6, `${z0.areaM2} vs ${areaExp}`);
  check("zone density matches population over area", relErr(z0.densityPerKm2, demZ0.population / (areaExp / 1e6)) < 1e-6, `${z0.densityPerKm2}`);
  const peakSum = dem.zones.reduce((acc, z) => acc + z.peakKw, 0);
  check("totals conserve zone peaks exactly", relErr(dem.totals.peakKw, peakSum) < 1e-12, `${dem.totals.peakKw} vs ${peakSum}`);

  let threw = "";
  try {
    lib.demandProxyZones([{ name: "bad", polygon: demZ0.polygon, population: 0, perCapitaW: 450 }]);
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("non-positive population throws verbatim", threw.includes("population must be a positive"), threw);

  threw = "";
  try {
    lib.demandProxyZones([{ name: "bad", polygon: demZ0.polygon.slice(0, 2), population: 100, perCapitaW: 450 }]);
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("two-vertex polygon throws verbatim", threw.includes("at least 3 vertices"), threw);

  threw = "";
  try {
    lib.demandProxyZones(demFx.zones, { loadFactor: 1.5 });
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("loadFactor above 1 throws verbatim", threw.includes("loadFactor"), threw);
}

// ---------------- G. polygon area helper ----------------
{
  const sq = [
    { lat: 24.86, lon: 67.0 },
    { lat: 24.86, lon: 67.01 },
    { lat: 24.87, lon: 67.01 },
    { lat: 24.87, lon: 67.0 },
  ];
  const lonScale = 111320 * Math.cos(24.86 * D2R);
  const areaExp = 0.01 * lonScale * 0.01 * 110540;
  check("polygonAreaM2 rectangle matches independent area within 1e-6", relErr(lib.polygonAreaM2(sq), areaExp) < 1e-6, `${lib.polygonAreaM2(sq)} vs ${areaExp}`);
}

// ---------------- H. fetcher validation paths (in-process, no network) ----------------
{
  let threw = "";
  try {
    await lib.fetchWindHourly(95, 0, 1);
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("fetchWindHourly rejects out-of-range latitude verbatim", threw.includes("latitude out of range"), threw);

  threw = "";
  try {
    await lib.fetchWindHourly(24.84, 67.01, 8);
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("fetchWindHourly rejects days beyond 7 verbatim", threw.includes("between 1 and 7"), threw);

  threw = "";
  try {
    await lib.fetchElevationProfile({ lat: 24.86, lon: 67.01 }, { lat: 24.9, lon: 67.05 }, 3, "bogus");
  } catch (err) {
    threw = err instanceof Error ? err.message : String(err);
  }
  check("fetchElevationProfile rejects an unknown source verbatim", threw.includes('source must be "auto"'), threw);
}

// ---------------- H2. live USGS 3DEP elevation profile via the route ----------------
// Live upstream calls run through the dev server (Next node runtime with the
// proven node:https family-4 transport); calling them in-process from the
// harness under bun times out because bun's node:https shim ignores the IPv4
// family pinning this egress needs.
{
  const start = { lat: 39.98, lon: -105.28 };
  const end = { lat: 40.02, lon: -105.35 };
  const res = await fetch(
    `${BASE}/api/geoos/energy?tool=terrain&lat1=${start.lat}&lon1=${start.lon}&lat2=${end.lat}&lon2=${end.lon}&count=6&source=usgs-epqs`
  );
  const body = await res.json();
  check("live USGS route profile returns 6 real samples", res.status === 200 && body.samples?.length === 6, JSON.stringify({ status: res.status, err: body.error, n: body.samples?.length }));
  check(
    "live USGS elevations finite and plausible for the Boulder foothills [1200, 3500] m",
    res.status === 200 && (body.samples ?? []).every((s) => Number.isFinite(s.elevM) && s.elevM >= 1200 && s.elevM <= 3500),
    JSON.stringify((body.samples ?? []).map((s) => s.elevM))
  );
  check(
    "live profile total distance matches independent haversine within 1e-6",
    res.status === 200 && relErr(body.profile.totalDistM, havM(start, end)) < 1e-6,
    `${body.profile?.totalDistM} vs ${havM(start, end)}`
  );
  check(
    "live USGS source reported with attribution",
    res.status === 200 && body.source === "usgs-epqs" && String(body.attribution).includes("USGS"),
    JSON.stringify({ source: body.source, attribution: body.attribution, err: body.error })
  );
}

// ---------------- I. live Open-Meteo wind via the route (quota-conditional) ----------------
{
  const res = await fetch(`${BASE}/api/geoos/energy?tool=wind&lat=24.84&lon=67.01&days=1&sectors=8`);
  const body = await res.json();
  if (res.status === 200) {
    check("live wind route returns 24 UTC hourly rows for 1 day", body.rose?.rows === 24 && body.rows?.length === 24, JSON.stringify({ rows: body.rows?.length, roseRows: body.rose?.rows }));
    check(
      "live wind series has usable rows and honest null counts",
      body.rows.filter((r) => r.speedMs !== null && r.dirDeg !== null).length > 0 && body.nulls.speed + body.nulls.direction <= 24,
      JSON.stringify(body.nulls)
    );
    check("live wind attribution cites Open-Meteo", String(body.attribution).includes("Open-Meteo"), String(body.attribution));
  } else {
    check("wind route failure surfaces the verbatim upstream error", res.status === 502 && String(body.error).length > 0, JSON.stringify(body).slice(0, 220));
    check("wind upstream error carries the verbatim quota reason or status", /429|Daily API request limit|upstream/.test(String(body.error)), String(body.error).slice(0, 200));
    check("wind upstream error names the upstream host or transport", /open-meteo|upstream|timeout/.test(String(body.error)), String(body.error).slice(0, 200));
  }
}

// ---------------- J. live Open-Meteo elevation via the route (quota-conditional) ----------------
{
  const res = await fetch(
    `${BASE}/api/geoos/energy?tool=terrain&lat1=24.86&lon1=67.01&lat2=24.9&lon2=67.05&count=3&source=open-meteo`
  );
  const body = await res.json();
  if (res.status === 200) {
    check("live Open-Meteo elevation returns 3 finite values", body.samples?.length === 3 && body.samples.every((s) => Number.isFinite(s.elevM)), JSON.stringify(body.samples));
    check("live Open-Meteo elevation attribution cites Copernicus DEM", String(body.attribution).includes("Copernicus"), String(body.attribution));
  } else {
    check("Open-Meteo elevation failure surfaces verbatim (quota path)", /429|Daily API request limit|upstream/.test(String(body.error)), String(body.error).slice(0, 200));
    check("Open-Meteo elevation error names the upstream host or transport", /open-meteo|upstream|timeout/.test(String(body.error)), String(body.error).slice(0, 200));
  }
}

// ---------------- K. dev-server route checks ----------------
{
  const cap = await fetch(`${BASE}/api/geoos/energy`);
  const capBody = await cap.json();
  check("route capability JSON advertises the energy app", cap.status === 200 && capBody.app === "energy", JSON.stringify(capBody).slice(0, 120));

  const noonIso = lib.solarNoonUtcIso("2024-03-20", 67.01);
  const libPos = lib.solarPosition(noonIso, 24.86, 67.01);
  const libIns = lib.dailyClearSkyInsolation("2024-03-20", 24.86, 67.01, 10);
  const solRes = await fetch(`${BASE}/api/geoos/energy?tool=solar&lat=24.86&lon=67.01&date=2024-03-20&step=10`);
  const sol = await solRes.json();
  check("route solar zenith matches the lib within 1e-9", solRes.status === 200 && Math.abs(sol.atSolarNoon.zenithDeg - libPos.solarZenithDeg) < 1e-9, JSON.stringify({ route: sol.atSolarNoon?.zenithDeg, lib: libPos.solarZenithDeg }));
  check("route solar insolation matches the lib within 1e-9", Math.abs(sol.insolation.totalWhPerM2 - libIns.totalWhPerM2) < 1e-9, JSON.stringify({ route: sol.insolation?.totalWhPerM2, lib: libIns.totalWhPerM2 }));

  const bad = await fetch(`${BASE}/api/geoos/energy?tool=solar&lat=95&lon=0`);
  const badBody = await bad.json();
  check("route solar rejects bad lat with verbatim 400", bad.status === 400 && String(badBody.error).includes("lat out of range"), JSON.stringify(badBody));

  const terrRes = await fetch(`${BASE}/api/geoos/energy?tool=terrain&lat1=39.98&lon1=-105.28&lat2=40.0&lon2=-105.31&count=4&source=usgs-epqs`);
  const terr = await terrRes.json();
  check(
    "route terrain 4-point USGS profile matches the lib profile distance",
    terrRes.status === 200 && terr.profile?.steps?.length === 4 && terr.source === "usgs-epqs" && relErr(terr.profile.totalDistM, havM({ lat: 39.98, lon: -105.28 }, { lat: 40.0, lon: -105.31 })) < 1e-6,
    JSON.stringify({ status: terrRes.status, source: terr.source, n: terr.profile?.steps?.length, err: terr.error })
  );

  const windRes = await fetch(`${BASE}/api/geoos/energy?tool=wind&lat=24.84&lon=67.01&days=1&sectors=8`);
  const windBody = await windRes.json();
  const windOk = (windRes.status === 200 && windBody.rose?.rows === 24) || (windRes.status === 502 && /429|Daily API request limit/.test(String(windBody.error)));
  check(
    "route wind returns a real rose or surfaces the verbatim upstream quota error",
    windOk,
    JSON.stringify({ status: windRes.status, rows: windBody.rose?.rows, err: String(windBody.error).slice(0, 120) })
  );

  const vRes = await fetch(`${BASE}/api/geoos/energy`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool: "voronoi", sites: vorFx.sites, loads: vorFx.loads, bbox: vorFx.bbox }),
  });
  const vBody = await vRes.json();
  const latMid2 = (vorFx.bbox.minLat + vorFx.bbox.maxLat) / 2;
  const lonScale2 = 111320 * Math.cos(latMid2 * D2R);
  const bboxArea2 = (vorFx.bbox.maxLon - vorFx.bbox.minLon) * lonScale2 * (vorFx.bbox.maxLat - vorFx.bbox.minLat) * 110540;
  const vSum = (vBody.sites ?? []).reduce((acc, s) => acc + s.areaM2, 0);
  check("route voronoi partitions the bbox within 0.1 percent", vRes.status === 200 && vBody.sites?.length === 3 && relErr(vSum, bboxArea2) < 0.001, JSON.stringify({ status: vRes.status, n: vBody.sites?.length, err: vBody.error }));

  const sRes = await fetch(`${BASE}/api/geoos/energy`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool: "sinuosity", points: corFx.zigzag }),
  });
  const sBody = await sRes.json();
  const sLib = lib.corridorSinuosity(corFx.zigzag);
  check("route sinuosity matches the lib within 1e-12", sRes.status === 200 && Math.abs(sBody.sinuosity - sLib.sinuosity) < 1e-12, JSON.stringify({ route: sBody.sinuosity, lib: sLib.sinuosity }));

  const dRes = await fetch(`${BASE}/api/geoos/energy`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool: "demand", zones: demFx.zones, loadFactor: demFx.loadFactor, diversityFactor: demFx.diversityFactor }),
  });
  const dBody = await dRes.json();
  const dShare = (dBody.zones ?? []).reduce((acc, z) => acc + z.sharePct, 0);
  check("route demand shares sum to 100 percent", dRes.status === 200 && Math.abs(dShare - 100) < 1e-9, JSON.stringify({ status: dRes.status, share: dShare, err: dBody.error }));

  const uRes = await fetch(`${BASE}/api/geoos/energy`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool: "bogus" }),
  });
  const uBody = await uRes.json();
  check("route POST unknown tool is a verbatim 400", uRes.status === 400 && String(uBody.error).includes("unknown tool"), JSON.stringify(uBody));

  const jRes = await fetch(`${BASE}/api/geoos/energy`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "this is not json" });
  const jBody = await jRes.json();
  check("route POST invalid JSON is a verbatim 400", jRes.status === 400 && String(jBody.error).includes("invalid JSON"), JSON.stringify(jBody));

  const eRes = await fetch(`${BASE}/api/geoos/energy`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tool: "voronoi", sites: [] }),
  });
  const eBody = await eRes.json();
  check("route POST empty sites is a verbatim 400", eRes.status === 400 && String(eBody.error).includes("non-empty"), JSON.stringify(eBody));
}

console.log(failures === 0 ? `\nALL PASS (${idx}/${NN})` : `\n${failures} CHECK(S) FAILED (${idx}/${NN})`);
process.exit(failures === 0 ? 0 : 1);
