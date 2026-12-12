#!/usr/bin/env node
// Deterministic fixture generator for the Coastal (dept N) verify harness.
// No randomness, no clock reads, no network: every number below is pure
// arithmetic on hard coded constants, so re-running always writes byte
// identical fixtures. Ground truth values (distances, slopes, sinuosity) are
// computed here with INDEPENDENT formulas (law of cosines for spherical
// distance, closed form least squares for slope) so the harness cross-checks
// the library implementation rather than restating it.
import { writeFileSync, mkdirSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const here = dirname(fileURLToPath(import.meta.url));
const R = 6371008.8; // mean Earth radius in metres, same constant the lib documents
const rad = (d) => (d * Math.PI) / 180;

// Independent spherical distance: law of cosines (lib uses the haversine form).
function lawOfCosinesM(lat1, lon1, lat2, lon2) {
  const p1 = rad(lat1);
  const p2 = rad(lat2);
  const dl = rad(lon2 - lon1);
  const c = Math.sin(p1) * Math.sin(p2) + Math.cos(p1) * Math.cos(p2) * Math.cos(dl);
  return R * Math.acos(Math.min(1, Math.max(-1, c)));
}

function toVec(lat, lon) {
  const p = rad(lat);
  const l = rad(lon);
  return [Math.cos(p) * Math.cos(l), Math.cos(p) * Math.sin(l), Math.sin(p)];
}

function fromVec(v) {
  const hyp = Math.hypot(v[0], v[1]);
  return [(Math.asin(Math.min(1, Math.max(-1, v[2]))) * 180) / Math.PI, (Math.atan2(v[1], v[0]) * 180) / Math.PI];
}

// Great circle interpolation (slerp) between two lat/lon points, fraction f in [0,1].
function gcInterp(lat1, lon1, lat2, lon2, f) {
  const a = toVec(lat1, lon1);
  const b = toVec(lat2, lon2);
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  dot = Math.min(1, Math.max(-1, dot));
  const d = Math.acos(dot);
  if (d === 0) return [lat1, lon1];
  const A = Math.sin((1 - f) * d) / Math.sin(d);
  const B = Math.sin(f * d) / Math.sin(d);
  return fromVec([A * a[0] + B * b[0], A * a[1] + B * b[1], A * a[2] + B * b[2]]);
}

const out = {};

// 1. Sinuosity fixture: two LineStrings on the Arabian Sea margin grid.
//    "straight" follows one true great circle (slerp points), so path length
//    equals chord length in exact math and sinuosity is 1 up to float noise.
//    "zigzag" alternates two bearings; ground truth comes from the law of
//    cosines, not from the library under test.
const straight = [];
for (let i = 0; i <= 20; i++) {
  const [lat, lon] = gcInterp(24.0, 66.5, 24.0, 68.5, i / 20);
  straight.push([lon, lat]);
}
const zigLegs = [
  [23.8, 70.0, 24.2, 70.4],
  [24.2, 70.4, 23.8, 70.8],
  [23.8, 70.8, 24.2, 71.2],
  [24.2, 71.2, 23.8, 71.6],
];
const zigzag = [];
for (const [la1, lo1, la2, lo2] of zigLegs) {
  for (let i = 0; i < 5; i++) {
    const [lat, lon] = gcInterp(la1, lo1, la2, lo2, i / 5);
    zigzag.push([lon, lat]);
  }
}
zigzag.push([71.6, 23.8]);

out["coastal-sinuosity-line.geojson"] = {
  fixture: true,
  deterministic: true,
  note: "Synthetic deterministic coastline lines for sinuosity math checks. straight follows one great circle (sinuosity exactly 1 up to float noise); zigzag alternates two great circle legs. Geometry is synthetic, the math ground truth is real.",
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { name: "straight" }, geometry: { type: "LineString", coordinates: straight } },
    { type: "Feature", properties: { name: "zigzag" }, geometry: { type: "LineString", coordinates: zigzag } },
  ],
};

