#!/usr/bin/env node
// GEO OS Raster Lab verification: drives /api/geoos/raster/analysis on
// http://localhost:3000 with real fixtures and asserts results against
// independently recomputed expectations. Expectations are derived here from
// the same deterministic pixel formulas the fixture generator documents, and
// from fresh geotiff.js reads of the real fixtures, never from stored output.
//
// Checks:
//   (a) NDVI on the generated 4-band fixture: mean within 0.01 of the
//       independently computed expectation, preview PNG decodes
//   (b) bandmath b1*2+b2: first 5 cells exact + display pixels exact
//   (c) division guard b1/(b1-b1): NaN cells counted honestly
//   (d) stretch none/minmax/percentile/equalize on geo-karachi-lc.tif:
//       0..255 outputs with expected lo/hi mappings
//   (e) hillshade 315/45 on geo-karachi-lc.tif: 0..255 with nonzero variance
//   (f) verbatim error paths: 3-band NDVI band-count error, magic-check error
import { readFileSync } from "fs";
import { PNG } from "pngjs";
import { fromArrayBuffer } from "geotiff";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const FIX = "/home/z/my-project/tests/fixtures";

let passes = 0;
let failures = 0;
function check(label, cond, detail = "") {
  if (cond) { passes++; console.log(`PASS ${label}`); }
  else { failures++; console.log(`FAIL ${label} :: ${detail}`); }
}

