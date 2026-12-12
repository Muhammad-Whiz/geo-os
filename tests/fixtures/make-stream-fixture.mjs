// GEO OS hydrology fixture: a deterministic 61x48 elevation GeoTIFF shaped as
// a V-shaped valley that forces D8 flow convergence onto a single central
// channel, so the expected flow accumulation, stream cell count, stream
// length, Strahler order and watershed sizes are all computable analytically
// from the construction (not from running the algorithm).
//
// Construction (row index r grows southward, col index c grows eastward):
//   elevation(r, c) = H0 - RY * r + X * |c - CHANNEL_COL|
//   H0 = 500 m, RY = 0.5 m south drop per row, X = 2.0 m wall rise per cell.
// With RY = 0.5 and X = 2.0 the steepest-descent slope of a wall cell moving
// toward the channel is X / cell (2.0/1) which beats the diagonal move
// (RY + X)/sqrt(2) = 2.5/1.41421 = 1.76777, so every off-channel cell flows
// due east or due west into the central column, and every channel cell flows
// due south (its diagonal neighbors are X + RY higher). Exactly one cell (the
// channel outlet at the last row) has no lower neighbor.
//
// Consequences (all asserted by scripts/verify-hydro.mjs):
//   - fillSinks raises 0 cells (every cell has a strictly lower neighbor)
//   - flow codes: west-side cells -> 1 (E), east-side cells -> 5 (W),
//     channel cells -> 3 (S), outlet -> terminal (0); terminalCellCount = 1
//   - accumulation at the outlet (row 47, col 30) = COLS * ROWS = 2928
//   - accumulation at channel row r = (r + 1) * COLS; lateral cells in row r
//     accumulate c + 1 (west side) or COLS - c (east side), max 30
//   - streams at threshold 200 = channel rows 3..47 (45 cells), one chain,
//     total length 44 * cellSize (cardinal edges only)
//   - Strahler max order 1 (a single chain, no tributary above threshold)
//   - watershed of the outlet = every cell (2928); of channel cell (20, 30) =
//     21 * COLS = 1281; of east-side cell (10, 40) = COLS - 40 = 21
//
// The bbox is generated so east-west and north-south cell sizes are both
// 100 m under the documented flat-earth approximation
// (111320*cos(latMid) per degree lon, 110540 per degree lat), using the
// latMid the pipeline itself will compute.
// Run: node tests/fixtures/make-stream-fixture.mjs
import { writeArrayBuffer } from "geotiff";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const COLS = 61;
const ROWS = 48;
const CHANNEL_COL = 30;
const H0 = 500;
const SOUTH_DROP_PER_ROW = 0.5;
const WALL_RISE_PER_CELL = 2.0;
const WEST = 66.98;
const SOUTH = 24.8;
const NOMINAL_CELL_M = 100;
const M_PER_DEG_LAT = 110540;
const M_PER_DEG_LON_EQUATOR = 111320;

const rad = (deg) => (deg * Math.PI) / 180;

// north span from the latitude factor first, then derive latMid the same way
// the pipeline does, then the east-west span from cos(latMid)
const latSpan = (ROWS * NOMINAL_CELL_M) / M_PER_DEG_LAT;
const NORTH = SOUTH + latSpan;
const latMid = (SOUTH + NORTH) / 2;
const metersPerLon = M_PER_DEG_LON_EQUATOR * Math.cos(rad(latMid));
const lonStep = NOMINAL_CELL_M / metersPerLon;
const EAST = WEST + COLS * lonStep;
const cellSizeXM = (EAST - WEST) / COLS * metersPerLon;
const cellSizeYM = (NORTH - SOUTH) / ROWS * M_PER_DEG_LAT;
const cellSizeM = (cellSizeXM + cellSizeYM) / 2;

const values = new Float32Array(COLS * ROWS);
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    values[r * COLS + c] = H0 - SOUTH_DROP_PER_ROW * r + WALL_RISE_PER_CELL * Math.abs(c - CHANNEL_COL);
  }
}
let minElev = Infinity;
let maxElev = -Infinity;
for (let i = 0; i < values.length; i++) {
  if (values[i] < minElev) minElev = values[i];
  if (values[i] > maxElev) maxElev = values[i];
}

const ab = await writeArrayBuffer(values, {
  width: COLS,
  height: ROWS,
  ModelPixelScale: [(EAST - WEST) / COLS, (NORTH - SOUTH) / ROWS, 0],
  ModelTiepoint: [0, 0, 0, WEST, NORTH, 0],
  GTModelTypeGeoKey: 2,
  GeographicTypeGeoKey: 4326,
  GeogCitationGeoKey: "WGS 84",
});

const tifPath = join(HERE, "hydro-valley-dem.tif");
const metaPath = join(HERE, "hydro-valley-dem.meta.json");
writeFileSync(tifPath, Buffer.from(ab));

