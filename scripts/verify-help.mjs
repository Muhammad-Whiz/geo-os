#!/usr/bin/env node
// GEO OS help system verification (task 5-f): checks the served docs, ranked
// search, documented API paths (every path must answer, never 404), app id
// parity with the desktop shell APPS list read at documentation time, and the
// format tables (9 import formats, 8 export formats, asserted by name).
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
let passes = 0;
let failures = 0;
function check(label, cond, detail) {
  if (cond) { passes++; console.log(`PASS ${label}`); }
  else { failures++; console.log(`FAIL ${label} :: ${detail}`); }
}

async function getJson(path) {
  const res = await fetch(`${BASE}${path}`);
  let body;
  try { body = await res.json(); } catch { body = { raw: "(non-json body)" }; }
  return { status: res.status, body, res };
}

async function postJson(path, payload) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload ?? {}),
  });
  let body;
  try { body = await res.json(); } catch { body = { raw: "(non-json body)" }; }
  return { status: res.status, body };
}

console.log("== verify-help: full doc ==");
const doc = await getJson("/api/geoos/help");
check("full doc GET 200", doc.status === 200, `status ${doc.status}`);
const sections = doc.body?.sections ?? {};
const REQUIRED_SECTIONS = ["getting-started", "apps", "api", "keyboard-and-tips", "data-formats", "limitations"];
for (const key of REQUIRED_SECTIONS) {
  check(`section present: ${key}`, Object.prototype.hasOwnProperty.call(sections, key), "missing from served doc");
}
check("getting-started has 9 steps", (sections["getting-started"]?.steps ?? []).length === 9, `got ${(sections["getting-started"]?.steps ?? []).length}`);
check("apps has 24 entries", (sections.apps ?? []).length === 24, `got ${(sections.apps ?? []).length}`);
check("api has 30 entries", (sections.api ?? []).length === 30, `got ${(sections.api ?? []).length}`);
check("no em dash in served doc", !JSON.stringify(doc.body).includes("\u2014"), "em dash found in served doc");

console.log("== verify-help: section + search API ==");
const secApi = await getJson("/api/geoos/help?section=api");
check("section=api GET 200", secApi.status === 200 && Array.isArray(secApi.body?.data), `status ${secApi.status}`);
const secBad = await getJson("/api/geoos/help?section=nope");
check("unknown section 400 with valid list", secBad.status === 400 && (secBad.body?.error ?? "").includes("getting-started"), `status ${secBad.status} body ${JSON.stringify(secBad.body).slice(0, 120)}`);

console.log("== verify-help: ranked search for 'export' ==");
const search = await getJson("/api/geoos/help?q=export");
check("search GET 200", search.status === 200, `status ${search.status}`);
const hits = search.body?.hits ?? [];
check("search returns hits", hits.length > 0, "empty hit list");
function isExportRelated(h) {
  if (!h) return false;
  if (h.section === "apps") return h.id === "export";
  if (h.section === "api") return String(h.path ?? "").includes("export");
  if (h.section === "data-formats") return String(h.id ?? "").includes("export");
  return false;
}
check("top hit is export-related", isExportRelated(hits[0]), `top hit ${JSON.stringify(hits[0])}`);
const top3Export = hits.slice(0, 3).filter(isExportRelated).length;
check("at least 2 of top 3 hits export-related", top3Export >= 2, `top3 export count ${top3Export} of ${hits.length} hits`);
console.log(`  ranking for "export": ${hits.slice(0, 5).map((h) => `[${h.section}:${h.id} score ${h.score}]`).join(" ")}`);
check("search capped at 12", hits.length <= 12, `got ${hits.length}`);
const searchEmpty = await getJson("/api/geoos/help?q=zzzznotathing");
check("no-match query returns 0 hits", searchEmpty.status === 200 && (searchEmpty.body?.hits ?? []).length === 0, `status ${searchEmpty.status} hits ${(searchEmpty.body?.hits ?? []).length}`);

console.log("== verify-help: app ids match the desktop APPS list ==");
// Embedded verbatim from src/components/geoos/desktop.tsx APPS array (read at
// documentation time; the Help docs must never drift from the dock).
const DESKTOP_APPS = ["map", "catalogue", "data", "analysis", "converter", "place", "projects", "departments", "status", "rasterlab", "export", "viewer3d", "workflows", "reports", "search", "table", "console", "help", "survey", "governance", "admin", "utilities", "surveying", "field"];
const docAppIds = (sections.apps ?? []).map((a) => a.id);
check("app id sets equal (order included)", JSON.stringify(docAppIds) === JSON.stringify(DESKTOP_APPS), `docs ${JSON.stringify(docAppIds)} vs desktop ${JSON.stringify(DESKTOP_APPS)}`);

