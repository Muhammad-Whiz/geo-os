#!/usr/bin/env node
// Deterministic fixture generator for the disaster vertical verifier
// (scripts/verify-disaster.mjs). No randomness and no network: every fixture
// is written from the constants below so runs are reproducible. The Karachi
// coordinates are plausible but synthetic and every fixture that represents
// buildings or population is labeled SAMPLE in its data.
// Run: node tests/fixtures/disaster/make-fixtures.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = HERE;

// platform planar convention (same constants as src/lib/geoos/disaster.ts)
const M_PER_DEG_LAT = 110540;
const M_PER_DEG_LON_COS = 111320;
const DEG = Math.PI / 180;

// grid cell center for row r, col c given the origin (center of cell 0,0)
function cellToLatLon(originLat, originLon, row, col, cellSizeM) {
  const lat = originLat - (row * cellSizeM) / M_PER_DEG_LAT;
  const lon = originLon + (col * cellSizeM) / (M_PER_DEG_LON_COS * Math.cos(originLat * DEG));
  return { lat, lon };
}

// ---------------------------------------------------------------------------
// fixture 1: HAZUS flood damage inventory (SAMPLE: Karachi coastal buildings)
// depths are water above the first floor in meters; 0.762 m is exactly 2.5 ft,
// 3.048 m is exactly 10 ft, so hand-checked interpolations are stable.
// ---------------------------------------------------------------------------
const hazusInventory = {
  label: "SAMPLE inventory: Karachi coastal buildings (synthetic values, not real parcels)",
  inventory: [
    { id: "KHI-001", structureType: "resOneStory", structureValue: 6000000, contentValue: 2000000, firstFloorElevM: 3.2 },
    { id: "KHI-002", structureType: "resOneStory", structureValue: 7500000, contentValue: 2500000, firstFloorElevM: 2.8 },
    { id: "KHI-003", structureType: "resMultiStory", structureValue: 22000000, contentValue: 7000000, firstFloorElevM: 4.5 },
    { id: "KHI-004", structureType: "resMultiStory", structureValue: 18000000, contentValue: 6000000, firstFloorElevM: 3.9 },
    { id: "KHI-005", structureType: "commercial", structureValue: 35000000, contentValue: 18000000, firstFloorElevM: 2.5 },
    { id: "KHI-006", structureType: "commercial", structureValue: 26000000, contentValue: 12000000, firstFloorElevM: 3.0 },
    { id: "KHI-007", structureType: "resOneStory", structureValue: 5000000, contentValue: 1500000, firstFloorElevM: 5.5 },
    { id: "KHI-008", structureType: "resMultiStory", structureValue: 20000000, contentValue: 6500000, firstFloorElevM: 4.1 },
  ],
  depthsById: { "KHI-001": 2.0, "KHI-002": 0.762, "KHI-003": 1.5, "KHI-004": 2.5, "KHI-005": 3.048, "KHI-006": 0.5, "KHI-007": 0, "KHI-008": 4.0 },
  uniformDepthM: 2.0,
  sensitivityBand: 0.25,
  curveOverride: { commercial: [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75] },
};

// ---------------------------------------------------------------------------
// fixture 2: hand-drawn bathtub grids.
// main 6x6: a 9-cell pool touches the north boundary (row 0) and stays
// connected through rows 1 to 3; the isolated 2 m cell at (4,4) is below the
// 3.5 m level but walled in by 4 and 5 m cells, so connected mode must NOT
// flood it while naive mode must.
// nodata 4x4: the basin is fully enclosed (no boundary cell below water), so
// connected mode floods nothing while naive mode floods all four basin cells.
// ---------------------------------------------------------------------------
const grid6x6 = {
  rows: 6,
  cols: 6,
  cellSizeM: 10,
  originLat: 24.8,
  originLon: 67.05,
  waterLevelM: 3.5,
  dem: [
    [3, 3, 4, 5, 5, 5],
    [5, 3, 3, 3, 4, 5],
    [5, 2.5, 3, 3, 4, 5],
    [5, 4, 3, 4, 4, 5],
    [5, 5, 4, 5, 2, 5],
    [5, 5, 5, 5, 5, 5],
  ],
  spillAtPool: { row: 0, col: 0 },
  spillAtPond: { row: 4, col: 4 },
};

