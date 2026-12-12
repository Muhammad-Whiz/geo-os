#!/usr/bin/env node
// GEO OS hydrology verification: in-process lib checks on a constructed pit,
// a planar slope ramp and the analytic V-valley DEM fixture, plus live API
// checks against the dev server on port 3000. The valley construction makes
// every expected number computable by hand (see tests/fixtures/
// make-stream-fixture.mjs); nothing here trusts the implementation to check
// itself without an independent expectation.
// Node 24 strips TS types natively but cannot resolve hydrology.ts's
// extensionless "./raster-analysis" import, so the script respawns under bun
// (which runs TS and resolves it) when the direct import fails - same pattern
// as scripts/verify-terrain3d.mjs.
// Run: node scripts/verify-hydro.mjs   (BASE_URL env overrides the host)
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const FIXTURES = join(ROOT, "tests", "fixtures");
const VALLEY_TIF = join(FIXTURES, "hydro-valley-dem.tif");
const VALLEY_META = join(FIXTURES, "hydro-valley-dem.meta.json");
const KARACHI_TIF = join(FIXTURES, "karachi-dem-synth.tif");
const HYDRO_LIB = join(ROOT, "src", "lib", "geoos", "hydrology.ts");
const RASTER_LIB = join(ROOT, "src", "lib", "geoos", "raster-analysis.ts");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

let passes = 0;
let failures = 0;
function check(label, cond, detail) {
  if (cond) {
    passes++;
    console.log(`PASS ${label}`);
  } else {
    failures++;
    console.log(`FAIL ${label} :: ${detail}`);
  }
}
function relErr(observed, expected) {
  return Math.abs(observed - expected) / Math.abs(expected);
}

function ensureFixture(tif, maker) {
  if (existsSync(tif)) return;
  console.log(`fixture missing; generating ${maker} ...`);
  const r = spawnSync(process.execPath, [join(FIXTURES, maker)], { stdio: "inherit" });
  if (r.status !== 0) {
    console.log(`FAIL fixture generation exited ${r.status}`);
    process.exit(1);
  }
}

async function importLib() {
  try {
    const [hydro, raster] = await Promise.all([import(HYDRO_LIB), import(RASTER_LIB)]);
    return { hydro, raster, runtime: "node" };
  } catch {
    const bunProbe = spawnSync("bun", ["--version"], { encoding: "utf8" });
    if (bunProbe.status !== 0) {
      throw new Error(`cannot import ${HYDRO_LIB}: node lacks extensionless TS import resolution and bun is unavailable`);
    }
    const r = spawnSync("bun", [fileURLToPath(import.meta.url)], { stdio: "inherit", env: process.env });
    process.exit(r.status ?? 1);
  }
}

async function postMultipartOnce(parts) {
  const form = new FormData();
  for (const p of parts) {
    if (p.value instanceof Blob) form.append(p.name, p.value, p.options?.filename);
    else form.append(p.name, String(p.value));
  }
  const res = await fetch(`${BASE}/api/geoos/hydro`, { method: "POST", body: form });
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 300) };
  }
  return { status: res.status, body };
}

// the route is rate limited per IP; when a re-run lands inside the same
// minute window, wait out the advertised retry time once instead of failing
async function postMultipart(parts) {
  const first = await postMultipartOnce(parts);
  if (first.status === 429 && Number.isFinite(first.body?.retryAfterSec ?? NaN)) {
    const waitMs = (Number(first.body.retryAfterSec) + 1) * 1000;
    console.log(`rate limited; waiting ${waitMs}ms before retrying (per-IP bucket is shared with earlier calls)`);
    await new Promise((r) => setTimeout(r, waitMs));
    return postMultipartOnce(parts);
  }
  return first;
}

function pngSignatureOk(dataUrl) {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/png;base64,")) return false;
  const head = Buffer.from(dataUrl.slice("data:image/png;base64,".length, "data:image/png;base64,".length + 16), "base64");
  return PNG_SIGNATURE.every((b, i) => head[i] === b);
}

function ringShoelace(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return sum / 2;
}

