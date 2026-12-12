#!/usr/bin/env node
// GEO OS terrain3d verification: in-process lib checks on the synthetic DEM
// fixture plus live API checks against the dev server on port 3000.
// In-process lib checks import src/lib/geoos/terrain3d.ts directly; Node 24
// strips TS types natively, and bun is the fallback runtime if that fails.
// Run: node scripts/verify-terrain3d.mjs   (BASE_URL env overrides the host)
import { readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const FIXTURES = join(ROOT, "tests", "fixtures");
const TIF = join(FIXTURES, "karachi-dem-synth.tif");
const META = join(FIXTURES, "karachi-dem-synth.meta.json");
const LIB = join(ROOT, "src", "lib", "geoos", "terrain3d.ts");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
// documented flat-earth constants (must match terrain3d.ts exactly)
const M_PER_DEG_LON_EQUATOR = 111320;
const M_PER_DEG_LAT = 110540;
const EXAGGERATION = 2.5;

let failures = 0;
let passes = 0;
function check(label, cond, detail) {
  if (cond) {
    passes++;
    console.log(`PASS ${label}`);
  } else {
    failures++;
    console.log(`FAIL ${label} :: ${detail}`);
  }
}

function ensureFixture() {
  if (existsSync(TIF) && existsSync(META)) return;
  console.log("fixture missing; generating karachi-dem-synth.tif ...");
  const r = spawnSync(process.execPath, [join(FIXTURES, "make-dem-fixture.mjs")], { stdio: "inherit" });
  if (r.status !== 0) {
    console.log(`FAIL fixture generation exited ${r.status}`);
    process.exit(1);
  }
}

async function importLib() {
  try {
    return await import(LIB);
  } catch (e) {
    // older node without type stripping: retry under bun which runs TS natively
    const bunProbe = spawnSync("bun", ["--version"], { encoding: "utf8" });
    if (bunProbe.status === 0) {
      const r = spawnSync("bun", [fileURLToPath(import.meta.url)], { stdio: "inherit", env: process.env });
      process.exit(r.status ?? 1);
    }
    throw new Error(`cannot import ${LIB}: ${(e && e.message) || e} (need node >= 24 with native TS stripping, or bun)`);
  }
}

async function postMultipart(parts) {
  const form = new FormData();
  for (const p of parts) {
    if (p.value instanceof Blob) form.append(p.name, p.value, p.options?.filename);
    else form.append(p.name, String(p.value));
  }
  const res = await fetch(`${BASE}/api/geoos/terrain3d`, { method: "POST", body: form });
  const text = await res.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 300) };
  }
  return { status: res.status, body };
}

ensureFixture();
const meta = JSON.parse(readFileSync(META, "utf8"));
const lib = await importLib();
const tifBytes = readFileSync(TIF);
console.log(`terrain3d verify: fixture ${meta.file} (${tifBytes.length} bytes), in-process lib checks first\n`);

// ---------- in-process lib checks ----------
const grid = await lib.gridFromTiff(tifBytes);
check("grid dims exactly 64x64", grid.cols === meta.cols && grid.rows === meta.rows && grid.cols === 64 && grid.rows === 64, `cols ${grid.cols} rows ${grid.rows}`);
check("grid bbox equals fixture bbox", JSON.stringify(grid.bbox) === JSON.stringify(meta.bbox), `${JSON.stringify(grid.bbox)} vs ${JSON.stringify(meta.bbox)}`);
check("grid nodata null for synth DEM", grid.nodata === null, `nodata ${grid.nodata}`);
check("grid decimated false for 64x64", grid.decimated === false && grid.sourceWidth === 64 && grid.sourceHeight === 64, `${grid.decimated} ${grid.sourceWidth}x${grid.sourceHeight}`);

let minObs = Infinity;
let maxObs = -Infinity;
let minIdx = 0;
let maxIdx = 0;
for (let i = 0; i < grid.values.length; i++) {
  if (grid.values[i] < minObs) { minObs = grid.values[i]; minIdx = i; }
  if (grid.values[i] > maxObs) { maxObs = grid.values[i]; maxIdx = i; }
}
check(`grid min within 0.5 of printed expectation (${meta.minElev})`, Math.abs(minObs - meta.minElev) <= 0.5, `observed ${minObs} vs ${meta.minElev}`);
check(`grid max within 0.5 of printed expectation (${meta.maxElev})`, Math.abs(maxObs - meta.maxElev) <= 0.5, `observed ${maxObs} vs ${meta.maxElev}`);

