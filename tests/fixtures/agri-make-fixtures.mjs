#!/usr/bin/env node
// GEO OS Agriculture and Forestry fixture generator (dept K). Deterministic:
// every value comes from fixed integer formulas, no Date, no Math.random, so
// regenerating always produces byte-identical fixtures.
//
// Outputs (all in this directory):
//   agri-fields.geojson      4 real-shaped field parcels near Story County,
//                            Iowa (42.03 N, -93.58 E): a rectangle, an
//                            L-shaped block, a rectangle with a pond hole,
//                            and a slanted quadrilateral. Exteriors are
//                            counterclockwise and the hole clockwise per
//                            RFC 7946, and every ring is explicitly closed.
//   agri-heat-units.tif      80x80 single-band uint16 georeferenced GeoTIFF
//                            (WGS 84, 0.001 deg pixels, top-left -93.60 E,
//                            42.10 N) holding a deterministic accumulated
//                            growing-degree-day climatology gradient with a
//                            zero nodata patch in the bottom-right 8x8.
//   agri-canopy-4band.tif    64x64 4-band uint16 GeoTIFF (blue, green, red,
//                            NIR; 0.0005 deg pixels, top-left 67.0 E, 25.0 N)
//                            with a circular canopy patch against bare
//                            ground and a 10x10 nodata patch in the corner.
//
// The script prints the exact expected zone counts, NDVI mean and canopy
// cover so the verify harness (and any human) can recompute independently.
import { writeArrayBuffer } from "geotiff";
import { writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import turfArea from "@turf/area";

const here = dirname(fileURLToPath(import.meta.url));

// ------------------------------------------------------------- field set
// Spherical excess formula (Chamberlain and Duquette 1989), signed, positive
// for counterclockwise rings. Same constants the app uses.
// Chamberlain-Duquette signed area: positive for CLOCKWISE rings, negative
// for counterclockwise (verified empirically against the planar shoelace and
// turf in scripts/verify-agri.mjs). RFC 7946 right-hand rule: exteriors
// counterclockwise (negative here), holes clockwise (positive here).
const R = 6371008.8;
const rad = (d) => (d * Math.PI) / 180;
function signedRingArea(ring) {
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % ring.length];
    total += (rad(p2[0]) - rad(p1[0])) * (2 + Math.sin(rad(p1[1])) + Math.sin(rad(p2[1])));
  }
  return (total * R * R) / 2;
}

const fieldRect = [
  [-93.58, 42.03],
  [-93.574, 42.03],
  [-93.574, 42.0344],
  [-93.58, 42.0344],
  [-93.58, 42.03],
];
const fieldL = [
  [-93.57, 42.03],
  [-93.565, 42.03],
  [-93.565, 42.034],
  [-93.568, 42.034],
  [-93.568, 42.033],
  [-93.57, 42.033],
  [-93.57, 42.03],
];
const fieldPondExt = [
  [-93.56, 42.031],
  [-93.554, 42.031],
  [-93.554, 42.035],
  [-93.56, 42.035],
  [-93.56, 42.031],
];
const fieldPondHole = [
  [-93.558, 42.0325],
  [-93.558, 42.0335],
  [-93.556, 42.0335],
  [-93.556, 42.0325],
  [-93.558, 42.0325],
];
const fieldSlant = [
  [-93.552, 42.03],
  [-93.547, 42.031],
  [-93.5478, 42.0348],
  [-93.553, 42.0342],
  [-93.552, 42.03],
];

for (const [name, ring] of [
  ["fieldRect", fieldRect],
  ["fieldL", fieldL],
  ["fieldPondExt", fieldPondExt],
  ["fieldSlant", fieldSlant],
]) {
  const s = signedRingArea(ring);
  if (s >= 0) {
    console.error(`FATAL: ${name} exterior ring signed area is ${s}; expected counterclockwise (negative under the Chamberlain-Duquette convention). Fix the fixture vertex order.`);
    process.exit(1);
  }
}
if (signedRingArea(fieldPondHole) <= 0) {
  console.error(`FATAL: pond hole signed area is not clockwise (positive under the Chamberlain-Duquette convention). Fix the fixture vertex order.`);
  process.exit(1);
}