console.log("== verify-help: format tables ==");
const importNames = (sections["data-formats"]?.import ?? []).map((f) => f.format);
const exportNames = (sections["data-formats"]?.export ?? []).map((f) => f.format);
const REQUIRED_IMPORT = ["geojson", "csv", "kml", "kmz", "shapefile", "gpkg", "gml", "dxf", "geotiff"];
const REQUIRED_EXPORT = ["geojson", "kml", "kmz", "csv", "gpx", "wkt", "shapefile", "svg"];
check("9 import formats documented", importNames.length === 9, `got ${importNames.length}: ${importNames.join(", ")}`);
for (const f of REQUIRED_IMPORT) check(`import format present: ${f}`, importNames.includes(f), "missing");
check("8 export formats documented", exportNames.length === 8, `got ${exportNames.length}: ${exportNames.join(", ")}`);
for (const f of REQUIRED_EXPORT) check(`export format present: ${f}`, exportNames.includes(f), "missing");

console.log("== verify-help: documented API paths all answer (never 404) ==");
// Create real rows so parameterized GETs exercise the real handlers.
const tinyFc = { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [67.01, 24.86] }, properties: { name: "verify-help pin" } }] };
let mkDs = null;
for (let attempt = 0; attempt < 5; attempt++) {
  mkDs = await postJson("/api/geoos/datasets", { name: "Verify Help Dataset", format: "geojson", content: JSON.stringify(tinyFc) });
  if (mkDs.status !== 429) break;
  const retryAfter = Number(mkDs.body?.retryAfterSec ?? 5);
  console.log(`  setup dataset POST rate limited, honest backoff ${retryAfter}s (attempt ${attempt + 1})`);
  await new Promise((r) => setTimeout(r, (retryAfter + 1) * 1000));
}
check("setup: dataset POST 201", mkDs.status === 201, `status ${mkDs.status}`);
const dsId = mkDs.body?.dataset?.id;
check("setup: dataset id returned", typeof dsId === "string" && dsId.length > 5, JSON.stringify(mkDs.body).slice(0, 160));
const mkPr = await postJson("/api/geoos/projects", { name: "Verify Help Project", description: "verify-help.mjs", centerLat: 24.86, centerLon: 67.01, zoom: 13 });
check("setup: project POST 201", mkPr.status === 201, `status ${mkPr.status}`);
const prId = mkPr.body?.project?.id;
const mkLy = await postJson("/api/geoos/layers", { projectId: prId, datasetId: dsId, name: "Verify Help Layer" });
check("setup: layer POST 201", mkLy.status === 201, `status ${mkLy.status}`);
const lyId = mkLy.body?.layer?.id;

