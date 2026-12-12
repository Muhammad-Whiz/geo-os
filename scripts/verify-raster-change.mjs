#!/usr/bin/env node
// GEO OS Raster change detection verification: drives the two-file operations
// ("change", "ndvi-change") on http://localhost:3000 with the real change-pair
// fixtures and asserts every number against independently recomputed
// expectations (fresh geotiff.js reads plus the documented fixture formulas),
// never against stored output. It also re-runs scripts/verify-raster-lab.mjs
// as a child process to prove the six single-file operations still pass.
//
// Checks:
//   (a) GET capabilities still lists the 6 single-file operations plus the 2
//       new two-file operations
//   (b) NDVI change on the 64x64 pair at default thresholds: exact class
//       counts (gain 2048, loss 2048, stable 0, nodata 0), mean and stddev of
//       the difference within 0.01 of the independent value, aligned=true with
//       no alignment warning, diverging preview decodes with red and green
//       pixel populations, class map preview solid colors exact
//   (c) NDVI change honors explicit redBand/nirBand overrides and custom
//       thresholds; verbatim file-named errors when a raster lacks the band
//   (d) misaligned bbox pair fails with a verbatim error naming both bboxes
//   (e) raw difference with band params on identical 1-band files: all stable
//       at threshold 0, mean 0, stable-gray preview, transparent nodata count
//   (f) raw difference with dim mismatch nearest-decimates with a warning and
//       matches an independently recomputed classification
//   (g) verbatim error paths: negative threshold, missing fileB, missing
//       fileA, band out of range per file
//   (h) regression: node scripts/verify-raster-lab.mjs still reports 51/51
import { readFileSync } from "fs";
import { spawnSync } from "child_process";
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

async function runChangeOp(fileAPath, fileBPath, operation, params = {}) {
  const fd = new FormData();
  fd.append("fileA", new Blob([readFileSync(fileAPath)], { type: "image/tiff" }), fileAPath.split("/").pop());
  fd.append("fileB", new Blob([readFileSync(fileBPath)], { type: "image/tiff" }), fileBPath.split("/").pop());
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

// ---------------------------------------------------------------- fixtures
const BEFORE = `${FIX}/geo-change-before.tif`;
const AFTER = `${FIX}/geo-change-after.tif`;
const AFTER_SHIFTED = `${FIX}/geo-change-after-shifted.tif`;
const SMALL = `${FIX}/geo-change-small.tif`;
const LC = `${FIX}/geo-karachi-lc.tif`;
const MULTI4B = `${FIX}/karachi-multiband-4b.tif`;
const ORTHO = `${FIX}/geo-karachi-ortho-cog.tif`;

// read the actual bboxes straight from the files for the misalignment assertion
async function readBbox(path) {
  const buf = readFileSync(path);
  const tiff = await fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const img = await tiff.getImage();
  return JSON.stringify(img.getBoundingBox());
}
const bboxAJson = await readBbox(BEFORE);
const bboxShiftedJson = await readBbox(AFTER_SHIFTED);

// deterministic fixture formulas (mirrors tests/fixtures/make-change-pair-fixture.mjs)
// Math.fround mirrors the Float32 storage the fixture files actually carry
const fr = Math.fround;
const redAt = (x, y) => fr(0.3 + 0.1 * ((x + 2 * y) % 8) / 8);
const nirBeforeAt = (x, y) => fr(0.5 + 0.1 * ((3 * x + y) % 16) / 16);
const nirAfterAt = (x, y) => fr(x < 32 ? nirBeforeAt(x, y) - 0.2 : nirBeforeAt(x, y) + 0.15);
const ndviOf = (r, n) => (n - r) / (n + r);

// independent expectation: NDVI difference stats and class counts at t=0.05
const W = 64, H = 64, TOTAL = W * H;
let diffSum = 0;
let expGain = 0, expLoss = 0, expStable = 0;
const GAIN_T = 0.05, LOSS_T = 0.05;
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const red = redAt(x, y);
    const d = ndviOf(red, nirAfterAt(x, y)) - ndviOf(red, nirBeforeAt(x, y));
    diffSum += d;
    if (d > 0 && d >= GAIN_T) expGain++;
    else if (d < 0 && -d >= LOSS_T) expLoss++;
    else expStable++;
  }
}
const expMean = diffSum / TOTAL;
let sqSum = 0;
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const red = redAt(x, y);
    const d = ndviOf(red, nirAfterAt(x, y)) - ndviOf(red, nirBeforeAt(x, y));
    sqSum += (d - expMean) * (d - expMean);
  }
}
const expStddev = Math.sqrt(sqSum / TOTAL);

