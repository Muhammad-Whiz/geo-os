#!/usr/bin/env node
// GEO AI fixture maker: writes the deterministic fixtures used by
// scripts/verify-geoai.mjs into tests/fixtures/geoai/. Every value is written
// explicitly or generated from a fixed formula (no Math.random anywhere), so
// re-running this script always produces byte-identical fixtures.
// Run: node tests/fixtures/geoai/make-fixtures.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)));

function point(lon, lat, props) {
  return { type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: props };
}

function write(name, obj) {
  const p = join(OUT, name);
  writeFileSync(p, `${JSON.stringify(obj, null, 2)}\n`);
  console.log(`wrote ${p}`);
}

// ---------------------------------------------------------------- sample
// The same synthetic land-cover-style SAMPLE the API route serves from GET;
// identical formula and identical insertion order so the verifier can assert
// the fixture and the route payload match exactly.
const SAMPLE_ROWS = [
  ["water", -0.18, 1, 0], ["water", -0.12, 3, 4], ["water", -0.05, 5, 12], ["water", 0.02, 2, 8],
  ["water", -0.09, 6, 2], ["water", 0.0, 4, 15], ["water", -0.15, 0, 6], ["water", 0.04, 7, 10],
  ["vegetation", 0.52, 180, 90], ["vegetation", 0.61, 140, 140], ["vegetation", 0.74, 220, 60], ["vegetation", 0.58, 130, 180],
  ["vegetation", 0.8, 250, 120], ["vegetation", 0.47, 160, 200], ["vegetation", 0.66, 200, 75], ["vegetation", 0.71, 115, 160],
  ["urban", 0.12, 24, 120], ["urban", 0.2, 40, 340], ["urban", 0.09, 18, 90], ["urban", 0.24, 55, 260],
  ["urban", 0.16, 32, 400], ["urban", 0.05, 12, 150], ["urban", 0.22, 48, 220], ["urban", 0.18, 28, 300],
];
const within = new Map();
const sampleFeatures = SAMPLE_ROWS.map(([cls, ndvi, elevM, distWaterM]) => {
  const i = within.get(cls) ?? 0;
  within.set(cls, i + 1);
  const lon = -1.3 + 0.01 * i + (cls === "vegetation" ? 0.2 : cls === "urban" ? 0.4 : 0);
  const lat = 50.6 + 0.01 * Math.floor(i / 2) + (cls === "vegetation" ? 0.02 : cls === "urban" ? 0.04 : 0);
  return point(lon, lat, { landcover: cls, ndvi, elevM, distWaterM, sample: "SAMPLE synthetic land-cover-style values" });
});
write("geoai-sample-landcover.json", { type: "FeatureCollection", features: sampleFeatures });

// ---------------------------------------------------------------- blobs
// Two well-separated blobs for k-means: blob A around (0, 0), blob B shifted
// by exactly (50, 50). True centroid of B = centroid of A + (50, 50); the
// verifier computes the expected centroids inline from these literals.
const blobAOffsets = [
  [0.1, 0.2], [-0.3, 0.1], [0.2, -0.4], [-0.1, -0.2], [0.4, 0.3],
  [-0.2, 0.5], [0.3, 0.0], [-0.4, -0.3], [0.0, 0.4], [-0.5, 0.2],
];
const blobFeatures = [];
blobAOffsets.forEach(([dx, dy], i) => blobFeatures.push(point(dx, dy, { blob: "A", i })));
blobAOffsets.forEach(([dx, dy], i) => blobFeatures.push(point(50 + dx, 50 + dy, { blob: "B", i })));
write("geoai-blobs.json", { type: "FeatureCollection", features: blobFeatures });

// ---------------------------------------------------------------- knn toy
// Obviously linearly separable 1-feature toy: class a in [0, 1.8], class b in
// [10, 11.8]; leave-one-out k-NN must get 100 percent.
const knnFeatures = [];
for (let i = 0; i < 10; i++) knnFeatures.push(point(0, i * 0.01, { x: i * 0.2, cls: "a" }));
for (let i = 0; i < 10; i++) knnFeatures.push(point(1, i * 0.01, { x: 10 + i * 0.2, cls: "b" }));
write("geoai-knn-toy.json", { type: "FeatureCollection", features: knnFeatures });

// ---------------------------------------------------------------- nb hand
// Hand-worked 1-feature 2-class case (see verify-geoai.mjs for the arithmetic):
// class A values [1, 2, 3], class B values [5, 6, 7].
const nbFeatures = [1, 2, 3].map((v) => point(0, 0, { value: v, cls: "A" })).concat([5, 6, 7].map((v) => point(1, 0, { value: v, cls: "B" })));
write("geoai-nb-hand.json", { type: "FeatureCollection", features: nbFeatures });

// ---------------------------------------------------------------- ols system
// Exact 2-predictor 3-row system: y = -2 + 5*x1 + 7*x2 on
// (1,0)->3, (0,1)->5, (1,1)->10; a saturated fit (df 0) with exact coefficients.
const olsRows = [
  { x1: 1, x2: 0, y: 3 },
  { x1: 0, x2: 1, y: 5 },
  { x1: 1, x2: 1, y: 10 },
];
write("geoai-ols-system.json", { type: "FeatureCollection", features: olsRows.map((r, i) => point(i * 0.001, 0, r)) });

// ---------------------------------------------------------------- ols noisy
// 12 rows with a known linear signal y = 2 + 3*x1 - x2 plus fixed residuals
// (written out, deterministic); the verifier recomputes the normal-equation
// solution inline and compares coefficients, R2 and the F p-value.
const residuals = [0.5, -0.5, 0.4, -0.4, 0.3, -0.3, 0.2, -0.2, 0.1, -0.1, 0.05, -0.05];
const noisyFeatures = residuals.map((r, i) => {
  const x1 = 1 + i * 0.9;
  const x2 = (i % 4) * 0.7;
  return point(x1, x2, { x1, x2, y: 2 + 3 * x1 - x2 + r });
});
write("geoai-ols-noisy.json", { type: "FeatureCollection", features: noisyFeatures });

// ---------------------------------------------------------------- mad vector
// Tiny vector for the MAD z-score hand calc: median 3, MAD 1, so
// z = 0.6745*|x - 3|; the 100 is the injected outlier.
const madValues = [1, 2, 3, 4, 100];
write("geoai-mad-vector.json", { type: "FeatureCollection", features: madValues.map((v, i) => point(i * 0.01, 0, { v })) });

// ---------------------------------------------------------------- interp
// Five points on the exact plane z = 10 + 2x - y; kriging-lite must reproduce
// every data value exactly and the verifier recomputes IDW/kriging CV inline.
const interpPoints = [
  { x: 0, y: 0, z: 10 },
  { x: 1, y: 0, z: 12 },
  { x: 0, y: 1, z: 9 },
  { x: 2, y: 1, z: 13 },
  { x: 1, y: 2, z: 10 },
];
write("geoai-interp.json", { type: "FeatureCollection", features: interpPoints.map((p) => point(p.x, p.y, { z: p.z })) });

mkdirSync(OUT, { recursive: true });
console.log("geoai fixtures done");