const grid4x4Nodata = {
  rows: 4,
  cols: 4,
  cellSizeM: 10,
  originLat: 24.9,
  originLon: 67.2,
  waterLevelM: 3.5,
  dem: [
    [null, 5, 5, 5],
    [5, 3, 3, 5],
    [5, 3, 3, 5],
    [5, 5, 5, 5],
  ],
  spillInside: { row: 1, col: 1 },
};

const bathtubInventoryPoints = [
  { id: "INV-POOL", row: 1, col: 2 },
  { id: "INV-POND", row: 4, col: 4 },
  { id: "INV-DRY", row: 5, col: 5 },
  { id: "INV-EDGE", row: 0, col: 4 },
].map((p) => ({
  id: p.id,
  ...cellToLatLon(grid6x6.originLat, grid6x6.originLon, p.row, p.col, grid6x6.cellSizeM),
  row: p.row,
  col: p.col,
}));

const bathtub = {
  label: "SAMPLE hand-drawn coastal DEM (synthetic elevations)",
  grid: grid6x6,
  nodataGrid: grid4x4Nodata,
  inventory: bathtubInventoryPoints,
};

// ---------------------------------------------------------------------------
// fixture 3: Holland (1980) cyclone screening case
// dP = 1010 - 950 = 60 hPa; the verifier hand-computes V(Rm) from these
// numbers at latitude 20 degrees and cross-checks the lib's direct formula.
// ---------------------------------------------------------------------------
const cyclone = {
  label: "SAMPLE Arabian Sea cyclone screening case near Karachi (parametric storm, not a real event)",
  params: {
    centerLat: 24.4,
    centerLon: 66.9,
    centralPressureHpa: 950,
    ambientPressureHpa: 1010,
    radiusMaxWindKm: 25,
    forwardSpeedKmh: 15,
    headingDeg: 45,
    shapeB: 1.3,
    rhoAirKgM3: 1.0,
    gridSizeN: 41,
    gridSpacingKm: 5,
  },
  inventory: [
    { id: "KHI-CITY", lat: 24.86, lon: 67.0 },
    { id: "KHI-CLIFTON", lat: 24.8, lon: 67.05 },
    { id: "KHI-KEAMARI", lat: 24.87, lon: 66.98 },
    { id: "KHI-PORT-QASIM", lat: 24.77, lon: 67.33 },
    { id: "SEA-SW", lat: 23.95, lon: 66.2 },
  ],
};

