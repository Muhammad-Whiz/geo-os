#!/usr/bin/env node
// GEO OS Raster Lab fixture generator: writes a real 4-band GeoTIFF with
// deterministic pixel formulas so NDVI and band math are exactly computable
// by an independent reimplementation in the verify script.
//
// Layout (x, y are pixel column / row from the top-left corner):
//   band 1 (blue)  = 200 + ((x*2 + y*3) % 300)   range 200..499
//   band 2 (green) = 500 + ((x + y)     % 400)   range 500..899
//   band 3 (red)   = 400 + ((x + y*2)   % 2000)  range 400..2399
//   band 4 (NIR)   = 800 + ((x*3 + y)   % 1600)  range 800..2399
//   nodata patch: x < 12 and y < 12 gets 0 in every band (GDAL_NODATA = 0)
//
// NDVI here is (b4 - b3) / (b4 + b3) on cells outside the nodata patch.
// The script prints the expected NDVI mean, valid and nodata cell counts and
// the first 5 expected cells of the band-math probe expression b1*2+b2.
import { writeArrayBuffer } from "geotiff";
import { writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const here = dirname(fileURLToPath(import.meta.url));
const outPath = join(here, "karachi-multiband-4b.tif");

const WIDTH = 64;
const HEIGHT = 64;
const BANDS = 4;
const NODATA = 0;
const NODATA_EDGE = 12; // corner patch: x < 12 and y < 12

function blueAt(x, y) { return 200 + ((x * 2 + y * 3) % 300); }
function greenAt(x, y) { return 500 + ((x + y) % 400); }
function redAt(x, y) { return 400 + ((x + y * 2) % 2000); }
function nirAt(x, y) { return 800 + ((x * 3 + y) % 1600); }

// pixel-interleaved flat array (PlanarConfiguration = 1, chunky)
const flat = new Uint16Array(WIDTH * HEIGHT * BANDS);
let i = 0;
for (let y = 0; y < HEIGHT; y++) {
  for (let x = 0; x < WIDTH; x++) {
    const inPatch = x < NODATA_EDGE && y < NODATA_EDGE;
    if (inPatch) {
      flat[i++] = NODATA;
      flat[i++] = NODATA;
      flat[i++] = NODATA;
      flat[i++] = NODATA;
    } else {
      flat[i++] = blueAt(x, y);
      flat[i++] = greenAt(x, y);
      flat[i++] = redAt(x, y);
      flat[i++] = nirAt(x, y);
    }
  }
}

const buf = await writeArrayBuffer(flat, {
  width: WIDTH,
  height: HEIGHT,
  ModelPixelScale: [0.0005, 0.0005, 0],
  ModelTiepoint: [0, 0, 0, 67.0, 25.0, 0],
  GeographicTypeGeoKey: 4326,
  GTModelTypeGeoKey: 2,
  GeogCitationGeoKey: "WGS 84",
  GDAL_NODATA: String(NODATA),
});

writeFileSync(outPath, Buffer.from(buf));

// independent expectation math, computed straight from the formulas above
let sum = 0;
let valid = 0;
let nodata = 0;
for (let y = 0; y < HEIGHT; y++) {
  for (let x = 0; x < WIDTH; x++) {
    if (x < NODATA_EDGE && y < NODATA_EDGE) { nodata++; continue; }
    const red = redAt(x, y);
    const nir = nirAt(x, y);
    sum += (nir - red) / (nir + red);
    valid++;
  }
}
const expectedMean = sum / valid;

const probe = [];
for (let x = 0; x < 5; x++) probe.push(2 * blueAt(x, 0) + greenAt(x, 0));

console.log(`wrote ${outPath} (${Buffer.from(buf).length} bytes)`);
console.log(`dims ${WIDTH}x${HEIGHT} bands ${BANDS} sample format uint16 nodata ${NODATA}`);
console.log(`nodata patch ${NODATA_EDGE}x${NODATA_EDGE} = ${nodata} cells, valid cells ${valid}`);
console.log(`expected NDVI mean ${expectedMean.toFixed(10)} over ${valid} valid cells`);
console.log(`expected b1*2+b2 first 5 cells: ${probe.join(", ")}`);
console.log(`note: NDVI mean above is over valid cells only; the ${nodata} nodata cells are excluded`);
