// GEO OS synthetic DEM fixture: a deterministic 64x64 elevation GeoTIFF
// (gaussian hill + diagonal ridge on a gentle slope) georeferenced inside
// Karachi. Writes karachi-dem-synth.tif plus a sidecar meta JSON holding the
// exact expected min/max elevation so verify-terrain3d.mjs can assert against
// printed expectations without re-deriving the formula twice.
// Run: node tests/fixtures/make-dem-fixture.mjs
import { writeArrayBuffer } from "geotiff";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const COLS = 64;
const ROWS = 64;
const WEST = 66.95;
const EAST = 67.15;
const SOUTH = 24.75;
const NORTH = 24.95;

// v runs 0 (north) to 1 (south), u runs 0 (west) to 1 (east)
function elevation(u, v) {
  const base = 14 + 18 * u; // gentle west-east slope
  const hill = 210 * Math.exp(-((u - 0.66) ** 2 + (v - 0.3) ** 2) / (2 * 0.11 * 0.11));
  const ridgeCenter = 0.18 + 0.55 * u;
  const ridge = 95 * Math.exp(-((v - ridgeCenter) ** 2) / (2 * 0.065 * 0.065));
  const ripple = 2.5 * Math.sin(u * 29.0) * Math.cos(v * 23.0);
  return base + hill + ridge + ripple;
}

const values = new Float32Array(COLS * ROWS);
for (let r = 0; r < ROWS; r++) {
  for (let c = 0; c < COLS; c++) {
    values[r * COLS + c] = elevation(c / (COLS - 1), r / (ROWS - 1));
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

const tifPath = join(HERE, "karachi-dem-synth.tif");
const metaPath = join(HERE, "karachi-dem-synth.meta.json");
writeFileSync(tifPath, Buffer.from(ab));
const meta = {
  file: "karachi-dem-synth.tif",
  generatedBy: "tests/fixtures/make-dem-fixture.mjs (geotiff.js writeArrayBuffer)",
  cols: COLS,
  rows: ROWS,
  minElev,
  maxElev,
  bbox: [WEST, SOUTH, EAST, NORTH],
  formula: "base 14 + 18u; gaussian hill 210*exp(-((u-0.66)^2+(v-0.30)^2)/(2*0.11^2)); ridge 95*exp(-((v-(0.18+0.55u))^2)/(2*0.065^2)); ripple 2.5*sin(29u)*cos(23v); u west->east, v north->south",
};
writeFileSync(metaPath, `${JSON.stringify(meta, null, 2)}\n`);

console.log(
  `karachi-dem-synth.tif written: ${COLS}x${ROWS} cells, elevation min ${minElev}, max ${maxElev}, bbox [${WEST}, ${SOUTH}, ${EAST}, ${NORTH}] (Karachi)`,
);