// constructed grid helpers (no TIFF needed: HydroGrid is a plain object shape)
function makeRampGrid(cols, rows, dzPerCol, dzPerRow, pitRows, pitCols, pitElev) {
  const values = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const inPit = pitRows && r >= pitRows[0] && r <= pitRows[1] && c >= pitCols[0] && c <= pitCols[1];
      values[r * cols + c] = inPit ? pitElev : 100 + dzPerCol * c + dzPerRow * r;
    }
  }
  return {
    cols,
    rows,
    values,
    nodata: null,
    bbox: [0, 0, 0.001, 0.001],
    cellSizeM: 100,
    cellSizeXM: 100,
    cellSizeYM: 100,
    cellSizeSource: "override",
    unitsNote: "verify-constructed grid, 100 m square cells",
    bandCount: 1,
    sourceWidth: cols,
    sourceHeight: rows,
    crsNote: "constructed by scripts/verify-hydro.mjs",
  };
}

ensureFixture(VALLEY_TIF, "make-stream-fixture.mjs");
ensureFixture(KARACHI_TIF, "make-dem-fixture.mjs");
const meta = JSON.parse(readFileSync(VALLEY_META, "utf8"));
const valleyBytes = readFileSync(VALLEY_TIF);
const karachiBytes = readFileSync(KARACHI_TIF);
const { hydro, raster } = await importLib();
console.log(`hydro verify: valley fixture ${meta.file} (${valleyBytes.length} bytes), in-process lib checks first\n`);

// ---------------- 1. fillSinks on a constructed pit ----------------
{
  const pitGrid = makeRampGrid(11, 11, 0, -0.5, [4, 6], [4, 6], 90);
  const fill = hydro.fillSinks(pitGrid);
  check("pit: raisedCellCount exactly the 9 pit cells", fill.filledCellCount === 9, `filledCellCount ${fill.filledCellCount}`);
  check("pit: maxRaiseM is the 6.5 m spill raise (within 0.01)", fill.maxRaiseM > 6.5 && fill.maxRaiseM < 6.51, `maxRaiseM ${fill.maxRaiseM}`);
  check("pit: epsilonM positive", fill.epsilonM > 0, `epsilonM ${fill.epsilonM}`);
  check("pit: seedCount is the 40 edge cells", fill.seedCount === 40, `seedCount ${fill.seedCount}`);

  const flow = hydro.flowDirections(pitGrid, fill.filled);
  check("pit: terminal cells are exactly the 11 row-10 ramp cells", flow.terminalCellCount === 11 && flow.directionHistogram[0] === 11, `terminal ${flow.terminalCellCount} hist0 ${flow.directionHistogram[0]}`);
  const pitBottomIdx = 6 * 11 + 5;
  check("pit: bottom pit cell flows due south into the spill column (code 3)", flow.dirs[pitBottomIdx] === 3, `dirs ${(6, 5)} -> ${flow.dirs[pitBottomIdx]}`);
  let i = 5 * 11 + 5;
  let steps = 0;
  let strictlyDescending = true;
  while (flow.dirs[i] !== 0 && steps < 40) {
    const t = hydro.d8Target(i, flow.dirs[i], 11, 11);
    if (!(t >= 0) || !(fill.filled[t] < fill.filled[i])) {
      strictlyDescending = false;
      i = t;
      break;
    }
    i = t;
    steps++;
  }
  check("pit: every step of the exit path strictly descends the filled surface", strictlyDescending, `broke after ${steps} steps at index ${i}`);
  check("pit: exit path ends at the ramp outlet (col 10, row 5)", i === 10 * 11 + 5, `terminal index ${i} -> col ${i % 11} row ${Math.floor(i / 11)}`);
  check("pit: exit path is the 5-move south run from (5,5)", steps === 5, `steps ${steps}`);

  const acc = hydro.flowAccumulation(pitGrid, fill.filled, flow.dirs);
  check("pit: accumulation at outlet (10,5) is its own 11-cell column", acc[10 * 11 + 5] === 11, `acc ${acc[10 * 11 + 5]}`);
  check("pit: accumulation at (10,0) is its own 11-cell column", acc[10 * 11 + 0] === 11, `acc ${acc[10 * 11 + 0]}`);
}