function lineStats(coords) {
  let path = 0;
  for (let i = 1; i < coords.length; i++) {
    path += lawOfCosinesM(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]);
  }
  const a = coords[0];
  const b = coords[coords.length - 1];
  const chord = lawOfCosinesM(a[1], a[0], b[1], b[0]);
  return { pathLenM: path, chordLenM: chord, sinuosity: path / chord, vertices: coords.length };
}

const straightStats = lineStats(straight);
const zigzagStats = lineStats(zigzag);
out["coastal-sinuosity-expected.json"] = {
  fixture: true,
  deterministic: true,
  note: "Ground truth computed with the law of cosines, independent of the haversine implementation under test.",
  straight: straightStats,
  zigzag: zigzagStats,
  aggregatedSinuosity: (straightStats.pathLenM + zigzagStats.pathLenM) / (straightStats.chordLenM + zigzagStats.chordLenM),
};

// 2. Transect profile fixtures: perfectly linear beach faces so the least
//    squares slope, r squared and summary stats have closed form truth.
const d1 = [0, 50, 100, 150, 200, 250, 300];
const e1 = [0.5, 1.2, 1.9, 2.6, 3.3, 4.0, 4.7];
out["coastal-transect-profile.json"] = {
  fixture: true,
  deterministic: true,
  note: "Synthetic deterministic beach profile, uniform 50 m spacing, exact 0.014 m/m rise (4.2 m over 300 m).",
  distM: d1,
  elevationM: e1,
};
const d2 = [0, 50, 100, 150, 200, 250, 300];
const e2 = [null, 1.2, 1.7, 2.2, 2.7, 3.2, 3.7];
out["coastal-transect-profile-null.json"] = {
  fixture: true,
  deterministic: true,
  note: "Same synthetic beach with a leading offshore no-value sample, as real DEM providers return for water pixels.",
  distM: d2,
  elevationM: e2,
};

// Closed form least squares truth for both profiles.
function lsqTruth(distM, elevationM) {
  const xs = [];
  const ys = [];
  for (let i = 0; i < distM.length; i++) {
    const v = elevationM[i];
    if (v !== null && Number.isFinite(v)) {
      xs.push(distM[i]);
      ys.push(v);
    }
  }
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my);
    sxx += (xs[i] - mx) * (xs[i] - mx);
    syy += (ys[i] - my) * (ys[i] - my);
  }
  const slope = sxy / sxx;
  const r2 = (sxy * sxy) / (sxx * syy);
  const finite = elevationM.filter((v) => v !== null && Number.isFinite(v));
  return {
    slopeMPerM: slope,
    slopeDeg: (Math.atan(slope) * 180) / Math.PI,
    r2,
    sampleCount: distM.length,
    usedCount: n,
    meanElevationM: finite.reduce((a, b) => a + b, 0) / finite.length,
    minElevationM: Math.min(...finite),
    maxElevationM: Math.max(...finite),
    reliefM: Math.max(...finite) - Math.min(...finite),
    netChangeM: finite[finite.length - 1] - finite[0],
  };
}
out["coastal-transect-expected.json"] = {
  fixture: true,
  deterministic: true,
  note: "Closed form least squares ground truth for the two transect profile fixtures.",
  linear: lsqTruth(d1, e1),
  withNull: lsqTruth(d2, e2),
};