const mesh = lib.vertices(grid, EXAGGERATION);
const vertsExpected = 64 * 64 * 3;
check(`vertices count == cols*rows*3 (${vertsExpected})`, mesh.positions.length === vertsExpected, `positions ${mesh.positions.length}`);
check("per-vertex elevations length == cols*rows (4096)", mesh.elevations.length === 4096, `${mesh.elevations.length}`);
check("per-vertex colors length == cols*rows*3", mesh.colors.length === vertsExpected, `${mesh.colors.length}`);

const tri = lib.indices(64, 64);
const trisExpected = 63 * 63 * 6;
check(`indices count == (cols-1)*(rows-1)*6 (${trisExpected})`, tri.length === trisExpected, `indices ${tri.length}`);
const maxIndexValue = tri.reduce((a, v) => Math.max(a, v), 0);
check("indices stay inside the vertex range", maxIndexValue < 64 * 64, `max index ${maxIndexValue}`);

const sum = lib.summary(grid, EXAGGERATION);
// independent flat-earth calculation with the same documented constants
const latMid = (meta.bbox[1] + meta.bbox[3]) / 2;
const metersPerLonExpected = M_PER_DEG_LON_EQUATOR * Math.cos((latMid * Math.PI) / 180);
check(
  `metersPerLon matches independent 111320*cos(latMid) calc within 1e-6`,
  Math.abs(sum.metersPerLon - metersPerLonExpected) < 1e-6,
  `summary ${sum.metersPerLon} vs expected ${metersPerLonExpected}`,
);
check("metersPerLat equals documented 110540", sum.metersPerLat === M_PER_DEG_LAT, `${sum.metersPerLat}`);
const ratio = sum.metersPerLon / sum.metersPerLat;
const ratioExpected = (M_PER_DEG_LON_EQUATOR * Math.cos((latMid * Math.PI) / 180)) / M_PER_DEG_LAT;
check("metersPerLon/metersPerLat ratio matches expected ratio within 1e-9", Math.abs(ratio - ratioExpected) < 1e-9, `${ratio} vs ${ratioExpected}`);
const impliedCos = ratio / (M_PER_DEG_LON_EQUATOR / M_PER_DEG_LAT);
check(`implied cos(latMid) approx true cos(latMid) (${Math.cos((latMid * Math.PI) / 180).toFixed(9)})`, Math.abs(impliedCos - Math.cos((latMid * Math.PI) / 180)) < 1e-9, `${impliedCos}`);

const stop0 = lib.HYPSOMETRIC_STOPS[0].rgb;
const stopTop = lib.HYPSOMETRIC_STOPS[lib.HYPSOMETRIC_STOPS.length - 1].rgb;
check(
  `hypsometric color of the lowest cell equals the 0-stop color (${stop0.join(",")})`,
  mesh.colors[minIdx * 3] === stop0[0] && mesh.colors[minIdx * 3 + 1] === stop0[1] && mesh.colors[minIdx * 3 + 2] === stop0[2],
  `got ${mesh.colors[minIdx * 3]},${mesh.colors[minIdx * 3 + 1]},${mesh.colors[minIdx * 3 + 2]}`,
);
check(
  `hypsometric color of the highest cell equals the 1.0-stop color (${stopTop.join(",")})`,
  mesh.colors[maxIdx * 3] === stopTop[0] && mesh.colors[maxIdx * 3 + 1] === stopTop[1] && mesh.colors[maxIdx * 3 + 2] === stopTop[2],
  `got ${mesh.colors[maxIdx * 3]},${mesh.colors[maxIdx * 3 + 1]},${mesh.colors[maxIdx * 3 + 2]}`,
);
check("unitsNote documents the flat-earth approximation and normalized vertical", sum.unitsNote.includes("111320") && sum.unitsNote.includes("110540") && sum.unitsNote.includes("normalized elevation"), sum.unitsNote.slice(0, 80));
let libError = null;
try {
  lib.vertices(grid, 0);
} catch (e) {
  libError = e;
}
check("lib rejects exaggeration 0 verbatim", libError !== null && libError.message.includes("exaggeration must be a finite number greater than 0"), libError ? libError.message : "no throw");