async function runOp(filePath, operation, params = {}) {
  const bytes = readFileSync(filePath);
  const fd = new FormData();
  fd.append("file", new Blob([bytes], { type: "image/tiff" }), filePath.split("/").pop());
  fd.append("operation", operation);
  for (const [k, v] of Object.entries(params)) fd.append(k, String(v));
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${BASE}/api/geoos/raster/analysis`, { method: "POST", body: fd });
    const body = await res.json();
    if (res.status === 429 && attempt < 2) {
      const wait = Math.min(10, Math.max(1, Number(body.retryAfterSec ?? 2)));
      await new Promise((r) => setTimeout(r, wait * 1000));
      continue;
    }
    return { status: res.status, body };
  }
  return { status: 429, body: { error: "exhausted 429 retries" } };
}

function decodePng(dataUrl) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/png;base64,")) throw new Error("previewDataUrl is not a PNG data URL");
  return PNG.sync.read(Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
}

// deterministic fixture formulas (mirrors tests/fixtures/make-multiband-fixture.mjs)
const W = 64, H = 64, NODATA_EDGE = 12;
const blueAt = (x, y) => 200 + ((x * 2 + y * 3) % 300);
const greenAt = (x, y) => 500 + ((x + y) % 400);
const redAt = (x, y) => 400 + ((x + y * 2) % 2000);
const nirAt = (x, y) => 800 + ((x * 3 + y) % 1600);
const isNodata = (x, y) => x < NODATA_EDGE && y < NODATA_EDGE;

// independent expectation: NDVI mean over valid cells
let ndviSum = 0, ndviValid = 0, ndviNodata = 0;
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    if (isNodata(x, y)) { ndviNodata++; continue; }
    const r = redAt(x, y), n = nirAt(x, y);
    ndviSum += (n - r) / (n + r);
    ndviValid++;
  }
}
const expectedNdviMean = ndviSum / ndviValid;

// independent expectation: b1*2+b2 stats and first cells
let exprMin = Infinity, exprMax = -Infinity, exprSum = 0, exprValid = 0, exprNodata = 0;
const exprFirst = [];
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    if (isNodata(x, y)) { exprNodata++; continue; }
    const v = 2 * blueAt(x, y) + greenAt(x, y);
    if (exprFirst.length < 5) exprFirst.push(v);
    if (v < exprMin) exprMin = v;
    if (v > exprMax) exprMax = v;
    exprSum += v;
    exprValid++;
  }
}
const expectedExprMean = exprSum / exprValid;
const exprAt = (x, y) => 2 * blueAt(x, y) + greenAt(x, y);

// independent read of the real 1-band fixture for stretch expectations
const lcBuf = readFileSync(`${FIX}/geo-karachi-lc.tif`);
const lcTiff = await fromArrayBuffer(lcBuf.buffer.slice(lcBuf.byteOffset, lcBuf.byteOffset + lcBuf.byteLength));
const lcImg = await lcTiff.getImage();
const lcNodata = lcImg.getGDALNoData();
const lcRaster = await lcImg.readRasters();
const lcBand = Float32Array.from(Array.isArray(lcRaster) ? lcRaster[0] : lcRaster);
const LC_W = lcImg.getWidth(), LC_H = lcImg.getHeight();
let lcMin = Infinity, lcMax = -Infinity;
const lcVals = [];
for (let i = 0; i < lcBand.length; i++) {
  const v = lcBand[i];
  if (Number.isNaN(v) || v === lcNodata) continue;
  if (v < lcMin) lcMin = v;
  if (v > lcMax) lcMax = v;
  lcVals.push(v);
}
lcVals.sort((a, b) => a - b);
const expectedP2 = lcVals[Math.floor(0.02 * (lcVals.length - 1))];
const expectedP98 = lcVals[Math.ceil(0.98 * (lcVals.length - 1))];

// ---------------------------------------------------------------- GET
const capRes = await fetch(`${BASE}/api/geoos/raster/analysis`);
const cap = await capRes.json();
check("GET capabilities 200", capRes.status === 200, `status ${capRes.status}`);
check("GET capabilities lists 6 operations", Array.isArray(cap.operations) && cap.operations.length === 6, JSON.stringify(cap.operations?.map((o) => o?.id)));

// ---------------------------------------------------------------- (a) NDVI
const multi4b = `${FIX}/karachi-multiband-4b.tif`;
let r = await runOp(multi4b, "ndvi");
check("ndvi POST 200", r.status === 200, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
check("ndvi dims 64x64 4 bands nodata 0", r.body.width === 64 && r.body.height === 64 && r.body.bandCount === 4 && r.body.nodata === 0, JSON.stringify({ w: r.body.width, h: r.body.height, b: r.body.bandCount, nd: r.body.nodata }));
check("ndvi stats valid 3952 nodata 144", r.body.stats?.validCount === ndviValid && r.body.stats?.nodataCount === ndviNodata, JSON.stringify(r.body.stats));
check("ndvi mean within 0.01 of independent expectation", Math.abs((r.body.stats?.mean ?? NaN) - expectedNdviMean) <= 0.01, `api ${r.body.stats?.mean} expected ${expectedNdviMean}`);
check("ndvi min max consistent with range [-1,1]", r.body.stats?.min >= -1 && r.body.stats?.max <= 1, JSON.stringify(r.body.stats));
let ndviPng = null;
try {
  ndviPng = decodePng(r.body.previewDataUrl);
  check("ndvi preview decodes as PNG 64x64 RGBA", ndviPng.width === 64 && ndviPng.height === 64 && ndviPng.data.length === 64 * 64 * 4, `got ${ndviPng.width}x${ndviPng.height} len ${ndviPng.data.length}`);
  const patchAlpha = ndviPng.data[(0 * 64 + 0) * 4 + 3];
  const dataAlpha = ndviPng.data[(20 * 64 + 20) * 4 + 3];
  check("ndvi nodata patch transparent, data cell opaque", patchAlpha === 0 && dataAlpha === 255, `alpha patch ${patchAlpha} data ${dataAlpha}`);
} catch (e) {
  check("ndvi preview decodes as PNG", false, e.message);
}
check("ndvi sample carries 20 raw cells; the 12 nodata patch cells are null", Array.isArray(r.body.sample?.values) && r.body.sample.values.length === 20 && r.body.sample.values.slice(0, 12).every((v) => v === null), JSON.stringify(r.body.sample));
const ndviCell12 = (nirAt(12, 0) - redAt(12, 0)) / (nirAt(12, 0) + redAt(12, 0));
check("ndvi sample cell 12 equals independent NDVI at (12,0)", Math.abs((r.body.sample?.values?.[12] ?? NaN) - ndviCell12) < 1e-6, `api ${JSON.stringify(r.body.sample?.values?.[12])} expected ${ndviCell12}`);

// ---------------------------------------------------------------- (b) bandmath
r = await runOp(multi4b, "bandmath", { expression: "b1*2+b2" });
check("bandmath POST 200", r.status === 200, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
const sampleVals = r.body.sample?.values ?? [];
let cellExact = sampleVals.length >= 17;
for (let i = 0; i < 5; i++) if (sampleVals[12 + i] !== exprFirst[i]) cellExact = false;
check("bandmath b1*2+b2 first 5 valid cells exact", cellExact, `api ${JSON.stringify(sampleVals.slice(12, 17))} expected ${JSON.stringify(exprFirst)}`);
check("bandmath nodata cells serialised as null", sampleVals.slice(0, 12).every((v) => v === null), JSON.stringify(sampleVals.slice(0, 12)));
check("bandmath stats mean within 0.01 of independent expectation", Math.abs((r.body.stats?.mean ?? NaN) - expectedExprMean) <= 0.01, `api ${r.body.stats?.mean} expected ${expectedExprMean}`);
check("bandmath stats min max match independent expectation", r.body.stats?.min === exprMin && r.body.stats?.max === exprMax, `api ${r.body.stats?.min}/${r.body.stats?.max} expected ${exprMin}/${exprMax}`);
check("bandmath stats valid nodata counts", r.body.stats?.validCount === exprValid && r.body.stats?.nodataCount === exprNodata, JSON.stringify(r.body.stats));
try {
  const bmpng = decodePng(r.body.previewDataUrl);
  // display pixels: minmax stretch to [exprMin, exprMax]; cell (15,0) is valid data
  const v = exprAt(15, 0);
  const expectedGray = Math.round(((v - exprMin) / (exprMax - exprMin)) * 255);
  const px = bmpng.data[(0 * 64 + 15) * 4];
  check("bandmath display pixel cell-exact at (15,0)", px === expectedGray, `api pixel ${px} expected ${expectedGray}`);
} catch (e) {
  check("bandmath preview decodes", false, e.message);
}

// ---------------------------------------------------------------- (c) division guard
r = await runOp(multi4b, "bandmath", { expression: "b1/(b1-b1)" });
check("division guard POST 200 (not an error)", r.status === 200, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 160)}`);
check("division guard every cell NaN: validCount 0 nodataCount 4096", r.body.stats?.validCount === 0 && r.body.stats?.nodataCount === 4096, JSON.stringify(r.body.stats));
check("division guard sample all null (NaN serialized honestly)", Array.isArray(r.body.sample?.values) && r.body.sample.values.every((v) => v === null), JSON.stringify(r.body.sample));
try {
  const guardPng = decodePng(r.body.previewDataUrl);
  let allTransparent = true;
  for (let i = 0; i < 64 * 64; i++) if (guardPng.data[i * 4 + 3] !== 0) { allTransparent = false; break; }
  check("division guard preview fully transparent", allTransparent, "some cells opaque");
} catch (e) {
  check("division guard preview decodes", false, e.message);
}

