// GEO OS attribute table end-to-end verify: exercises the feature API
// (GET pagination + filter, PATCH properties with ifMatchSizeBytes, DELETE,
// POST append, validator rejections) against a real dataset created through
// the public ingest endpoint on the running dev server.
// Usage: node scripts/verify-attr-table.mjs  (BASE overridable via GEOOS_BASE)
const BASE = process.env.GEOOS_BASE ?? "http://localhost:3000";

let passed = 0;
let failed = 0;

function check(name, ok, detail) {
  if (ok) {
    passed++;
    console.log(`[PASS] ${name}`);
  } else {
    failed++;
    console.log(`[FAIL] ${name}${detail ? ` :: ${detail}` : ""}`);
  }
}

async function api(path, init) {
  const res = await fetch(`${BASE}${path}`, init);
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = { raw: await res.text() };
  }
  return { status: res.status, body };
}

function jsonInit(method, payload) {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  };
}

// A small real GeoJSON FeatureCollection: 2 points, 1 line, 1 polygon.
// Property values include quoted strings, commas and numbers on purpose.
const fc = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [67.01, 24.86] },
      properties: { name: 'survey marker, "north"', code: "SM-01", height_m: 12.5, active: true },
    },
    {
      type: "Feature",
      geometry: { type: "LineString", coordinates: [[67.0, 24.85], [67.02, 24.86], [67.03, 24.87]] },
      properties: { name: "access track", surface: "gravel" },
    },
    {
      type: "Feature",
      geometry: {
        type: "Polygon",
        coordinates: [[[67.01, 24.86], [67.02, 24.86], [67.02, 24.87], [67.01, 24.87], [67.01, 24.86]]],
      },
      properties: { name: "quarry parcel", area_ha: 3.2, note: 'ring closes "verbatim"' },
    },
    {
      type: "Feature",
      geometry: { type: "Point", coordinates: [67.02, 24.85] },
      properties: { name: "borehole 7", depth_m: 41 },
    },
  ],
};