console.log(`\nin-process summary: minElev ${sum.minElev}, maxElev ${sum.maxElev}, exaggeration ${sum.exaggeration}, metersPerLon ${sum.metersPerLon}, metersPerLat ${sum.metersPerLat}, cols ${sum.cols}, rows ${sum.rows}\n`);

// ---------- API checks ----------
let health = null;
try {
  const hres = await fetch(`${BASE}/api/geoos/terrain3d`);
  health = { status: hres.status, body: await hres.json() };
} catch (e) {
  console.log(`FAIL dev server unreachable at ${BASE}: ${e.message}`);
  process.exit(1);
}
check("GET capability 200", health.status === 200, `status ${health.status}`);
check("GET capability describes POST multipart", health.body?.method === "POST multipart/form-data", JSON.stringify(health.body?.method));

const apiRes = await postMultipart([
  { name: "file", value: new Blob([tifBytes], { type: "image/tiff" }), options: { filename: "karachi-dem-synth.tif" } },
  { name: "exaggeration", value: String(EXAGGERATION) },
]);
check("POST fixture 200", apiRes.status === 200, `status ${apiRes.status} body ${JSON.stringify(apiRes.body).slice(0, 200)}`);
let summaryMatch = false;
let summaryDetail = "summary missing";
try {
  assert.deepStrictEqual(JSON.parse(JSON.stringify(sum)), apiRes.body?.summary);
  summaryMatch = true;
} catch (e) {
  summaryDetail = String(e.message).slice(0, 300);
}
check("POST response summary matches in-process summary exactly", summaryMatch, summaryDetail);
check("API positions length == cols*rows*3", apiRes.body?.positions?.length === 4096 * 3, `${apiRes.body?.positions?.length}`);
check("API indices length == (cols-1)*(rows-1)*6", apiRes.body?.indices?.length === trisExpected, `${apiRes.body?.indices?.length}`);
check("API grid dump present with 4096 values", apiRes.body?.grid?.values?.length === 4096 && apiRes.body?.grid?.cols === 64 && apiRes.body?.grid?.rows === 64, `${apiRes.body?.grid?.values?.length} ${apiRes.body?.grid?.cols}x${apiRes.body?.grid?.rows}`);
check("API warnings empty for clean synth DEM", Array.isArray(apiRes.body?.warnings) && apiRes.body.warnings.length === 0, JSON.stringify(apiRes.body?.warnings));

const garbageRes = await postMultipart([
  { name: "file", value: new Blob([Buffer.from("this is definitely not a tiff, just garbage bytes")]), options: { filename: "garbage.tif" } },
  { name: "exaggeration", value: "3" },
]);
check("garbage bytes -> 400 with verbatim magic error", garbageRes.status === 400 && String(garbageRes.body?.error ?? "").includes("not a TIFF"), `status ${garbageRes.status} error ${garbageRes.body?.error}`);

const zeroRes = await postMultipart([
  { name: "file", value: new Blob([tifBytes], { type: "image/tiff" }), options: { filename: "karachi-dem-synth.tif" } },
  { name: "exaggeration", value: "0" },
]);
check("exaggeration 0 -> 400 with verbatim rejection", zeroRes.status === 400 && String(zeroRes.body?.error ?? "").includes("exaggeration must be a finite number greater than 0"), `status ${zeroRes.status} error ${zeroRes.body?.error}`);

const nanRes = await postMultipart([
  { name: "file", value: new Blob([tifBytes], { type: "image/tiff" }), options: { filename: "karachi-dem-synth.tif" } },
  { name: "exaggeration", value: "abc" },
]);
check("exaggeration abc -> 400 verbatim", nanRes.status === 400 && String(nanRes.body?.error ?? "").includes("exaggeration"), `status ${nanRes.status} error ${nanRes.body?.error}`);

const missingRes = await postMultipart([{ name: "exaggeration", value: "3" }]);
check("missing file field -> 400 verbatim", missingRes.status === 400 && String(missingRes.body?.error ?? "").includes("file"), `status ${missingRes.status} error ${missingRes.body?.error}`);

console.log(`\n${passes}/${passes + failures} checks pass`);
if (failures) console.log(`${failures} FAILURES`);
else console.log("ALL TERRAIN3D CHECKS PASS");
process.exit(failures ? 1 : 0);