const fields = {
  type: "FeatureCollection",
  name: "agri sample field set (deterministic geometry fixture, Story County Iowa area)",
  features: [
    {
      type: "Feature",
      properties: { name: "North quarter field", crop: "maize 2024" },
      geometry: { type: "Polygon", coordinates: [fieldRect] },
    },
    {
      type: "Feature",
      properties: { name: "L-shaped block", crop: "soybean 2024" },
      geometry: { type: "Polygon", coordinates: [fieldL] },
    },
    {
      type: "Feature",
      properties: { name: "Pond field", crop: "alfalfa 2024" },
      geometry: { type: "Polygon", coordinates: [fieldPondExt, fieldPondHole] },
    },
    {
      type: "Feature",
      properties: { name: "Slanted paddock", crop: "pasture" },
      geometry: { type: "Polygon", coordinates: [fieldSlant] },
    },
  ],
};

const fieldsPath = join(here, "agri-fields.geojson");
writeFileSync(fieldsPath, JSON.stringify(fields, null, 1));

console.log(`wrote ${fieldsPath}`);
for (const f of fields.features) {
  const a = turfArea(f);
  const ext = signedRingArea(f.geometry.coordinates[0]);
  let holeSum = 0;
  for (let r = 1; r < f.geometry.coordinates.length; r++) holeSum += Math.abs(signedRingArea(f.geometry.coordinates[r]));
  console.log(`  ${f.properties.name}: turf area ${(a / 10000).toFixed(4)} ha, inline net area ${((Math.abs(ext) - holeSum) / 10000).toFixed(4)} ha, rings ${f.geometry.coordinates.length}`);
}

// ------------------------------------------------------- heat units raster
const HU_W = 80;
const HU_H = 80;
const HU_SCALE = 0.001;
const HU_TOP_LON = -93.6;
const HU_TOP_LAT = 42.1;
const HU_NODATA_EDGE = 8; // bottom-right patch: x >= W-8 and y >= H-8

function heatUnitsAt(x, y) {
  if (x >= HU_W - HU_NODATA_EDGE && y >= HU_H - HU_NODATA_EDGE) return 0;
  const gradient = 1500 + Math.floor((x / HU_W) * 1200) + Math.floor((y / HU_H) * 400);
  return gradient + ((x * 3 + y * 5) % 50);
}

const huFlat = new Uint16Array(HU_W * HU_H);
for (let y = 0; y < HU_H; y++) {
  for (let x = 0; x < HU_W; x++) huFlat[y * HU_W + x] = heatUnitsAt(x, y);
}

const huBuf = await writeArrayBuffer(huFlat, {
  width: HU_W,
  height: HU_H,
  ModelPixelScale: [HU_SCALE, HU_SCALE, 0],
  ModelTiepoint: [0, 0, 0, HU_TOP_LON, HU_TOP_LAT, 0],
  GeographicTypeGeoKey: 4326,
  GTModelTypeGeoKey: 2,
  GeogCitationGeoKey: "WGS 84",
  GDAL_NODATA: "0",
});
const huPath = join(here, "agri-heat-units.tif");
writeFileSync(huPath, Buffer.from(huBuf));
console.log(`wrote ${huPath} (${Buffer.from(huBuf).byteLength} bytes), dims ${HU_W}x${HU_H}, pixels ${HU_SCALE} deg, top-left ${HU_TOP_LON},${HU_TOP_LAT}, nodata patch ${HU_NODATA_EDGE}x${HU_NODATA_EDGE} bottom-right`);