const meta = {
  file: "hydro-valley-dem.tif",
  generatedBy: "tests/fixtures/make-stream-fixture.mjs (geotiff.js writeArrayBuffer)",
  construction: {
    cols: COLS,
    rows: ROWS,
    channelCol: CHANNEL_COL,
    h0Meters: H0,
    southDropPerRowMeters: SOUTH_DROP_PER_ROW,
    wallRisePerCellMeters: WALL_RISE_PER_CELL,
    formula: "elevation(r, c) = 500 - 0.5*r + 2.0*|c - 30|; r grows southward, c grows eastward",
    steepestDescentNote: "wall slope toward channel X/cell = 2.0 beats diagonal (RY+X)/sqrt2 = 1.76777, so walls flow due E/W into the channel and the channel flows due S",
  },
  bbox: [WEST, SOUTH, EAST, NORTH],
  minElev,
  maxElev,
  expectedCellSizeM: cellSizeM,
  expected: {
    filledCellCount: 0,
    terminalCellCount: 1,
    terminalCell: { col: CHANNEL_COL, row: ROWS - 1 },
    directionHistogram: { code0: 1, code1E: ROWS * CHANNEL_COL, code3S: ROWS - 1, code5W: ROWS * (COLS - 1 - CHANNEL_COL) },
    flowCodes: [
      { col: CHANNEL_COL, row: 10, code: 3, note: "channel cell flows due south" },
      { col: 20, row: 10, code: 1, note: "west wall flows due east" },
      { col: 40, row: 10, code: 5, note: "east wall flows due west" },
    ],
    outletAccumulation: COLS * ROWS,
    accumulation: {
      outletCol: CHANNEL_COL,
      outletRow: ROWS - 1,
      value: COLS * ROWS,
      midChannelCol: CHANNEL_COL,
      midChannelRow: 20,
      midChannelValue: 21 * COLS,
      sideCellCol: 40,
      sideCellRow: 10,
      sideCellValue: COLS - 40,
    },
    accMax: COLS * ROWS,
    streams: {
      threshold: 200,
      cellCount: ROWS - 3,
      firstCell: { col: CHANNEL_COL, row: 3 },
      lastCell: { col: CHANNEL_COL, row: ROWS - 1 },
      totalLengthM: (ROWS - 4) * NOMINAL_CELL_M,
      note: "channel rows where (r+1)*61 >= 200, i.e. r >= 3; 45 cells in one chain with 44 cardinal edges",
    },
    strahler: { maxOrder: 1, perOrderCounts: { 1: ROWS - 3 }, note: "single chain: lateral cells top out at accumulation 30, below the 200 threshold" },
    watersheds: [
      { outletCol: CHANNEL_COL, outletRow: ROWS - 1, cells: COLS * ROWS, areaM2: COLS * ROWS * cellSizeM * cellSizeM, note: "outlet: the whole grid drains to it" },
      { outletCol: CHANNEL_COL, outletRow: 20, cells: 21 * COLS, areaM2: 21 * COLS * cellSizeM * cellSizeM, note: "mid-channel: rows 0..20" },
      { outletCol: 40, outletRow: 10, cells: COLS - 40, areaM2: (COLS - 40) * cellSizeM * cellSizeM, note: "east wall cell: only row 10 columns 40..60 flow through it" },
    ],
  },
};
writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`);

console.log(
  `hydro-valley-dem.tif written: ${COLS}x${ROWS} cells, elevation min ${minElev}, max ${maxElev}`,
);
console.log(`bbox [${WEST}, ${SOUTH}, ${EAST}, ${NORTH}] (Karachi), latMid ${latMid}`);
console.log(`cell size east-west ${cellSizeXM} m, north-south ${cellSizeYM} m, mean ${cellSizeM} m`);
console.log("analytic expectations printed from the construction (see hydro-valley-dem.meta.json):");
console.log(`  filledCellCount ${meta.expected.filledCellCount}, terminalCellCount ${meta.expected.terminalCellCount}`);
console.log(`  flow codes: (30,10)->3 S, (20,10)->1 E, (40,10)->5 W; histogram E ${meta.expected.directionHistogram.code1E}, S ${meta.expected.directionHistogram.code3S}, W ${meta.expected.directionHistogram.code5W}, terminal ${meta.expected.directionHistogram.code0}`);
console.log(`  accumulation at outlet (30,47) = ${meta.expected.outletAccumulation}, mid-channel (30,20) = ${meta.expected.accumulation.midChannelValue}, side cell (40,10) = ${meta.expected.accumulation.sideCellValue}, accMax ${meta.expected.accMax}`);
console.log(`  streams @threshold ${meta.expected.streams.threshold}: ${meta.expected.streams.cellCount} cells, length ${meta.expected.streams.totalLengthM} m`);
console.log(`  Strahler max order ${meta.expected.strahler.maxOrder}, per-order counts ${JSON.stringify(meta.expected.strahler.perOrderCounts)}`);
for (const w of meta.expected.watersheds) {
  console.log(`  watershed outlet (${w.outletCol},${w.outletRow}): ${w.cells} cells, ${w.areaM2} m2`);
}