async function main() {
  console.log(`verify-attr-table against ${BASE}`);

  // 1. create a real dataset through the public ingest endpoint; the shared
  // endpoint rate-limits per IP, so honor the server-provided retry window
  let created = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    created = await api("/api/geoos/datasets", jsonInit("POST", { name: "attr-table verify", format: "geojson", content: JSON.stringify(fc) }));
    if (created.status !== 429) break;
    const waitSec = Number(String(created.body?.error ?? "").match(/retry after (\d+)s/)?.[1] ?? "5");
    console.log(`rate limited by the ingest endpoint; waiting ${waitSec}s before retry ${attempt + 2}/5`);
    await new Promise((r) => setTimeout(r, (waitSec + 1) * 1000));
  }
  check("dataset created (HTTP 201)", created.status === 201, `status ${created.status} body ${JSON.stringify(created.body).slice(0, 200)}`);
  const dsId = created.body?.dataset?.id;
  check("dataset id returned", typeof dsId === "string" && dsId.length > 0, JSON.stringify(dsId));
  check("ingest stored 4 features", created.body?.dataset?.featureCount === 4, `featureCount ${created.body?.dataset?.featureCount}`);
  if (!dsId) {
    console.log("cannot continue without a dataset id");
    process.exit(1);
  }

  // 2. pagination page math and totals
  const p1 = await api(`/api/geoos/datasets/${dsId}/features?page=1&pageSize=2`);
  check("page 1 returns HTTP 200", p1.status === 200, `status ${p1.status}`);
  check("page 1 total is 4", p1.body?.total === 4, `total ${p1.body?.total}`);
  check("page 1 has 2 rows", p1.body?.features?.length === 2, `rows ${p1.body?.features?.length}`);
  check("page 1 row indexes are 0,1", p1.body?.features?.[0]?.index === 0 && p1.body?.features?.[1]?.index === 1, JSON.stringify(p1.body?.features?.map((f) => f.index)));
  const p2 = await api(`/api/geoos/datasets/${dsId}/features?page=2&pageSize=2`);
  check("page 2 row indexes are 2,3", p2.body?.features?.[0]?.index === 2 && p2.body?.features?.[1]?.index === 3, JSON.stringify(p2.body?.features?.map((f) => f.index)));
  const p3 = await api(`/api/geoos/datasets/${dsId}/features?page=3&pageSize=2`);
  check("page 3 is empty with total 4", p3.status === 200 && p3.body?.features?.length === 0 && p3.body?.total === 4, `status ${p3.status} rows ${p3.body?.features?.length} total ${p3.body?.total}`);
  check("page 1 meta geometryType chips", p1.body?.features?.[0]?.geometryType === "Point" && p1.body?.features?.[1]?.geometryType === "LineString", JSON.stringify(p1.body?.features?.map((f) => f.geometryType)));

  // 3. server-side filter matches only expected rows (case-insensitive)
  const f1 = await api(`/api/geoos/datasets/${dsId}/features?q=quarry`);
  check("filter q=quarry returns exactly row 2", f1.status === 200 && f1.body?.total === 1 && f1.body?.features?.[0]?.index === 2, `status ${f1.status} total ${f1.body?.total} rows ${JSON.stringify(f1.body?.features?.map((f) => f.index))}`);
  const f2 = await api(`/api/geoos/datasets/${dsId}/features?q=QUARRY`);
  check("filter q=QUARRY is case-insensitive", f2.body?.total === 1 && f2.body?.features?.[0]?.index === 2, `total ${f2.body?.total}`);
  const f3 = await api(`/api/geoos/datasets/${dsId}/features?q=41`);
  check("filter q=41 matches only borehole row 3", f3.body?.total === 1 && f3.body?.features?.[0]?.index === 3, `total ${f3.body?.total} rows ${JSON.stringify(f3.body?.features?.map((f) => f.index))}`);
  const f4 = await api(`/api/geoos/datasets/${dsId}/features?q=zz-no-match-zz`);
  check("filter with no hit returns total 0", f4.body?.total === 0 && f4.body?.features?.length === 0, `total ${f4.body?.total}`);

  // 4. PATCH a property value, counters recomputed, sizeBytes changes
  const before = await api(`/api/geoos/datasets/${dsId}/features?page=1&pageSize=1`);
  const sizeBefore = before.body?.dataset?.sizeBytes;
  const recBefore = before.body?.recomputed;
  const patched = await api(`/api/geoos/datasets/${dsId}/features`, jsonInit("PATCH", {
    index: 0,
    properties: { name: 'survey marker, "north" EDITED', code: "SM-01", height_m: 13.75, active: true, note: null },
    ifMatchSizeBytes: sizeBefore,
  }));
  check("PATCH with correct ifMatchSizeBytes returns 200", patched.status === 200, `status ${patched.status} body ${JSON.stringify(patched.body).slice(0, 200)}`);
  check("PATCH recomputed featureCount stays 4", patched.body?.recomputed?.featureCount === 4, `featureCount ${patched.body?.recomputed?.featureCount}`);
  check("PATCH recomputed sizeBytes changed", patched.body?.recomputed?.sizeBytes !== sizeBefore && typeof patched.body?.recomputed?.sizeBytes === "number", `before ${sizeBefore} after ${patched.body?.recomputed?.sizeBytes}`);
  const after = await api(`/api/geoos/datasets/${dsId}/features?page=1&pageSize=1`);
  check("GET reflects the edited property value", after.body?.features?.[0]?.properties?.name === 'survey marker, "north" EDITED', JSON.stringify(after.body?.features?.[0]?.properties));
  check("GET reflects null property", after.body?.features?.[0]?.properties?.note === null, `note ${JSON.stringify(after.body?.features?.[0]?.properties?.note)}`);
  const storedNow = after.body?.dataset;
  const recNow = after.body?.recomputed;
  check("stored counters equal recomputed counters after write", storedNow?.featureCount === recNow?.featureCount && storedNow?.pointCount === recNow?.pointCount && storedNow?.lineCount === recNow?.lineCount && storedNow?.polygonCount === recNow?.polygonCount && storedNow?.sizeBytes === recNow?.sizeBytes, `stored ${JSON.stringify(storedNow)} recomputed ${JSON.stringify(recNow)}`);
  check("stored sizeBytes moved to the new value", storedNow?.sizeBytes === patched.body?.recomputed?.sizeBytes, `stored ${storedNow?.sizeBytes}`);
  check("geometry kind counts still 2 point 1 line 1 polygon", recNow?.pointCount === 2 && recNow?.lineCount === 1 && recNow?.polygonCount === 1, JSON.stringify(recNow));
  check("recompute before write matched stored (import consistency)", recBefore?.sizeBytes === sizeBefore, `recBefore ${JSON.stringify(recBefore)} sizeBefore ${sizeBefore}`);

  // 5. PATCH with a wrong ifMatchSizeBytes must 409 verbatim
  const wrong = await api(`/api/geoos/datasets/${dsId}/features`, jsonInit("PATCH", {
    index: 0,
    properties: { name: "x" },
    ifMatchSizeBytes: sizeBefore + 999,
  }));
  check("PATCH with wrong ifMatchSizeBytes returns 409", wrong.status === 409, `status ${wrong.status}`);
  check("409 message is verbatim size mismatch", typeof wrong.body?.error === "string" && wrong.body.error.includes("size mismatch") && wrong.body.error.includes(String(sizeBefore + 999)), wrong.body?.error);

  // 6. PATCH a nested object must 400 verbatim offering JSON.stringify
  const nested = await api(`/api/geoos/datasets/${dsId}/features`, jsonInit("PATCH", {
    index: 0,
    properties: { name: "x", nested: { a: 1 } },
  }));
  check("PATCH nested object returns 400", nested.status === 400, `status ${nested.status}`);
  check("400 message names nested and offers JSON.stringify", typeof nested.body?.error === "string" && nested.body.error.includes("nested object") && nested.body.error.includes("JSON.stringify"), nested.body?.error);

  // 7. DELETE index 2 (the polygon): featureCount 3, polygonCount 0
  const current = await api(`/api/geoos/datasets/${dsId}/features?page=1&pageSize=1`);
  const del = await api(`/api/geoos/datasets/${dsId}/features`, jsonInit("DELETE", { index: 2, ifMatchSizeBytes: current.body?.dataset?.sizeBytes }));
  check("DELETE index 2 returns 200", del.status === 200, `status ${del.status} body ${JSON.stringify(del.body).slice(0, 200)}`);
  check("DELETE recomputed featureCount is 3", del.body?.recomputed?.featureCount === 3, `featureCount ${del.body?.recomputed?.featureCount}`);
  check("DELETE recomputed polygonCount drops to 0", del.body?.recomputed?.polygonCount === 0, `polygonCount ${del.body?.recomputed?.polygonCount}`);
  check("DELETE recomputed pointCount 2 and lineCount 1 kept", del.body?.recomputed?.pointCount === 2 && del.body?.recomputed?.lineCount === 1, JSON.stringify(del.body?.recomputed));
  const delGet = await api(`/api/geoos/datasets/${dsId}/features?page=1&pageSize=50`);
  check("GET after delete has total 3 and no polygon rows", delGet.body?.total === 3 && delGet.body?.features?.every((f) => f.geometryType !== "Polygon"), `total ${delGet.body?.total}`);
  check("stored and recomputed agree after delete", delGet.body?.dataset?.featureCount === 3 && delGet.body?.dataset?.polygonCount === 0 && delGet.body?.dataset?.sizeBytes === delGet.body?.recomputed?.sizeBytes, JSON.stringify(delGet.body?.dataset));

  // 8. POST a new valid feature appends it (featureCount back to 4)
  const newFeature = {
    type: "Feature",
    geometry: { type: "Polygon", coordinates: [[[67.04, 24.88], [67.05, 24.88], [67.05, 24.89], [67.04, 24.89], [67.04, 24.88]]] },
    properties: { name: "added parcel", area_ha: 1.7 },
  };
  const post = await api(`/api/geoos/datasets/${dsId}/features`, jsonInit("POST", { feature: newFeature }));
  check("POST valid feature returns 201", post.status === 201, `status ${post.status} body ${JSON.stringify(post.body).slice(0, 200)}`);
  check("POST appended at index 3", post.body?.index === 3, `index ${post.body?.index}`);
  check("POST recomputed featureCount back to 4", post.body?.recomputed?.featureCount === 4, `featureCount ${post.body?.recomputed?.featureCount}`);
  check("POST recomputed polygonCount back to 1", post.body?.recomputed?.polygonCount === 1, `polygonCount ${post.body?.recomputed?.polygonCount}`);
  const postGet = await api(`/api/geoos/datasets/${dsId}/features?page=1&pageSize=50`);
  check("GET shows the appended feature row 3 as Polygon", postGet.body?.features?.[3]?.geometryType === "Polygon" && postGet.body?.features?.[3]?.properties?.name === "added parcel", JSON.stringify(postGet.body?.features?.[3]));

  // 9. POST an invalid feature (Polygon ring not closed) must 400 verbatim
  const badFeature = {
    type: "Feature",
    geometry: { type: "Polygon", coordinates: [[[67.04, 24.88], [67.05, 24.88], [67.05, 24.89], [67.04, 24.89]]] },
    properties: { name: "bad ring" },
  };
  const bad = await api(`/api/geoos/datasets/${dsId}/features`, jsonInit("POST", { feature: badFeature }));
  check("POST unclosed Polygon ring returns 400", bad.status === 400, `status ${bad.status} body ${JSON.stringify(bad.body).slice(0, 300)}`);
  check("400 names the ring closure problem verbatim", typeof bad.body?.error === "string" && bad.body.error.includes("ring 0") && bad.body.error.includes("not closed"), bad.body?.error);
  const stillFour = await api(`/api/geoos/datasets/${dsId}/features?page=1&pageSize=1`);
  check("failed POST left featureCount at 4", stillFour.body?.recomputed?.featureCount === 4, `featureCount ${stillFour.body?.recomputed?.featureCount}`);

  // 10. unknown dataset id is a verbatim 404 on every verb
  const g404 = await api("/api/geoos/datasets/does-not-exist/features?page=1");
  check("GET unknown dataset 404", g404.status === 404 && g404.body?.error === "dataset does-not-exist not found", `status ${g404.status} error ${g404.body?.error}`);
  const p404 = await api("/api/geoos/datasets/does-not-exist/features", jsonInit("PATCH", { index: 0, properties: {} }));
  check("PATCH unknown dataset 404", p404.status === 404 && p404.body?.error === "dataset does-not-exist not found", `status ${p404.status} error ${p404.body?.error}`);
  const d404 = await api("/api/geoos/datasets/does-not-exist/features", jsonInit("DELETE", { index: 0 }));
  check("DELETE unknown dataset 404", d404.status === 404, `status ${d404.status}`);
  const o404 = await api("/api/geoos/datasets/does-not-exist/features", jsonInit("POST", { feature: newFeature }));
  check("POST unknown dataset 404", o404.status === 404, `status ${o404.status}`);

  // 11. out-of-range index guards are verbatim
  const oor = await api(`/api/geoos/datasets/${dsId}/features`, jsonInit("PATCH", { index: 99, properties: { name: "x" } }));
  check("PATCH index 99 verbatim out of range", oor.status === 400 && typeof oor.body?.error === "string" && oor.body.error.includes("out of range") && oor.body.error.includes("99"), `status ${oor.status} error ${oor.body?.error}`);

  console.log(`verify-attr-table: ${passed}/${passed + failed} checks passed`);
  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.log(`verify-attr-table aborted: ${e instanceof Error ? e.message : String(e)}`);
  console.log(`verify-attr-table: ${passed}/${passed + failed} checks passed`);
  process.exit(1);
});
