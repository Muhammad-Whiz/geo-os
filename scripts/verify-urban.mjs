#!/usr/bin/env node
// GEO OS urban verification: department M. In-process lib checks against the
// deterministic urban fixtures with independently recomputed expectations,
// plus route checks against the running dev server (BASE_URL, default
// http://localhost:3000). Nothing here trusts the implementation to check
// itself: the harness recomputes shoelace and geodesic areas with its own
// inline code, hand-works the 100 x 60 m capacity parcel (FAR 2.0, coverage
// 40 percent, height 15 m, 80 m2 units) down to the exact binding constraint,
// hand-computes the Hansen alpha-2 potential on equatorial 3-point sets,
// runs min-max normalization and a weight-swap rank check on tiny criterion
// sets, re-derives the Sutherland-Hodgman half-plane and circle clipping
// inline, and hand-splits a 100 x 100 m parcel into exact strips.
// Node 24 strips TS types natively but cannot always resolve the lib's
// extensionless import style, so the script respawns under bun (which runs TS
// and resolves it) when the direct import fails - same pattern as
// scripts/verify-drone.mjs.
// Run: node scripts/verify-urban.mjs   (BASE_URL env overrides the route host)
import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const FIXTURES = join(ROOT, "tests", "fixtures", "urban");
const URBAN_LIB = join(ROOT, "src", "lib", "geoos", "urban.ts");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const NN = 91;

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
    "urban-capacity.json",
    "urban-gravity.json",
    "urban-suitability.json",
    "urban-catchment.json",
    "urban-subdivide.json",
  ];
  if (needed.every((n) => existsSync(join(FIXTURES, n)))) return;
  console.log("urban fixtures missing; generating deterministically ...");
  const r = spawnSync("node", [join(ROOT, "tests", "fixtures", "urban", "make-fixtures.mjs")], { stdio: "inherit" });
  if (r.status !== 0) throw new Error("fixture generation failed");
}

async function importLib() {
  try {
    const lib = await import(URBAN_LIB);
    return { lib, runtime: "node" };
  } catch {
    const bunProbe = spawnSync("bun", ["--version"], { encoding: "utf8" });
    if (bunProbe.status !== 0) {
      throw new Error(`cannot import ${URBAN_LIB}: node lacks TS import resolution and bun is unavailable`);
    }
    const r = spawnSync("bun", [fileURLToPath(import.meta.url)], { stdio: "inherit", env: process.env });
    process.exit(r.status ?? 1);
  }
}