// independent read of the real 1-band fixture for the identical-files check
const lcBuf = readFileSync(LC);
const lcTiff = await fromArrayBuffer(lcBuf.buffer.slice(lcBuf.byteOffset, lcBuf.byteOffset + lcBuf.byteLength));
const lcImg = await lcTiff.getImage();
const lcNodata = lcImg.getGDALNoData();
const lcRaster = await lcImg.readRasters();
const lcBand = Float32Array.from(Array.isArray(lcRaster) ? lcRaster[0] : lcRaster);
const LC_W = lcImg.getWidth(), LC_H = lcImg.getHeight();
let lcValid = 0, lcNodataCount = 0;
for (let i = 0; i < lcBand.length; i++) {
  const v = lcBand[i];
  if (Number.isNaN(v) || v === lcNodata) { lcNodataCount++; continue; }
  lcValid++;
}

// independent read of the small fixture band 2 for the decimation check
const smallBuf = readFileSync(SMALL);
const smallTiff = await fromArrayBuffer(smallBuf.buffer.slice(smallBuf.byteOffset, smallBuf.byteOffset + smallBuf.byteLength));
const smallImg = await smallTiff.getImage();
const smallRaster = await smallImg.readRasters();
const smallNir = Float32Array.from(Array.isArray(smallRaster) ? smallRaster[1] : smallRaster);
const SMALL_W = smallImg.getWidth(), SMALL_H = smallImg.getHeight();
// nearest decimation of the lc band to the small grid, then classify at t=0
let decGain = 0, decLoss = 0, decStable = 0, decNodata = 0;
let decSum = 0, decValid = 0;
for (let y = 0; y < SMALL_H; y++) {
  const sy = Math.min(LC_H - 1, Math.floor((y * LC_H) / SMALL_H));
  for (let x = 0; x < SMALL_W; x++) {
    const sx = Math.min(LC_W - 1, Math.floor((x * LC_W) / SMALL_W));
    const va = lcBand[sy * LC_W + sx];
    if (Number.isNaN(va) || va === lcNodata) { decNodata++; continue; }
    const d = smallNir[y * SMALL_W + x] - va;
    decSum += d;
    decValid++;
    if (d > 0) decGain++;
    else if (d < 0) decLoss++;
    else decStable++;
  }
}
const decMean = decValid > 0 ? decSum / decValid : 0;

// ---------------------------------------------------------------- (a) GET
const capRes = await fetch(`${BASE}/api/geoos/raster/analysis`);
const cap = await capRes.json();
check("GET capabilities 200", capRes.status === 200, `status ${capRes.status}`);
check("GET still lists exactly 6 single-file operations", Array.isArray(cap.operations) && cap.operations.length === 6, JSON.stringify(cap.operations?.map((o) => o?.id)));
check("GET lists the two new two-file operations", Array.isArray(cap.twoFileOperations) && cap.twoFileOperations.length === 2 && cap.twoFileOperations[0]?.id === "change" && cap.twoFileOperations[1]?.id === "ndvi-change", JSON.stringify(cap.twoFileOperations?.map((o) => o?.id)));

