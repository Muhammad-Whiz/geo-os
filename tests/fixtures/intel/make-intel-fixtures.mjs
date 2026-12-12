#!/usr/bin/env node
// make-intel-fixtures.mjs: deterministic generator for tests/fixtures/intel/.
// Every fixture stores Karachi-local coordinates derived from design points in
// a local meter plane around origin (24.8607, 67.0011) via the inverse of the
// documented equirectangular projection (x = R*dLon*pi/180*cos(lat0),
// y = R*dLat*pi/180). The fixture files carry the design parameters in a meta
// block; expected results live in scripts/verify-intel.mjs which recomputes
// everything with its own independent math. Run: node make-intel-fixtures.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = HERE; // the maker lives inside tests/fixtures/intel
mkdirSync(OUT, { recursive: true });

const R = 6371008.8;
const ORIGIN = { lat: 24.8607, lon: 67.0011 };
const RAD = Math.PI / 180;

function unproject(x, y) {
  return {
    lat: ORIGIN.lat + y / R / RAD,
    lon: ORIGIN.lon + x / (R * Math.cos(ORIGIN.lat * RAD)) / RAD,
  };
}

function ll(local) {
  const p = unproject(local[0], local[1]);
  return { lat: p.lat, lon: p.lon };
}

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

function write(name, obj) {
  writeFileSync(join(OUT, name), `${JSON.stringify(obj, null, 2)}\n`);
  console.log(`wrote ${join(OUT, name)}`);
}

// 1. KDE single Gaussian: one point at local (0, -50); the density at grid
// cell center (150, 150) is (1/(2*pi*250^2)) * exp(-62500/(2*250^2)) = e^-0.5
// normalized, a hand-checkable value (distance exactly 250 = h).
const kdeSinglePoint = ll([0, -50]);
write("intel-kde-single.json", {
  meta: {
    purpose: "KDE exact density check: single point, fixed isotropic bandwidth 250 m, explicit 10x10 grid of 100 m cells",
    origin: ORIGIN,
    designLocalM: [0, -50],
    fixedHM: 250,
    grid: { xMinM: -500, xMaxM: 500, yMinM: -500, yMaxM: 500, cols: 10, rows: 10 },
    expectCell: { row: 6, col: 6, centerLocalM: [150, 150], distanceToPointM: 250 },
  },
  points: [kdeSinglePoint],
});

// 2. KDE silverman tiny set: 5 points; pooled centered coordinates are
// [-50, 50, -50, 50, 0] on each axis, so pooled sd = sqrt(2000), IQR = 100 and
// h = 0.9 * min(sqrt(2000), 100/1.34) * 5^(-1/5), all hand-computable.
const silverman5 = [[0, 0], [100, 0], [0, 100], [100, 100], [50, 50]].map(ll);
write("intel-kde-silverman5.json", {
  meta: {
    purpose: "Silverman rule hand check: pooled sd = sqrt(2000) m, pooled IQR = 100 m, h = 0.9*min(sd, IQR/1.34)*5^(-1/5)",
    origin: ORIGIN,
    designLocalM: [[0, 0], [100, 0], [0, 100], [100, 100], [50, 50]],
    grid: { cellSizeM: 100 },
  },
  points: silverman5,
});

// 3. KDE bimodal: two Gaussian clusters, sigma 100 m, 60 points each,
// centers 3000 m apart on the local x axis. The pooled-scale silverman and
// scott estimates are inflated by the between-cluster separation, so the
// leave-one-out likelihood must prefer a bandwidth near the generating scale.
function gaussian(rng) {
  const u1 = Math.max(rng(), 1e-12);
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}
function bimodal() {
  const rng = mulberry32(20250601);
  const points = [];
  const centers = [[0, 0], [3000, 0]];
  for (const c of centers) {
    for (let k = 0; k < 60; k++) {
      const p = ll([c[0] + gaussian(rng) * 100, c[1] + gaussian(rng) * 100]);
      points.push(p);
    }
  }
  return points;
}
write("intel-kde-bimodal.json", {
  meta: {
    purpose: "leave-one-out bandwidth comparison on a bimodal synthetic: clusters sigma 100 m, 3000 m apart, n=120; pooled-scale silverman/scott are inflated by the gap, the scale-appropriate bandwidth must win strictly",
    origin: ORIGIN,
    clusterSigmaM: 100,
    clusterSeparationM: 3000,
    pointsPerCluster: 60,
    seed: 20250601,
    grid: { cellSizeM: 50 },
  },
  points: bimodal(),
});

// 4. DBSCAN 12-point set: cluster A (indices 0-5, 4 core + 2 border),
// cluster B (indices 6-9, 4 core), 2 noise points (indices 10, 11).
// eps 120 m, minPts 4 (neighborhood includes the point itself).
const dbscan12 = [[0, 0], [70, 0], [0, 70], [35, 35], [170, 0], [0, 170], [4000, 0], [4070, 0], [4000, 70], [4070, 70], [2000, 0], [4000, 1200]].map(ll);
write("intel-dbscan-12.json", {
  meta: {
    purpose: "DBSCAN hand-built set: cluster A = indices 0-5 (border points 4 and 5 reach exactly one core neighbor), cluster B = indices 6-9 (tight 2x2 grid, all core), noise = indices 10 and 11",
    origin: ORIGIN,
    epsM: 120,
    minPts: 4,
    designLocalM: [[0, 0], [70, 0], [0, 70], [35, 35], [170, 0], [0, 170], [4000, 0], [4070, 0], [4000, 70], [4070, 70], [2000, 0], [4000, 1200]],
  },
  points: dbscan12,
});

