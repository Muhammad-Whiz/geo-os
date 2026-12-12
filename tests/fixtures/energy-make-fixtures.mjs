// GEO OS energy fixtures: deterministic generator, no randomness, no clock
// reads, no network. Every number below is fixed so the harness expectations
// stay stable across runs. These fixtures are INPUT constructions for the
// pure energy math functions, clearly labeled as such; they are never
// presented as observed data. Population attributes in the demand fixture are
// rounded 2023 Pakistan Bureau of Statistics census figures used as editable
// sample attributes (see the note field in each file).
// Run: node tests/fixtures/energy-make-fixtures.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
mkdirSync(HERE, { recursive: true });

function write(name, obj) {
  const p = join(HERE, name);
  writeFileSync(p, JSON.stringify(obj, null, 1) + "\n");
  console.log(`wrote ${p}`);
}

// 1. wind rose input: 24 hourly (speed m/s, direction deg from north) pairs.
// Construction, by index:
//   0..7   : dir 45 deg (NE sector center), speed 6.0
//   8..15  : dir 225 deg (SW sector center), speed 4.0
//   16..19 : dir 100 deg (E sector in 8-sector mode), speed 2.0
//   20..21 : dir 10 deg, speed 0.3 (below the 0.5 m/s calm threshold)
//   22..23 : dir null, speed 3.0 (direction unknown: counted invalid, never dropped silently)
write("energy-wind-rose-input.json", {
  note: "deterministic binning fixture for buildWindRose, not observed wind data",
  calmThresholdMs: 0.5,
  speeds: [6, 6, 6, 6, 6, 6, 6, 6, 4, 4, 4, 4, 4, 4, 4, 4, 2, 2, 2, 2, 0.3, 0.3, 3, 3],
  dirs: [45, 45, 45, 45, 45, 45, 45, 45, 225, 225, 225, 225, 225, 225, 225, 225, 100, 100, 100, 100, 10, 10, null, null],
});

// 2. voronoi catchments: 3 substation sites forming a right triangle plus 6
// load points, including an exact tie on the A/B bisector, a load sitting
// exactly on site A, and one load outside the bbox (allowed, noted honestly).
write("energy-voronoi-input.json", {
  note: "deterministic point set for voronoiCatchments, not real asset coordinates",
  bbox: { minLat: 24.84, maxLat: 24.9, minLon: 66.98, maxLon: 67.06 },
  sites: [
    { name: "A", lat: 24.86, lon: 67.01 },
    { name: "B", lat: 24.88, lon: 67.01 },
    { name: "C", lat: 24.86, lon: 67.04 },
  ],
  loads: [
    { lat: 24.855, lon: 67.0 },
    { lat: 24.885, lon: 67.02 },
    { lat: 24.862, lon: 67.038 },
    { lat: 24.87, lon: 67.01 },
    { lat: 24.86, lon: 67.01 },
    { lat: 24.9, lon: 67.06 },
  ],
});

// 3. demand proxy zones: rectangular proxy polygons around approximate
// Karachi district centers; populations are rounded 2023 PBS census values.
function rect(latC, lonC, halfLatDeg, halfLonDeg) {
  return [
    { lat: latC - halfLatDeg, lon: lonC - halfLonDeg },
    { lat: latC - halfLatDeg, lon: lonC + halfLonDeg },
    { lat: latC + halfLatDeg, lon: lonC + halfLonDeg },
    { lat: latC + halfLatDeg, lon: lonC - halfLonDeg },
  ];
}
write("energy-demand-zones.json", {
  note: "populations are rounded 2023 Pakistan Bureau of Statistics census figures used as editable sample attributes; polygons are rectangular proxies around approximate district centers, not official boundaries",
  loadFactor: 0.65,
  diversityFactor: 1,
  zones: [
    { name: "Karachi Central", polygon: rect(24.925, 67.03, 0.03, 0.04), population: 3820000, perCapitaW: 450 },
    { name: "Karachi East", polygon: rect(24.885, 67.11, 0.03, 0.04), population: 3950000, perCapitaW: 420 },
    { name: "Karachi South", polygon: rect(24.85, 67.0, 0.03, 0.04), population: 2330000, perCapitaW: 480 },
    { name: "Korangi", polygon: rect(24.83, 67.13, 0.03, 0.04), population: 3200000, perCapitaW: 380 },
  ],
});

// 4. corridor polylines for the sinuosity tool.
write("energy-corridors.json", {
  note: "deterministic polylines for corridorSinuosity, not surveyed alignments",
  straight: [
    { lat: 24.86, lon: 67.0 },
    { lat: 24.86, lon: 67.04 },
  ],
  zigzag: [
    { lat: 24.86, lon: 67.0 },
    { lat: 24.87, lon: 67.02 },
    { lat: 24.86, lon: 67.04 },
  ],
  loop: [
    { lat: 24.86, lon: 67.0 },
    { lat: 24.87, lon: 67.02 },
    { lat: 24.86, lon: 67.0 },
  ],
});

// 5. terrain profile inputs: an east-west line with DEM samples exactly on
// the line. rampSamples climb 10 m per 0.002 deg (11 samples, 100 to 200 m).
// stepSamples clone the ramp but jump 40 m between samples 5 and 6 so the
// max gradient flag has exactly one planted location.
const line = [
  { lat: 24.85, lon: 67.0 },
  { lat: 24.85, lon: 67.02 },
];
const rampSamples = [];
const stepSamples = [];
for (let i = 0; i <= 10; i++) {
  const lon = 67.0 + 0.002 * i;
  rampSamples.push({ lat: 24.85, lon, elevM: 100 + 10 * i });
  let elevM = 100 + 10 * i;
  if (i === 6) elevM = 190;
  if (i === 7) elevM = 200;
  if (i === 8) elevM = 210;
  if (i === 9) elevM = 220;
  if (i === 10) elevM = 230;
  stepSamples.push({ lat: 24.85, lon, elevM });
}
write("energy-terrain.json", {
  note: "deterministic DEM sample construction for terrainProfile, not real survey elevations",
  line,
  rampSamples,
  stepSamples,
});

console.log("energy fixtures written deterministically");