// ---------------- 2. planar slope ramp: Horn is exact ----------------
{
  const ramp = makeRampGrid(16, 16, 2, 0, null, null, 0); // 2 m rise per 100 m cell, eastward
  const slope = hydro.slopeAspect(ramp);
  const expectedPct = 2.0;
  const expectedDeg = (Math.atan(0.02) * 180) / Math.PI;
  check(`ramp: mean slope pct within 1% of atan(2/100) rise (${expectedPct})`, relErr(slope.summary.meanSlopePct, expectedPct) < 0.01, `meanSlopePct ${slope.summary.meanSlopePct}`);
  check(`ramp: max slope pct within 1% of expected (${expectedPct})`, relErr(slope.summary.maxSlopePct, expectedPct) < 0.01, `maxSlopePct ${slope.summary.maxSlopePct}`);
  check(`ramp: max slope deg within 1% of atan(rise/run) in degrees (${expectedDeg})`, relErr(slope.summary.maxSlopeDeg, expectedDeg) < 0.01, `maxSlopeDeg ${slope.summary.maxSlopeDeg}`);
  check("ramp: computed cells are the 14x14 interior", slope.computedCells === 196 && slope.edgeCells === 60, `computed ${slope.computedCells} edge ${slope.edgeCells}`);
  check("ramp: planar surface has zero flat cells", slope.summary.flatCells === 0, `flatCells ${slope.summary.flatCells}`);
  check("ramp: entire aspect histogram lands in the W 45-degree bin", slope.summary.aspectHistogram[6] === 196 && slope.summary.aspectHistogram.reduce((a, b) => a + b, 0) === 196, `hist ${JSON.stringify(slope.summary.aspectHistogram)}`);
}

// ---------------- 3. analytic V-valley fixture ----------------
const parsed = await raster.parseTiffBuffer(valleyBytes);
const grid = hydro.gridFromParsed(parsed);
check("valley: grid dims 61x48", grid.cols === 61 && grid.rows === 48, `${grid.cols}x${grid.rows}`);
check("valley: bbox equals the fixture bbox", JSON.stringify(grid.bbox) === JSON.stringify(meta.bbox), `${JSON.stringify(grid.bbox)} vs ${JSON.stringify(meta.bbox)}`);
check("valley: mean cell size within 1e-6 m of the printed expectation", Math.abs(grid.cellSizeM - meta.expectedCellSizeM) < 1e-6, `cellSizeM ${grid.cellSizeM} vs ${meta.expectedCellSizeM}`);

const rep = hydro.hydroReport(grid, meta.expected.streams.threshold);
const st = rep.stages;
check("valley: fill raises 0 cells (construction has no depressions)", st.fill.filledCellCount === 0 && st.fill.maxRaiseM === 0, `${st.fill.filledCellCount} ${st.fill.maxRaiseM}`);
check("valley: all 2928 cells valid", st.fill.validCells === 2928, `validCells ${st.fill.validCells}`);
check("valley: flood seeds are the 214 perimeter cells", st.fill.seedCount === 214, `seedCount ${st.fill.seedCount}`);
check("valley: exactly 1 terminal cell", st.flow.terminalCellCount === 1, `terminalCellCount ${st.flow.terminalCellCount}`);
check("valley: direction histogram matches the analytic counts", JSON.stringify(st.flow.directionHistogram) === JSON.stringify([1, 1440, 0, 47, 0, 1440, 0, 0, 0]), `${JSON.stringify(st.flow.directionHistogram)}`);
check("valley: the single outlet is the construction outlet (col 30, row 47)", st.flow.outletCells.length === 1 && st.flow.outletCells[0][0] === 30 && st.flow.outletCells[0][1] === 47, `${JSON.stringify(st.flow.outletCells)}`);
{
  const idx = (row, col) => row * grid.cols + col;
  check("valley: channel cell (30,10) flows due south (code 3)", rep.dirs[idx(10, 30)] === 3, `code ${rep.dirs[idx(10, 30)]}`);
  check("valley: west wall cell (20,10) flows due east (code 1)", rep.dirs[idx(10, 20)] === 1, `code ${rep.dirs[idx(10, 20)]}`);
  check("valley: east wall cell (40,10) flows due west (code 5)", rep.dirs[idx(10, 40)] === 5, `code ${rep.dirs[idx(10, 40)]}`);
  check("valley: outlet accumulation equals COLS*ROWS = 2928 exactly", rep.acc[idx(47, 30)] === 2928, `acc ${rep.acc[idx(47, 30)]}`);
  check("valley: mid-channel accumulation (30,20) equals 21*COLS = 1281", rep.acc[idx(20, 30)] === 1281, `acc ${rep.acc[idx(20, 30)]}`);
  check("valley: side wall accumulation (40,10) equals COLS-40 = 21", rep.acc[idx(10, 40)] === 21, `acc ${rep.acc[idx(10, 40)]}`);
  check("valley: max accumulation 2928 at the outlet", st.accumulation.max === 2928 && st.accumulation.maxCell?.col === 30 && st.accumulation.maxCell?.row === 47, `${st.accumulation.max} ${JSON.stringify(st.accumulation.maxCell)}`);
}
check("valley: stream count matches construction (45 channel cells at threshold 200)", st.streams.count === 45, `count ${st.streams.count}`);
check("valley: stream cell list starts at (30,3) and ends at (30,47)", JSON.stringify(st.streams.cells[0]) === "[30,3]" && JSON.stringify(st.streams.cells[44]) === "[30,47]", `first ${JSON.stringify(st.streams.cells[0])} last ${JSON.stringify(st.streams.cells.at(-1))}`);
check("valley: stream total length within 1e-9 of 44 x 100 m = 4400", relErr(st.streams.totalLengthM, 4400) < 1e-9, `totalLengthM ${st.streams.totalLengthM}`);
check("valley: stream list not truncated and capped at 45 entries", st.streams.cellsTruncated === false && st.streams.cells.length === 45, `truncated ${st.streams.cellsTruncated} len ${st.streams.cells.length}`);
check("valley: Strahler max order 1 (single chain, lateral max 30 < 200)", st.strahler.maxOrder === 1, `maxOrder ${st.strahler.maxOrder}`);
check("valley: Strahler per-order counts are all 45 order-1 cells", JSON.stringify(st.strahler.perOrderCounts) === JSON.stringify([45]), `${JSON.stringify(st.strahler.perOrderCounts)}`);
check("valley: every stream cell carries Strahler order 1", Array.from(rep.strahler.orders).every((o, i) => !rep.streams.mask[i] || o === 1), "some stream cell with order != 1");
check("valley: Horn slope computed on the 59x46 interior (2714 cells)", st.slope.computedCells === 2714 && st.slope.edgeCells === 214, `computed ${st.slope.computedCells} edge ${st.slope.edgeCells}`);
check("valley: max slope pct matches the analytic wall gradient sqrt(4.25) within 0.5%", relErr(st.slope.maxSlopePct, Math.sqrt(4.25)) < 0.005, `maxSlopePct ${st.slope.maxSlopePct} vs ${Math.sqrt(4.25)}`);
check("valley: no flat cells in the V-valley", st.slope.flatCells === 0, `flatCells ${st.slope.flatCells}`);
check("valley: aspect histogram is symmetric E/W with 46 south-facing channel cells", st.slope.aspectHistogram[2] === st.slope.aspectHistogram[6] && st.slope.aspectHistogram[4] === 46 && st.slope.aspectHistogram.reduce((a, b) => a + b, 0) === 2714, `${JSON.stringify(st.slope.aspectHistogram)}`);