// ---------------------------------------------------------------- (d) stretches
const lcPath = `${FIX}/geo-karachi-lc.tif`;
const stretchCases = [
  { mode: "none", lo: 0, hi: 255 },
  { mode: "minmax", lo: lcMin, hi: lcMax },
  { mode: "percentile", lo: expectedP2, hi: expectedP98 },
  { mode: "equalize", lo: lcMin, hi: lcMax },
];
for (const tc of stretchCases) {
  r = await runOp(lcPath, "stretch", { mode: tc.mode, bandIndex: 1 });
  const mapping = r.body.mapping ?? {};
  const okRange = r.body.stats && r.body.stats.min >= 0 && r.body.stats.max <= 255;
  check(`stretch ${tc.mode}: POST 200`, r.status === 200, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 160)}`);
  check(`stretch ${tc.mode}: output within 0..255`, Boolean(okRange), JSON.stringify(r.body.stats));
  check(`stretch ${tc.mode}: mapping lo/hi exact (${tc.lo}/${tc.hi})`, mapping.lo === tc.lo && mapping.hi === tc.hi, `api ${mapping.lo}/${mapping.hi}`);
  let pngOk = false;
  try { const p = decodePng(r.body.previewDataUrl); pngOk = p.width === 96 && p.height === 96; } catch { pngOk = false; }
  check(`stretch ${tc.mode}: preview decodes 96x96`, pngOk, r.body.previewDataUrl ? "wrong dims" : "no preview");
}
// minmax display pixel spot-checks at real data cells
r = await runOp(lcPath, "stretch", { mode: "minmax" });
try {
  const p = decodePng(r.body.previewDataUrl);
  const cell = 48 * 96 + 60;
  const expectedGray = Math.round(((lcBand[cell] - lcMin) / (lcMax - lcMin)) * 255);
  check("stretch minmax display pixel exact at (60,48)", p.data[cell * 4] === expectedGray && p.data[cell * 4 + 3] === 255, `api ${p.data[cell * 4]}/${p.data[cell * 4 + 3]} expected ${expectedGray}/255`);
  const nodataCell = 48 * 96 + 0;
  check("stretch minmax nodata cell transparent", p.data[nodataCell * 4 + 3] === 0, `alpha ${p.data[nodataCell * 4 + 3]}`);
} catch (e) {
  check("stretch minmax spot check", false, e.message);
}
// equalize returns a full 256-bin CDF normalized to [0,1]
r = await runOp(lcPath, "stretch", { mode: "equalize" });
const cdf = r.body.mapping?.cdfBins;
check("stretch equalize: 256 cdf bins, last bin is 1", Array.isArray(cdf) && cdf.length === 256 && Math.abs(cdf[255] - 1) < 1e-9 && cdf[0] > 0 && cdf[0] < 1, Array.isArray(cdf) ? `len ${cdf.length} first ${cdf[0]} last ${cdf[255]}` : "no cdfBins");

// ---------------------------------------------------------------- (e) hillshade
r = await runOp(lcPath, "hillshade", { azimuth: 315, altitude: 45, cellSize: 1 });
check("hillshade POST 200", r.status === 200, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 160)}`);
check("hillshade output 0..255", r.body.stats && r.body.stats.min >= 0 && r.body.stats.max <= 255, JSON.stringify(r.body.stats));
check("hillshade params echoed", r.body.mapping?.azimuthDeg === 315 && r.body.mapping?.altitudeDeg === 45 && r.body.mapping?.cellSize === 1, JSON.stringify(r.body.mapping));
let varianceNonzero = false;
try {
  const p = decodePng(r.body.previewDataUrl);
  let n = 0, sum = 0;
  for (let i = 0; i < 96 * 96; i++) {
    if (p.data[i * 4 + 3] === 0) continue;
    sum += p.data[i * 4];
    n++;
  }
  const mean = sum / n;
  let varSum = 0;
  for (let i = 0; i < 96 * 96; i++) {
    if (p.data[i * 4 + 3] === 0) continue;
    const d = p.data[i * 4] - mean;
    varSum += d * d;
  }
  const variance = varSum / n;
  varianceNonzero = n > 0 && variance > 0;
  check("hillshade preview has nonzero variance", varianceNonzero, `variance ${variance} over ${n} cells`);
} catch (e) {
  check("hillshade preview decodes", false, e.message);
}
check("hillshade preview variance check ran", varianceNonzero, "see previous line");
// opposite sun direction must shade differently (variance between the two runs)
const hs1 = await runOp(lcPath, "hillshade", { azimuth: 315, altitude: 45 });
const hs2 = await runOp(lcPath, "hillshade", { azimuth: 135, altitude: 45 });
check("hillshade azimuth 315 differs from 135", JSON.stringify(hs1.body.stats) !== JSON.stringify(hs2.body.stats), JSON.stringify({ a: hs1.body.stats, b: hs2.body.stats }));