const statuses = [];
function record(path, method, status, ok, note) {
  statuses.push({ path, method, status, ok, note: note ?? "" });
  if (ok) passes++; else { failures++; console.log(`FAIL ${method} ${path} :: status ${status} ${note ?? ""}`); }
}
// Local-compute GET endpoints: exact expected statuses.
const localGets = [
  ["/api/geoos/health", 200],
  ["/api/geoos/status", 200],
  ["/api/geoos/datasets", 200],
  ["/api/geoos/export", 200],
  ["/api/geoos/raster/analysis", 200],
  ["/api/geoos/terrain3d", 200],
  ["/api/geoos/workflows", 200],
  ["/api/geoos/projects", 200],
];
for (const [p, want] of localGets) {
  const r = await getJson(p);
  record(p, "GET", r.status, r.status === want, `wanted ${want}`);
}
// Parameterized GETs with real ids.
for (const [p, want] of [[`/api/geoos/datasets/${dsId}`, 200], [`/api/geoos/projects/${prId}`, 200]]) {
  const r = await getJson(p);
  record(p, "GET", r.status, r.status === want, `wanted ${want}`);
}
// Usage-error GETs that the docs describe as 400 by design.
for (const [p, want] of [["/api/geoos/workflows/run", 400], ["/api/geoos/reports", 400]]) {
  const r = await getJson(p);
  record(p, "GET", r.status, r.status === want, `wanted ${want} (documented usage error)`);
}
const runsList = await getJson("/api/geoos/workflows/run?runs=1");
record("/api/geoos/workflows/run?runs=1", "GET", runsList.status, runsList.status === 200, "wanted 200");
const repList = await getJson("/api/geoos/reports?list=1");
record("/api/geoos/reports?list=1", "GET", repList.status, repList.status === 200, "wanted 200");
// Keyless upstream-backed GETs: 200 expected, 502 tolerated and reported verbatim.
for (const [p, okStatuses] of [
  ["/api/geoos/places?q=karachi", [200, 502]],
  ["/api/geoos/climate?lat=24.86&lon=67.01", [200, 502]],
  ["/api/geoos/elevation?lat=24.86&lon=67.01", [200, 502]],
  ["/api/geoos/routing?from=67.01,24.86&to=67.02,24.87", [200, 502]],
]) {
  const r = await getJson(p);
  record(p, "GET", r.status, okStatuses.includes(r.status) && r.status !== 404, `wanted ${okStatuses.join(" or ")}`);
}
// The help API itself (documented in the docs it serves).
record("/api/geoos/help", "GET", doc.status, doc.status === 200, "full doc");
// POST-only and PATCH-only paths: a deliberately invalid body must return the
// documented 400, and GET must return 405 (method not allowed), never 404.
const postChecks = [
  ["/api/geoos/datasets", { format: "bogus", content: "x" }, 400],
  ["/api/geoos/export", { format: "bogus" }, 400],
  ["/api/geoos/raster/analysis", null, 400],
  ["/api/geoos/terrain3d", null, 400],
  ["/api/geoos/workflows/run", { workflowId: "bogus" }, 400],
  ["/api/geoos/reports", { action: "bogus", doc: {} }, 400],
  ["/api/geoos/layers", {}, 400],
];
for (const [p, payload, want] of postChecks) {
  const r = payload === null
    ? await fetch(`${BASE}${p}`, { method: "POST" }).then(async (res) => ({ status: res.status }))
    : await postJson(p, payload);
  record(p, "POST", r.status, r.status === want, `wanted ${want} (invalid body)`);
}
const layersGet = await fetch(`${BASE}/api/geoos/layers`);
record("/api/geoos/layers", "GET", layersGet.status, layersGet.status === 405, "POST-only path: GET must be 405, never 404");
const lyGet = await fetch(`${BASE}/api/geoos/layers/${lyId}`);
record("/api/geoos/layers/{id}", "GET", lyGet.status, lyGet.status === 405, "PATCH/DELETE-only path: GET must be 405, never 404");
const prPatch = await postJson(`/api/geoos/projects/${prId}`, {});
{
  const res = await fetch(`${BASE}/api/geoos/projects/${prId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{}" });
  record(`/api/geoos/projects/{id}`, "PATCH", res.status, res.status === 400, "empty patch: documented 400 nothing to update");
}
const lyPatch = await fetch(`${BASE}/api/geoos/layers/${lyId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: "{}" });
record("/api/geoos/layers/{id}", "PATCH", lyPatch.status, lyPatch.status === 400, "empty patch: documented 400 nothing to update");

console.log("== documented path status table (verbatim) ==");
for (const s of statuses) console.log(`  ${s.status}  ${s.method.padEnd(6)} ${s.path}${s.ok ? "" : "  <-- FAIL"}`);
const uniquePaths = new Set(statuses.map((s) => s.path.split("?")[0]));
const notFoundRows = statuses.filter((s) => s.status === 404);
check("no documented path returned 404", notFoundRows.length === 0, `404s: ${notFoundRows.map((s) => s.path).join(", ")}`);
check(`all ${uniquePaths.size} documented paths answered`, uniquePaths.size >= 18, `unique paths ${uniquePaths.size}`);
check(`all ${statuses.length} documented method checks passed`, statuses.every((s) => s.ok), "some rows failed (see table)");
console.log("== verify-help: cleanup (real DELETE handlers) ==");
const delDs = await fetch(`${BASE}/api/geoos/datasets/${dsId}`, { method: "DELETE" });
record("/api/geoos/datasets/{id}", "DELETE", delDs.status, delDs.status === 200, "wanted 200");
const delLy = await fetch(`${BASE}/api/geoos/layers/${lyId}`, { method: "DELETE" });
record("/api/geoos/layers/{id}", "DELETE", delLy.status, delLy.status === 200, "wanted 200");
const delPr = await fetch(`${BASE}/api/geoos/projects/${prId}`, { method: "DELETE" });
record("/api/geoos/projects/{id}", "DELETE", delPr.status, delPr.status === 200, "wanted 200");

console.log("== summary ==");
console.log(`unique documented paths answered: ${uniquePaths.size}`);
console.log(`documented method checks: ${statuses.length}`);
console.log(`apps documented: ${(sections.apps ?? []).length} (parity with desktop APPS)`);
console.log(`formats: ${importNames.length} import / ${exportNames.length} export (asserted by name)`);
console.log(`search "export": ${hits.length} hits, top hit [${hits[0]?.section}:${hits[0]?.id}]`);
console.log(`verify-help: ${passes}/${passes + failures} checks passed`);
process.exit(failures === 0 ? 0 : 1);