// ---------------------------------------------------------------------------
// fixture 4: evacuation accessibility and prepositioning (SAMPLE: Karachi)
// accessibility: 6 population points of 800 persons each (4800 total) so the
// clearing-hours heuristic divides exactly: 4800 / 3 = 1600 vehicles over
// 2 lanes at 800 vehicles per lane per hour = 1.0 hour.
// P1 to P4 sit within the 30 minute threshold of their nearest shelter and
// P5, P6 are far enough to be underserved.
// prepositioning: warehouses and relief-demand points, plus two small 4-supply
// x 4-demand cases used by the verifier for greedy vs brute force:
//   caseA greedy equals the brute-force optimum (clean diagonal matches)
//   caseB greedy is strictly worse than the optimum (the globally closest
//     pair S2-D1 steals the supply that D2 needs, the classic greedy failure)
// ---------------------------------------------------------------------------
const evacuation = {
  label: "SAMPLE evacuation scenario: Karachi coastal population points and shelters (synthetic)",
  points: [
    { id: "P1", lat: 24.865, lon: 67.033, persons: 800 },
    { id: "P2", lat: 24.87, lon: 67.05, persons: 800 },
    { id: "P3", lat: 24.845, lon: 67.075, persons: 800 },
    { id: "P4", lat: 24.878, lon: 67.062, persons: 800 },
    { id: "P5", lat: 24.9, lon: 67.15, persons: 800 },
    { id: "P6", lat: 24.78, lon: 67.01, persons: 800 },
  ],
  shelters: [
    { id: "SH-A", lat: 24.86, lon: 67.03, capacity: 4000 },
    { id: "SH-B", lat: 24.88, lon: 67.06, capacity: 3000 },
    { id: "SH-C", lat: 24.84, lon: 67.08, capacity: 2000 },
  ],
  options: { walkSpeedKmh: 5, detourRatio: 1.3, thresholdMin: 30, lanes: 2, personsPerVehicle: 3, roadCapacityVehPerLaneHour: 800 },
  supplies: [
    { id: "W1", lat: 24.85, lon: 66.95, tons: 30 },
    { id: "W2", lat: 24.9, lon: 67.1, tons: 20 },
  ],
  demands: [
    { id: "D-KORANGI", lat: 24.82, lon: 67.09, tons: 12 },
    { id: "D-LYARI", lat: 24.865, lon: 67.0, tons: 10 },
    { id: "D-KEAMARI", lat: 24.875, lon: 66.98, tons: 8 },
    { id: "D-IBRAHIM", lat: 24.835, lon: 67.07, tons: 14 },
  ],
  greedyCaseA: {
    label: "greedy equals brute-force optimum (each demand's nearest supply is strictly unique)",
    supplies: [
      { id: "S1", lat: 24.0, lon: 66.0, tons: 1 },
      { id: "S2", lat: 24.0, lon: 66.025, tons: 1 },
      { id: "S3", lat: 25.0, lon: 66.0, tons: 1 },
      { id: "S4", lat: 25.0, lon: 66.025, tons: 1 },
    ],
    demands: [
      { id: "D1", lat: 24.0, lon: 66.01, tons: 1 },
      { id: "D2", lat: 24.0, lon: 66.035, tons: 1 },
      { id: "D3", lat: 25.0, lon: 66.01, tons: 1 },
      { id: "D4", lat: 25.0, lon: 66.035, tons: 1 },
    ],
  },
  greedyCaseB: {
    label: "greedy strictly worse than optimum (closest pair steals the supply D2 needs)",
    supplies: [
      { id: "S1", lat: 24.0, lon: 66.0, tons: 1 },
      { id: "S2", lat: 24.0, lon: 66.0148, tons: 1 },
      { id: "S3", lat: 25.0, lon: 66.0, tons: 1 },
      { id: "S4", lat: 25.0, lon: 66.025, tons: 1 },
    ],
    demands: [
      { id: "D1", lat: 24.0, lon: 66.0098, tons: 1 },
      { id: "D2", lat: 24.0, lon: 66.0256, tons: 1 },
      { id: "D3", lat: 25.0, lon: 66.01, tons: 1 },
      { id: "D4", lat: 25.0, lon: 66.035, tons: 1 },
    ],
  },
};

// ---------------------------------------------------------------------------
// fixture 5: readiness self-assessment scores (SAMPLE, caller-supplied)
// ---------------------------------------------------------------------------
const readiness = {
  label: "SAMPLE readiness self-assessment scores (caller-supplied, not verified by anything)",
  scores: [2, 2, 1, 2, 1, 2, 0, 2, 2, 1, 2, 2, 1, 2, 2, 1, 2, 2, 2, 0],
  customWeights: [5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5],
};

const FILES = {
  "disaster-hazus-inventory.json": hazusInventory,
  "disaster-bathtub-dem.json": bathtub,
  "disaster-cyclone-case.json": cyclone,
  "disaster-evacuation-case.json": evacuation,
  "disaster-readiness-scores.json": readiness,
};

mkdirSync(OUT, { recursive: true });
for (const [name, obj] of Object.entries(FILES)) {
  writeFileSync(join(OUT, name), JSON.stringify(obj, null, 2) + "\n", "utf8");
  console.log(`wrote ${join(OUT, name)}`);
}