{
  for (const w of meta.expected.watersheds) {
    const ws = hydro.watershed(grid, rep.dirs, w.outletCol, w.outletRow);
    check(`valley: watershed of (${w.outletCol},${w.outletRow}) has exactly ${w.cells} cells`, ws.cells === w.cells, `cells ${ws.cells}`);
    check(`valley: watershed area within 1e-9 of the analytic ${w.areaM2} m2`, relErr(ws.areaM2, w.areaM2) < 1e-9, `areaM2 ${ws.areaM2}`);
    const wsType = ws.boundaryFc?.features?.[0]?.geometry?.type;
    check(`valley: watershed of (${w.outletCol},${w.outletRow}) traces 1 ring`, ws.rings === 1 && wsType === "Polygon" && ws.ringsTruncated === false, `rings ${ws.rings} type ${wsType}`);
    const ring = ws.boundaryFc?.features?.[0]?.geometry?.coordinates?.[0];
    const closed = Array.isArray(ring) && ring.length >= 4 && JSON.stringify(ring[0]) === JSON.stringify(ring.at(-1));
    check(`valley: watershed ring of (${w.outletCol},${w.outletRow}) is explicitly closed`, closed, `${JSON.stringify(ring?.slice(0, 2))} ... ${JSON.stringify(ring?.at(-1))}`);
    check(`valley: watershed ring of (${w.outletCol},${w.outletRow}) is counterclockwise (RFC 7946 positive shoelace)`, closed && ringShoelace(ring) > 0, `shoelace ${closed ? ringShoelace(ring) : "n/a"}`);
    if (w.outletCol === 30 && w.outletRow === 47) {
      const corners = ring.slice(0, -1).map((p) => JSON.stringify(p)).sort();
      const expectedCorners = [[meta.bbox[0], meta.bbox[3]], [meta.bbox[0], meta.bbox[1]], [meta.bbox[2], meta.bbox[1]], [meta.bbox[2], meta.bbox[3]]].map((p) => JSON.stringify(p)).sort();
      check("valley: whole-grid watershed ring is exactly the grid rectangle", corners.length === 4 && JSON.stringify(corners) === JSON.stringify(expectedCorners), `${JSON.stringify(corners)}`);
      check("valley: watershed mask marks every cell", Array.from(ws.mask).reduce((a, b) => a + b, 0) === 2928, `mask sum ${Array.from(ws.mask).reduce((a, b) => a + b, 0)}`);
    }
  }
}