// ---------------------------------------------------------------- (f) verbatim errors
const cogPath = `${FIX}/geo-karachi-ortho-cog.tif`;
r = await runOp(cogPath, "ndvi");
const expectedBandErr = "NDVI requires at least 4 bands (band 3 red, band 4 NIR); this raster has 3 bands";
check("3-band ndvi returns HTTP 400 with the exact honest band-count error", r.status === 400 && r.body.error === expectedBandErr, `status ${r.status} error ${JSON.stringify(r.body.error)}`);

const garbage = Buffer.from("this is definitely not a TIFF, just some text bytes");
{
  const fd = new FormData();
  fd.append("file", new Blob([garbage], { type: "application/octet-stream" }), "garbage.bin");
  fd.append("operation", "histogram");
  const res = await fetch(`${BASE}/api/geoos/raster/analysis`, { method: "POST", body: fd });
  const body = await res.json();
  const headHex = Array.from(garbage.subarray(0, 4)).map((b) => b.toString(16).padStart(2, "0")).join(" ");
  const expectedMagic = `not a TIFF: the first 4 bytes ${headHex} are not II*\\0 or MM\\0*; geotiff analysis needs a real GeoTIFF`;
  check("garbage bytes return HTTP 400 with the exact magic-check error", res.status === 400 && body.error === expectedMagic, `status ${res.status} error ${JSON.stringify(body.error)}`);
}

// unknown operation error stays verbatim too
{
  const fd = new FormData();
  fd.append("file", new Blob([readFileSync(multi4b)], { type: "image/tiff" }), "x.tif");
  fd.append("operation", "panchromatic");
  const res = await fetch(`${BASE}/api/geoos/raster/analysis`, { method: "POST", body: fd });
  const body = await res.json();
  check("unknown operation 400 verbatim", res.status === 400 && typeof body.error === "string" && body.error.includes("panchromatic") && body.error.includes("ndvi"), `status ${res.status} error ${JSON.stringify(body.error)}`);
}

// histogram extra honesty check: bins sum to the valid count
r = await runOp(lcPath, "histogram", { bins: 64 });
const histSum = (r.body.histogram?.bins ?? []).reduce((a, b) => a + b, 0);
check("histogram bins sum to validCount 8864 with range 2..255", histSum === 8864 && r.body.histogram?.min === lcMin && r.body.histogram?.max === lcMax, `sum ${histSum} hist ${JSON.stringify(r.body.histogram && { min: r.body.histogram.min, max: r.body.histogram.max })}`);

console.log(`\n${passes}/${passes + failures} checks passed`);
if (failures > 0) console.log(`${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
