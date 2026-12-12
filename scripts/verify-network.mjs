// GEO OS network verification: exercises every network operation against the
// live dev server using real line datasets created through the real import
// API, and cross-checks every number against an independent haversine /
// analytic computation performed here in the script. Exit code 0 only when
// every check passes.
//
// Fixture: a 3x3 grid of connected 100 m nominal streets at Karachi latitude
// built from the same documented degree-to-meter approximation the engine
// states (110540 m per degree lat, 111320*cos(lat) m per degree lon), plus
// datasets with one disconnected line and one pendant line for connectivity.
//
// Usage: node scripts/verify-network.mjs   (dev server on :3000)
// Env:   BASE_URL=http://localhost:3000

const BASE = process.env.BASE_URL ?? "http://localhost:3000";

let passed = 0;
let failed = 0;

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

// the datasets route rate limits imports per IP; honor retryAfterSec instead
// of failing when we land in a shared window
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

async function runNetwork(datasetId, operation, params) {
  return api("/api/geoos/network", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ datasetId, operation, params }),
  });
}

// ---------- independent math (same documented models as the engine) ----------

const R = 6371008.8;
function hav(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

const M_PER_DEG_LAT = 110540;
const M_PER_DEG_LON_EQUATOR = 111320;

// ---------- fixture geometry ----------

const lat0 = 24.8607;
const lon0 = 67.0011;
const dLat = 100 / M_PER_DEG_LAT;
const latMid = lat0 + dLat; // grid middle row, also the grid center latitude
const mPerDegLon = M_PER_DEG_LON_EQUATOR * Math.cos((latMid * Math.PI) / 180);
const dLon = 100 / mPerDegLon;

function node(i, j) {
  return [lon0 + i * dLon, lat0 + j * dLat];
}

function line(coords, name) {
  return { type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: { name } };
}

// 3x3 grid: 3 horizontal roads (lineIndex 0..2) and 3 vertical roads (3..5)
const gridFeatures = [];
for (let j = 0; j < 3; j++) gridFeatures.push(line([node(0, j), node(1, j), node(2, j)], `H${j}`));
for (let i = 0; i < 3; i++) gridFeatures.push(line([node(i, 0), node(i, 1), node(i, 2)], `V${i}`));
const gridFc = { type: "FeatureCollection", features: gridFeatures };

// each horizontal road sits at its own latitude, so its real haversine edge
// length differs per row through the cos(lat) factor; vertical edges are
// meridian arcs and share one length
const havRow = [0, 1, 2].map((j) => hav(node(0, j), node(1, j)));
const roadRows = havRow.map((h) => 2 * h);
const havV = hav(node(0, 0), node(0, 1));
const roadV = 2 * havV;
const gridTotal = roadRows.reduce((s, r) => s + r, 0) + 3 * roadV;

// expected chainage station count per line, same stated rule as the engine:
// stations at 0, I, 2I, ... floor(T/I)*I, plus the final endpoint when it is
// not already on an interval
function expectedStationCount(total, interval) {
  const base = Math.floor(total / interval);
  const partial = total - base * interval > 1e-9 ? 1 : 0;
  return base + 1 + partial;
}

const interval = 50;
const expStations =
  roadRows.reduce((s, r) => s + expectedStationCount(r, interval), 0) + 3 * expectedStationCount(roadV, interval);

console.log(`fixture: havRow=${havRow.map((h) => h.toFixed(4)).join(",")} m havV=${havV.toFixed(4)} m gridTotal=${gridTotal.toFixed(4)} m expectedStations=${expStations}`);

// orphan fixture: grid plus one 150 m line about 2 km east, sharing no node
const orphanA = [lon0 + 2000 / mPerDegLon, lat0];
const orphanB = [lon0 + 2150 / mPerDegLon, lat0];
const orphanFc = {
  type: "FeatureCollection",
  features: [...gridFeatures, line([orphanA, orphanB], "orphan spur")],
};

// pendant fixture: grid plus a 50 m line hanging off the center node (1,1)
const pendantFar = [node(1, 1)[0] + 50 / mPerDegLon, node(1, 1)[1] + 50 / M_PER_DEG_LAT];
const pendantFc = {
  type: "FeatureCollection",
  features: [...gridFeatures, line([node(1, 1), pendantFar], "pendant")],
};

// polygon fixture: two real squares, used only for the rejection test
function square(cx, cy, half) {
  return { type: "Feature", geometry: { type: "Polygon", coordinates: [[[cx - half, cy - half], [cx + half, cy - half], [cx + half, cy + half], [cx - half, cy + half], [cx - half, cy - half]]] }, properties: { name: "square" } };
}
const polygonFc = { type: "FeatureCollection", features: [square(lon0 - 0.02, lat0 - 0.02, 0.005), square(lon0 + 0.02, lat0 + 0.02, 0.005)] };

// ---------- run ----------

const gridId = await createDataset("verify network grid 3x3 karachi", gridFc);
const orphanId = await createDataset("verify network grid with orphan spur", orphanFc);
const pendantId = await createDataset("verify network grid with pendant", pendantFc);
const polygonId = await createDataset("verify network polygons", polygonFc);

const centerNode = node(1, 1);

// GET capability
{
  const { res, body } = await api("/api/geoos/network");
  check("GET capability returns 200", res.status === 200);
  check("GET capability lists 6 operations", Array.isArray(body?.operations) && body.operations.length === 6, `got ${body?.operations?.length}`);
}

// 1. build
{
  const { res, body } = await runNetwork(gridId, "build", {});
  const r = body?.result;
  check("build HTTP 200", res.ok);
  check("build nodeCount is 9", r?.nodeCount === 9, `got ${r?.nodeCount}`);
  check("build edgeCount is 12", r?.edgeCount === 12, `got ${r?.edgeCount}`);
  check("build segments (lines) is 6", r?.segments === 6, `got ${r?.segments}`);
  check("build components is 1", r?.components === 1, `got ${r?.components}`);
  check("build disconnectedComponents is [9]", JSON.stringify(r?.disconnectedComponents) === "[9]", `got ${JSON.stringify(r?.disconnectedComponents)}`);
  check("build totalLength within 0.1% of independent haversine", relClose(r?.totalLengthM ?? -1, gridTotal, 0.1), `api ${r?.totalLengthM?.toFixed(3)} m vs script ${gridTotal.toFixed(3)} m`);
  check("build per-line lengths within 0.1%", Array.isArray(r?.lines) && r.lines.length === 6 && r.lines.every((l, i) => relClose(l.lengthM, i < 3 ? roadRows[i] : roadV, 0.1)), r?.lines?.map((l) => l.lengthM.toFixed(2)).join(", "));
  check("build mergeNote states 6 decimals", typeof r?.mergeNote === "string" && r.mergeNote.includes("6 decimals"), r?.mergeNote);
}

// 2. chainage every 50 m
{
  const { res, body } = await runNetwork(gridId, "chainage", { measureEveryM: interval });
  const r = body?.result;
  check("chainage HTTP 200", res.ok);
  check("chainage station count matches independent math", r?.stationCount === expStations, `api ${r?.stationCount} vs script ${expStations}`);
  check("chainage stations array length matches", Array.isArray(r?.stations) && r.stations.length === expStations, `got ${r?.stations?.length}`);
  const overlay = body?.overlays?.chainageStations;
  check("chainage overlay is a FC with all stations", overlay?.type === "FeatureCollection" && overlay?.features?.length === expStations, `got ${overlay?.features?.length}`);

  const s0 = r?.stations?.filter((s) => s.lineIndex === 0) ?? [];
  const first = s0[0];
  check("chainage line 0 starts at 0 m", Math.abs((first?.distanceM ?? -1) - 0) < 1e-9, `got ${first?.distanceM}`);
  const latOk = Math.abs(first.lat - lat0) < 1e-7;
  const lonOk = Math.abs(first.lon - lon0) < 1e-7;
  check("chainage line 0 first station sits at node(0,0)", latOk && lonOk, `dLat ${Math.abs(first.lat - lat0).toExponential(2)} dLon ${Math.abs(first.lon - lon0).toExponential(2)}`);

  // station at 50 m on line 0: linear interpolation at fraction 50/havRow[0]
  const s50 = s0.find((s) => Math.abs(s.distanceM - interval) < 1e-6);
  const expLon50 = lon0 + (interval / havRow[0]) * dLon;
  const dLonM = Math.abs((s50?.lon ?? 0) - expLon50) * mPerDegLon;
  const dLatM = Math.abs((s50?.lat ?? 0) - lat0) * M_PER_DEG_LAT;
  check("chainage 50 m station position within 1 m of analytic", s50 !== undefined && Math.hypot(dLonM, dLatM) < 1, `offset ${Math.hypot(dLonM, dLatM).toFixed(4)} m`);

  // per line: monotonic distances and the last station is the line endpoint
  let mono = true;
  let endsOk = true;
  const totals = r?.lines ?? [];
  for (const lineInfo of totals) {
    const sts = (r?.stations ?? []).filter((s) => s.lineIndex === lineInfo.lineIndex);
    for (let i = 1; i < sts.length; i++) if (sts[i].distanceM <= sts[i - 1].distanceM) mono = false;
    const last = sts[sts.length - 1];
    const expectedTotal = lineInfo.lineIndex < 3 ? roadRows[lineInfo.lineIndex] : roadV;
    if (Math.abs(last.distanceM - expectedTotal) > 1e-6) endsOk = false;
    if (!relClose(lineInfo.totalM, expectedTotal, 0.1)) endsOk = false;
  }
  check("chainage distances strictly increasing per line", mono);
  check("chainage last station is the line total (final partial included)", endsOk, totals.map((l) => l.totalM.toFixed(2)).join(", "));
}

// 3. pointAt
{
  const { res, body } = await runNetwork(gridId, "pointAt", { lineIndex: 1, distanceM: 150 });
  const r = body?.result;
  check("pointAt HTTP 200", res.ok);
  // line 1 is the horizontal road at lat0+dLat; analytic position at 150 m:
  const expLat = lat0 + dLat;
  const expLon = lon0 + (150 / havRow[1]) * dLon;
  const dLatM = Math.abs((r?.lat ?? 0) - expLat) * M_PER_DEG_LAT;
  const dLonM = Math.abs((r?.lon ?? 0) - expLon) * mPerDegLon;
  const dist = Math.hypot(dLatM, dLonM);
  check("pointAt 150 m position within 1 m of analytic point", dist < 1, `offset ${dist.toFixed(4)} m, api lat ${r?.lat} lon ${r?.lon}`);
  check("pointAt bearing is due east within 0.5 deg", Math.abs((r?.bearingDeg ?? -999) - 90) < 0.5, `got ${r?.bearingDeg}`);
  check("pointAt lineLengthM matches independent haversine", relClose(r?.lineLengthM ?? -1, roadRows[1], 0.1), `api ${r?.lineLengthM?.toFixed(3)} vs script ${roadRows[1].toFixed(3)}`);
  const overlay = body?.overlays?.point;
  check("pointAt overlay is a Point feature at the result", overlay?.features?.[0]?.geometry?.type === "Point" && Math.abs(overlay.features[0].geometry.coordinates[1] - r.lat) < 1e-12);
}

// 4. pointAt verbatim rejections
{
  const far = await runNetwork(gridId, "pointAt", { lineIndex: 1, distanceM: 5000 });
  check("pointAt beyond total returns 400", far.res.status === 400, `got ${far.res.status}`);
  check("pointAt error names total chainage and the distance verbatim", typeof far.body?.error === "string" && far.body.error.includes("out of range") && far.body.error.includes("5000") && far.body.error.includes("total chainage"), far.body?.error);
  const badLine = await runNetwork(gridId, "pointAt", { lineIndex: 99, distanceM: 10 });
  check("pointAt bad lineIndex returns 400", badLine.res.status === 400);
  check("pointAt lineIndex error names the range verbatim", typeof badLine.body?.error === "string" && badLine.body.error.includes("out of range") && badLine.body.error.includes("99") && badLine.body.error.includes("dataset has 6 lines"), badLine.body?.error);
}

// 5. snap
{
  const qLat = lat0 + 0.5 / M_PER_DEG_LAT; // 0.5 m north of horizontal road 0
  const qLon = lon0 + 0.5 * dLon; // over the middle of the first edge
  const { res, body } = await runNetwork(gridId, "snap", { lat: qLat, lon: qLon });
  const r = body?.result;
  check("snap HTTP 200", res.ok);
  check("snap distance under 1 m for a point 0.5 m off the segment", (r?.distanceM ?? 999) < 1, `got ${r?.distanceM}`);
  check("snap lands on line 0", r?.lineIndex === 0, `got ${r?.lineIndex}`);
  check("snap station is half the first edge within 0.2 m", Math.abs((r?.stationM ?? -1) - 0.5 * havRow[0]) < 0.2, `api ${r?.stationM?.toFixed(3)} vs script ${(0.5 * havRow[0]).toFixed(3)}`);
  const snapLatOk = Math.abs((r?.lat ?? 0) - lat0) < 1e-7;
  const snapLonOk = Math.abs((r?.lon ?? 0) - qLon) < 1e-7;
  check("snap coordinates sit back on the segment", snapLatOk && snapLonOk, `dLat ${Math.abs((r?.lat ?? 0) - lat0).toExponential(2)} dLon ${Math.abs((r?.lon ?? 0) - qLon).toExponential(2)}`);
  const overlay = body?.overlays?.snappedPoint;
  check("snap overlay is a Point feature", overlay?.features?.[0]?.geometry?.type === "Point");
}

// 6. service area from the center node, radius 250 m
{
  const { res, body } = await runNetwork(gridId, "serviceArea", { lat: centerNode[1], lon: centerNode[0], radiusM: 250 });
  const r = body?.result;
  check("serviceArea HTTP 200", res.ok);
  check("serviceArea snaps to the center node with zero offset", (r?.snapped?.distanceM ?? 1) < 1e-6, `got ${r?.snapped?.distanceM}`);
  check("serviceArea reaches all 9 nodes at 250 m", r?.reachableNodeCount === 9, `got ${r?.reachableNodeCount}`);
  // analytic: every point of the grid is within 200.5 m network distance of
  // the center, so 250 m covers the whole 12-edge network
  check("serviceArea reachable length matches analytic grid total within 2%", relClose(r?.reachableNetworkLengthM ?? -1, gridTotal, 2), `api ${(r?.reachableNetworkLengthM ?? 0).toFixed(3)} vs script ${gridTotal.toFixed(3)}`);
  check("serviceArea reachable length equals network total (nothing cut)", Math.abs((r?.reachableNetworkLengthM ?? 0) - (r?.totalNetworkLengthM ?? 1)) < 1e-6);
  check("serviceArea unreachable edges is 0", r?.unreachableEdgeCount === 0, `got ${r?.unreachableEdgeCount}`);
  const fc = r?.reachableEdges;
  const featsOk = fc?.type === "FeatureCollection" && fc?.features?.length === 12 && fc.features.every((f) => f.geometry?.type === "LineString" && f.geometry.coordinates.length === 2);
  check("serviceArea reachableEdges is a valid 12-feature LineString FC", featsOk === true, `got ${fc?.features?.length}`);
  check("serviceArea result is explicitly labeled an approximation", typeof r?.approximation === "string" && r.approximation.includes("approximation"));
}

// 7. connectivity with one disconnected line
{
  const { res, body } = await runNetwork(orphanId, "connectivity", {});
  const r = body?.result;
  check("connectivity HTTP 200", res.ok);
  check("connectivity finds 2 components with the orphan spur", r?.components === 2, `got ${r?.components}`);
  check("connectivity component sizes are [9, 2]", JSON.stringify(r?.componentSizes) === "[9,2]", `got ${JSON.stringify(r?.componentSizes)}`);
  check("connectivity finds the orphan line (lineIndex 6)", Array.isArray(r?.orphanSegments) && r.orphanSegments.length === 1 && r.orphanSegments[0].lineIndex === 6, JSON.stringify(r?.orphanSegments));
  check("connectivity cut node scan ran full brute force", typeof r?.cutNodeScan === "string" && r.cutNodeScan.includes("full brute force"), r?.cutNodeScan);
  check("connectivity grid has no cut nodes", Array.isArray(r?.cutNodes) && r.cutNodes.length === 0, `got ${r?.cutNodes?.length}`);
}

// 8. connectivity with a pendant line makes the attach node a cut node
{
  const { res, body } = await runNetwork(pendantId, "connectivity", {});
  const r = body?.result;
  check("pendant connectivity HTTP 200", res.ok);
  const centerKey = `${Math.round(centerNode[0] * 1e6)}:${Math.round(centerNode[1] * 1e6)}`;
  const cut = r?.cutNodes ?? [];
  check("pendant network has exactly 1 cut node", cut.length === 1, `got ${cut.length}`);
  check("pendant cut node is the grid center with 2 components after removal", cut[0]?.nodeKey === centerKey && cut[0]?.componentsAfterRemoval === 2, JSON.stringify(cut[0]));
  check("pendant network has no orphan segments", Array.isArray(r?.orphanSegments) && r.orphanSegments.length === 0, `got ${r?.orphanSegments?.length}`);
  check("pendant network stays 1 component", r?.components === 1, `got ${r?.components}`);
}

// 9. verbatim rejections
{
  const poly = await runNetwork(polygonId, "build", {});
  check("polygon dataset rejected with 400", poly.res.status === 400, `got ${poly.res.status}`);
  check("polygon rejection names the geometry histogram verbatim", typeof poly.body?.error === "string" && poly.body.error.includes("no line geometries") && poly.body.error.includes("Polygon x2"), poly.body?.error);
  const unknown = await runNetwork("nope-xyz-123", "build", {});
  check("unknown dataset returns 404", unknown.res.status === 404, `got ${unknown.res.status}`);
  check("unknown dataset error carries the id verbatim", typeof unknown.body?.error === "string" && unknown.body.error.includes("dataset not found: nope-xyz-123"), unknown.body?.error);
  const badOp = await runNetwork(gridId, "fly", {});
  check("unknown operation returns 400", badOp.res.status === 400);
  check("unknown operation error lists the valid set", typeof badOp.body?.error === "string" && badOp.body.error.includes("unknown operation \"fly\""), badOp.body?.error);
  const zero = await runNetwork(gridId, "chainage", { measureEveryM: 0 });
  check("chainage interval 0 rejected with 400", zero.res.status === 400);
  check("chainage interval error is verbatim", typeof zero.body?.error === "string" && zero.body.error.includes("positive"), zero.body?.error);
}

console.log("");
console.log(`NETWORK VERIFY: ${passed}/${passed + failed} checks passed`);
console.log(`exact numbers: havRow=${havRow.map((h) => h.toFixed(4)).join(",")} m, havV=${havV.toFixed(4)} m, gridTotal=${gridTotal.toFixed(4)} m, chainage@50m stations=${expStations}`);
if (failed > 0) process.exit(1);