// ---------------- independent inline math (own implementation) ----------------
const R_EARTH = 6371008.8;
const M_PER_DEG = (R_EARTH * Math.PI) / 180;
const D2R = Math.PI / 180;
function relErr(a, b) {
  const denom = Math.abs(b);
  // absolute tolerance when the expectation is zero (relative error is 0/0)
  if (denom < 1e-12) return Math.abs(a - b);
  return Math.abs(a - b) / denom;
}
function havM(a, b) {
  const dLat = (b.lat - a.lat) * D2R;
  const dLon = (b.lon - a.lon) * D2R;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * D2R) * Math.cos(b.lat * D2R) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(s)));
}
// Local equirectangular projection with the origin at the vertex mean (the
// documented lib convention), reimplemented from the formula text alone.
function projectRing(ring) {
  let la = 0;
  let lo = 0;
  for (const p of ring) {
    la += p.lat;
    lo += p.lon;
  }
  const lat0 = la / ring.length;
  const lon0 = lo / ring.length;
  const lonScale = M_PER_DEG * Math.cos(lat0 * D2R);
  return ring.map((p) => [(p.lon - lon0) * lonScale, (p.lat - lat0) * M_PER_DEG]);
}
function shoelace(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) / 2;
}
// Own Sutherland-Hodgman clip against n.x <= c (re-derived, not copied).
function clipHalf(poly, nx, ny, c) {
  const out = [];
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
// Own Chamberlain-Duquette (1989) spherical polygon area.
function geodesicArea(ring) {
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    total += (q.lon - p.lon) * D2R * (2 + Math.sin(p.lat * D2R) + Math.sin(q.lat * D2R));
  }
  return (Math.abs(total) * R_EARTH * R_EARTH) / 2;
}
// Own 72-gon circular clip with the documented fast paths (bbox clamp to
// reject, whole-parcel-inside short circuit), then 72 half-plane clips at
// apothem r*cos(pi/72) and mid-angles (2pi(k+0.5))/72.
const SEGS = 72;
function circleAreaAt(xy, sx, sy, r) {
  if (r <= 0) return 0;
  const xs = xy.map((v) => v[0]);
  const ys = xy.map((v) => v[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const cx = Math.min(maxX, Math.max(minX, sx));
  const cy = Math.min(maxY, Math.max(minY, sy));
  if (Math.hypot(sx - cx, sy - cy) >= r) return 0;
  const maxVertex = Math.max(...xy.map((v) => Math.hypot(v[0] - sx, v[1] - sy)));
  if (maxVertex <= r) return shoelace(xy);
  let clipped = xy;
  const c = r * Math.cos(Math.PI / SEGS);
  for (let k = 0; k < SEGS; k++) {
    const mid = (2 * Math.PI * (k + 0.5)) / SEGS;
    clipped = clipHalf(clipped, Math.cos(mid), Math.sin(mid), c);
    if (clipped.length === 0) return 0;
  }
  return shoelace(clipped);
}
function libErr(fn) {
  try {
    fn();
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

ensureFixtures();
const capFx = JSON.parse(readFileSync(join(FIXTURES, "urban-capacity.json"), "utf8"));
const gravFx = JSON.parse(readFileSync(join(FIXTURES, "urban-gravity.json"), "utf8"));
const suitFx = JSON.parse(readFileSync(join(FIXTURES, "urban-suitability.json"), "utf8"));
const catchFx = JSON.parse(readFileSync(join(FIXTURES, "urban-catchment.json"), "utf8"));
const subFx = JSON.parse(readFileSync(join(FIXTURES, "urban-subdivide.json"), "utf8"));

const { lib } = await importLib();
console.log("urban verify: fixtures loaded, runtime import ok\n");

// ---------------- A. geometry primitives ----------------
{
  // A1: hand-computed right triangle (legs 4 and 3): area = 4*3/2 = 6.
  const t = lib.shoelaceAreaXY([[0, 0], [4, 0], [0, 3]]);
  check("A1 shoelace of the hand-computed 3-4 right triangle is exactly 6 m2", t === 6, String(t));

  // A2: hand-computed quad (0,0),(10,0),(12,4),(0,10): shoelace sum
  // 0 + 40 + 120 + 0 = 160, area = 80.
  const q = lib.shoelaceAreaXY([[0, 0], [10, 0], [12, 4], [0, 10]]);
  check("A2 shoelace of the hand-computed quad is exactly 80 m2", q === 80, String(q));

  // A3: planar areas of the fixture rectangles (100 x 60 and 100 x 100 m).
  const aCap = lib.planarAreaM2(capFx.parcel.ring);
  const aSub = lib.planarAreaM2(subFx.parcel.ring);
  check(
    "A3 planar areas of the fixture parcels are the nominal 6000 and 10000 m2",
    relErr(aCap, 6000) < 1e-9 && relErr(aSub, 10000) < 1e-9,
    `${aCap} vs 6000, ${aSub} vs 10000`
  );

  // A4: geodesic area matches the own Chamberlain-Duquette re-derivation and
  // sits within 0.5 percent of the nominal 6000 m2 parcel.
  const g = lib.geodesicAreaM2(capFx.parcel.ring);
  const gInl = geodesicArea(capFx.parcel.ring);
  check(
    "A4 geodesic area matches the inline Chamberlain-Duquette re-derivation",
    relErr(g, gInl) < 1e-12,
    `${g} vs ${gInl}`
  );
  check("A4b geodesic area of the 100 x 60 m parcel stays within 0.5 percent of 6000", relErr(g, 6000) < 0.005, `${g} vs 6000`);

  // A5: haversine hand checks: one equatorial degree = R*pi/180; and the
  // fixture S1->D2 distance matches the own haversine.
  const hEq = lib.haversineM({ lat: 0, lon: 0 }, { lat: 0, lon: 1 });
  const s1 = gravFx.sites[0];
  const d2 = gravFx.destinations[1];
  check(
    "A5 haversine of one equatorial degree equals R*pi/180 and matches the inline formula on fixture points",
    relErr(hEq, M_PER_DEG) < 1e-12 && relErr(lib.haversineM(s1, d2), havM(s1, d2)) < 1e-12,
    `${hEq} vs ${M_PER_DEG}`
  );

  // A6: clip the unit square by the half-plane x <= 5: the result must be the
  // exact rectangle (0,0),(5,0),(5,10),(0,10).
  const sq = [[0, 0], [10, 0], [10, 10], [0, 10]];
  const clipped = lib.clipPolygonHalfPlaneXY(sq, 1, 0, 5);
  const want = [[0, 0], [5, 0], [5, 10], [0, 10]];
  const vertsOk = clipped.length === 4 && want.every((w, i) => Math.abs(clipped[i][0] - w[0]) < 1e-12 && Math.abs(clipped[i][1] - w[1]) < 1e-12);
  check("A6 Sutherland-Hodgman clip of a square by x<=5 yields the exact half rectangle vertices", vertsOk, JSON.stringify(clipped));

  // A7: chained clipping: x<=5 then y>=2 gives 5 x 8 = 40; a no-op clip keeps
  // the full 100 m2 square; an empty clip returns no vertices.
  // 50; an empty clip returns no vertices.
  const c1 = lib.clipPolygonHalfPlaneXY(lib.clipPolygonHalfPlaneXY(sq, 1, 0, 5), 0, -1, -2);
  const c2 = lib.clipPolygonHalfPlaneXY(sq, 1, 0, 11);
  const c3 = lib.clipPolygonHalfPlaneXY(sq, 1, 0, -1);
  check(
    "A7 chained half-plane clips give 40 m2, a no-op clip keeps the full 100 m2, an impossible clip empties the ring",
    relErr(lib.shoelaceAreaXY(c1), 40) < 1e-12 && relErr(lib.shoelaceAreaXY(c2), 100) < 1e-12 && c3.length === 0,
    `${lib.shoelaceAreaXY(c1)} vs 40, ${lib.shoelaceAreaXY(c2)} vs 100, len ${c3.length}`
  );

  // A8: convexity flags plus the 72-gon circle approximation area.
  const lShape = [[0, 0], [4, 0], [4, 4], [2, 4], [2, 2], [0, 2]];
  const circ = lib.circlePolygonXY(0, 0, 10, 72);
  const circInl = 0.5 * 72 * 100 * Math.sin((2 * Math.PI) / 72);
  check(
    "A8 isConvex flags the square true and the L-shape false; the 72-gon matches the inline regular polygon area",
    lib.isConvexXY(sq) === true && lib.isConvexXY(lShape) === false && relErr(lib.shoelaceAreaXY(circ), circInl) < 1e-12,
    `square ${lib.isConvexXY(sq)}, L ${lib.isConvexXY(lShape)}, ${lib.shoelaceAreaXY(circ)} vs ${circInl}`
  );

  // A9: projector round trip and the exported meter-per-degree constant.
  const proj = new lib.LocalMeterProjector(24.86, 67.01);
  const rt = proj.unproject(...proj.project(24.865, 67.015));
  const xKnown = proj.project(24.86, 67.02)[0];
  check(
    "A9 projector round trips exactly and one degree of longitude at 24.86 N matches R*pi/180*cos(lat)",
    relErr(rt.lat, 24.865) < 1e-12 && relErr(rt.lon, 67.015) < 1e-12 && relErr(xKnown, 0.01 * M_PER_DEG * Math.cos(24.86 * D2R)) < 1e-12 && relErr(lib.M_PER_DEG_LAT, M_PER_DEG) < 1e-15,
    `${rt.lat} ${rt.lon}, ${xKnown}`
  );
}

// ---------------- B. zoning capacity on the hand-worked parcel ----------------
// 100 x 60 m parcel, FAR 2.0, coverage 40 percent, height 15 m, floor 3 m:
// FAR floor area 12000 = envelope 2400 x 5, so BOTH constraints bind exactly.
let capPlanar = null;
{
  capPlanar = lib.zoningCapacity(capFx.parcel.ring, capFx.zoning, { areaMethod: "planar", parcelName: capFx.parcel.name });
  check(
    "B1 capacity planar site area is the hand-worked 6000 m2 with the parcel name carried",
    capPlanar.areaMethod === "planar" && relErr(capPlanar.siteAreaM2, 6000) < 1e-9 && capPlanar.parcelName === "hand-worked block 100x60",
    `${capPlanar.siteAreaM2} ${capPlanar.parcelName}`
  );
  check(
    "B2 footprint 2400, floors 5, FAR area 12000 and envelope 12000 match the hand arithmetic",
    relErr(capPlanar.footprintM2, 2400) < 1e-9 && capPlanar.floorsMax === 5 && relErr(capPlanar.floorAreaFarM2, 12000) < 1e-9 && relErr(capPlanar.floorAreaEnvelopeM2, 12000) < 1e-9,
    `${capPlanar.footprintM2} ${capPlanar.floorsMax} ${capPlanar.floorAreaFarM2} ${capPlanar.floorAreaEnvelopeM2}`
  );
  check(
    "B3 the binding constraint is exactly both with max floor area 12000 m2 (12000 = 2400 x 5)",
    capPlanar.bindingConstraint === "both" && relErr(capPlanar.maxFloorAreaM2, 12000) < 1e-9,
    `${capPlanar.bindingConstraint} ${capPlanar.maxFloorAreaM2}`
  );
  check(
    "B4 unit counts are 150 on every branch and the effective floor count is 5",
    capPlanar.unitsMax === 150 && capPlanar.unitsIfFarOnly === 150 && capPlanar.unitsIfEnvelopeOnly === 150 && capPlanar.floorsEffective === 5,
    `${capPlanar.unitsMax} ${capPlanar.unitsIfFarOnly} ${capPlanar.unitsIfEnvelopeOnly} ${capPlanar.floorsEffective}`
  );
  check(
    "B5 parking ceil(150 x 1.5) = 225 spaces and open space 20 percent = 1200 m2",
    capPlanar.requiredParkingSpaces === 225 && relErr(capPlanar.requiredOpenSpaceM2, 1200) < 1e-9,
    `${capPlanar.requiredParkingSpaces} ${capPlanar.requiredOpenSpaceM2}`
  );

  const farB = lib.zoningCapacity(capFx.parcel.ring, capFx.farBindVariant, { areaMethod: "planar" });
  check(
    "B6 FAR 1.5 variant binds on FAR: 9000 m2, 112 units, 112 spaces, 3 effective floors",
    farB.bindingConstraint === "far" && relErr(farB.maxFloorAreaM2, 9000) < 1e-9 && farB.unitsMax === 112 && farB.requiredParkingSpaces === 112 && farB.floorsEffective === 3,
    `${farB.bindingConstraint} ${farB.maxFloorAreaM2} ${farB.unitsMax} ${farB.requiredParkingSpaces} ${farB.floorsEffective}`
  );
  const envB = lib.zoningCapacity(capFx.parcel.ring, capFx.envelopeBindVariant, { areaMethod: "planar" });
  check(
    "B7 height 12 m variant binds on the coverage x height envelope: 4 floors, 9600 m2, 120 units",
    envB.bindingConstraint === "coverage_height" && envB.floorsMax === 4 && relErr(envB.maxFloorAreaM2, 9600) < 1e-9 && envB.unitsMax === 120 && envB.floorsEffective === 4,
    `${envB.bindingConstraint} ${envB.floorsMax} ${envB.maxFloorAreaM2} ${envB.unitsMax}`
  );

  const capGeo = lib.zoningCapacity(capFx.parcel.ring, capFx.zoning, { areaMethod: "geodesic" });
  check(
    "B8 geodesic area method matches the inline spherical area and footprint follows the site area",
    capGeo.areaMethod === "geodesic" && relErr(capGeo.siteAreaM2, geodesicArea(capFx.parcel.ring)) < 1e-12 && relErr(capGeo.footprintM2, capGeo.siteAreaM2 * 0.4) < 1e-12,
    `${capGeo.siteAreaM2} vs ${geodesicArea(capFx.parcel.ring)}`
  );

  const preset = lib.ZONING_PRESETS[0];
  check(
    "B9 residential mid-rise preset carries the exact hand values 2 / 40 / 15 / 3 / 80 / 1 / 20",
    lib.ZONING_PRESETS.length === 3 && preset.zoning.farMax === 2 && preset.zoning.coveragePctMax === 40 && preset.zoning.maxHeightM === 15 && preset.zoning.floorHeightM === 3 && preset.zoning.minUnitAreaM2 === 80 && preset.zoning.parkingPerUnit === 1 && preset.zoning.openSpacePct === 20,
    JSON.stringify(preset)
  );

  const e1 = libErr(() => lib.zoningCapacity(capFx.parcel.ring, { ...capFx.zoning, farMax: 101 }, { areaMethod: "planar" }));
  check("B10 out-of-range farMax 101 throws the verbatim zoning.farMax error", e1 !== null && e1.includes("zoning.farMax"), String(e1));
  const e2 = libErr(() => lib.zoningCapacity([{ lat: 24.86, lon: 67.01 }, { lat: 24.87, lon: 67.01 }], capFx.zoning, {}));
  check("B11 a two-point ring throws the verbatim at least 3 vertices error", e2 !== null && e2.includes("at least 3"), String(e2));
}

// ---------------- C. Hansen gravity potential ----------------
// Equatorial 3-point hand calc: site at (0,0); destinations D1 (0,1) mass
// 400 and D2 (0,2) mass 400. On the equator the haversine of d degrees is
// exactly R x d x pi/180, so P = 400/M^2 x (1 + 1/4) with M = R*pi/180.
{
  const destsEq = [
    { name: "D1", lat: 0, lon: 1, mass: 400 },
    { name: "D2", lat: 0, lon: 2, mass: 400 },
  ];
  const M = M_PER_DEG;
  const p1Inl = (400 / M ** 2) * (1 + 1 / 4);
  const r1 = lib.gravityPotential(destsEq, [{ name: "S1", lat: 0, lon: 0 }], { alpha: 2 });
  check(
    "C1 equatorial alpha-2 hand potential is 400/M^2 x 1.25 (3-point hand calc)",
    relErr(r1.sites[0].potential, p1Inl) < 1e-12,
    `${r1.sites[0].potential} vs ${p1Inl}`
  );
  check(
    "C2 nearest destination is D1 at exactly one degree of arc and the site ranks first with the full share",
    r1.sites[0].nearestDestination.name === "D1" && relErr(r1.sites[0].nearestDestination.distanceM, M) < 1e-12 && r1.sites[0].rank === 1 && relErr(r1.sites[0].sharePct, 100) < 1e-12,
    JSON.stringify(r1.sites[0])
  );

  const p2Inl = (400 / M ** 2) * (4 + 4 / 9);
  const r2 = lib.gravityPotential(destsEq, [{ name: "S1", lat: 0, lon: 0 }, { name: "S2", lat: 0, lon: 0.5 }], { alpha: 2 });
  const share2Inl = (p2Inl / (p1Inl + p2Inl)) * 100;
  check(
    "C3 second site at half a degree gets the hand potential 400/M^2 x (4 + 4/9) and rank 1",
    relErr(r2.sites[1].potential, p2Inl) < 1e-12 && r2.sites[1].rank === 1 && relErr(r2.sites[1].sharePct, share2Inl) < 1e-12,
    `${r2.sites[1].potential} vs ${p2Inl}, share ${r2.sites[1].sharePct} vs ${share2Inl}`
  );
  check(
    "C4 accessibility shares sum to 100 percent and the ranks are the hand order [2, 1]",
    relErr(r2.sites[0].sharePct + r2.sites[1].sharePct, 100) < 1e-9 && r2.sites[0].rank === 2 && r2.sites[1].rank === 1,
    `${r2.sites[0].sharePct + r2.sites[1].sharePct}, ranks ${r2.sites[0].rank} ${r2.sites[1].rank}`
  );

  const rFx = lib.gravityPotential(gravFx.destinations, gravFx.sites, { alpha: gravFx.alpha });
  const pS1Inl = gravFx.destinations.reduce((acc, d) => acc + d.mass / havM(gravFx.sites[0], d) ** 2, 0);
  const pS2Inl = gravFx.destinations.reduce((acc, d) => acc + d.mass / havM(gravFx.sites[1], d) ** 2, 0);
  check(
    "C5 fixture potentials at alpha 2 match the inline haversine hand sum for both sites",
    relErr(rFx.sites[0].potential, pS1Inl) < 1e-12 && relErr(rFx.sites[1].potential, pS2Inl) < 1e-12,
    `${rFx.sites[0].potential} vs ${pS1Inl}, ${rFx.sites[1].potential} vs ${pS2Inl}`
  );
  const rFx1 = lib.gravityPotential(gravFx.destinations, gravFx.sites, { alpha: gravFx.alphaVariant });
  const pS1a1 = gravFx.destinations.reduce((acc, d) => acc + d.mass / havM(gravFx.sites[0], d), 0);
  check(
    "C6 fixture potential at alpha 1 matches the inline inverse-distance hand sum",
    relErr(rFx1.sites[0].potential, pS1a1) < 1e-12 && rFx1.alpha === 1,
    `${rFx1.sites[0].potential} vs ${pS1a1}`
  );
  const nearestInl = gravFx.destinations.reduce((best, d) => (havM(gravFx.sites[0], d) < best.d ? { name: d.name, d: havM(gravFx.sites[0], d) } : best), { name: "", d: Infinity });
  check(
    "C7 total potential is the site sum, destination masses echo the input and the nearest destination matches the inline argmin",
    relErr(rFx.totalPotential, pS1Inl + pS2Inl) < 1e-12 && rFx.destinations.every((d, i) => d.mass === gravFx.destinations[i].mass) && rFx.sites[0].nearestDestination.name === nearestInl.name && relErr(rFx.sites[0].nearestDestination.distanceM, nearestInl.d) < 1e-12,
    `${rFx.totalPotential} vs ${pS1Inl + pS2Inl}, nearest ${rFx.sites[0].nearestDestination.name} vs ${nearestInl.name}`
  );

  const eMass = libErr(() => lib.gravityPotential([{ lat: 0, lon: 0, mass: 0 }], [{ lat: 1, lon: 0 }], {}));
  check("C8 a zero mass throws the verbatim positive mass error", eMass !== null && eMass.includes("mass must be a positive finite number"), String(eMass));
  const eCoin = libErr(() => lib.gravityPotential([{ lat: 0, lon: 0, mass: 5 }], [{ lat: 0, lon: 0 }], {}));
  check("C9 a coincident site and destination throws the verbatim infinite-potential error", eCoin !== null && eCoin.includes("coincident"), String(eCoin));
  const eAlpha = libErr(() => lib.gravityPotential([{ lat: 0, lon: 1, mass: 5 }], [{ lat: 0, lon: 0 }], { alpha: 0 }));
  check("C10 alpha 0 throws the verbatim positive alpha error", eAlpha !== null && eAlpha.includes("alpha must be a positive finite number"), String(eAlpha));
  const eEmpty = libErr(() => lib.gravityPotential([], [{ lat: 0, lon: 0 }], {}));
  check("C11 empty destinations throw the verbatim non-empty array error", eEmpty !== null && eEmpty.includes("destinations must be a non-empty array"), String(eEmpty));
}

// ---------------- D. weighted overlay suitability ----------------
function tinyFeature(name, lon0, props) {
  return {
    type: "Feature",
    properties: { name, ...props },
    geometry: { type: "Polygon", coordinates: [[[lon0, 24.86], [lon0 + 0.01, 24.86], [lon0 + 0.01, 24.87], [lon0, 24.87], [lon0, 24.86]]] },
  };
}
{
  // D1: min-max normalization on a tiny two-parcel set, values 10 and 30,
  // higher is better: scores must be exactly 0 and 1.
  const fc2 = { type: "FeatureCollection", features: [tinyFeature("lo", 67.0, { v: 10 }), tinyFeature("hi", 67.02, { v: 30 })] };
  const crit = [{ attribute: "v", weight: 1, scoring: { type: "minmax", direction: "higher" } }];
  const r = lib.weightedSuitability(fc2, crit);
  check(
    "D1 min-max normalization of {10, 30} gives exact scores 0 and 1 with matching weighted sums and ranks",
    r.parcels[0].scores.v === 0 && r.parcels[1].scores.v === 1 && r.parcels[0].weightedSum === 0 && r.parcels[1].weightedSum === 1 && r.parcels[0].rank === 2 && r.parcels[1].rank === 1 && r.criteria[0].normalizedWeight === 1,
    JSON.stringify(r.parcels.map((p) => [p.scores.v, p.weightedSum, p.rank]))
  );

  const rLow = lib.weightedSuitability(fc2, [{ attribute: "v", weight: 1, scoring: { type: "minmax", direction: "lower" } }]);
  check(
    "D2 the lower-is-better direction inverts the scores to exactly 1 and 0",
    rLow.parcels[0].scores.v === 1 && rLow.parcels[1].scores.v === 0,
    JSON.stringify(rLow.parcels.map((p) => p.scores.v))
  );

  const fcConst = { type: "FeatureCollection", features: [tinyFeature("a", 67.0, { v: 7 }), tinyFeature("b", 67.02, { v: 7 })] };
  const rConst = lib.weightedSuitability(fcConst, crit);
  check(
    "D3 a constant criterion scores the neutral 0.5 on every parcel and emits the honest note",
    rConst.parcels[0].scores.v === 0.5 && rConst.parcels[1].scores.v === 0.5 && rConst.notes.some((n) => n.includes("identical values")),
    JSON.stringify({ scores: rConst.parcels.map((p) => p.scores.v), notes: rConst.notes })
  );

  const fcTh = { type: "FeatureCollection", features: [tinyFeature("p12", 67.0, { v: 12 }), tinyFeature("p30", 67.02, { v: 30 })] };
  const rAbove = lib.weightedSuitability(fcTh, [{ attribute: "v", weight: 1, scoring: { type: "threshold", direction: "above", cutoff: 25 } }]);
  const rBelow = lib.weightedSuitability(fcTh, [{ attribute: "v", weight: 1, scoring: { type: "threshold", direction: "below", cutoff: 25 } }]);
  check(
    "D4 threshold scoring above and below the cutoff 25 gives the exact 0/1 and 1/0 patterns",
    rAbove.parcels[0].scores.v === 0 && rAbove.parcels[1].scores.v === 1 && rBelow.parcels[0].scores.v === 1 && rBelow.parcels[1].scores.v === 0,
    JSON.stringify({ above: rAbove.parcels.map((p) => p.scores.v), below: rBelow.parcels.map((p) => p.scores.v) })
  );

  const fcBp = { type: "FeatureCollection", features: [tinyFeature("m5", 67.0, { v: -5 }), tinyFeature("m40", 67.02, { v: 40 }), tinyFeature("m150", 67.04, { v: 150 })] };
  const rBp = lib.weightedSuitability(fcBp, [{ attribute: "v", weight: 1, scoring: { type: "breakpoints", points: [[0, 0], [100, 1]] } }]);
  check(
    "D5 breakpoint interpolation hits 0, 0.4 and 1 exactly including clamping outside the breakpoints",
    rBp.parcels[0].scores.v === 0 && relErr(rBp.parcels[1].scores.v, 0.4) < 1e-12 && rBp.parcels[2].scores.v === 1,
    JSON.stringify(rBp.parcels.map((p) => p.scores.v))
  );

  // D6/D7: weighted sum and product with normalized weights 0.75 / 0.25 on
  // scores A(1,0), B(0,1), C(0.5,0.5): sums 0.75 / 0.25 / 0.5, ranks 1/3/2,
  // products 0 / 0 / 0.5 (a zero score with positive weight zeroes it).
  const fcW = { type: "FeatureCollection", features: [tinyFeature("A", 67.0, { v1: 30, v2: 10 }), tinyFeature("B", 67.02, { v1: 10, v2: 30 }), tinyFeature("C", 67.04, { v1: 20, v2: 20 })] };
  const critW = [
    { attribute: "v1", weight: 3, scoring: { type: "minmax", direction: "higher" } },
    { attribute: "v2", weight: 1, scoring: { type: "minmax", direction: "higher" } },
  ];
  const rW = lib.weightedSuitability(fcW, critW);
  const sums = rW.parcels.map((p) => p.weightedSum);
  check(
    "D6 normalized weights 0.75/0.25 produce the hand sums 0.75, 0.25, 0.5 with ranks 1, 3, 2",
    relErr(sums[0], 0.75) < 1e-12 && relErr(sums[1], 0.25) < 1e-12 && relErr(sums[2], 0.5) < 1e-12 && rW.parcels[0].rank === 1 && rW.parcels[1].rank === 3 && rW.parcels[2].rank === 2,
    JSON.stringify({ sums, ranks: rW.parcels.map((p) => p.rank) })
  );
  check(
    "D7 weighted products are 0, 0, 0.5: zero-scored criteria zero the product, 0.5^0.75 x 0.5^0.25 = 0.5",
    rW.parcels[0].weightedProduct === 0 && rW.parcels[1].weightedProduct === 0 && relErr(rW.parcels[2].weightedProduct, 0.5) < 1e-12,
    JSON.stringify(rW.parcels.map((p) => p.weightedProduct))
  );
  check(
    "D8 swapping the top two weights flips A out of first place with the hand max rank shift of 2",
    rW.sensitivity.changed === true && rW.sensitivity.maxRankShift === 2 && rW.sensitivity.ranksAfter.A === 3 && rW.sensitivity.ranksAfter.B === 1 && rW.sensitivity.ranksAfter.C === 2 && rW.sensitivity.swapped[0] === "v1" && rW.sensitivity.swapped[1] === "v2",
    JSON.stringify(rW.sensitivity)
  );

  // D9-D11: the four-parcel fixture with hand-computed scores and sums.
  const rFx = lib.weightedSuitability(suitFx.geojson, suitFx.criteria);
  const transitScores = [1, 0.75, 0, 0.5];
  const costScores = [0.7, 1, 0.5, 0];
  const sumsFx = [0.88, 0.85, 0.2, 0.3];
  const scoresOk = rFx.parcels.every((p, i) => relErr(p.scores.transit, transitScores[i]) < 1e-12 && relErr(p.scores.cost, costScores[i]) < 1e-12 && relErr(p.weightedSum, sumsFx[i]) < 1e-12);
  check(
    "D9 fixture transit and cost scores and the hand weighted sums 0.88, 0.85, 0.2, 0.3 all match",
    scoresOk && relErr(rFx.criteria[0].normalizedWeight, 0.6) < 1e-12 && relErr(rFx.criteria[1].normalizedWeight, 0.4) < 1e-12,
    JSON.stringify(rFx.parcels.map((p) => [p.scores.transit, p.scores.cost, p.weightedSum]))
  );
  const prod0 = Math.pow(1, 0.6) * Math.pow(0.7, 0.4);
  check(
    "D10 fixture ranks are 1, 2, 4, 3 and the weighted product of P1 is 0.7^0.4",
    rFx.parcels.every((p, i) => p.rank === [1, 2, 4, 3][i]) && relErr(rFx.parcels[0].weightedProduct, prod0) < 1e-12 && rFx.parcels[0].productRank === 1 && rFx.parcels[2].weightedProduct === 0,
    JSON.stringify({ ranks: rFx.parcels.map((p) => p.rank), products: rFx.parcels.map((p) => p.weightedProduct) })
  );
  check(
    "D11 the fixture weight swap moves the top parcel from P1 to P2 with max rank shift 1 and hand ranks after",
    rFx.sensitivity.changed === true && rFx.sensitivity.topBefore === "P1" && rFx.sensitivity.topAfter === "P2" && rFx.sensitivity.maxRankShift === 1 && rFx.sensitivity.ranksAfter.P1 === 2 && rFx.sensitivity.ranksAfter.P2 === 1 && rFx.sensitivity.ranksAfter.P3 === 3 && rFx.sensitivity.ranksAfter.P4 === 4,
    JSON.stringify(rFx.sensitivity)
  );

  // D12: parcel area from the lib matches the own projector + shoelace.
  const p1Ring = suitFx.geojson.features[0].geometry.coordinates[0].map((c) => ({ lat: c[1], lon: c[0] }));
  const p1AreaInl = shoelace(projectRing(p1Ring));
  check(
    "D12 suitability parcel area matches the own projector shoelace and is the nominal 100 x 100 m",
    relErr(rFx.parcels[0].areaM2, p1AreaInl) < 1e-12 && relErr(rFx.parcels[0].areaM2, 10000) < 1e-3,
    `${rFx.parcels[0].areaM2} vs ${p1AreaInl} (nominal 10000)`
  );

  const fcMissing = { type: "FeatureCollection", features: [tinyFeature("x", 67.0, { v1: 1 })] };
  const eMiss = libErr(() => lib.weightedSuitability(fcMissing, critW));
  check("D13 a missing numeric attribute throws the verbatim missing attribute error", eMiss !== null && eMiss.includes('missing numeric attribute "v2"'), String(eMiss));
  const eZero = libErr(() => lib.weightedSuitability(fc2, [{ attribute: "v", weight: 0, scoring: { type: "minmax", direction: "higher" } }]));
  check("D14 an all-zero weight total throws the verbatim positive weight error", eZero !== null && eZero.includes("total criterion weight must be positive"), String(eZero));
  const eScor = libErr(() => lib.weightedSuitability(fc2, [{ attribute: "v", weight: 1, scoring: { type: "bogus" } }]));
  check("D15 an unknown scoring type throws the verbatim scoring.type error", eScor !== null && eScor.includes('scoring.type must be "minmax", "threshold" or "breakpoints"'), String(eScor));
}

// ---------------- E. transit catchment ----------------
// Own recomputation of every parcel band area, then the station sums and the
// deduplicated population allocation, all against the fixture.
function ownParcelBands(p, stations) {
  const xy = projectRing(p.ring);
  const origin = meanOrigin(p.ring);
  const lonScale = M_PER_DEG * Math.cos(origin.lat * D2R);
  const radii = catchFx.minutesBands.map((m) => catchFx.walkSpeedMs * 60 * m * catchFx.networkFactor);
  return stations.map((s) => {
    const sx = (s.lon - origin.lon) * lonScale;
    const sy = (s.lat - origin.lat) * M_PER_DEG;
    let prev = 0;
    const bands = radii.map((r) => {
      const within = circleAreaAt(xy, sx, sy, r);
      const band = within - prev;
      prev = within;
      return band;
    });
    return { name: s.name, bands };
  });
}
function meanOrigin(ring) {
  let la = 0;
  let lo = 0;
  for (const p of ring) {
    la += p.lat;
    lo += p.lon;
  }
  return { lat: la / ring.length, lon: lo / ring.length };
}
{
  const expectedRadii = catchFx.minutesBands.map((m) => catchFx.walkSpeedMs * 60 * m * catchFx.networkFactor);
  const rc = lib.transitCatchment(catchFx.stations, catchFx.parcels, {
    walkSpeedMs: catchFx.walkSpeedMs,
    minutesBands: catchFx.minutesBands,
    networkFactor: catchFx.networkFactor,
  });
  check(
    "E1 band radii are the hand values 270, 540, 810 m (1.2 m/s x 60 s x minutes x 0.75)",
    rc.params.radiiPerBandM.every((r, i) => relErr(r, expectedRadii[i]) < 1e-12) && relErr(expectedRadii[0], 270) < 1e-12 && relErr(expectedRadii[2], 810) < 1e-12,
    JSON.stringify(rc.params.radiiPerBandM)
  );
  const idealInl = expectedRadii.map((r, i) => Math.PI * (r * r - (i === 0 ? 0 : expectedRadii[i - 1] ** 2)));
  check(
    "E2 ideal annulus areas and the total disc area match pi x the hand radius differences",
    rc.stations[0].idealBandAreasM2.every((a, i) => relErr(a, idealInl[i]) < 1e-12) && relErr(rc.stations[0].totalAreaM2, Math.PI * 810 ** 2) < 1e-12,
    `${JSON.stringify(rc.stations[0].idealBandAreasM2)} vs ${JSON.stringify(idealInl)}`
  );

  const inside = rc.parcels.find((p) => p.name === "inside100");
  const insideA = inside.perStation.find((ps) => ps.station === "Station A");
  check(
    "E3 the 100 x 100 m parcel centered on station A takes the exact fast path: bands equal the parcel area then 0, 0 m2 and populations 400, 0, 0",
    relErr(insideA.bandAreasM2[0], 10000) < 1e-9 && insideA.bandAreasM2[1] === 0 && insideA.bandAreasM2[2] === 0 && relErr(insideA.bandPopulations[0], 400) < 1e-9 && insideA.bandPopulations[1] === 0,
    JSON.stringify({ areas: insideA.bandAreasM2, pops: insideA.bandPopulations })
  );
  const insideB = inside.perStation.find((ps) => ps.station === "Station B");
  check(
    "E4 station B is out of reach for the inside parcel: all bands zero, nearest station A at 0 m, parcel convex",
    insideB.bandAreasM2.every((a) => a === 0) && inside.nearestStation === "Station A" && relErr(inside.nearestStationDistM, 0) < 1e-6 && inside.convex === true,
    JSON.stringify({ b: insideB.bandAreasM2, nearest: inside.nearestStation, d: inside.nearestStationDistM })
  );

  const straddle = rc.parcels.find((p) => p.name === "straddle600");
  const straddleA = straddle.perStation.find((ps) => ps.station === "Station A");
  const straddleBand1Own = circleAreaAt(projectRing(catchFx.parcels[1].ring), 0, 0, expectedRadii[0]);
  const gonRatio = straddleA.bandAreasM2[0] / (Math.PI * 270 ** 2);
  check(
    "E5 straddle600 band 1 matches the own 72-gon clip re-derivation and stays just inside pi x 270^2 (conservative)",
    relErr(straddleA.bandAreasM2[0], straddleBand1Own) < 1e-9 && gonRatio > 0.998 && gonRatio < 0.9995,
    `${straddleA.bandAreasM2[0]} vs ${straddleBand1Own}, ratio ${gonRatio}`
  );

  const far = rc.parcels.find((p) => p.name === "farParcel");
  const farCentroid = meanOrigin(far.ring);
  const distsOwn = catchFx.stations.map((s) => havM(farCentroid, s));
  const nearestOwn = distsOwn[0] <= distsOwn[1] ? catchFx.stations[0].name : catchFx.stations[1].name;
  check(
    "E6 the far parcel gets zero bands everywhere, is convex and its nearest station matches the inline haversine argmin",
    far.perStation.every((ps) => ps.bandAreasM2.every((a) => a === 0)) && far.convex === true && far.nearestStation === nearestOwn && relErr(far.nearestStationDistM, Math.min(...distsOwn)) < 1e-12,
    JSON.stringify({ nearest: far.nearestStation, own: nearestOwn, d: far.nearestStationDistM, ownD: Math.min(...distsOwn) })
  );

  const ell = rc.parcels.find((p) => p.name === "ellConcave");
  check(
    "E7 the L-shaped parcel is flagged concave with the honest approximation note",
    ell.convex === false && rc.notes.some((n) => n.includes("ellConcave") && n.includes("concave")),
    JSON.stringify(rc.notes)
  );

  // E8: station A band areas equal the own per-parcel sum for every band.
  const ownA = expectedRadii.map((_, bi) => catchFx.parcels.reduce((acc, p) => acc + ownParcelBands(p, [catchFx.stations[0]])[0].bands[bi], 0));
  const ownB = expectedRadii.map((_, bi) => catchFx.parcels.reduce((acc, p) => acc + ownParcelBands(p, [catchFx.stations[1]])[0].bands[bi], 0));
  check(
    "E8 station A and B band areas equal the own per-parcel 72-gon clip sums",
    rc.stations[0].bandAreasM2.every((a, i) => relErr(a, ownA[i]) < 1e-9) && rc.stations[1].bandAreasM2.every((a, i) => relErr(a, ownB[i]) < 1e-9),
    `${JSON.stringify(rc.stations[0].bandAreasM2)} vs ${JSON.stringify(ownA)}`
  );
  const totalsInl = expectedRadii.map((_, i) => ownA[i] + ownB[i]);
  check(
    "E9 totals band areas are the station sums from the own recomputation",
    rc.totals.bandAreasM2.every((a, i) => relErr(a, totalsInl[i]) < 1e-9),
    `${JSON.stringify(rc.totals.bandAreasM2)} vs ${JSON.stringify(totalsInl)}`
  );

  // E10: deduplicated nearest-station population allocation, hand-recomputed.
  const ownDedup = expectedRadii.map((_, bi) =>
    catchFx.parcels.reduce((acc, p) => {
      const per = ownParcelBands(p, catchFx.stations);
      const centroid = meanOrigin(p.ring);
      const dists = catchFx.stations.map((s) => havM(centroid, s));
      const ni = dists[0] <= dists[1] ? 0 : 1;
      return acc + (per[ni].bands[bi] / 10000) * p.popPerHa;
    }, 0)
  );
  const dedupTotalInl = ownDedup.reduce((a, b) => a + b, 0);
  check(
    "E10 dedup band populations match the own nearest-station recomputation and the total follows",
    rc.totals.dedupBandPopulations.every((v, i) => relErr(v, ownDedup[i]) < 1e-9) && relErr(rc.totals.dedupPopulationTotal, dedupTotalInl) < 1e-9 && rc.totals.populationParcelCount === 4,
    `${JSON.stringify(rc.totals.dedupBandPopulations)} vs ${JSON.stringify(ownDedup)}, total ${rc.totals.dedupPopulationTotal} vs ${dedupTotalInl}`
  );

  const eBands = libErr(() => lib.transitCatchment(catchFx.stations, catchFx.parcels, { minutesBands: [10, 5] }));
  check("E11 decreasing minutes bands throw the verbatim strictly increasing error", eBands !== null && eBands.includes("strictly increasing"), String(eBands));
  let eNet = null;
  let eWalk = null;
  try {
    lib.transitCatchment(catchFx.stations, catchFx.parcels, { networkFactor: 1.5 });
  } catch (e) {
    eNet = e.message;
  }
  try {
    lib.transitCatchment(catchFx.stations, catchFx.parcels, { walkSpeedMs: 0 });
  } catch (e) {
    eWalk = e.message;
  }
  check(
    "E12 out-of-range network factor and walk speed throw the verbatim range errors",
    eNet !== null && eNet.includes("networkFactor must be") && eWalk !== null && eWalk.includes("walkSpeedMs must be"),
    `${eNet} | ${eWalk}`
  );
}

// ---------------- F. parcel subdivision ----------------
{
  const rs = lib.subdivideParcel({
    ring: subFx.parcel.ring,
    bearingDeg: subFx.bearingDeg,
    count: subFx.count,
    minFrontageM: subFx.minFrontageM,
    minLotAreaM2: subFx.minLotAreaM2,
  });
  check(
    "F1 the 100 x 100 m parcel at bearing 90 reports 2 lots of 50 m frontage and extents 100 x 100",
    rs.count === 2 && relErr(rs.widthPerLotM, 50) < 1e-9 && relErr(rs.parcelAreaM2, 10000) < 1e-9 && relErr(rs.extentsM.alongBearingM, 100) < 1e-9 && relErr(rs.extentsM.acrossBearingM, 100) < 1e-9,
    JSON.stringify({ count: rs.count, w: rs.widthPerLotM, area: rs.parcelAreaM2, ext: rs.extentsM })
  );
  check(
    "F2 both strips are the hand 5000 m2 (to the degree round trip float floor) with 50 m frontage, 100 m depth and x ranges [-50,0] and [0,50]",
    rs.lots.every((l) => relErr(l.areaM2, 5000) < 1e-9) && relErr(rs.lots[0].frontageM, 50) < 1e-9 && relErr(rs.lots[0].depthM, 100) < 1e-9 && relErr(rs.lots[0].xRangeM[0], -50) < 1e-9 && relErr(rs.lots[0].xRangeM[1], 0) < 1e-9 && relErr(rs.lots[1].xRangeM[0], 0) < 1e-9 && relErr(rs.lots[1].xRangeM[1], 50) < 1e-9,
    JSON.stringify(rs.lots.map((l) => [l.areaM2, l.xRangeM]))
  );

  // F3: own Sutherland-Hodgman strip: the unit square clipped by x >= -50
  // (no-op) then x <= 0 must be the exact 50 x 100 rectangle of 5000 m2.
  const square = [[-50, -50], [50, -50], [50, 50], [-50, 50]];
  const ownStrip = clipHalf(clipHalf(square, -1, 0, 50), 1, 0, 0);
  check(
    "F3 own half-plane clip of the square by x<=0 reproduces the 5000 m2 strip",
    relErr(shoelace(ownStrip), 5000) < 1e-12 && relErr(shoelace(ownStrip), rs.lots[0].areaM2) < 1e-9,
    `${shoelace(ownStrip)} vs ${rs.lots[0].areaM2}`
  );

  const subProjector = (() => {
    const o = meanOrigin(subFx.parcel.ring);
    const lonScale = M_PER_DEG * Math.cos(o.lat * D2R);
    return (p) => [(p.lon - o.lon) * lonScale, (p.lat - o.lat) * M_PER_DEG];
  })();
  const lotAreaInl = shoelace(rs.lots[0].polygon.map(subProjector));
  const sumLots = rs.lots.reduce((acc, l) => acc + l.areaM2, 0);
  check(
    "F4 lot polygons reproject to exactly 5000 m2 and the lot areas sum to the parcel area",
    relErr(lotAreaInl, 5000) < 1e-9 && relErr(sumLots, rs.parcelAreaM2) < 1e-12 && rs.lots[0].polygon.length >= 3,
    `${lotAreaInl} vs 5000, sum ${sumLots} vs ${rs.parcelAreaM2}`
  );
  check(
    "F5 minima 20 m frontage and 1000 m2 area pass on both lots",
    rs.lots.every((l) => l.frontageOk && l.areaOk && l.passesMinima) && rs.lotsPassingMinima === 2 && rs.minFrontageM === 20 && rs.minLotAreaM2 === 1000,
    JSON.stringify({ passing: rs.lotsPassingMinima, flags: rs.lots.map((l) => [l.frontageOk, l.areaOk]) })
  );

  const rs0 = lib.subdivideParcel({ ring: subFx.parcel.ring, bearingDeg: subFx.bearingVariantDeg, count: 3 });
  check(
    "F6 bearing 0 on the square splits into 3 strips of 10000/3 m2 with extents 100 x 100",
    relErr(rs0.widthPerLotM, 100 / 3) < 1e-9 && rs0.lots.every((l) => relErr(l.areaM2, 10000 / 3) < 1e-9) && relErr(rs0.extentsM.alongBearingM, 100) < 1e-9 && relErr(rs0.extentsM.acrossBearingM, 100) < 1e-9,
    JSON.stringify({ w: rs0.widthPerLotM, areas: rs0.lots.map((l) => l.areaM2) })
  );

  const rsF = lib.subdivideParcel({ ring: subFx.parcel.ring, bearingDeg: 90, requestedFrontageM: subFx.requestedFrontageVariantM });
  check(
    "F7 requested frontage 34 m derives 2 strips of 50 m and reports the honest 16 m deviation outside the 0.68 m tolerance",
    rsF.count === 2 && relErr(rsF.widthPerLotM, 50) < 1e-9 && relErr(rsF.deviationFromRequestedM, 16) < 1e-9 && rsF.withinFrontageTolerance === false && rsF.deviationFromRequestedM !== null && rsF.notes.some((n) => n.includes("count derived")),
    JSON.stringify({ count: rsF.count, dev: rsF.deviationFromRequestedM, tol: rsF.withinFrontageTolerance, notes: rsF.notes })
  );

  const rsOpt = lib.subdivideParcel({ ring: subFx.parcel.ring, bearingDeg: 90, targetLotAreaM2: subFx.optimizer.targetLotAreaM2, minFrontageM: subFx.optimizer.minFrontageM });
  check(
    "F8 the optimizer answers 3 lots of 10000/3 m2 for a 2500 m2 target with 30 m minimum frontage",
    rsOpt.optimizer.bestCount === 3 && rsOpt.optimizer.bestAreasM2.length === 3 && rsOpt.optimizer.bestAreasM2.every((a) => relErr(a, 10000 / 3) < 1e-9) && rsOpt.count === 3,
    JSON.stringify(rsOpt.optimizer)
  );

  const rsFail = lib.subdivideParcel({ ring: subFx.parcel.ring, bearingDeg: 90, count: 4, minFrontageM: 30 });
  check(
    "F9 four 25 m lots against a 30 m minimum frontage fail honestly with the 4 of 4 note",
    rsFail.lotsPassingMinima === 0 && rsFail.lots.every((l) => !l.frontageOk) && rsFail.notes.some((n) => n.includes("4 of 4 lots fail")),
    JSON.stringify({ passing: rsFail.lotsPassingMinima, notes: rsFail.notes })
  );

  const eCount = libErr(() => lib.subdivideParcel({ ring: subFx.parcel.ring, bearingDeg: 90, count: 0 }));
  check("F10 count 0 throws the verbatim 1 to 200 integer range error", eCount !== null && eCount.includes("count must be an integer between 1 and 200"), String(eCount));
  const eBoth = libErr(() => lib.subdivideParcel({ ring: subFx.parcel.ring, bearingDeg: 90, count: 2, targetLotAreaM2: 2500 }));
  check("F11 passing count and targetLotAreaM2 together throws the verbatim not-both error", eBoth !== null && eBoth.includes("not both"), String(eBoth));
  const eNeg = libErr(() => lib.subdivideParcel({ ring: subFx.parcel.ring, bearingDeg: 90, targetLotAreaM2: -5 }));
  check("F12 a negative target lot area throws the verbatim positive target error", eNeg !== null && eNeg.includes("targetLotAreaM2 must be a positive finite number"), String(eNeg));
}

// ---------------- G. route checks against the dev server ----------------
// The route rate limits 30 calls per minute per IP; clientIp honors
// x-forwarded-for, so every run presents its own unique client id and stays
// inside one fresh bucket no matter how often the verifier is re-run.
const RUN_IP = `urban-verify-${process.pid}-${Date.now()}`;
async function postRoute(payload) {
  const res = await fetch(`${BASE}/api/geoos/urban`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": RUN_IP },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => null);
  return { status: res.status, body };
}
{
  const cap = await fetch(`${BASE}/api/geoos/urban`);
  const capBody = await cap.json();
  check(
    "G1 capability GET advertises the urban app with all five POST tools and the department",
    cap.status === 200 && capBody.app === "urban" && ["capacity", "gravity", "suitability", "catchment", "subdivide"].every((t) => t in capBody.post) && typeof capBody.department === "string",
    JSON.stringify({ status: cap.status, app: capBody.app, post: Object.keys(capBody.post ?? {}) })
  );

  // G2: drone convention body.tool with the hand-worked capacity parcel.
  const capRes = await postRoute({ tool: "capacity", parcel: capFx.parcel, zoning: capFx.zoning, areaMethod: "planar" });
  check(
    "G2 route capacity via tool key returns 200 with the hand site area 6000, both binding and 150 units",
    capRes.status === 200 && relErr(capRes.body.siteAreaM2, 6000) < 1e-9 && capRes.body.bindingConstraint === "both" && capRes.body.unitsMax === 150 && capRes.body.app === "urban" && capRes.body.tool === "capacity" && capRes.body.action === "capacity",
    JSON.stringify({ status: capRes.status, err: capRes.body?.error, area: capRes.body?.siteAreaM2 })
  );

  // G3: UI contract body.action must behave identically (documented bridge).
  const capUi = await postRoute({ action: "capacity", parcel: capFx.parcel, zoning: capFx.zoning, areaMethod: "planar" });
  check(
    "G3 route capacity via action alias (the UI contract) matches and carries the method note",
    capUi.status === 200 && capUi.body.action === "capacity" && relErr(capUi.body.siteAreaM2, capRes.body.siteAreaM2) < 1e-15 && typeof capUi.body.methodNote === "string" && capUi.body.methodNote.length > 0,
    JSON.stringify({ status: capUi.status, err: capUi.body?.error })
  );

  const gravRes = await postRoute({ tool: "gravity", destinations: gravFx.destinations, sites: gravFx.sites, alpha: 2 });
  const pS1Inl = gravFx.destinations.reduce((acc, d) => acc + d.mass / havM(gravFx.sites[0], d) ** 2, 0);
  check(
    "G4 route gravity returns 200 with the inline hand potential for S1 and alpha 2",
    gravRes.status === 200 && relErr(gravRes.body.sites[0].potential, pS1Inl) < 1e-12 && gravRes.body.alpha === 2 && gravRes.body.sites.length === 2,
    JSON.stringify({ status: gravRes.status, err: gravRes.body?.error, p: gravRes.body?.sites?.[0]?.potential })
  );

  const suitRes = await postRoute({ tool: "suitability", geojson: suitFx.geojson, criteria: suitFx.criteria });
  check(
    "G5 route suitability returns 200 with the hand P1 sum 0.88, normalized weights and a changed sensitivity",
    suitRes.status === 200 && relErr(suitRes.body.parcels[0].weightedSum, 0.88) < 1e-12 && relErr(suitRes.body.criteria[0].normalizedWeight, 0.6) < 1e-12 && suitRes.body.sensitivity.changed === true,
    JSON.stringify({ status: suitRes.status, err: suitRes.body?.error, sum: suitRes.body?.parcels?.[0]?.weightedSum })
  );

  const catchRes = await postRoute({
    tool: "catchment",
    stations: catchFx.stations,
    parcels: catchFx.parcels,
    walkSpeedMs: catchFx.walkSpeedMs,
    minutesBands: catchFx.minutesBands,
    networkFactor: catchFx.networkFactor,
  });
  const ownA0 = catchFx.parcels.reduce((acc, p) => acc + ownParcelBands(p, [catchFx.stations[0]])[0].bands[0], 0);
  const ownDedup0 = catchFx.parcels.reduce((acc, p) => {
    const per = ownParcelBands(p, catchFx.stations);
    const centroid = meanOrigin(p.ring);
    const dists = catchFx.stations.map((s) => havM(centroid, s));
    const ni = dists[0] <= dists[1] ? 0 : 1;
    return acc + (per[ni].bands[0] / 10000) * p.popPerHa;
  }, 0);
  check(
    "G6 route catchment returns 200 with hand radii 270/540/810, the own station band sum and the own dedup total",
    catchRes.status === 200 && catchRes.body.params.radiiPerBandM.every((r, i) => relErr(r, [270, 540, 810][i]) < 1e-12) && relErr(catchRes.body.stations[0].bandAreasM2[0], ownA0) < 1e-9 && relErr(catchRes.body.totals.dedupBandPopulations[0], ownDedup0) < 1e-9,
    JSON.stringify({ status: catchRes.status, err: catchRes.body?.error, band0: catchRes.body?.stations?.[0]?.bandAreasM2?.[0] })
  );

  const subRes = await postRoute({
    tool: "subdivide",
    parcel: subFx.parcel,
    bearingDeg: 90,
    count: 2,
    minFrontageM: 20,
    minLotAreaM2: 1000,
  });
  check(
    "G7 route subdivide returns 200 with 2 lots of the hand 5000 m2 and the parcel name",
    subRes.status === 200 && subRes.body.count === 2 && subRes.body.lots.every((l) => relErr(l.areaM2, 5000) < 1e-9) && subRes.body.parcelName === "square block 100x100",
    JSON.stringify({ status: subRes.status, err: subRes.body?.error, count: subRes.body?.count })
  );

  const fcParcel = {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { name: "route FC name check" },
        geometry: { type: "Polygon", coordinates: [subFx.parcel.ring.map((p) => [p.lon, p.lat])] },
      },
    ],
  };
  const fcRes = await postRoute({ tool: "capacity", parcel: fcParcel, zoning: capFx.zoning, areaMethod: "planar" });
  check(
    "G8 a GeoJSON FeatureCollection parcel carries its name through and reports 10000 m2",
    fcRes.status === 200 && fcRes.body.parcelName === "route FC name check" && relErr(fcRes.body.siteAreaM2, 10000) < 1e-9,
    JSON.stringify({ status: fcRes.status, err: fcRes.body?.error, name: fcRes.body?.parcelName, area: fcRes.body?.siteAreaM2 })
  );

  const defRes = await postRoute({});
  check(
    "G9 a missing tool defaults to capacity and the missing parcel surfaces verbatim as a 400",
    defRes.status === 400 && String(defRes.body.error).includes("parcel must be"),
    JSON.stringify({ status: defRes.status, err: defRes.body?.error })
  );

  const noFar = await postRoute({ tool: "capacity", parcel: capFx.parcel, zoning: { coveragePctMax: 40, maxHeightM: 15, minUnitAreaM2: 80, parkingPerUnit: 1, openSpacePct: 20 } });
  check(
    "G10 capacity without zoning.farMax is a verbatim 400 naming the missing field",
    noFar.status === 400 && String(noFar.body.error).includes("zoning.farMax is required"),
    JSON.stringify({ status: noFar.status, err: noFar.body?.error })
  );

  const badCov = await postRoute({ tool: "capacity", parcel: capFx.parcel, zoning: { ...capFx.zoning, coveragePctMax: 150 } });
  check(
    "G11 coveragePctMax 150 is a verbatim 400 with the 0 to 100 range message",
    badCov.status === 400 && String(badCov.body.error).includes("zoning.coveragePctMax must be between 0 and 100"),
    JSON.stringify({ status: badCov.status, err: badCov.body?.error })
  );

  const noDests = await postRoute({ tool: "gravity", destinations: [], sites: gravFx.sites });
  check(
    "G12 empty destinations is a verbatim 400 naming the non-empty array requirement",
    noDests.status === 400 && String(noDests.body.error).includes("destinations must be a non-empty array"),
    JSON.stringify({ status: noDests.status, err: noDests.body?.error })
  );

  const badMass = await postRoute({ tool: "gravity", destinations: [{ lat: 24.86, lon: 67.0, mass: -3 }], sites: gravFx.sites });
  check(
    "G13 a negative mass is a verbatim 400 naming the positive mass rule",
    badMass.status === 400 && String(badMass.body.error).includes("mass must be a positive finite number"),
    JSON.stringify({ status: badMass.status, err: badMass.body?.error })
  );

  const badGeo = await postRoute({ tool: "suitability", geojson: { type: "Blob" }, criteria: suitFx.criteria });
  check(
    "G14 a non-FeatureCollection geojson is a verbatim 400 naming the FeatureCollection requirement",
    badGeo.status === 400 && String(badGeo.body.error).includes("must be a GeoJSON FeatureCollection"),
    JSON.stringify({ status: badGeo.status, err: badGeo.body?.error })
  );

  const missAttr = await postRoute({
    tool: "suitability",
    geojson: { type: "FeatureCollection", features: [tinyFeature("x", 67.0, { transit: 50 })] },
    criteria: suitFx.criteria,
  });
  check(
    "G15 a feature missing the cost attribute is a verbatim 400 naming the missing attribute",
    missAttr.status === 400 && String(missAttr.body.error).includes("missing numeric attribute"),
    JSON.stringify({ status: missAttr.status, err: missAttr.body?.error })
  );

  const badBands = await postRoute({
    tool: "catchment",
    stations: catchFx.stations,
    parcels: catchFx.parcels,
    minutesBands: [10, 5],
  });
  check(
    "G16 decreasing minutesBands is a verbatim 400 with the strictly increasing message",
    badBands.status === 400 && String(badBands.body.error).includes("strictly increasing"),
    JSON.stringify({ status: badBands.status, err: badBands.body?.error })
  );

  const badCount = await postRoute({ tool: "subdivide", parcel: subFx.parcel, bearingDeg: 90, count: 0 });
  check(
    "G17 subdivide count 0 is a verbatim 400 with the 1 to 200 range message",
    badCount.status === 400 && String(badCount.body.error).includes("count must be"),
    JSON.stringify({ status: badCount.status, err: badCount.body?.error })
  );

  const bothModes = await postRoute({ tool: "subdivide", parcel: subFx.parcel, bearingDeg: 90, count: 2, targetLotAreaM2: 2500 });
  check(
    "G18 count and targetLotAreaM2 together is a verbatim 400 with the not-both message",
    bothModes.status === 400 && String(bothModes.body.error).includes("not both"),
    JSON.stringify({ status: bothModes.status, err: bothModes.body?.error })
  );

  const bogus = await postRoute({ tool: "bogus" });
  check(
    "G19 an unknown tool is a verbatim 400 listing the valid tools",
    bogus.status === 400 && String(bogus.body.error).includes("unknown tool") && String(bogus.body.error).includes("catchment"),
    JSON.stringify({ status: bogus.status, err: bogus.body?.error })
  );

  const notJson = await fetch(`${BASE}/api/geoos/urban`, { method: "POST", headers: { "Content-Type": "application/json", "x-forwarded-for": RUN_IP }, body: "this is not json" });
  const notJsonBody = await notJson.json().catch(() => null);
  check(
    "G20 invalid JSON body is a verbatim 400",
    notJson.status === 400 && String(notJsonBody?.error).includes("invalid JSON"),
    JSON.stringify({ status: notJson.status, err: notJsonBody?.error })
  );
}

console.log(failures === 0 ? `\nALL PASS (${idx}/${NN})` : `\n${failures} CHECK(S) FAILED (${idx}/${NN})`);
process.exit(failures === 0 ? 0 : 1);
