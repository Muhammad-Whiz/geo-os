#!/usr/bin/env node
// GEO OS change detection pair fixture generator: writes real two-band
// GeoTIFFs (band 1 = red, band 2 = NIR) on one identical 64x64 grid so the
// NDVI change between them is exactly known, plus two auxiliary grids used by
// scripts/verify-raster-change.mjs:
//
//   geo-change-before.tif        64x64, red + NIR at date A, tiepoint 67.0/25.0
//   geo-change-after.tif         64x64, same georeference, NIR drops by 0.2 in
//                                the left half (x < 32) and rises by 0.15 in
//                                the right half (x >= 32)
//   geo-change-after-shifted.tif same pixels as after, bbox shifted so
//                                alignment must fail with a verbatim error
//   geo-change-small.tif         32x32, same bbox footprint as
//                                geo-karachi-lc.tif ([67, 24.9, 67.1, 25]) so
//                                the verify can exercise the nearest-decimation
//                                alignment path
//
// Pixel formulas (x, y are pixel column / row from the top-left corner):
//   red(x, y)       = 0.3 + 0.1 * ((x + 2*y) % 8) / 8     range 0.3..0.3875
//   nirBefore(x, y) = 0.5 + 0.1 * ((3*x + y) % 16) / 16   range 0.5..0.59375
//   nirAfter(x, y)  = nirBefore(x, y) - 0.2  (x < 32)     NDVI drops hard
//                   = nirBefore(x, y) + 0.15 (x >= 32)    NDVI rises hard
//   redSmall(x, y)  = 0.35 + 0.05 * ((x + y) % 4) / 4
//   nirSmall(x, y)  = 0.45 + 0.15 * ((2*x + y) % 8) / 8
//
// With gain/loss thresholds of 0.05 every left-half cell is NDVI loss and
// every right-half cell is NDVI gain: the smallest |NDVI shift| is about
// 0.10 (gain side) and 0.15 (loss side), far beyond the thresholds, so the
// class counts are exact: gain 2048, loss 2048, stable 0, nodata 0.
import { writeArrayBuffer } from "geotiff";
import { writeFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const here = dirname(fileURLToPath(import.meta.url));

const W = 64;
const H = 64;
const SCALE = 0.0005;
const ORIGIN_X = 67.0;
const ORIGIN_Y = 25.0;

const redAt = (x, y) => 0.3 + 0.1 * ((x + 2 * y) % 8) / 8;
const nirBeforeAt = (x, y) => 0.5 + 0.1 * ((3 * x + y) % 16) / 16;
const nirAfterAt = (x, y) => (x < 32 ? nirBeforeAt(x, y) - 0.2 : nirBeforeAt(x, y) + 0.15);
const ndviAt = (r, n) => (n - r) / (n + r);

function twoBandFlat(width, height, band1, band2) {
  const flat = new Float32Array(width * height * 2);
  let i = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      flat[i++] = band1(x, y);
      flat[i++] = band2(x, y);
    }
  }
  return flat;
}

const beforeFlat = twoBandFlat(W, H, redAt, nirBeforeAt);
const afterFlat = twoBandFlat(W, H, redAt, nirAfterAt);

function beforeGeoref() {
  return {
    width: W,
    height: H,
    ModelPixelScale: [SCALE, SCALE, 0],
    ModelTiepoint: [0, 0, 0, ORIGIN_X, ORIGIN_Y, 0],
    GeographicTypeGeoKey: 4326,
    GTModelTypeGeoKey: 2,
    GeogCitationGeoKey: "WGS 84",
  };
}

function shiftedGeoref() {
  return { ...beforeGeoref(), ModelTiepoint: [0, 0, 0, 67.02, 24.98, 0] };
}

const SMALL_W = 32;
const SMALL_H = 32;
const SMALL_SCALE = 0.1 / SMALL_W; // 0.003125: 32 cells cover the same 0.1 deg
const redSmallAt = (x, y) => 0.35 + 0.05 * ((x + y) % 4) / 4;
const nirSmallAt = (x, y) => 0.45 + 0.15 * ((2 * x + y) % 8) / 8;
const smallFlat = twoBandFlat(SMALL_W, SMALL_H, redSmallAt, nirSmallAt);

// geotiff.js writeArrayBuffer mutates the metadata object (it deletes
// width/height and writes ImageWidth/ImageLength), so every file gets a
// freshly built options object.
const files = [
  { name: "geo-change-before.tif", flat: beforeFlat, opts: beforeGeoref() },
  { name: "geo-change-after.tif", flat: afterFlat, opts: beforeGeoref() },
  { name: "geo-change-after-shifted.tif", flat: afterFlat, opts: shiftedGeoref() },
  {
    name: "geo-change-small.tif",
    flat: smallFlat,
    opts: { width: SMALL_W, height: SMALL_H, ModelPixelScale: [SMALL_SCALE, SMALL_SCALE, 0], ModelTiepoint: [0, 0, 0, ORIGIN_X, ORIGIN_Y, 0], GeographicTypeGeoKey: 4326, GTModelTypeGeoKey: 2, GeogCitationGeoKey: "WGS 84" },
  },
];

for (const f of files) {
  const buf = Buffer.from(await writeArrayBuffer(f.flat, f.opts));
  writeFileSync(join(here, f.name), buf);
  console.log(`wrote ${join(here, f.name)} (${buf.length} bytes)`);
}

// independent expectation math straight from the formulas above (Math.fround
// mirrors the Float32 storage the files actually carry)
const fr = Math.fround;
let ndviDiffSum = 0;
let gain = 0;
let loss = 0;
let stable = 0;
const GAIN_T = 0.05;
const LOSS_T = 0.05;
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const red = fr(redAt(x, y));
    const nb = fr(nirBeforeAt(x, y));
    const na = fr(nirAfterAt(x, y));
    const d = fr(ndviAt(red, na)) - fr(ndviAt(red, nb));
    ndviDiffSum += d;
    if (d > 0 && d >= GAIN_T) gain++;
    else if (d < 0 && -d >= LOSS_T) loss++;
    else stable++;
  }
}
const total = W * H;
const bboxBefore = [ORIGIN_X, ORIGIN_Y - H * SCALE, ORIGIN_X + W * SCALE, ORIGIN_Y];
console.log("");
console.log(`pair grid ${W}x${H} = ${total} cells, no nodata cells declared`);
console.log(`bbox geo-change-before/after: [${bboxBefore.join(", ")}]`);
console.log(`bbox geo-change-after-shifted: [67.02, ${24.98 - H * SCALE}, 67.052, 24.98] (shifted, must fail alignment)`);
console.log(`bbox geo-change-small: [67, ${25 - SMALL_H * SMALL_SCALE}, ${67 + SMALL_W * SMALL_SCALE}, 25] (matches geo-karachi-lc.tif)`);
console.log(`expected NDVI change class counts at gain/loss threshold 0.05: gain ${gain}, loss ${loss}, stable ${stable}, nodata 0`);
console.log(`expected NDVI change difference mean: ${(ndviDiffSum / total).toFixed(10)}`);
console.log(`expected raw band change (nirAfter - nirBefore) class counts at threshold 0: gain ${total / 2}, loss ${total / 2}, stable 0, nodata 0 (left half drops 0.2, right half rises 0.15)`);
console.log(`note: the smallest NDVI gain is about 0.10 and the largest NDVI loss about 0.25, both far beyond the 0.05 thresholds, so the class map is exactly half loss (x < 32) and half gain (x >= 32)`);
