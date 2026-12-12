#!/usr/bin/env node
// research-make-fixtures.mjs: deterministic fixture generator for the GEO OS
// Research verify harness. Every random draw comes from a mulberry32 PRNG
// with a fixed seed, so re-running this script produces byte-identical files.
// No Math.random, no network, no timestamps.
import { writeFileSync } from "fs";
import { join } from "path";

const OUT = "/home/z/my-project/tests/fixtures";

// mulberry32 (same algorithm as src/lib/geoos/research.ts)
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rng) {
  const u1 = Math.max(rng(), 1e-12);
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

const BBOX = { minLat: 24.8, maxLat: 25.1, minLon: 66.95, maxLon: 67.2 };
const EARTH_R = 6371008.8;

function haversine(aLat, aLon, bLat, bLon) {
  const toRad = Math.PI / 180;
  const dLat = (bLat - aLat) * toRad;
  const dLon = (bLon - aLon) * toRad;
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLon / 2);
  const h = s1 * s1 + Math.cos(aLat * toRad) * Math.cos(bLat * toRad) * s2 * s2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function patternGradient(n, seed) {
  const rng = mulberry32(seed);
  const out = [];
  for (let i = 0; i < n; i++) {
    const lat = BBOX.minLat + rng() * (BBOX.maxLat - BBOX.minLat);
    const lon = BBOX.minLon + rng() * (BBOX.maxLon - BBOX.minLon);
    const t = ((lon - BBOX.minLon) / (BBOX.maxLon - BBOX.minLon) + (lat - BBOX.minLat) / (BBOX.maxLat - BBOX.minLat)) / 2;
    out.push({ lat, lon, value: 10 + 50 * t + gaussian(rng) * 3 });
  }
  return out;
}

function patternRandom(n, seed) {
  const rng = mulberry32(seed);
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({
      lat: BBOX.minLat + rng() * (BBOX.maxLat - BBOX.minLat),
      lon: BBOX.minLon + rng() * (BBOX.maxLon - BBOX.minLon),
      value: 50 + gaussian(rng) * 10,
    });
  }
  return out;
}

function patternClustered(n, seed) {
  const rng = mulberry32(seed);
  const centers = [];
  for (let b = 0; b < 3; b++) {
    centers.push({
      lat: BBOX.minLat + rng() * (BBOX.maxLat - BBOX.minLat),
      lon: BBOX.minLon + rng() * (BBOX.maxLon - BBOX.minLon),
    });
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    let lat, lon;
    if (rng() < 0.75) {
      const c = centers[Math.floor(rng() * 3)];
      lat = c.lat + gaussian(rng) * (BBOX.maxLat - BBOX.minLat) * 0.02;
      lon = c.lon + gaussian(rng) * (BBOX.maxLon - BBOX.minLon) * 0.02;
    } else {
      lat = BBOX.minLat + rng() * (BBOX.maxLat - BBOX.minLat);
      lon = BBOX.minLon + rng() * (BBOX.maxLon - BBOX.minLon);
    }
    out.push({ lat, lon, value: 50 + gaussian(rng) * 5 });
  }
  return out;
}

function patternGrid(n) {
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols);
    const c = i % cols;
    out.push({
      lat: BBOX.minLat + (rows === 1 ? 0.5 : (r / (rows - 1)) * (BBOX.maxLat - BBOX.minLat)),
      lon: BBOX.minLon + (cols === 1 ? 0.5 : (c / (cols - 1)) * (BBOX.maxLon - BBOX.minLon)),
      value: 50,
    });
  }
  return out;
}

function welchGroups(n, seed, meanA, sdA, meanB, sdB) {
  const rng = mulberry32(seed);
  const a = [];
  const b = [];
  for (let i = 0; i < n; i++) {
    a.push(meanA + gaussian(rng) * sdA);
    b.push(meanB + gaussian(rng) * sdB);
  }
  return { a, b };
}

function values(n, seed, mean, sd) {
  const rng = mulberry32(seed);
  const out = [];
  for (let i = 0; i < n; i++) out.push(mean + gaussian(rng) * sd);
  return out;
}

function proportion(n, seed) {
  const rng = mulberry32(seed);
  const out = [];
  for (let i = 0; i < n; i++) out.push(rng() < 0.45 ? 0 : 1);
  return out;
}

// LOS fixtures: synthetic but deterministic DEM profiles between two real
// Karachi-area endpoints, 12 km north, sampled at 24 even steps. The ridge
// profile raises a 300 m ridge centered at 8 km; the flat profile is a
// gentle 50 m to 60 m plain. Expected outcomes are derived analytically in
// the verify harness, not assumed.
const LOS_A = { lat: 24.86, lon: 67.0 };
const LOS_B = { lat: 24.968, lon: 67.0 };
const LOS_N = 24;