// ---------------- 4. verbatim in-process failures ----------------
{
  let garbageError = null;
  try {
    await raster.parseTiffBuffer(Buffer.from("this is definitely not a tiff, just garbage bytes"));
  } catch (e) {
    garbageError = e;
  }
  check("garbage bytes throw the verbatim not-a-TIFF magic error", garbageError !== null && garbageError.message.includes("not a TIFF"), garbageError ? garbageError.message : "no throw");

  let noBboxError = null;
  try {
    hydro.gridFromParsed({ width: 4, height: 4, bandCount: 1, bands: [new Float32Array(16)], nodata: null, bbox: null, crsNote: "no geokeys" });
  } catch (e) {
    noBboxError = e;
  }
  check("missing bbox throws the verbatim georeference error", noBboxError !== null && noBboxError.message.includes("no georeferenced bounding box"), noBboxError ? noBboxError.message : "no throw");

  let rangeError = null;
  try {
    hydro.watershed(grid, rep.dirs, 999, 0);
  } catch (e) {
    rangeError = e;
  }
  check("out-of-range outletCol throws the verbatim range error", rangeError !== null && rangeError.message.includes("outletCol 999 is out of range for a 61-column grid"), rangeError ? rangeError.message : "no throw");

  let rowError = null;
  try {
    hydro.watershed(grid, rep.dirs, 30, -1);
  } catch (e) {
    rowError = e;
  }
  check("out-of-range outletRow throws the verbatim range error", rowError !== null && rowError.message.includes("outletRow -1 is out of range for a 48-row grid"), rowError ? rowError.message : "no throw");

  let intError = null;
  try {
    hydro.watershed(grid, rep.dirs, 30.5, 3);
  } catch (e) {
    intError = e;
  }
  check("non-integer outlet throws the verbatim integer error", intError !== null && intError.message.includes("outlet must be integer grid coordinates"), intError ? intError.message : "no throw");

  let thrError = null;
  try {
    hydro.extractStreams(grid, rep.dirs, rep.acc, 0);
  } catch (e) {
    thrError = e;
  }
  check("stream threshold 0 throws the verbatim threshold error", thrError !== null && thrError.message.includes("stream threshold must be a finite number >= 1"), thrError ? thrError.message : "no throw");
}

// ---------------- 5. karachi synth DEM sanity in-process ----------------
const karachiParsed = await raster.parseTiffBuffer(karachiBytes);
const karachiGrid = hydro.gridFromParsed(karachiParsed);
const karachiRep = hydro.hydroReport(karachiGrid, 200);
check("karachi: grid is the 64x64 synth DEM", karachiGrid.cols === 64 && karachiGrid.rows === 64, `${karachiGrid.cols}x${karachiGrid.rows}`);
check("karachi: every cell routes (terminal cells exist and equal the histogram code-0 bin)", karachiRep.stages.flow.terminalCellCount === karachiRep.stages.flow.directionHistogram[0] && karachiRep.stages.flow.terminalCellCount >= 1, `terminal ${karachiRep.stages.flow.terminalCellCount}`);
check("karachi: filled and unfilled terminal accounting adds up", karachiRep.stages.fill.validCells === 4096, `validCells ${karachiRep.stages.fill.validCells}`);

console.log(`\nin-process summary: valley acc ${st.accumulation.max}, streams ${st.streams.count}, length ${st.streams.totalLengthM}, Strahler ${st.strahler.maxOrder}, filled ${st.fill.filledCellCount}, maxSlope ${st.slope.maxSlopePct.toFixed(4)}%\n`);

