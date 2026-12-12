// GEO OS workflows verification: exercises all five department playbooks
// against the live dev server with real datasets created through the real
// import API, and cross-checks every number against an independent turf
// computation performed here in the script. Exit code 0 only when every
// check passes.
//
// Usage: node scripts/verify-workflows.mjs   (dev server on :3000)
// Env:   BASE_URL=http://localhost:3000
import area from "@turf/area";
import buffer from "@turf/buffer";
import centroid from "@turf/centroid";
import convex from "@turf/convex";
import length from "@turf/length";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import { point, lineString } from "@turf/helpers";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";

let passed = 0;
let failed = 0;
const numbers = {}; // exact values for the final report

function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`PASS ${name}${detail ? ` | ${detail}` : ""}`);
  } else {
    failed++;
    console.error(`FAIL ${name}${detail ? ` | ${detail}` : ""}`);
  }
}

function relClose(a, b, tolPct) {
  if (b === 0) return Math.abs(a) <= 1e-9;
  return Math.abs(a - b) <= (tolPct / 100) * Math.abs(b);
}

async function api(path, init) {
  const res = await fetch(BASE + path, init);
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { res, body };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// the datasets route rate limits imports per IP; when we hit the shared
// window we honor retryAfterSec and retry instead of failing the run
async function apiWithRetry(path, init, label) {
  for (let attempt = 1; attempt <= 10; attempt++) {
    const { res, body } = await api(path, init);
    if (res.status === 429 && body?.error?.includes("retry after")) {
      const sec = parseInt(body.error.match(/retry after (\d+)s/)?.[1] ?? "5", 10);
      console.log(`${label}: rate limited, waiting ${sec}s (attempt ${attempt})`);
      await sleep((sec + 1) * 1000);
      continue;
    }
    return { res, body };
  }
  return { res: { status: 429, ok: false }, body: { error: "rate limited beyond retry budget" } };
}

async function createDataset(name, fc) {
  const { res, body } = await apiWithRetry("/api/geoos/datasets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, format: "geojson", content: JSON.stringify(fc) }),
  }, `dataset "${name}"`);
  if (!res.ok || !body?.dataset?.id) {
    throw new Error(`dataset creation failed for "${name}": HTTP ${res.status} ${JSON.stringify(body)}`);
  }
  console.log(`created dataset ${body.dataset.id} "${name}" (${body.dataset.featureCount} features)`);
  return body.dataset.id;
}

async function runWorkflow(workflowId, params) {
  const { res, body } = await apiWithRetry("/api/geoos/workflows/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ workflowId, params }),
  }, `run ${workflowId}`);
  return { res, run: body?.run ?? null, body };
}