// 5. Watchlist: subjects at designed offsets with fixed last-seen timestamps;
// referenceNow makes ages exactly 15/45/90/120 minutes with a 60 min half-life.
const refNow = "2025-06-01T12:00:00.000Z";
const sub2 = ll([750, 0]);
const sub3 = ll([3900, 1000]);
const sub4 = ll([3250, 1000]);
const siteB = ll([3000, 1000]);
write("intel-watchlist.json", {
  meta: {
    purpose: "watchlist verdicts and recency decay: SUB-1 exactly on SITE-A (inside), SUB-2 at 750 m of SITE-A radius 500 (near), SUB-3 at 900 m of SITE-B radius 300 (clear), SUB-4 at 250 m of SITE-B (inside)",
    referenceNow: refNow,
    halfLifeMinutes: 60,
    designLocalM: { SUB1: [0, 0], SUB2: [750, 0], SUB3: [3900, 1000], SUB4: [3250, 1000], SITE_A: [0, 0], SITE_B: [3000, 1000] },
  },
  subjects: [
    { id: "SUB-1", label: "subject one", lat: ORIGIN.lat, lon: ORIGIN.lon, lastSeenIso: "2025-06-01T11:45:00.000Z" },
    { id: "SUB-2", label: "subject two", lat: sub2.lat, lon: sub2.lon, lastSeenIso: "2025-06-01T11:15:00.000Z" },
    { id: "SUB-3", label: "subject three", lat: sub3.lat, lon: sub3.lon, lastSeenIso: "2025-06-01T10:30:00.000Z" },
    { id: "SUB-4", label: "subject four", lat: sub4.lat, lon: sub4.lon, lastSeenIso: "2025-06-01T10:00:00.000Z" },
  ],
  sites: [
    { id: "SITE-A", label: "protected site A", lat: ORIGIN.lat, lon: ORIGIN.lon, alertRadiusM: 500 },
    { id: "SITE-B", label: "protected site B", lat: siteB.lat, lon: siteB.lon, alertRadiusM: 300 },
  ],
});

// 6. Patrol straight: one meridional segment 3000 m long; haversine length is
// exactly the 3000 m design span, so corridor area = 2*w*L + pi*w^2 exactly.
function routeFrom(locals) {
  return locals.map((c) => {
    const p = unproject(c[0], c[1]);
    return [p.lon, p.lat];
  });
}
const straightPois = [
  { id: "POI-IN-1", label: "covered school", design: [100, 1500] },
  { id: "POI-IN-2", label: "covered clinic", design: [125, 800] },
  { id: "POI-GAP-1", label: "gap market", design: [250, 1000] },
  { id: "POI-GAP-2", label: "gap depot", design: [400, 2200] },
  { id: "POI-GAP-3", label: "gap shelter", design: [180, 2500] },
];
write("intel-patrol-straight.json", {
  meta: {
    purpose: "patrol single straight segment: corridor area 2*w*L + pi*w^2 exact; 2 covered POIs and 3 gaps sorted by distance 180, 250, 400 m",
    corridorHalfWidthM: 150,
    waypointSpacingM: 250,
    designLocalM: { route: [[0, 0], [0, 3000]], pois: straightPois.map((p) => [p.design[0], p.design[1]]) },
  },
  route: routeFrom([[0, 0], [0, 3000]]),
  corridorHalfWidthM: 150,
  waypointSpacingM: 250,
  pois: straightPois.map((p) => ({ id: p.id, label: p.label, ...ll(p.design) })),
});

// 7. Patrol elbow: an L-shaped route; the segment-rectangle corridor formula
// must still report 2*w*L + pi*w^2 and must state the bend overestimate.
write("intel-patrol-elbow.json", {
  meta: {
    purpose: "patrol bend honesty: at the elbow the per-segment rectangles overlap, so the reported area overestimates the true Minkowski buffer and the result note must say so",
    corridorHalfWidthM: 120,
    waypointSpacingM: 250,
    designLocalM: { route: [[0, 0], [2000, 0], [2000, 2000]] },
  },
  route: routeFrom([[0, 0], [2000, 0], [2000, 2000]]),
  corridorHalfWidthM: 120,
  waypointSpacingM: 250,
  pois: [],
});

// 8. Response matrix: 3 stations with different speeds, 12 incidents designed
// so station loads are 5/4/3 against fair share 4 (over/balanced/under) and
// one incident lands in the marginal verdict band (10 to 20 min).
const stations = [
  { id: "ST-1", label: "station one", design: [0, 0], speedKph: 30 },
  { id: "ST-2", label: "station two", design: [5000, 0], speedKph: 40 },
  { id: "ST-3", label: "station three", design: [2500, 3000], speedKph: 25 },
];
const incidentDesigns = [
  [0, 0], [300, -200], [-500, 300], [700, 600], [-350, -450],
  [4600, 150], [5300, -400], [4800, 600], [5600, 300],
  [2300, 2700], [2600, 3200],
  [-1200, 7000],
];
write("intel-response.json", {
  meta: {
    purpose: "response matrix: detourRatio 1.3, maxResponseMin 10; station loads 5/4/3 vs fair share 4; the northern incident is assigned to the slow station 3 and lands marginal (10 to 20 min)",
    detourRatio: 1.3,
    maxResponseMin: 10,
    designLocalM: { stations: stations.map((s) => [s.design[0], s.design[1]]), incidents: incidentDesigns },
  },
  stations: stations.map((s) => ({ id: s.id, label: s.label, ...ll(s.design), speedKph: s.speedKph })),
  incidents: incidentDesigns.map((c, i) => ({ id: `INC-${String(i + 1).padStart(2, "0")}`, ...ll(c) })),
});

console.log("intel fixtures written");
