#!/usr/bin/env node
// GEO OS cadastre verification: exercises the live cadastre API on port 3000
// with a real polygon dataset (a 2x2 grid of four 100x100 m squares sharing
// edges, one detached polygon, one exact duplicate of the first square) and
// asserts exact numbers, honest labels and verbatim errors.
//
// Dataset shape (6 features, 5 unique geometries):
//   GRID-A1, GRID-A2, GRID-B1, GRID-B2 : the 2x2 grid, 10000 m2 each
//   FARM-77                            : detached 60x80 m rectangle, 4800 m2
//   GRID-A1-COPY                       : exact coordinate duplicate of GRID-A1
//
// Run: node scripts/verify-cadastre.mjs   (dev server must be on :3000)

const BASE = process.env.GEOOS_BASE ?? "http://localhost:3000";

// The import route rate limits per client IP; the desktop and other parallel
// verifiers share the localhost bucket, so the script identifies itself with
// a distinct x-forwarded-for value and still waits out any 429 it receives.
const XFF = `verify-cadastre-${process.pid}`;

let pass = 0;
let fail = 0;
const failures = [];

function check(label, ok, detail) {
  if (ok) {
    pass += 1;
    console.log(`  PASS ${label}`);
  } else {
    fail += 1;
    failures.push(`${label} :: ${detail}`);
    console.log(`  FAIL ${label} :: ${detail}`);
  }
}