// 3. Tide extreme fixture: deterministic hi/lo series (values echo a real
//    Virginia Key prediction table shape) with arithmetic ground truth.
const tideEvents = [
  { t: "2026-03-01 00:55", v: -0.107, type: "L" },
  { t: "2026-03-01 07:11", v: 0.611, type: "H" },
  { t: "2026-03-01 13:21", v: -0.056, type: "L" },
  { t: "2026-03-01 19:30", v: 0.63, type: "H" },
  { t: "2026-03-02 01:47", v: -0.114, type: "L" },
  { t: "2026-03-02 07:59", v: 0.63, type: "H" },
  { t: "2026-03-02 14:11", v: -0.089, type: "L" },
  { t: "2026-03-02 20:20", v: 0.642, type: "H" },
];
const highs = tideEvents.filter((e) => e.type === "H").map((e) => e.v);
const lows = tideEvents.filter((e) => e.type === "L").map((e) => e.v);
const meanHigh = highs.reduce((a, b) => a + b, 0) / highs.length;
const meanLow = lows.reduce((a, b) => a + b, 0) / lows.length;
out["coastal-tide-events.json"] = {
  fixture: true,
  deterministic: true,
  note: "Deterministic hi/lo tide extreme series for the tide statistics math; values mirror the shape of a real NOAA CO-OPS hilo payload.",
  stationId: "8723214",
  events: tideEvents,
  expected: {
    highs: highs.length,
    lows: lows.length,
    meanHighM: meanHigh,
    meanLowM: meanLow,
    rangeM: meanHigh - meanLow,
    maxEventM: Math.max(...tideEvents.map((e) => e.v)),
    minEventM: Math.min(...tideEvents.map((e) => e.v)),
    usableEvents: tideEvents.length,
  },
};

// 4. CVI prototype fixture cases with independently computed geometric mean
//    and the documented USGS style class bands.
const bands = [
  [1.55, "very low"],
  [2.3, "low"],
  [3.4, "moderate"],
  [4.2, "high"],
];
function cviCase(ranks) {
  const used = ranks.filter((r) => r !== null && Number.isFinite(r));
  const gm = Math.exp(used.reduce((a, r) => a + Math.log(r), 0) / used.length);
  let label = "very high";
  for (const [limit, name] of bands) {
    if (gm < limit) {
      label = name;
      break;
    }
  }
  return { ranks, cvi: gm, classLabel: label, usedCount: used.length, omittedCount: ranks.length - used.length };
}
out["coastal-cvi-ranks.json"] = {
  fixture: true,
  deterministic: true,
  note: "Prototype CVI cases: geometric mean of the finite ranks mapped onto the published USGS CVI class bands.",
  cases: [cviCase([5, 5, 5, 5, 5, 5]), cviCase([1, 1, 1, 1, 1, 1]), cviCase([3, 3, 3]), cviCase([2, 4]), cviCase([5, null, 1])],
};

// 5. Nearest coast vertex fixture: a short deterministic coastline polyline
//    and a query point; ground truth nearest vertex and distance come from
//    the law of cosines, not from the library.
const coastLine = [
  [66.90, 24.80],
  [67.00, 24.82],
  [67.10, 24.85],
  [67.20, 24.90],
  [67.35, 25.00],
];
const query = { lat: 24.84, lon: 67.05 };
let bestIdx = -1;
let bestDist = Infinity;
coastLine.forEach(([lon, lat], i) => {
  const d = lawOfCosinesM(query.lat, query.lon, lat, lon);
  if (d < bestDist) {
    bestDist = d;
    bestIdx = i;
  }
});
out["coastal-coast-vertex.geojson"] = {
  fixture: true,
  deterministic: true,
  note: "Five vertex synthetic coastline used for the nearest vertex scan.",
  type: "FeatureCollection",
  features: [{ type: "Feature", properties: { name: "fixture-coast" }, geometry: { type: "LineString", coordinates: coastLine } }],
};
out["coastal-coast-vertex-expected.json"] = {
  fixture: true,
  deterministic: true,
  query,
  nearestVertexIndex: bestIdx,
  nearestVertexLat: coastLine[bestIdx][1],
  nearestVertexLon: coastLine[bestIdx][0],
  distanceM: bestDist,
  vertexCount: coastLine.length,
};

mkdirSync(here, { recursive: true });
for (const [name, body] of Object.entries(out)) {
  writeFileSync(join(here, name), `${JSON.stringify(body, null, 2)}\n`, "utf8");
  console.log(`wrote ${name}`);
}
console.log("coastal fixtures generated deterministically");