function losProfile(elevAt) {
  const samples = [];
  for (let i = 0; i < LOS_N; i++) {
    const f = i / (LOS_N - 1);
    const lat = LOS_A.lat + f * (LOS_B.lat - LOS_A.lat);
    const lon = LOS_A.lon + f * (LOS_B.lon - LOS_A.lon);
    const d = haversine(LOS_A.lat, LOS_A.lon, lat, lon);
    samples.push({ lat, lon, elevationM: Number(elevAt(f, d).toFixed(3)) });
  }
  return samples;
}

const ridge = losProfile((f, d) => 50 + 10 * f + 250 * Math.exp(-Math.pow((d - 8000) / 1200, 2)));
const flat = losProfile((f) => 50 + 10 * f);

// AOI pair: hand-authored deterministic polygons near Karachi. Before has 5
// features (alpha, beta, gamma, delta, epsilon); after has 6 (alpha, beta,
// gamma moved 0.001 deg east, delta, foxtrot, golf). Designed diff:
// 2 added, 1 removed, 1 geometry-changed, 3 unchanged.
function box(lon, lat, w, h) {
  return {
    type: "Polygon",
    coordinates: [
      [
        [lon, lat],
        [lon + w, lat],
        [lon + w, lat + h],
        [lon, lat + h],
        [lon, lat],
      ],
    ],
  };
}

function aoiFeature(id, name, geometry) {
  return { type: "Feature", geometry, properties: { id, name, source: "deterministic sample layer" } };
}

const before = {
  type: "FeatureCollection",
  features: [
    aoiFeature("aoi-alpha", "Alpha block", box(67.0, 24.86, 0.002, 0.002)),
    aoiFeature("aoi-beta", "Beta block", box(67.01, 24.87, 0.002, 0.002)),
    aoiFeature("aoi-gamma", "Gamma block", box(67.02, 24.88, 0.002, 0.002)),
    aoiFeature("aoi-delta", "Delta block", box(67.03, 24.89, 0.004, 0.003)),
    aoiFeature("aoi-epsilon", "Epsilon block", box(67.005, 24.85, 0.002, 0.002)),
  ],
};

const after = {
  type: "FeatureCollection",
  features: [
    aoiFeature("aoi-alpha", "Alpha block", box(67.0, 24.86, 0.002, 0.002)),
    aoiFeature("aoi-beta", "Beta block", box(67.01, 24.87, 0.002, 0.002)),
    aoiFeature("aoi-gamma", "Gamma block", box(67.021, 24.88, 0.002, 0.002)),
    aoiFeature("aoi-delta", "Delta block", box(67.03, 24.89, 0.004, 0.003)),
    aoiFeature("aoi-foxtrot", "Foxtrot block", box(67.015, 24.845, 0.002, 0.002)),
    aoiFeature("aoi-golf", "Golf block", box(67.025, 24.855, 0.002, 0.002)),
  ],
};

function write(name, doc) {
  const p = join(OUT, name);
  writeFileSync(p, JSON.stringify(doc, null, 2) + "\n");
  console.log(`wrote ${p}`);
}

write("research-moran-gradient.json", { kind: "gradient", count: 120, seed: 20240517, bbox: BBOX, points: patternGradient(120, 20240517) });
write("research-moran-random.json", { kind: "random", count: 120, seed: 8675309, bbox: BBOX, points: patternRandom(120, 8675309) });
write("research-points-clustered.json", { kind: "clustered", count: 90, seed: 424242, bbox: BBOX, points: patternClustered(90, 424242) });
write("research-points-grid.json", { kind: "grid", count: 100, bbox: BBOX, points: patternGrid(100) });
write("research-welch-groups.json", { nPerGroup: 40, seed: 7, meanA: 100, sdA: 5, meanB: 103, sdB: 5, groupA: welchGroups(40, 7, 100, 5, 103, 5).a, groupB: welchGroups(40, 7, 100, 5, 103, 5).b });
write("research-bootstrap-values.json", { n: 64, seed: 42, mean: 50, sd: 10, values: values(64, 42, 50, 10) });
write("research-bootstrap-proportion.json", { n: 80, seed: 99, targetProportion: 0.45, values: proportion(80, 99) });
write("research-los-ridge.json", { note: "synthetic deterministic DEM profile with a 300 m ridge at 8 km; observer 50 m, target 100 m, 12 km north", expectClear: false, samples: ridge });
write("research-los-flat.json", { note: "synthetic deterministic DEM profile, gentle 50 to 60 m plain; expected visible", expectClear: true, samples: flat });
write("research-aoi-before.json", before);
write("research-aoi-after.json", after);
console.log("fixture generation complete (deterministic, fixed seeds)");
