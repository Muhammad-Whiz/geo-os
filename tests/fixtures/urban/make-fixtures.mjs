// GEO OS urban fixtures: deterministic generator, no randomness, no clock
// reads, no network. Every number below is fixed so the harness expectations
// stay stable across runs. Rings are constructed symmetric around a projector
// origin at (24.86 N, 67.01 E) near Karachi so planar areas come out at their
// nominal meter dimensions to within float noise (about 1e-11 relative).
// These fixtures are INPUT constructions for the pure urban math functions,
// clearly labeled as such; attribute values (masses, densities, scores) are
// editable samples, never presented as survey data.
// Run: node tests/fixtures/urban/make-fixtures.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
mkdirSync(HERE, { recursive: true });

// Same projection constants as src/lib/geoos/urban.ts (mean Earth radius).
const R = 6371008.8;
const M_PER_DEG = (R * Math.PI) / 180;
const LAT0 = 24.86;
const LON0 = 67.01;
function mPerDegLon(latDeg) {
  return M_PER_DEG * Math.cos((latDeg * Math.PI) / 180);
}
// Meter offsets (x east, y north) from the origin -> lat/lon.
function mk(x, y) {
  return { lat: LAT0 + y / M_PER_DEG, lon: LON0 + x / mPerDegLon(LAT0) };
}
// Meter offsets -> GeoJSON [lon, lat] coordinate pair.
function gj(x, y) {
  const p = mk(x, y);
  return [p.lon, p.lat];
}
// Axis-aligned rectangle centered on the projector origin (vertex mean = origin).
function rectMeters(halfW, halfH) {
  return [mk(-halfW, -halfH), mk(halfW, -halfH), mk(halfW, halfH), mk(-halfW, halfH)];
}

function write(name, obj) {
  const p = join(HERE, name);
  writeFileSync(p, JSON.stringify(obj, null, 1) + "\n");
  console.log(`wrote ${p}`);
}

// 1. zoning capacity: the hand-worked 100 x 60 m parcel. FAR 2.0 allows
// 12000 m2; coverage 40 percent gives a 2400 m2 footprint and 15 m at a 3 m
// floor height gives 5 floors = 12000 m2, so BOTH constraints bind equally.
write("urban-capacity.json", {
  note: "deterministic parcel construction for zoningCapacity; zoning values are editable presets, not an ordinance lookup",
  areaMethod: "planar",
  parcel: { name: "hand-worked block 100x60", ring: rectMeters(50, 30) },
  zoning: { farMax: 2, coveragePctMax: 40, maxHeightM: 15, floorHeightM: 3, minUnitAreaM2: 80, parkingPerUnit: 1.5, openSpacePct: 20 },
  farBindVariant: { farMax: 1.5, coveragePctMax: 40, maxHeightM: 15, floorHeightM: 3, minUnitAreaM2: 80, parkingPerUnit: 1, openSpacePct: 0 },
  envelopeBindVariant: { farMax: 2, coveragePctMax: 40, maxHeightM: 12, floorHeightM: 3, minUnitAreaM2: 80, parkingPerUnit: 1, openSpacePct: 0 },
});

// 2. gravity potential: two candidate sites against three destinations with
// sample masses (editable activity counts, not survey data). Distances come
// out near 1111.9 m (D1), 1008.8 m (D2) and 750.7 m (D3) from site S1, so the
// alpha = 2 potential is a clean hand check.
write("urban-gravity.json", {
  note: "deterministic point set for gravityPotential; masses are editable sample activity counts, not survey data",
  alpha: 2,
  alphaVariant: 1,
  destinations: [
    { name: "D1 north", lat: 24.87, lon: 67.0, mass: 1000 },
    { name: "D2 east", lat: 24.86, lon: 67.01, mass: 2000 },
    { name: "D3 northeast", lat: 24.865, lon: 67.005, mass: 500 },
  ],
  sites: [
    { name: "S1", lat: 24.86, lon: 67.0 },
    { name: "S2", lat: 24.852, lon: 67.008 },
  ],
});