// ---------------------------------------------------------------- (b) NDVI change on the pair
let r = await runChangeOp(BEFORE, AFTER, "ndvi-change");
check("ndvi-change POST 200", r.status === 200, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
check("ndvi-change aligned true with 64x64 grid", r.body.aligned === true && r.body.width === 64 && r.body.height === 64, JSON.stringify({ aligned: r.body.aligned, w: r.body.width, h: r.body.height }));
check("ndvi-change no alignment warning for identical dims and bboxes", Array.isArray(r.body.warnings) && !r.body.warnings.some((w) => w.includes("grid sizes differ") || w.includes("misaligned") || w.includes("bbox")), JSON.stringify(r.body.warnings));
check("ndvi-change warns honestly that the 2-band pair defaults to red 1 nir 2", Array.isArray(r.body.warnings) && r.body.warnings.some((w) => w.includes("both rasters have exactly 2 bands") && w.includes("band 1 as red and band 2 as NIR")), JSON.stringify(r.body.warnings));
check("ndvi-change class counts exactly gain 2048 loss 2048 stable 0 nodata 0", r.body.classCounts?.gain === expGain && r.body.classCounts?.loss === expLoss && r.body.classCounts?.stable === expStable && r.body.classCounts?.nodata === 0, `api ${JSON.stringify(r.body.classCounts)} expected gain ${expGain} loss ${expLoss} stable ${expStable}`);
check("ndvi-change mean within 0.01 of independent expectation", Math.abs((r.body.stats?.mean ?? NaN) - expMean) <= 0.01, `api ${r.body.stats?.mean} expected ${expMean}`);
check("ndvi-change stddev within 0.01 of independent expectation", Math.abs((r.body.stats?.stddev ?? NaN) - expStddev) <= 0.01, `api ${r.body.stats?.stddev} expected ${expStddev}`);
check("ndvi-change valid count 4096 nodata 0", r.body.stats?.validCount === TOTAL && r.body.stats?.nodataCount === 0, JSON.stringify(r.body.stats));
check("ndvi-change mapping echoes red 1 nir 2 and thresholds 0.05", r.body.mapping?.redBand === 1 && r.body.mapping?.nirBand === 2 && r.body.mapping?.gainThreshold === 0.05 && r.body.mapping?.lossThreshold === 0.05, JSON.stringify(r.body.mapping));
check("ndvi-change names both files in mapping", r.body.mapping?.fileA === "geo-change-before.tif" && r.body.mapping?.fileB === "geo-change-after.tif", JSON.stringify({ a: r.body.mapping?.fileA, b: r.body.mapping?.fileB }));

let ndviPng = null;
try {
  ndviPng = decodePng(r.body.previewDataUrl);
  check("ndvi-change preview decodes as 64x64 PNG", ndviPng.width === 64 && ndviPng.height === 64, `got ${ndviPng.width}x${ndviPng.height}`);
  let redish = 0, greenish = 0, transparent = 0;
  for (let i = 0; i < 64 * 64; i++) {
    const o = i * 4;
    const pr = ndviPng.data[o], pg = ndviPng.data[o + 1], pb = ndviPng.data[o + 2], pa = ndviPng.data[o + 3];
    if (pa === 0) { transparent++; continue; }
    if (pr > 150 && pr > pg + 30) redish++;
    if (pg > 130 && pg > pr + 30) greenish++;
  }
  check("ndvi-change preview has red (loss) pixels for the whole left half", redish === 2048, `redish ${redish}`);
  check("ndvi-change preview has green (gain) pixels for the whole right half", greenish === 2048, `greenish ${greenish}`);
  check("ndvi-change preview has no transparent cells (no nodata in the pair)", transparent === 0, `transparent ${transparent}`);
} catch (e) {
  check("ndvi-change preview decodes as PNG", false, e.message);
}
const legend = r.body.legend;
check("ndvi-change legend present, min < 0 < max, three stops", legend && Number.isFinite(legend.min) && Number.isFinite(legend.max) && legend.min < 0 && legend.max > 0 && Array.isArray(legend.stops) && legend.stops.length === 3, JSON.stringify(legend));
check("ndvi-change legend stops carry the loss red and gain green colors", legend?.stops?.[0]?.color === "rgb(239,68,68)" && legend?.stops?.[2]?.color === "rgb(16,185,129)" && legend?.stops?.[1]?.color === "rgb(113,113,122)", JSON.stringify(legend?.stops));
try {
  const clsPng = decodePng(r.body.classMapDataUrl);
  let solidGain = 0, solidLoss = 0;
  for (let i = 0; i < 64 * 64; i++) {
    const o = i * 4;
    if (clsPng.data[o] === 16 && clsPng.data[o + 1] === 185 && clsPng.data[o + 2] === 129) solidGain++;
    if (clsPng.data[o] === 239 && clsPng.data[o + 1] === 68 && clsPng.data[o + 2] === 68) solidLoss++;
  }
  check("ndvi-change class map solid colors exact: 2048 green and 2048 red cells", solidGain === 2048 && solidLoss === 2048, `gain ${solidGain} loss ${solidLoss}`);
} catch (e) {
  check("ndvi-change class map decodes", false, e.message);
}

// ---------------------------------------------------------------- (c) overrides, thresholds, missing bands
r = await runChangeOp(BEFORE, AFTER, "ndvi-change", { redBand: 1, nirBand: 2 });
check("ndvi-change explicit redBand 1 nirBand 2 keeps exact class counts", r.status === 200 && r.body.classCounts?.gain === expGain && r.body.classCounts?.loss === expLoss, `status ${r.status} counts ${JSON.stringify(r.body.classCounts)}`);
check("ndvi-change mapping echoes the overridden bands", r.body.mapping?.redBand === 1 && r.body.mapping?.nirBand === 2 && r.body.mapping?.redBandB === 1 && r.body.mapping?.nirBandB === 2, JSON.stringify(r.body.mapping));

r = await runChangeOp(BEFORE, AFTER, "ndvi-change", { gainThreshold: 1, lossThreshold: 1 });
check("ndvi-change thresholds 1 push everything to stable", r.status === 200 && r.body.classCounts?.stable === TOTAL && r.body.classCounts?.gain === 0 && r.body.classCounts?.loss === 0, `status ${r.status} counts ${JSON.stringify(r.body.classCounts)}`);

r = await runChangeOp(ORTHO, MULTI4B, "ndvi-change");
const expectedErrA = "file A (before): NDVI requires at least 4 bands (band 3 red, band 4 NIR); this raster has 3 bands";
check("ndvi-change missing NDVI bands in file A errors verbatim naming the file", r.status === 400 && r.body.error === expectedErrA, `status ${r.status} error ${JSON.stringify(r.body.error)}`);

r = await runChangeOp(MULTI4B, LC, "ndvi-change");
const expectedErrB = "file B (after): NDVI requires at least 4 bands (band 3 red, band 4 NIR); this raster has 1 band";
check("ndvi-change missing NDVI bands in file B errors verbatim naming the file", r.status === 400 && r.body.error === expectedErrB, `status ${r.status} error ${JSON.stringify(r.body.error)}`);

// ---------------------------------------------------------------- (d) misaligned bbox
r = await runChangeOp(BEFORE, AFTER_SHIFTED, "ndvi-change");
check("misaligned bbox pair returns HTTP 400", r.status === 400, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
check("misalignment error names both bboxes verbatim", typeof r.body.error === "string" && r.body.error.includes("grids are misaligned") && r.body.error.includes(bboxAJson) && r.body.error.includes(bboxShiftedJson), `expected A ${bboxAJson} B ${bboxShiftedJson} got ${JSON.stringify(r.body.error)}`);
check("misalignment error states that no warping happens", typeof r.body.error === "string" && r.body.error.includes("does not warp or reproject"), JSON.stringify(r.body.error));

// ---------------------------------------------------------------- (e) raw difference, identical 1-band files
r = await runChangeOp(LC, LC, "change", { bandA: 1, bandB: 1, gainThreshold: 0, lossThreshold: 0 });
check("raw change of identical files POST 200", r.status === 200, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
check("raw change identical files all stable at threshold 0", r.body.classCounts?.stable === lcValid && r.body.classCounts?.gain === 0 && r.body.classCounts?.loss === 0, `api ${JSON.stringify(r.body.classCounts)} expected stable ${lcValid}`);
check("raw change identical files nodata count is the union mask 352", r.body.classCounts?.nodata === lcNodataCount, `api ${r.body.classCounts?.nodata} expected ${lcNodataCount}`);
check("raw change identical files mean is 0", Math.abs((r.body.stats?.mean ?? NaN) - 0) <= 0.01, `api ${r.body.stats?.mean}`);
check("raw change identical files aligned true on the 96x96 grid", r.body.aligned === true && r.body.width === 96 && r.body.height === 96, JSON.stringify({ aligned: r.body.aligned, w: r.body.width, h: r.body.height }));
try {
  const stablePng = decodePng(r.body.previewDataUrl);
  let grayStable = 0, transparent = 0, other = 0;
  for (let i = 0; i < 96 * 96; i++) {
    const o = i * 4;
    if (stablePng.data[o + 3] === 0) { transparent++; continue; }
    if (stablePng.data[o] === 113 && stablePng.data[o + 1] === 113 && stablePng.data[o + 2] === 122) grayStable++;
    else other++;
  }
  check("raw change identical files preview: stable-gray cells plus transparent nodata only", grayStable === lcValid && transparent === lcNodataCount && other === 0, `gray ${grayStable} transparent ${transparent} other ${other}`);
} catch (e) {
  check("raw change identical files preview decodes", false, e.message);
}

// multiband raw change on the same file with explicit band 4 both sides
r = await runChangeOp(MULTI4B, MULTI4B, "change", { bandA: 4, bandB: 4, gainThreshold: 0, lossThreshold: 0 });
check("raw change identical 4-band files band 4 all stable 3952 nodata 144", r.status === 200 && r.body.classCounts?.stable === 3952 && r.body.classCounts?.nodata === 144 && r.body.classCounts?.gain === 0 && r.body.classCounts?.loss === 0, `status ${r.status} counts ${JSON.stringify(r.body.classCounts)}`);

// ---------------------------------------------------------------- (f) dim mismatch nearest decimation
r = await runChangeOp(LC, SMALL, "change", { bandA: 1, bandB: 2, gainThreshold: 0, lossThreshold: 0 });
check("raw change dim mismatch POST 200 on the decimated 32x32 grid", r.status === 200 && r.body.aligned === true && r.body.width === 32 && r.body.height === 32, `status ${r.status} ${JSON.stringify({ aligned: r.body.aligned, w: r.body.width, h: r.body.height })}`);
check("raw change dim mismatch warning names both original dims and nearest sampling", Array.isArray(r.body.warnings) && r.body.warnings.some((w) => w.includes("grid sizes differ") && w.includes("96x96") && w.includes("32x32") && w.includes("nearest-sampled")), JSON.stringify(r.body.warnings));
check("raw change dim mismatch class counts match independent nearest-decimation expectation", r.body.classCounts?.gain === decGain && r.body.classCounts?.loss === decLoss && r.body.classCounts?.stable === decStable && r.body.classCounts?.nodata === decNodata, `api ${JSON.stringify(r.body.classCounts)} expected gain ${decGain} loss ${decLoss} stable ${decStable} nodata ${decNodata}`);
check("raw change dim mismatch mean within 0.01 of independent expectation", Math.abs((r.body.stats?.mean ?? NaN) - decMean) <= 0.01, `api ${r.body.stats?.mean} expected ${decMean}`);

// ---------------------------------------------------------------- (g) verbatim error paths
r = await runChangeOp(LC, LC, "change", { gainThreshold: -0.5 });
check("negative gain threshold returns the exact verbatim error", r.status === 400 && r.body.error === "gainThreshold must be a finite number >= 0, got -0.5", `status ${r.status} error ${JSON.stringify(r.body.error)}`);

r = await runChangeOp(LC, LC, "change", { lossThreshold: "abc" });
check("non-numeric loss threshold returns the verbatim param error", r.status === 400 && r.body.error === 'param "lossThreshold" is not a number: got "abc"', `status ${r.status} error ${JSON.stringify(r.body.error)}`);

{
  const fd = new FormData();
  fd.append("fileA", new Blob([readFileSync(LC)], { type: "image/tiff" }), "a.tif");
  fd.append("operation", "change");
  const res = await fetch(`${BASE}/api/geoos/raster/analysis`, { method: "POST", body: fd });
  const body = await res.json();
  check("missing fileB returns HTTP 400 naming the field", res.status === 400 && typeof body.error === "string" && body.error.includes('"fileB"'), `status ${res.status} error ${JSON.stringify(body.error)}`);
}
{
  const fd = new FormData();
  fd.append("fileB", new Blob([readFileSync(LC)], { type: "image/tiff" }), "b.tif");
  fd.append("operation", "ndvi-change");
  const res = await fetch(`${BASE}/api/geoos/raster/analysis`, { method: "POST", body: fd });
  const body = await res.json();
  check("missing fileA returns HTTP 400 naming the field", res.status === 400 && typeof body.error === "string" && body.error.includes('"fileA"'), `status ${res.status} error ${JSON.stringify(body.error)}`);
}

r = await runChangeOp(LC, LC, "change", { bandA: 2 });
check("band out of range in file A errors verbatim", r.status === 400 && r.body.error === "file A (before): band 2 is out of range; this raster has 1 band (bands are 1..1)", `status ${r.status} error ${JSON.stringify(r.body.error)}`);

r = await runChangeOp(MULTI4B, LC, "change", { bandB: 2 });
check("band out of range in file B errors verbatim", r.status === 400 && r.body.error === "file B (after): band 2 is out of range; this raster has 1 band (bands are 1..1)", `status ${r.status} error ${JSON.stringify(r.body.error)}`);

// single-file operations must not accept the two-file ops silently reversed:
// an unknown operation still errors verbatim
{
  const fd = new FormData();
  fd.append("fileA", new Blob([readFileSync(LC)], { type: "image/tiff" }), "a.tif");
  fd.append("fileB", new Blob([readFileSync(LC)], { type: "image/tiff" }), "b.tif");
  fd.append("file", new Blob([readFileSync(LC)], { type: "image/tiff" }), "c.tif");
  fd.append("operation", "hilbert");
  const res = await fetch(`${BASE}/api/geoos/raster/analysis`, { method: "POST", body: fd });
  const body = await res.json();
  check("unknown operation errors verbatim listing all operations", res.status === 400 && typeof body.error === "string" && body.error.includes("hilbert") && body.error.includes("ndvi-change"), `status ${res.status} error ${JSON.stringify(body.error)}`);
}

// ---------------------------------------------------------------- (h) regression
const reg = spawnSync("node", ["scripts/verify-raster-lab.mjs"], { cwd: "/home/z/my-project", encoding: "utf8", timeout: 300000 });
const regOut = `${reg.stdout ?? ""}${reg.stderr ?? ""}`;
const match = /(\d+)\/(\d+) checks passed/.exec(regOut);
check("regression verify-raster-lab.mjs ran to completion", reg.status === 0 && match !== null, `exit ${reg.status} tail ${JSON.stringify(regOut.slice(-400))}`);
check("regression verify-raster-lab.mjs still reports 51/51", match !== null && Number(match[1]) === 51 && Number(match[2]) === 51, `reported ${match ? `${match[1]}/${match[2]}` : "no summary line"}`);

console.log(`\n${passes}/${passes + failures} checks passed`);
if (failures > 0) console.log(`${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