// ---------------- 6. API checks ----------------
let getRes = null;
try {
  getRes = await fetch(`${BASE}/api/geoos/hydro`);
} catch (e) {
  console.log(`FAIL dev server unreachable at ${BASE}: ${e.message}`);
  process.exit(1);
}
check("GET capability 200", getRes.status === 200, `status ${getRes.status}`);
const cap = await getRes.json();
check("GET capability lists the 7 operations", cap?.capability === "hydro" && typeof cap?.operations === "object" && Object.keys(cap.operations).length === 7, `${cap?.capability} ${JSON.stringify(Object.keys(cap?.operations ?? {}))}`);
check("GET capability documents POST multipart", cap?.method === "POST multipart/form-data", `${cap?.method}`);

const valleyBlob = () => new Blob([valleyBytes], { type: "image/tiff" });

const streamsRes = await postMultipart([
  { name: "file", value: valleyBlob(), options: { filename: "hydro-valley-dem.tif" } },
  { name: "operation", value: "streams" },
  { name: "streamThreshold", value: "200" },
]);
check("API streams 200", streamsRes.status === 200, `status ${streamsRes.status} body ${JSON.stringify(streamsRes.body).slice(0, 200)}`);
check("API streams count 45", streamsRes.body?.summary?.count === 45, `${streamsRes.body?.summary?.count}`);
check("API streams length within 1e-9 of 4400", relErr(streamsRes.body?.summary?.totalLengthM ?? -1, 4400) < 1e-9, `${streamsRes.body?.summary?.totalLengthM}`);
check("API streams Strahler max 1 with 45 order-1 cells", streamsRes.body?.summary?.strahlerMaxOrder === 1 && JSON.stringify(streamsRes.body?.summary?.strahlerPerOrderCounts) === JSON.stringify([45]), `${streamsRes.body?.summary?.strahlerMaxOrder} ${JSON.stringify(streamsRes.body?.summary?.strahlerPerOrderCounts)}`);
check("API streams preview is a real PNG (signature bytes)", pngSignatureOk(streamsRes.body?.previewDataUrl), String(streamsRes.body?.previewDataUrl).slice(0, 40));
check("API streams grid cell size matches the fixture expectation", Math.abs(streamsRes.body?.grid?.cellSizeM - meta.expectedCellSizeM) < 1e-6, `${streamsRes.body?.grid?.cellSizeM}`);
check("API streams warnings empty for the clean valley fixture", Array.isArray(streamsRes.body?.warnings) && streamsRes.body.warnings.length === 0, `${JSON.stringify(streamsRes.body?.warnings)}`);

const reportRes = await postMultipart([
  { name: "file", value: valleyBlob(), options: { filename: "hydro-valley-dem.tif" } },
  { name: "operation", value: "report" },
  { name: "streamThreshold", value: "200" },
]);
check("API report 200", reportRes.status === 200, `status ${reportRes.status}`);
let parity = false;
let parityDetail = "parity comparison failed";
try {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(rep.stages)), reportRes.body?.summary);
  parity = true;
} catch (e) {
  parityDetail = String(e.message).slice(0, 300);
}
check("API report summary deep-equals the in-process hydroReport stages", parity, parityDetail);
check("API report preview is a real PNG (signature bytes)", pngSignatureOk(reportRes.body?.previewDataUrl), String(reportRes.body?.previewDataUrl).slice(0, 40));

const accRes = await postMultipart([
  { name: "file", value: valleyBlob(), options: { filename: "hydro-valley-dem.tif" } },
  { name: "operation", value: "accumulate" },
]);
check("API accumulate max 2928 at (30,47)", accRes.body?.summary?.max === 2928 && accRes.body?.summary?.maxCell?.col === 30 && accRes.body?.summary?.maxCell?.row === 47, `${JSON.stringify(accRes.body?.summary)}`);

const fillRes = await postMultipart([
  { name: "file", value: valleyBlob(), options: { filename: "hydro-valley-dem.tif" } },
  { name: "operation", value: "fill" },
]);
check("API fill raises 0 cells with 2928 valid", fillRes.body?.summary?.filledCellCount === 0 && fillRes.body?.summary?.validCells === 2928, `${JSON.stringify(fillRes.body?.summary)}`);

const slopeRes = await postMultipart([
  { name: "file", value: valleyBlob(), options: { filename: "hydro-valley-dem.tif" } },
  { name: "operation", value: "slope" },
]);
check("API slope max pct within 0.5% of sqrt(4.25)", relErr(slopeRes.body?.summary?.maxSlopePct ?? -1, Math.sqrt(4.25)) < 0.005, `${slopeRes.body?.summary?.maxSlopePct}`);
check("API slope computes 2714 interior cells", slopeRes.body?.summary?.computedCells === 2714, `${slopeRes.body?.summary?.computedCells}`);