// 3. weighted overlay suitability: four parcels, two criteria, weights 0.6
// (transit, higher is better) and 0.4 (cost, lower is better). Parcel P1
// ranks first before the weight swap and P2 ranks first after it, so the
// sensitivity check reports a rank flip with max shift 1.
write("urban-suitability.json", {
  note: "deterministic FeatureCollection for weightedSuitability; attribute values are editable samples, not survey data",
  criteria: [
    { attribute: "transit", weight: 0.6, scoring: { type: "minmax", direction: "higher" } },
    { attribute: "cost", weight: 0.4, scoring: { type: "minmax", direction: "lower" } },
  ],
  geojson: {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: { name: "P1", transit: 30, cost: 19 },
        geometry: { type: "Polygon", coordinates: [[gj(-200, -180), gj(-100, -180), gj(-100, -80), gj(-200, -80), gj(-200, -180)]] },
      },
      {
        type: "Feature",
        properties: { name: "P2", transit: 25, cost: 10 },
        geometry: { type: "Polygon", coordinates: [[gj(0, -180), gj(100, -180), gj(100, -80), gj(0, -80), gj(0, -180)]] },
      },
      {
        type: "Feature",
        properties: { name: "P3", transit: 10, cost: 25 },
        geometry: { type: "Polygon", coordinates: [[gj(200, -180), gj(300, -180), gj(300, -80), gj(200, -80), gj(200, -180)]] },
      },
      {
        type: "Feature",
        properties: { name: "P4", transit: 20, cost: 40 },
        geometry: { type: "Polygon", coordinates: [[gj(-200, 0), gj(-100, 0), gj(-100, 100), gj(-200, 100), gj(-200, 0)]] },
      },
    ],
  },
});

// 4. transit catchment: two stations, four parcels. The 100 x 100 m parcel is
// centered on station A (fully inside the 5 minute radius of 270 m, so the
// exact fast path applies); the 600 x 600 m parcel straddles the 5 and 10
// minute circles; the far parcel is about 11 km away (all band areas zero);
// the L parcel is concave (honest approximation note expected).
write("urban-catchment.json", {
  note: "deterministic stations and parcels for transitCatchment; popPerHa values are editable sample densities, not census counts",
  walkSpeedMs: 1.2,
  minutesBands: [5, 10, 15],
  networkFactor: 0.75,
  stations: [
    { name: "Station A", lat: LAT0, lon: LON0 },
    { name: "Station B", lat: 24.872, lon: 67.028 },
  ],
  parcels: [
    { name: "inside100", ring: rectMeters(50, 50), popPerHa: 400 },
    { name: "straddle600", ring: rectMeters(300, 300), popPerHa: 350 },
    { name: "farParcel", ring: [mk(900, 4400), mk(1100, 4400), mk(1100, 4600), mk(900, 4600)], popPerHa: 500 },
    {
      name: "ellConcave",
      ring: [mk(-150, -150), mk(150, -150), mk(150, 150), mk(-50, 150), mk(-50, 50), mk(-150, 50)],
      popPerHa: 300,
    },
  ],
});

// 5. parcel subdivision: the 100 x 100 m parcel split along bearing 90 into
// two strips of 50 m frontage and 5000 m2 each; the optimizer variant asks
// for a 2500 m2 target (answer: 4 lots) and with a 30 m minimum frontage
// (answer: 3 lots of 3333 m2).
write("urban-subdivide.json", {
  note: "deterministic parcel construction for subdivideParcel",
  bearingDeg: 90,
  bearingVariantDeg: 0,
  requestedFrontageVariantM: 34,
  count: 2,
  minFrontageM: 20,
  minLotAreaM2: 1000,
  optimizer: { targetLotAreaM2: 2500, minFrontageM: 30 },
  parcel: { name: "square block 100x100", ring: rectMeters(50, 50) },
});

console.log("urban fixtures written deterministically");