// independent haversine (same documented mean earth radius as the engine)
const R = 6371008.8;
function hav(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

function square(centerLon, centerLat, half) {
  return [
    [
      [centerLon - half, centerLat - half],
      [centerLon + half, centerLat - half],
      [centerLon + half, centerLat + half],
      [centerLon - half, centerLat + half],
      [centerLon - half, centerLat - half],
    ],
  ];
}

function feat(geom, props) {
  return { type: "Feature", geometry: geom, properties: props };
}

// ---------- fixture geometry ----------

// 6 square parcels in Karachi, nominal side 0.002 deg (~202 m x ~221 m,
// nominal area ~44,600 m2). P1/P2/P4/P5 sit within 500 m of test road A,
// P3/P6 sit outside both road buffers.
const parcelCenters = [
  [67.02, 24.865, "Parcel A"],
  [67.024, 24.865, "Parcel B"],
  [67.028, 24.868, "Parcel C"],
  [67.02, 24.875, "Parcel D"],
  [67.016, 24.87, "Parcel E"],
  [67.035, 24.885, "Parcel F"],
];
const parcelsFc = {
  type: "FeatureCollection",
  features: parcelCenters.map(([lon, lat, name]) => feat({ type: "Polygon", coordinates: square(lon, lat, 0.001) }, { name })),
};
const roadsFc = {
  type: "FeatureCollection",
  features: [
    feat({ type: "LineString", coordinates: [[67.02, 24.86], [67.02, 24.88]] }, { name: "Test Road A" }),
    feat({ type: "LineString", coordinates: [[67.0, 24.86], [67.03, 24.86]] }, { name: "Test Road B" }),
  ],
};

// M: 20 points inside two audit squares, 10 outside
const auditAreasFc = {
  type: "FeatureCollection",
  features: [
    feat({ type: "Polygon", coordinates: square(67.05, 24.9, 0.005) }, { name: "Ward 1" }),
    feat({ type: "Polygon", coordinates: square(67.07, 24.92, 0.005) }, { name: "Ward 2" }),
  ],
};
const censusCoords = [];
for (const dx of [-0.003, -0.001, 0.001, 0.003]) {
  for (const dy of [-0.003, -0.001, 0.001]) censusCoords.push([67.05 + dx, 24.9 + dy]);
}
for (const dx of [-0.003, -0.001, 0.001, 0.003]) {
  for (const dy of [-0.003, -0.001]) censusCoords.push([67.07 + dx, 24.92 + dy]);
}
const outsideCensus = [
  [67.1, 24.96], [67.105, 24.955], [67.11, 24.95], [67.115, 24.945], [67.12, 24.94],
  [67.09, 24.965], [67.095, 24.97], [67.125, 24.95], [67.13, 24.945], [67.135, 24.96],
];
const censusFc = {
  type: "FeatureCollection",
  features: [...censusCoords, ...outsideCensus].map((c, i) => feat({ type: "Point", coordinates: c }, { name: `census point ${i + 1}` })),
};

// V: hazard = 1 polygon + 1 point (buffered by radiusKm); 8 assets
const hazardFc = {
  type: "FeatureCollection",
  features: [
    feat({ type: "Polygon", coordinates: square(67.1, 24.95, 0.004) }, { name: "Flood zone 7", hazard: "flood" }),
    feat({ type: "Point", coordinates: [67.12, 24.93] }, { name: "Chemical spill", hazard: "hazmat" }),
  ],
};
const assetCoords = [
  [67.098, 24.949, true],
  [67.102, 24.952, true],
  [67.1, 24.95, true],
  [67.123, 24.93, true],
  [67.085, 24.94, false],
  [67.115, 24.965, false],
  [67.13, 24.92, false],
  [67.09, 24.97, false],
];
const assetsFc = {
  type: "FeatureCollection",
  features: assetCoords.map(([lon, lat], i) => feat({ type: "Point", coordinates: [lon, lat] }, { name: `asset ${i + 1}` })),
};

// O: 6 named visit points, start (67.00, 24.86)
const visitCoords = [
  [67.005, 24.862, "Culvert A"],
  [67.012, 24.866, "Culvert B"],
  [67.008, 24.871, "Pump site"],
  [67.02, 24.87, "Depot"],
  [67.026, 24.864, "Gate 3"],
  [67.032, 24.876, "Tower"],
];
const visitsFc = {
  type: "FeatureCollection",
  features: visitCoords.map(([lon, lat, name]) => feat({ type: "Point", coordinates: [lon, lat] }, { name })),
};

// ---------- independent expected computations ----------

const bufferedRoads = roadsFc.features.map((f) => buffer(f, 500, { units: "meters" })).filter(Boolean);
const parcelAreas = parcelsFc.features.map((f) => area(f));
const parcelCentroids = parcelsFc.features.map((f) => centroid(f));
const parcelAffected = parcelCentroids.map((c) => bufferedRoads.some((b) => booleanPointInPolygon(c, b)));
const totalAreaExpected = parcelAreas.reduce((s, a) => s + a, 0);
const affectedAreaExpected = parcelAreas.reduce((s, a, i) => s + (parcelAffected[i] ? a : 0), 0);

const censusPoints = censusFc.features.map((f) => f);
const auditPolys = auditAreasFc.features;
const insideCensus = censusPoints.filter((p) => auditPolys.some((poly) => booleanPointInPolygon(p, poly))).length;
const auditAreaExpected = auditPolys.reduce((s, f) => s + area(f), 0);
const densityPerKm2Expected = (insideCensus / auditAreaExpected) * 1e6;
const hullExpected = convex({ type: "FeatureCollection", features: censusPoints });
const hullAreaExpected = hullExpected ? area(hullExpected) : null;

const hazardZones = hazardFc.features.map((f) => (f.geometry.type === "Point" ? buffer(f, 1000, { units: "meters" }) : f)).filter(Boolean);
const insideAssets = assetCoords.filter(([, , ins]) => ins).length;
const outsideIdx = assetCoords.map(([, , ins], i) => (ins ? -1 : i)).filter((i) => i >= 0);
const hazardVertices = [];
for (const z of hazardZones) {
  const walk = (c) => {
    if (Array.isArray(c) && typeof c[0] === "number") hazardVertices.push(c);
    else if (Array.isArray(c)) c.forEach(walk);
  };
  walk(z.geometry.coordinates);
}
const outsideDistances = outsideIdx.map((i) => {
  const pt = assetsFc.features[i].geometry.coordinates;
  return Math.min(...hazardVertices.map((v) => hav(pt, v)));
});
const minDistExpected = Math.min(...outsideDistances);
const maxDistExpected = Math.max(...outsideDistances);
const meanDistExpected = outsideDistances.reduce((s, d) => s + d, 0) / outsideDistances.length;

const start = [67.0, 24.86];
const visitPts = visitCoords.map(([lon, lat]) => [lon, lat]);
const unvisited = visitPts.map((_, i) => i);
const orderExpected = [];
let cur = start;
while (unvisited.length) {
  let best = 0;
  let bestD = Infinity;
  for (let k = 0; k < unvisited.length; k++) {
    const d = hav(cur, visitPts[unvisited[k]]);
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  const idx = unvisited.splice(best, 1)[0];
  orderExpected.push(idx);
  cur = visitPts[idx];
}
const legsExpected = [];
for (let i = 0; i < orderExpected.length; i++) {
  const from = i === 0 ? start : visitPts[orderExpected[i - 1]];
  const to = visitPts[orderExpected[i]];
  legsExpected.push(length(lineString([from, to]), { units: "meters" }));
}
const totalRouteExpected = legsExpected.reduce((s, l) => s + l, 0);

// ---------- run the verification ----------

async function main() {
  console.log(`verifying workflows against ${BASE}`);

  // 1. template catalogue
  const { res: tRes, body: tBody } = await api("/api/geoos/workflows");
  check("templates: GET 200", tRes.status === 200);
  const ids = (tBody?.workflows ?? []).map((w) => w.id);
  check("templates: 5 templates listed", tBody?.count === 5 && ids.length === 5, ids.join(", "));
  for (const expected of ["L-road-buffer-impact", "M-density-proxy-audit", "V-hazard-proximity-census", "O-field-visit-route", "K-parcel-area-ledger"]) {
    check(`templates: ${expected} present with inputs and steps`, ids.includes(expected) && tBody.workflows.find((w) => w.id === expected)?.inputs?.length > 0 && tBody.workflows.find((w) => w.id === expected)?.steps?.length > 0);
  }

  // 2. real datasets via the import API
  const parcelsId = await createDataset("wf-verify parcels (6 squares Karachi)", parcelsFc);
  const roadsId = await createDataset("wf-verify roads (2 lines Karachi)", roadsFc);
  const censusId = await createDataset("wf-verify census points (30)", censusFc);
  const areasId = await createDataset("wf-verify audit wards (2 squares)", auditAreasFc);
  const hazardId = await createDataset("wf-verify hazards (polygon + point)", hazardFc);
  const assetsId = await createDataset("wf-verify assets (8 points)", assetsFc);
  const visitsId = await createDataset("wf-verify visit points (6)", visitsFc);
  check("datasets: 7 test datasets created", Boolean(parcelsId && roadsId && censusId && areasId && hazardId && assetsId && visitsId));

  // parcel sanity: nominal 0.002 deg square is about 44,600 m2 geodesic
  const nominal = 44600;
  parcelAreas.forEach((a, i) => {
    check(`parcels: ${parcelCenters[i][2]} area within 10% of ${nominal} m2 nominal`, Math.abs(a - nominal) <= 0.1 * nominal, `${a.toFixed(1)} m2`);
  });

  // 3. L-civil road buffer impact
  const w1 = await runWorkflow("L-road-buffer-impact", { datasetId: parcelsId, bufferMeters: 500, linearDatasetId: roadsId });
  check("W1: HTTP 201 with run record", w1.res.status === 201 && Boolean(w1.run?.id), `status ${w1.res.status}`);
  check("W1: overall status ok", w1.run?.status === "ok");
  check("W1: all 4 steps ok", w1.run?.steps?.length === 4 && w1.run.steps.every((s) => s.status === "ok"), w1.run?.steps?.map((s) => s.status).join(","));
  const affectedCountApi = w1.run?.summary?.affectedCount;
  check("W1: affectedCount matches independent classification", affectedCountApi === parcelAffected.filter(Boolean).length, `api ${affectedCountApi}, expected ${parcelAffected.filter(Boolean).length}`);
  numbers.W1_affectedCount = affectedCountApi;
  const affectedApi = w1.run?.summary?.affectedAreaM2;
  check("W1: affectedAreaM2 within 0.01% of independent turf computation", relClose(affectedApi, affectedAreaExpected, 0.01), `api ${affectedApi} m2, expected ${affectedAreaExpected.toFixed(2)} m2`);
  numbers.W1_affectedAreaM2 = affectedApi;
  check("W1: totalAreaM2 within 0.01% of independent turf computation", relClose(w1.run?.summary?.totalAreaM2, totalAreaExpected, 0.01), `api ${w1.run?.summary?.totalAreaM2}, expected ${totalAreaExpected.toFixed(2)}`);
  check("W1: pctAffected consistent", relClose(w1.run?.summary?.pctAffected, (100 * affectedAreaExpected) / totalAreaExpected, 0.1), `${w1.run?.summary?.pctAffected}%`);
  check("W1: buffered 2 road lines", w1.run?.summary?.roadFeatureCount === 2 && w1.run?.summary?.bufferedPolygonCount === 2);
  const classifyStep = w1.run?.steps?.find((s) => s.name === "Classify parcels in buffer");
  check("W1: classify note states centroid approximation honestly", typeof classifyStep?.note === "string" && classifyStep.note.includes("not polygon clipping"));

  // 4. M-urban density proxy audit
  const w2 = await runWorkflow("M-density-proxy-audit", { datasetId: censusId, areaDatasetId: areasId });
  check("W2: overall status ok", w2.res.status === 201 && w2.run?.status === "ok");
  check("W2: all 5 steps ok", w2.run?.steps?.length === 5 && w2.run.steps.every((s) => s.status === "ok"), w2.run?.steps?.map((s) => s.status).join(","));
  check("W2: inside count matches independent census", w2.run?.summary?.insideCount === insideCensus, `api ${w2.run?.summary?.insideCount}, expected ${insideCensus}`);
  numbers.W2_inside = w2.run?.summary?.insideCount;
  check("W2: audit area within 0.01% of independent turf area", relClose(w2.run?.summary?.auditAreaM2, auditAreaExpected, 0.01), `api ${w2.run?.summary?.auditAreaM2}, expected ${auditAreaExpected.toFixed(2)}`);
  check("W2: density per km2 within 0.01%", relClose(w2.run?.summary?.densityPerKm2, densityPerKm2Expected, 0.01), `api ${w2.run?.summary?.densityPerKm2}, expected ${densityPerKm2Expected.toFixed(4)}`);
  numbers.W2_densityPerKm2 = w2.run?.summary?.densityPerKm2;
  const hullStep = w2.run?.steps?.find((s) => s.name === "Convex hull extent");
  check("W2: hull area within 0.01% of independent convex hull", hullExpected && relClose(hullStep?.data?.hullAreaM2, hullAreaExpected, 0.01), `api ${hullStep?.data?.hullAreaM2}, expected ${hullAreaExpected?.toFixed(2)}`);
  numbers.W2_hullAreaM2 = hullStep?.data?.hullAreaM2;
  check("W2: hull covers more than audit area is possible but pct reported", typeof hullStep?.data?.hullToAuditAreaPct === "number");

  // 5. V-disaster hazard proximity census
  const w3 = await runWorkflow("V-hazard-proximity-census", { datasetId: assetsId, hazardDatasetId: hazardId, radiusKm: 1 });
  check("W3: overall status ok", w3.res.status === 201 && w3.run?.status === "ok");
  check("W3: all 4 steps ok", w3.run?.steps?.length === 4 && w3.run.steps.every((s) => s.status === "ok"), w3.run?.steps?.map((s) => s.status).join(","));
  check("W3: inside count matches independent classification", w3.run?.summary?.inside === insideAssets, `api ${w3.run?.summary?.inside}, expected ${insideAssets}`);
  numbers.W3_inside = w3.run?.summary?.inside;
  check("W3: outside count matches", w3.run?.summary?.outside === outsideIdx.length);
  const distStep = w3.run?.steps?.find((s) => s.name === "Nearest distances for outside assets");
  check("W3: distances computed for every outside asset, no nulls", distStep?.data?.computed === outsideIdx.length && distStep?.data?.nulls === 0, JSON.stringify(distStep?.data ?? {}));
  check("W3: comparisons within the 2000 cap", distStep?.data?.comparisons <= 2000 && distStep?.data?.comparisons > 0, `${distStep?.data?.comparisons} comparisons`);
  check("W3: min distance within 0.5% of independent haversine", relClose(distStep?.data?.minM, minDistExpected, 0.5), `api ${distStep?.data?.minM}, expected ${minDistExpected.toFixed(2)}`);
  check("W3: max distance within 0.5%", relClose(distStep?.data?.maxM, maxDistExpected, 0.5), `api ${distStep?.data?.maxM}, expected ${maxDistExpected.toFixed(2)}`);
  check("W3: mean distance within 0.5%", relClose(distStep?.data?.meanM, meanDistExpected, 0.5), `api ${distStep?.data?.meanM}, expected ${meanDistExpected.toFixed(2)}`);
  numbers.W3_nearestM = { min: distStep?.data?.minM, mean: distStep?.data?.meanM, max: distStep?.data?.maxM, comparisons: distStep?.data?.comparisons };

  // 6. O-field visit route plan
  const w4 = await runWorkflow("O-field-visit-route", { datasetId: visitsId, startLat: 24.86, startLon: 67.0 });
  check("W4: overall status ok", w4.res.status === 201 && w4.run?.status === "ok");
  check("W4: all 4 steps ok", w4.run?.steps?.length === 4 && w4.run.steps.every((s) => s.status === "ok"), w4.run?.steps?.map((s) => s.status).join(","));
  const orderApi = w4.run?.summary?.orderFeatureIndexes;
  check("W4: greedy order matches independent nearest-neighbor", JSON.stringify(orderApi) === JSON.stringify(orderExpected), `api [${(orderApi ?? []).join(",")}], expected [${orderExpected.join(",")}]`);
  numbers.W4_order = (w4.run?.summary?.order ?? []).join(" > ");
  check("W4: 6 legs measured", w4.run?.summary?.segmentsM?.length === 6);
  const legOk = legsExpected.every((exp, i) => relClose(w4.run.summary.segmentsM[i], exp, 0.05));
  check("W4: every leg within 0.05% of independent turf length", legOk, w4.run?.summary?.segmentsM?.map((m) => m.toFixed(1)).join(", "));
  check("W4: total route within 0.05% of independent sum", relClose(w4.run?.summary?.totalM, totalRouteExpected, 0.05), `api ${w4.run?.summary?.totalM}, expected ${totalRouteExpected.toFixed(2)}`);
  numbers.W4_totalM = w4.run?.summary?.totalM;

  // 7. K-agri parcel ledger
  const w5 = await runWorkflow("K-parcel-area-ledger", { datasetId: parcelsId });
  check("W5: overall status ok", w5.res.status === 201 && w5.run?.status === "ok");
  check("W5: all 4 steps ok", w5.run?.steps?.length === 4 && w5.run.steps.every((s) => s.status === "ok"), w5.run?.steps?.map((s) => s.status).join(","));
  const ledgerStep = w5.run?.steps?.find((s) => s.name === "Sort ledger");
  check("W5: ledger has 6 rows", ledgerStep?.data?.rowCount === 6);
  const rowsOk = ledgerStep?.data?.rows?.length === 6 && ledgerStep.data.rows.every((row, i) => relClose(row.areaM2, [...parcelAreas].sort((a, b) => b - a)[i], 0.01));
  check("W5: ledger sorted desc and every row within 0.01% of independent area", rowsOk, ledgerStep?.data?.rows?.map((r) => r.areaM2).join(", "));
  check("W5: total area within 0.01%", relClose(w5.run?.summary?.totalAreaM2, totalAreaExpected, 0.01), `api ${w5.run?.summary?.totalAreaM2}, expected ${totalAreaExpected.toFixed(2)}`);
  numbers.W5_totalAreaM2 = w5.run?.summary?.totalAreaM2;

  // 8. honest failure path: nonexistent datasetId
  const w6 = await runWorkflow("L-road-buffer-impact", { datasetId: "no-such-dataset-xyz", bufferMeters: 500 });
  check("failure: HTTP 201 with persisted failed record", w6.res.status === 201 && Boolean(w6.run?.id));
  check("failure: overall status failed", w6.run?.status === "failed");
  const firstStep = w6.run?.steps?.[0];
  check("failure: validate step failed with verbatim not-found message", firstStep?.status === "failed" && firstStep.note.includes("not found") && firstStep.note.includes("no-such-dataset-xyz"), firstStep?.note);
  check("failure: later steps skipped honestly", w6.run?.steps?.slice(1).every((s) => s.status === "skipped"));
  check("failure: summary is null, not fabricated", w6.run?.summary === null);
  numbers.failure_note = firstStep?.note;

  // 9. run records persisted and listable
  const { res: rRes, body: rBody } = await api("/api/geoos/workflows/run?runs=1");
  check("runs list: GET ?runs=1 returns 200", rRes.status === 200);
  const runs = rBody?.runs ?? [];
  check("runs list: at least 6 run records", runs.length >= 6, `${runs.length} runs`);
  const expectedForId = [
    [w1.run.id, "L-road-buffer-impact", "ok"],
    [w2.run.id, "M-density-proxy-audit", "ok"],
    [w3.run.id, "V-hazard-proximity-census", "ok"],
    [w4.run.id, "O-field-visit-route", "ok"],
    [w5.run.id, "K-parcel-area-ledger", "ok"],
    [w6.run.id, "L-road-buffer-impact", "failed"],
  ];
  for (const [id, wf, st] of expectedForId) {
    const meta = runs.find((r) => r.id === id);
    check(`runs list: contains ${id.slice(0, 10)}... as ${wf} / ${st}`, Boolean(meta) && meta.workflowId === wf && meta.status === st, meta ? `${meta.workflowId} ${meta.status}` : "missing");
  }
  check("runs list: newest first (failure-path run is most recent)", runs[0]?.id === w6.run.id);
  const failureMeta = runs.find((r) => r.id === w6.run.id);
  check("runs list: failed run summary null in list too", failureMeta?.summary === null);
  check("runs list: successful run summaries present", typeof runs.find((r) => r.id === w1.run.id)?.summary?.affectedCount === "number");

  // 10. single run fetch
  const { res: sRes, body: sBody } = await api(`/api/geoos/workflows/run?runId=${w1.run.id}`);
  check("single run: GET ?runId returns full record with steps", sRes.status === 200 && sBody?.run?.steps?.length === 4 && sBody.run.id === w1.run.id);
  const { res: s404 } = await api("/api/geoos/workflows/run?runId=missing-run-id");
  check("single run: unknown runId is an honest 404", s404.status === 404);
  const { res: s400 } = await api("/api/geoos/workflows/run");
  check("runs endpoint: bare GET is an honest 400 with usage", s400.status === 400);
  const { res: badWf } = await api("/api/geoos/workflows/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ workflowId: "not-a-workflow", params: {} }),
  });
  check("runs endpoint: unknown workflowId is an honest 400", badWf.status === 400);

  console.log("");
  console.log("exact numbers for the report:");
  console.log(JSON.stringify(numbers, null, 2));
  console.log("");
  console.log(`${passed}/${passed + failed} checks passed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(`verify crashed: ${e instanceof Error ? e.stack : String(e)}`);
  process.exit(1);
});