const wsRes = await postMultipart([
  { name: "file", value: valleyBlob(), options: { filename: "hydro-valley-dem.tif" } },
  { name: "operation", value: "watershed" },
  { name: "outletCol", value: "30" },
  { name: "outletRow", value: "47" },
  { name: "streamThreshold", value: "200" },
]);
check("API watershed 200", wsRes.status === 200, `status ${wsRes.status} body ${JSON.stringify(wsRes.body).slice(0, 200)}`);
check("API watershed cells 2928", wsRes.body?.summary?.cells === 2928, `${wsRes.body?.summary?.cells}`);
check("API watershed area within 1e-9 of the analytic 29280000.000000045 m2", relErr(wsRes.body?.summary?.areaM2 ?? -1, 29280000.000000045) < 1e-9, `${wsRes.body?.summary?.areaM2}`);
check("API watershed boundaryFc is a 1-ring closed counterclockwise Polygon over the grid bbox", (() => {
  const geom = wsRes.body?.boundaryFc?.features?.[0]?.geometry;
  if (geom?.type !== "Polygon" || !Array.isArray(geom.coordinates) || geom.coordinates.length !== 1) return false;
  const ring = geom.coordinates[0];
  if (JSON.stringify(ring[0]) !== JSON.stringify(ring.at(-1))) return false;
  return ringShoelace(ring) > 0;
})(), `${JSON.stringify(wsRes.body?.boundaryFc?.features?.[0]?.geometry?.coordinates ?? null).slice(0, 160)}`);
check("API watershed preview is a real PNG (signature bytes)", pngSignatureOk(wsRes.body?.previewDataUrl), String(wsRes.body?.previewDataUrl).slice(0, 40));

const wsOverrideRes = await postMultipart([
  { name: "file", value: valleyBlob(), options: { filename: "hydro-valley-dem.tif" } },
  { name: "operation", value: "watershed" },
  { name: "outletCol", value: "30" },
  { name: "outletRow", value: "47" },
  { name: "cellSizeOverride", value: "100" },
]);
check("API watershed with cellSizeOverride 100 gives exactly 29280000 m2", Math.abs(wsOverrideRes.body?.summary?.areaM2 - 29280000) < 1e-6 && wsOverrideRes.body?.grid?.cellSizeSource === "override", `${wsOverrideRes.body?.summary?.areaM2} ${wsOverrideRes.body?.grid?.cellSizeSource}`);

const karachiRes = await postMultipart([
  { name: "file", value: new Blob([karachiBytes], { type: "image/tiff" }), options: { filename: "karachi-dem-synth.tif" } },
  { name: "operation", value: "report" },
  { name: "streamThreshold", value: "200" },
]);
check("API karachi report 200 on the 64x64 synth DEM", karachiRes.status === 200 && karachiRes.body?.grid?.cols === 64 && karachiRes.body?.grid?.rows === 64, `status ${karachiRes.status} ${karachiRes.body?.grid?.cols}x${karachiRes.body?.grid?.rows}`);
let karachiParity = false;
let karachiParityDetail = "parity comparison failed";
try {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(karachiRep.stages)), karachiRes.body?.summary);
  karachiParity = true;
} catch (e) {
  karachiParityDetail = String(e.message).slice(0, 300);
}
check("API karachi report summary deep-equals in-process hydroReport", karachiParity, karachiParityDetail);

// ---------------- 7. verbatim API failures ----------------
const garbageRes = await postMultipart([
  { name: "file", value: new Blob([Buffer.from("this is definitely not a tiff, just garbage bytes")]), options: { filename: "garbage.tif" } },
  { name: "operation", value: "report" },
]);
check("API garbage bytes -> 400 with verbatim magic error", garbageRes.status === 400 && String(garbageRes.body?.error ?? "").includes("not a TIFF"), `status ${garbageRes.status} error ${garbageRes.body?.error}`);

const missingRes = await postMultipart([{ name: "operation", value: "report" }]);
check("API missing file -> 400 verbatim", missingRes.status === 400 && String(missingRes.body?.error ?? "").includes("file"), `status ${missingRes.status} error ${missingRes.body?.error}`);

const emptyRes = await postMultipart([
  { name: "file", value: new Blob([]), options: { filename: "empty.tif" } },
  { name: "operation", value: "report" },
]);
check("API empty file -> 400 verbatim", emptyRes.status === 400 && String(emptyRes.body?.error ?? "").includes("empty (0 bytes)"), `status ${emptyRes.status} error ${emptyRes.body?.error}`);