function near(label, actual, expected, relTol = 0.01) {
  const ok = Number.isFinite(actual) && Math.abs(actual - expected) <= Math.abs(expected) * relTol;
  check(label, ok, `expected ~${expected} (rel tol ${relTol}), got ${actual}`);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function api(path, options) {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { ...(options?.headers ?? {}), "x-forwarded-for": XFF },
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

async function postJson(path, payload) {
  // retry 429s with the advertised backoff; the import route rate limits per IP
  for (let attempt = 0; attempt < 6; attempt++) {
    const out = await api(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (out.status !== 429) return out;
    const m = /retry after (\d+)s/.exec(String(out.body?.error ?? ""));
    const waitSec = m ? Number(m[1]) + 1 : 5;
    console.log(`  rate limited, waiting ${waitSec}s`);
    await sleep(waitSec * 1000);
  }
  return api(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

async function createDataset(name, fc) {
  const { status, body } = await postJson("/api/geoos/datasets", {
    name,
    format: "geojson",
    content: JSON.stringify(fc),
  });
  if (status !== 201 || !body?.dataset?.id) {
    throw new Error(`dataset "${name}" creation failed: HTTP ${status} ${JSON.stringify(body)?.slice(0, 400)}`);
  }
  return body.dataset.id;
}

async function cadastre(datasetId, operation, params = {}) {
  return postJson("/api/geoos/cadastre", { datasetId, operation, params });
}

async function deleteIfExists(name) {
  const { body } = await api("/api/geoos/datasets");
  for (const d of body?.datasets ?? []) {
    if (d.name === name) await api(`/api/geoos/datasets/${d.id}`, { method: "DELETE" });
  }
}

// ---------------------------------------------------------------------------
// geometry: build real coordinates. The grid degrees use the same mean Earth
// radius (6371008.8 m) that turf area and the cadastre haversine use, so a
// 100 m side converts to exactly 100/6371008.8 * 180/pi degrees of arc.
// ---------------------------------------------------------------------------

const METERS_PER_DEG = (Math.PI * 6371008.8) / 180; // 111194.93 m
const K = 1 / METERS_PER_DEG;

function sq(x0, y0, x1, y1) {
  return [
    [[x0 * K, y0 * K], [x1 * K, y0 * K], [x1 * K, y1 * K], [x0 * K, y1 * K], [x0 * K, y0 * K]],
  ];
}

const feat = (id, note, rings) => ({
  type: "Feature",
  properties: { parcel_id: id, note },
  geometry: { type: "Polygon", coordinates: rings },
});

const verifyFC = {
  type: "FeatureCollection",
  features: [
    feat("GRID-A1", "grid square 1", sq(0, 0, 100, 100)),
    feat("GRID-A2", "grid square 2", sq(100, 0, 200, 100)),
    feat("GRID-B1", "grid square 3", sq(0, 100, 100, 200)),
    feat("GRID-B2", "grid square 4", sq(100, 100, 200, 200)),
    feat("FARM-77", "detached field", sq(600, 0, 660, 80)),
    feat("GRID-A1-COPY", "duplicate of GRID-A1", sq(0, 0, 100, 100)),
  ],
};

const linesFC = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { name: "centerline" },
      geometry: { type: "LineString", coordinates: [[0, 0], [0.001, 0.001]] },
    },
    {
      type: "Feature",
      properties: { name: "second line" },
      geometry: { type: "LineString", coordinates: [[0.002, 0], [0.003, 0.001]] },
    },
  ],
};

const EXPECTED_PARCEL_AREA = 10000; // m2, each grid square and the duplicate
const EXPECTED_FARM_AREA = 4800; // m2, detached 60x80 rectangle
const EXPECTED_TOTAL_AREA = 5 * EXPECTED_PARCEL_AREA + EXPECTED_FARM_AREA; // 54800
const GRID_IDS = ["GRID-A1", "GRID-A2", "GRID-B1", "GRID-B2"];
const INTERNAL_EDGE_PAIRS = [
  ["GRID-A1", "GRID-A2"],
  ["GRID-A1", "GRID-B1"],
  ["GRID-A2", "GRID-B2"],
  ["GRID-B1", "GRID-B2"],
];
const VERTEX_ONLY_PAIRS = [
  ["GRID-A1", "GRID-B2"],
  ["GRID-A2", "GRID-B1"],
];

console.log(`cadastre verify against ${BASE}`);

// 0. capability -------------------------------------------------------------
console.log("\n[0] GET capability");
{
  const { status, body } = await api("/api/geoos/cadastre");
  check("GET /api/geoos/cadastre returns 200", status === 200, `status ${status}`);
  check("capability names the cadastre app", body?.app === "cadastre", JSON.stringify(body)?.slice(0, 200));
  check("capability lists 5 operations", !!body?.operations && Object.keys(body.operations).length === 5, JSON.stringify(body?.operations)?.slice(0, 200));
}

// 1. dataset setup ----------------------------------------------------------
console.log("\n[1] create real datasets via the import API");
await deleteIfExists("cadastre verify grid");
await deleteIfExists("cadastre verify lines");
const dsId = await createDataset("cadastre verify grid", verifyFC);
const linesId = await createDataset("cadastre verify lines", linesFC);
console.log(`  grid dataset: ${dsId}, lines dataset: ${linesId}`);

// 2. register ---------------------------------------------------------------
console.log("\n[2] register");
{
  const { status, body } = await cadastre(dsId, "register", { idProp: "parcel_id" });
  check("register returns 200", status === 200, `status ${status} ${JSON.stringify(body)?.slice(0, 300)}`);
  const r = body?.result;
  check("register reports 6 parcel rows", r?.parcelCount === 6 && r?.parcels?.length === 6, `parcelCount ${r?.parcelCount}, rows ${r?.parcels?.length}`);
  const at10k = (r?.parcels ?? []).filter((p) => Math.abs(p.areaM2 - EXPECTED_PARCEL_AREA) <= EXPECTED_PARCEL_AREA * 0.01);
  check("exactly 5 parcels within 1% of 10000 m2", at10k.length === 5, `found ${at10k.length}: [${at10k.map((p) => p.id).join(", ")}]`);
  const farm = (r?.parcels ?? []).find((p) => p.id === "FARM-77");
  check("FARM-77 present", !!farm, `rows: ${(r?.parcels ?? []).map((p) => p.id).join(", ")}`);
  near("FARM-77 area within 1% of 4800 m2", farm?.areaM2 ?? NaN, EXPECTED_FARM_AREA);
  for (const id of GRID_IDS) {
    const row = (r?.parcels ?? []).find((p) => p.id === id);
    near(`${id} area within 1% of 10000 m2`, row?.areaM2 ?? NaN, EXPECTED_PARCEL_AREA);
  }
  check("all rows have holeCount 0", (r?.parcels ?? []).every((p) => p.holeCount === 0), JSON.stringify((r?.parcels ?? []).map((p) => [p.id, p.holeCount])));
  check("all rows have ringCount 1 (shell only, holes detected as 0)", (r?.parcels ?? []).every((p) => p.ringCount === 1), JSON.stringify((r?.parcels ?? []).map((p) => [p.id, p.ringCount])));
  check("all rows valid with no issues", (r?.parcels ?? []).every((p) => p.valid === true && p.issues.length === 0), JSON.stringify((r?.parcels ?? []).filter((p) => !p.valid)));
  check("all rows have vertexCount 4", (r?.parcels ?? []).every((p) => p.vertexCount === 4), JSON.stringify((r?.parcels ?? []).map((p) => [p.id, p.vertexCount])));
  const dups = (r?.parcels ?? []).filter((p) => p.duplicateOf !== null);
  check("exactly 1 row flagged duplicate and it points at GRID-A1", dups.length === 1 && dups[0].id === "GRID-A1-COPY" && dups[0].duplicateOf === "GRID-A1", JSON.stringify(dups));
  const sorted = (r?.parcels ?? []).map((p) => p.areaM2);
  check("rows sorted by area desc", sorted.every((v, i) => i === 0 || sorted[i - 1] >= v), JSON.stringify(sorted));
  near("totals.totalAreaM2 within 1% of 54800", r?.totals?.totalAreaM2 ?? NaN, EXPECTED_TOTAL_AREA);
  check("register notes state the vertex tolerance", (r?.notes ?? []).some((n) => n.includes("1e-7 degree")), JSON.stringify(r?.notes)?.slice(0, 200));
}

// 3. adjacency --------------------------------------------------------------
console.log("\n[3] adjacency");
{
  const { status, body } = await cadastre(dsId, "adjacency", { idProp: "parcel_id" });
  check("adjacency returns 200", status === 200, `status ${status} ${JSON.stringify(body)?.slice(0, 300)}`);
  const a = body?.result;
  const pairs = a?.adjacencies ?? [];
  const findPair = (x, y) => pairs.find((p) => (p.a === x && p.b === y) || (p.a === y && p.b === x));
  for (const [x, y] of INTERNAL_EDGE_PAIRS) {
    const p = findPair(x, y);
    check(`${x}|${y} shares a full edge`, !!p && p.sharedEdge === true, JSON.stringify(p));
    near(`${x}|${y} shared length within 1% of 100 m`, p?.sharedLengthM ?? NaN, 100);
  }
  for (const [x, y] of VERTEX_ONLY_PAIRS) {
    const p = findPair(x, y);
    check(`${x}|${y} is a vertex-only contact (sharedEdge false, length null)`, !!p && p.sharedEdge === false && p.sharedLengthM === null, JSON.stringify(p));
  }
  const dupPair = findPair("GRID-A1", "GRID-A1-COPY");
  check("GRID-A1|GRID-A1-COPY coincident full-perimeter contact", !!dupPair && dupPair.sharedEdge === true && dupPair.coincident === true, JSON.stringify(dupPair));
  near("GRID-A1|GRID-A1-COPY shared length within 1% of 400 m", dupPair?.sharedLengthM ?? NaN, 400);
  check("FARM-77 isolated (no contact pairs at all)", (a?.isolated ?? []).includes("FARM-77") && pairs.every((p) => p.a !== "FARM-77" && p.b !== "FARM-77"), `isolated: ${JSON.stringify(a?.isolated)}`);
  const a1 = a?.byParcel?.["GRID-A1"];
  check("byParcel GRID-A1 counts 3 shared edges and 1 vertex contact", a1?.sharedEdges === 3 && a1?.vertexContacts === 1 && a1?.total === 4, JSON.stringify(a1));
  check("adjacency notes state the 1e-7 degree tolerance", (a?.notes ?? []).some((n) => n.includes("1e-7 degree")), JSON.stringify(a?.notes)?.slice(0, 200));
}

// 4. overlap ----------------------------------------------------------------
console.log("\n[4] overlap");
{
  const { status, body } = await cadastre(dsId, "overlap", { idProp: "parcel_id" });
  check("overlap returns 200", status === 200, `status ${status} ${JSON.stringify(body)?.slice(0, 300)}`);
  const o = body?.result;
  const dups = o?.duplicates ?? [];
  check(
    "exactly 1 exact duplicate: GRID-A1 + GRID-A1-COPY, basis identical-rings",
    dups.length === 1 && ((dups[0].a === "GRID-A1" && dups[0].b === "GRID-A1-COPY") || (dups[0].a === "GRID-A1-COPY" && dups[0].b === "GRID-A1")) && dups[0].basis === "identical-rings",
    JSON.stringify(dups)
  );
  const suspects = o?.suspects ?? [];
  const suspectPair = (x, y) => suspects.find((s) => (s.a === x && s.b === y) || (s.a === y && s.b === x));
  check("coincident duplicate also appears as a suspect pair", !!suspectPair("GRID-A1", "GRID-A1-COPY"), JSON.stringify(suspects));
  check("no suspect pair involves the detached FARM-77", suspects.every((s) => s.a !== "FARM-77" && s.b !== "FARM-77"), JSON.stringify(suspects));
  check("no suspect pair between grid squares (edge neighbors are clean)", GRID_IDS.every((x) => GRID_IDS.filter((y) => y !== x).every((y) => !suspectPair(x, y))), JSON.stringify(suspects));
  check("suspects carry overlapAreaM2 null (areas unknown by design)", suspects.every((s) => s.overlapAreaM2 === null && s.classification === "suspect"), JSON.stringify(suspects));
  check(
    "notes state the approximation and that full polygon clipping is not implemented",
    (o?.notes ?? []).some((n) => n.includes("approximation") && n.includes("full polygon clipping is not implemented")),
    JSON.stringify(o?.notes)?.slice(0, 300)
  );
  check("notes state duplicate detection is exact", (o?.notes ?? []).some((n) => n.includes("duplicate detection is exact")), JSON.stringify(o?.notes)?.slice(0, 300));
}

// 5. gaps within hull -------------------------------------------------------
console.log("\n[5] gapsWithinHull");
{
  const { status, body } = await cadastre(dsId, "gaps");
  check("gaps returns 200", status === 200, `status ${status} ${JSON.stringify(body)?.slice(0, 300)}`);
  const g = body?.result;
  near("parcel area sum within 1% of 54800", g?.parcelAreaSumM2 ?? NaN, EXPECTED_TOTAL_AREA);
  check("gap area > 0", (g?.gapAreaM2 ?? 0) > 0, `gapAreaM2 ${g?.gapAreaM2}`);
  check("hull area larger than parcel sum", (g?.hullAreaM2 ?? 0) > (g?.parcelAreaSumM2 ?? Infinity), `hull ${g?.hullAreaM2} vs parcels ${g?.parcelAreaSumM2}`);
  check("hull vertex count is 5 (trapezoid hull around grid + detached parcel)", g?.hullVertexCount === 5 && (g?.hullCoordinates ?? []).length === 5, `vertices ${g?.hullVertexCount}: ${JSON.stringify(g?.hullCoordinates)}`);
  check("method string carries the approximation label (hull method)", typeof g?.method === "string" && g.method.includes("approximation (hull method)"), JSON.stringify(g?.method));

  // hull includes the detached parcel: turf point-in-polygon of the FARM centroid
  const { booleanPointInPolygon } = await import("@turf/boolean-point-in-polygon");
  const helpers = await import("@turf/helpers");
  const farmCentroid = [(600 + 660) / 2 * K, (0 + 80) / 2 * K];
  const hullPoly = helpers.polygon([[...(g?.hullCoordinates ?? []), (g?.hullCoordinates ?? [])[0]]]);
  const inside = booleanPointInPolygon(helpers.point(farmCentroid), hullPoly);
  check("hull polygon contains the detached FARM-77 centroid (turf point-in-polygon)", inside === true, `centroid ${JSON.stringify(farmCentroid)} inside: ${inside}`);
  near("gap area matches the designed residual (~49600 m2)", g?.gapAreaM2 ?? NaN, 49600, 0.05);
}

// 6. lookup -----------------------------------------------------------------
console.log("\n[6] lookup");
{
  const { status, body } = await cadastre(dsId, "lookup", { idProp: "parcel_id", query: "FARM" });
  check("lookup returns 200", status === 200, `status ${status} ${JSON.stringify(body)?.slice(0, 300)}`);
  const l = body?.result;
  check("query FARM finds exactly the detached parcel", l?.matches?.length === 1 && l.matches[0].id === "FARM-77" && l.totalParcels === 6, JSON.stringify(l?.matches?.map((m) => m.id)));
  const { status: s2, body: b2 } = await cadastre(dsId, "lookup", { idProp: "parcel_id", query: "GRID-A1" });
  check("query GRID-A1 finds the original and the duplicate", s2 === 200 && b2?.result?.matches?.length === 2, JSON.stringify(b2?.result?.matches?.map((m) => m.id)));
}

// 7. verbatim errors --------------------------------------------------------
console.log("\n[7] verbatim errors");
{
  const lineRej = await cadastre(linesId, "register");
  check(
    "line dataset rejected with 400 and verbatim reason",
    lineRej.status === 400 && typeof lineRej.body?.error === "string" && lineRej.body.error.includes("no polygon geometry") && lineRej.body.error.includes("cadastre verify lines"),
    `status ${lineRej.status}, error ${JSON.stringify(lineRej.body?.error)}`
  );
  console.log(`    verbatim: ${lineRej.body?.error}`);

  const unknownDs = await cadastre("no-such-dataset-xyz", "register");
  check(
    "unknown dataset rejected with 404 naming the id",
    unknownDs.status === 404 && typeof unknownDs.body?.error === "string" && unknownDs.body.error.includes("no-such-dataset-xyz"),
    `status ${unknownDs.status}, error ${JSON.stringify(unknownDs.body?.error)}`
  );
  console.log(`    verbatim: ${unknownDs.body?.error}`);

  const unknownOp = await cadastre(dsId, "frobnicate");
  check(
    "unknown operation rejected with 400 listing valid operations",
    unknownOp.status === 400 && typeof unknownOp.body?.error === "string" && unknownOp.body.error.includes("frobnicate") && unknownOp.body.error.includes("register, adjacency, overlap, gaps, lookup"),
    `status ${unknownOp.status}, error ${JSON.stringify(unknownOp.body?.error)}`
  );
  console.log(`    verbatim: ${unknownOp.body?.error}`);

  const noQuery = await cadastre(dsId, "lookup", { idProp: "parcel_id" });
  check(
    "lookup without query rejected with 400 naming params.query",
    noQuery.status === 400 && typeof noQuery.body?.error === "string" && noQuery.body.error.includes("params.query"),
    `status ${noQuery.status}, error ${JSON.stringify(noQuery.body?.error)}`
  );

  const missingId = await postJson("/api/geoos/cadastre", { operation: "register" });
  check(
    "missing datasetId rejected with 400",
    missingId.status === 400 && typeof missingId.body?.error === "string" && missingId.body.error.includes("datasetId"),
    `status ${missingId.status}, error ${JSON.stringify(missingId.body?.error)}`
  );
}

// summary -------------------------------------------------------------------
console.log("\n========================================");
console.log(`cadastre verify: ${pass} passed, ${fail} failed`);
if (fail > 0) {
  console.log("failures:");
  for (const f of failures) console.log(`  - ${f}`);
  process.exit(1);
}
console.log("ALL CHECKS PASSED");