// expected zone counts for the documented thresholds [1800, 2100, 2400]
const HU_THRESHOLDS = [1800, 2100, 2400];
const huZoneCounts = [0, 0, 0, 0];
let huNodata = 0;
for (let y = 0; y < HU_H; y++) {
  for (let x = 0; x < HU_W; x++) {
    const v = heatUnitsAt(x, y);
    if (x >= HU_W - HU_NODATA_EDGE && y >= HU_H - HU_NODATA_EDGE) {
      huNodata++;
      continue;
    }
    let zi = 0;
    while (zi < HU_THRESHOLDS.length && v >= HU_THRESHOLDS[zi]) zi++;
    huZoneCounts[zi]++;
  }
}
console.log(`expected heat-unit zone counts (thresholds ${HU_THRESHOLDS.join(", ")}):`);
const zoneLabels = ["< 1800", "1800 to 2100", "2100 to 2400", ">= 2400"];
huZoneCounts.forEach((c, i) => console.log(`  ${zoneLabels[i]}: ${c}`));
console.log(`  nodata: ${huNodata}`);

// --------------------------------------------------------- canopy raster
const CP_W = 64;
const CP_H = 64;
const CP_SCALE = 0.0005;
const CP_NODATA_EDGE = 10; // top-left corner: x < 10 and y < 10
const CP_CENTER = 32;
const CP_RADIUS = 20;

const inCanopy = (x, y) => (x - CP_CENTER) * (x - CP_CENTER) + (y - CP_CENTER) * (y - CP_CENTER) <= CP_RADIUS * CP_RADIUS;
const blueAt = (x, y) => 100 + ((x * 2) % 60);
const greenAt = (x, y) => 300 + (y % 90);
const redAt = (x, y) => (inCanopy(x, y) ? 420 + ((x * y) % 80) : 900 + ((x * 3 + y * 2) % 200));
const nirAt = (x, y) => (inCanopy(x, y) ? 1900 + ((x + 2 * y) % 300) : 700 + ((x + y) % 150));

const cpFlat = new Uint16Array(CP_W * CP_H * 4);
let i = 0;
for (let y = 0; y < CP_H; y++) {
  for (let x = 0; x < CP_W; x++) {
    const inPatch = x < CP_NODATA_EDGE && y < CP_NODATA_EDGE;
    cpFlat[i++] = inPatch ? 0 : blueAt(x, y);
    cpFlat[i++] = inPatch ? 0 : greenAt(x, y);
    cpFlat[i++] = inPatch ? 0 : redAt(x, y);
    cpFlat[i++] = inPatch ? 0 : nirAt(x, y);
  }
}

const cpBuf = await writeArrayBuffer(cpFlat, {
  width: CP_W,
  height: CP_H,
  ModelPixelScale: [CP_SCALE, CP_SCALE, 0],
  ModelTiepoint: [0, 0, 0, 67.0, 25.0, 0],
  GeographicTypeGeoKey: 4326,
  GTModelTypeGeoKey: 2,
  GeogCitationGeoKey: "WGS 84",
  GDAL_NODATA: "0",
});
const cpPath = join(here, "agri-canopy-4band.tif");
writeFileSync(cpPath, Buffer.from(cpBuf));
console.log(`wrote ${cpPath} (${Buffer.from(cpBuf).byteLength} bytes), dims ${CP_W}x${CP_H}, 4 bands uint16, nodata patch ${CP_NODATA_EDGE}x${CP_NODATA_EDGE}`);

// expected NDVI and cover math straight from the formulas above
let ndviSum = 0;
let valid = 0;
let canopy = 0;
for (let y = 0; y < CP_H; y++) {
  for (let x = 0; x < CP_W; x++) {
    if (x < CP_NODATA_EDGE && y < CP_NODATA_EDGE) continue;
    const r = redAt(x, y);
    const n = nirAt(x, y);
    const v = (n - r) / (n + r);
    ndviSum += v;
    valid++;
    if (v >= 0.3) canopy++;
  }
}
console.log(`expected canopy NDVI mean over ${valid} valid cells: ${(ndviSum / valid).toFixed(10)}`);
console.log(`expected canopy cover fraction at threshold 0.3: ${canopy}/${valid} = ${(canopy / valid).toFixed(10)}`);
console.log(`all fixtures are deterministic: rerunning this script reproduces them byte-for-byte`);