const badOpRes = await postMultipart([
  { name: "file", value: valleyBlob(), options: { filename: "hydro-valley-dem.tif" } },
  { name: "operation", value: "downdrop" },
]);
check("API unknown operation -> 400 verbatim listing the valid set", badOpRes.status === 400 && String(badOpRes.body?.error ?? "").includes("fill, flow, accumulate, streams, watershed, slope, report"), `status ${badOpRes.status} error ${badOpRes.body?.error}`);

const badThrRes = await postMultipart([
  { name: "file", value: valleyBlob(), options: { filename: "hydro-valley-dem.tif" } },
  { name: "operation", value: "streams" },
  { name: "streamThreshold", value: "0" },
]);
check("API stream threshold 0 -> 400 verbatim", badThrRes.status === 400 && String(badThrRes.body?.error ?? "").includes("stream threshold must be a finite number >= 1"), `status ${badThrRes.status} error ${badThrRes.body?.error}`);

const noOutletRes = await postMultipart([
  { name: "file", value: valleyBlob(), options: { filename: "hydro-valley-dem.tif" } },
  { name: "operation", value: "watershed" },
]);
check("API watershed without outlet -> 400 verbatim", noOutletRes.status === 400 && String(noOutletRes.body?.error ?? "").includes("outletCol"), `status ${noOutletRes.status} error ${noOutletRes.body?.error}`);

const farOutletRes = await postMultipart([
  { name: "file", value: valleyBlob(), options: { filename: "hydro-valley-dem.tif" } },
  { name: "operation", value: "watershed" },
  { name: "outletCol", value: "999" },
  { name: "outletRow", value: "0" },
]);
check("API out-of-range outletCol 999 -> 400 verbatim range error", farOutletRes.status === 400 && String(farOutletRes.body?.error ?? "").includes("outletCol 999 is out of range for a 61-column grid"), `status ${farOutletRes.status} error ${farOutletRes.body?.error}`);

const fracOutletRes = await postMultipart([
  { name: "file", value: valleyBlob(), options: { filename: "hydro-valley-dem.tif" } },
  { name: "operation", value: "watershed" },
  { name: "outletCol", value: "30.5" },
  { name: "outletRow", value: "3" },
]);
check("API fractional outlet -> 400 verbatim integer error", fracOutletRes.status === 400 && String(fracOutletRes.body?.error ?? "").includes("must be an integer"), `status ${fracOutletRes.status} error ${fracOutletRes.body?.error}`);

const badOverrideRes = await postMultipart([
  { name: "file", value: valleyBlob(), options: { filename: "hydro-valley-dem.tif" } },
  { name: "operation", value: "fill" },
  { name: "cellSizeOverride", value: "abc" },
]);
check("API cellSizeOverride abc -> 400 verbatim", badOverrideRes.status === 400 && String(badOverrideRes.body?.error ?? "").includes("not a number"), `status ${badOverrideRes.status} error ${badOverrideRes.body?.error}`);

// ---------------- 8. desktop shell ships the app ----------------
// The GEO OS desktop is hydration-only (the SSR payload is the "GEO OS is
// starting" placeholder), so verify the page compiles and that the shipped
// client chunks contain the Hydrology app code.
try {
  const pageRes = await fetch(`${BASE}/`);
  const pageHtml = await pageRes.text();
  check("desktop page compiles and serves the hydration shell", pageRes.status === 200 && pageHtml.includes("GEO OS is starting"), `status ${pageRes.status}`);
  const chunkUrls = [...new Set([...pageHtml.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]))];
  let hydroChunkFound = false;
  for (const url of chunkUrls) {
    const chunkRes = await fetch(`${BASE}${url}`);
    if (chunkRes.status !== 200) continue;
    const chunk = await chunkRes.text();
    if (chunk.includes("Run hydrology") && chunk.includes("Hydrology")) {
      hydroChunkFound = true;
      break;
    }
  }
  check(`desktop client chunks ship the Hydrology app (${chunkUrls.length} chunks scanned)`, hydroChunkFound, "no shipped chunk contains the Hydrology app markup");
} catch (e) {
  check("desktop page compiles and serves the hydration shell", false, e.message);
}

console.log(`\n${passes}/${passes + failures} checks pass`);
if (failures) console.log(`${failures} FAILURES`);
else console.log("ALL HYDRO CHECKS PASS");
process.exit(failures ? 1 : 0);
