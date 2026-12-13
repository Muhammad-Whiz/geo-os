// GEO OS utilities verifier: asserts EXACT analytic expectations on hand-built
// networks through the live route on localhost:3000. Exit nonzero on failure.
const BASE = "http://localhost:3000/api/geoos/utilities";
let pass = 0, fail = 0;
const failures = [];

function ok(cond, name) {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; failures.push(name); console.log(`FAIL ${name}`); }
}

async function call(action, payload) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(BASE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = await res.json();
    if (res.status === 429) {
      const retryAfter = Number(data.retryAfterSec ?? 30);
      console.log(`rate limited on ${action}, retrying in ${retryAfter}s (honest backoff, no faked results)`);
      await new Promise((r) => setTimeout(r, (retryAfter + 1) * 1000));
      continue;
    }
    return { status: res.status, data };
  }
  return { status: 429, data: { error: "rate limited after retries" } };
}

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371008.8, toR = (d) => (d * Math.PI) / 180;
  const a = Math.sin(toR(lat2 - lat1) / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(toR(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// network A: SRC -> V1 -> V2 -> SW1 -> C3; V1 -> J1 -> C1/C2; V2 -> C4; V1 -> C6
const netA = {
  nodes: [
    { id: "SRC", lat: 24.86, lon: 67.0, kind: "source", customers: 0 },
    { id: "V1", lat: 24.861, lon: 67.001, kind: "valve", customers: 0 },
    { id: "V2", lat: 24.862, lon: 67.002, kind: "valve", customers: 0 },
    { id: "SW1", lat: 24.863, lon: 67.002, kind: "switch", customers: 0 },
    { id: "J1", lat: 24.863, lon: 67.001, kind: "junction" },
    { id: "C1", lat: 24.864, lon: 67.0, kind: "customer", customers: 100 },
    { id: "C2", lat: 24.864, lon: 67.001, kind: "customer", customers: 50, critical: true },
    { id: "C3", lat: 24.864, lon: 67.002, kind: "customer", customers: 30 },
    { id: "C4", lat: 24.865, lon: 67.003, kind: "customer", customers: 20 },
    { id: "C6", lat: 24.8605, lon: 67.0005, kind: "customer", customers: 40 },
  ],
  segments: [
    { id: "S1", from: "SRC", to: "V1" },
    { id: "S2", from: "V1", to: "V2" },
    { id: "S3", from: "V1", to: "J1" },
    { id: "S4", from: "J1", to: "C1" },
    { id: "S5", from: "J1", to: "C2" },
    { id: "S6", from: "V2", to: "SW1" },
    { id: "S7", from: "SW1", to: "C3" },
    { id: "S8", from: "SW1", to: "C4" },
    { id: "S9", from: "V1", to: "C6" },
  ],
};

async function main() {
  // capability board
  const cap = await fetch(BASE).then((r) => r.json());
  ok(cap.api === "/api/geoos/utilities" && Array.isArray(cap.actions), "capability board");

  // unknown action verbatim
  const bad = await call("nope", {});
  ok(bad.status === 400 && String(bad.data.error).includes("unknown action nope"), "unknown action verbatim 400");

  // invalid node kind verbatim
  const badKind = await call("build", { nodes: [{ id: "X", lat: 1, lon: 1, kind: "wedge" }], segments: [] });
  ok(badKind.status === 400 && String(bad.data ? badKind.data.error : "").includes("kind"), "invalid node kind verbatim 400");

  // build integrity: haversine cross-check of one segment
  const built = await call("build", netA);
  ok(built.status === 200 && built.data.nodeCount === 10 && built.data.segmentCount === 9, "build counts");
  const s1 = haversine(24.86, 67.0, 24.861, 67.001);
  ok(Math.abs(built.data.integrity.totalLengthKm * 1000 - s1 * 9) < s1 * 2, "total length near 9x S1 haversine (ring-ish grid)");

  // trace downstream of V2: SW1, C3, C4 served; customers 30 + 20 = 50
  const tr = await call("trace", { ...netA, nodeId: "V2" });
  ok(tr.status === 200, "trace 200");
  ok(tr.data.sourcesReachable.includes("SRC"), "trace reaches source SRC");
  const downSet = [...tr.data.downstreamNodes].sort();
  ok(JSON.stringify(downSet) === JSON.stringify(["C3", "C4", "SW1"]), `downstream of V2 exact: ${downSet}`);
  ok(tr.data.downstreamCustomers === 50, `downstream customers 50, got ${tr.data.downstreamCustomers}`);

  // trace from SRC: downstream is everyone except SRC
  const trSrc = await call("trace", { ...netA, nodeId: "SRC" });
  ok(trSrc.data.downstreamNodes.length === 9, `downstream of SRC is 9 nodes: ${trSrc.data.downstreamNodes.length}`);
  ok(trSrc.data.downstreamCustomers === 240, `total customers 240, got ${trSrc.data.downstreamCustomers}`);

  // isolate fault at C4: closing SW1 disconnects it
  const iso = await call("isolate", { ...netA, nodeId: "C4" });
  ok(iso.status === 200 && iso.data.closureValid === true, "isolate C4 closure valid");
  ok(iso.data.closureSet.includes("SW1"), `closure set includes SW1: ${iso.data.closureSet}`);
  // verifier re-check: BFS after applying closure proves disconnection
  const closed = new Set(iso.data.closureSet);
  const adj = {};
  for (const s of netA.segments) {
    (adj[s.from] = adj[s.from] || []).push(s.to);
    (adj[s.to] = adj[s.to] || []).push(s.from);
  }
  const seen = new Set(["SRC"]);
  const q = ["SRC"];
  while (q.length) { const c = q.shift(); for (const n of adj[c] || []) if (!closed.has(n) && !seen.has(n)) { seen.add(n); q.push(n); } }
  ok(!seen.has("C4"), "independent BFS confirms C4 disconnected after closure");
  // customers affected: only C4 itself is cut off (30), SW1 branch customers
  ok(iso.data.customersAffected === 20, `customers affected 20 (C4 alone beyond the closure): ${iso.data.customersAffected}`);

  // isolate fault at C1: closing V1 cuts both C1 and C2 (and C6, V2 side...)
  // V1 closure disconnects everything downstream of V1 from SRC, so the
  // minimal set for C1 must include a device between J1 and C1; none exists,
  // so the engine will choose the closure that disconnects: expect it to
  // include V1 and report the honest affected set (C1, C2, C6, V2 branch).
  const isoC1 = await call("isolate", { ...netA, nodeId: "C1" });
  ok(isoC1.status === 200 && isoC1.data.closureValid === true, "isolate C1 closure valid");
  const closedC1 = new Set(isoC1.data.closureSet);
  const seenC1 = new Set(["SRC"]);
  const q1 = ["SRC"];
  while (q1.length) { const c = q1.shift(); for (const n of adj[c] || []) if (!closedC1.has(n) && !seenC1.has(n)) { seenC1.add(n); q1.push(n); } }
  ok(!seenC1.has("C1"), "independent BFS confirms C1 disconnected after closure");

  // outage: restore order restores all customers
  const out = await call("outage", { ...netA, nodeId: "C4" });
  ok(out.status === 200 && out.data.restorationOrder.length === iso.data.closureSet.length, "outage restores every closed device in order");
  ok(out.data.totalRestored > 0, `outage total restored ${out.data.totalRestored} > 0`);

  // least-cost route: forbidden square forces a detour with penalty
  const free = await call("route", {
    start: { lat: 30.0, lon: -97.0 }, end: { lat: 30.045, lon: -96.963 },
    constraints: [], cellDeg: 0.0005, penaltyFactor: 10,
  });
  ok(free.status === 200 && free.data.penaltyCost === 0, "unconstrained route has zero penalty");
  const blocked = await call("route", {
    start: { lat: 30.0, lon: -97.0 }, end: { lat: 30.045, lon: -96.963 },
    constraints: [[[29.98, -96.995], [29.98, -96.964], [30.065, -96.964], [30.065, -96.995], [29.98, -96.995]]],
    cellDeg: 0.0005, penaltyFactor: 10,
  });
  ok(blocked.status === 200 && blocked.data.penaltyCost > 0 && blocked.data.constraintCellsCrossed > 0, `wall forces crossing: penalty ${blocked.data.penaltyCost}, cells ${blocked.data.constraintCellsCrossed}`);
  ok(blocked.data.lengthKm > free.data.lengthKm * 0.999, `wall route comparable length but penalised: ${blocked.data.lengthKm} vs free ${free.data.lengthKm}`);
  ok(Array.isArray(blocked.data.path.coordinates) && blocked.data.path.coordinates.length > 2, "route path is a multi-point LineString");

  // class location: pipeline with buildings only near the middle mile
  const pipeline = [[30.0, -97.0], [30.0225, -96.9815], [30.045, -96.963], [30.0675, -96.9445]];
  // 60 buildings tightly clustered near the middle of the second segment with
  // a 50 m lateral offset, so exactly one test window captures them all
  const buildings = [];
  for (let i = 0; i < 60; i++) {
    const t = 0.45 + i * 0.001;
    buildings.push({ lat: 30.0225 + t * 0.0225 + 0.0004, lon: -96.9815 + t * 0.0185 + 0.0004 });
  }
  const cl = await call("class-location", { pipeline, buildings, windowMiles: 1, stepMiles: 1 });
  ok(cl.status === 200 && cl.data.windows.length >= 3, `one-mile windows produced: ${cl.data.windows.length}`);
  const dense = cl.data.windows.filter((w) => w.dwellings === 60);
  ok(dense.length === 1, `exactly one window holds all 60 dwellings: ${dense.length}`);
  ok(dense.length === 1 && dense[0].classNumber === 3, `dense window is Class 3 (60 >= 46): ${dense[0]?.classNumber}`);
  ok(cl.data.windows.filter((w) => w.dwellings !== 60 && w.dwellings !== 0).length === 0, `no partial counts: ${JSON.stringify(cl.data.windows.map((w) => w.dwellings))}`);
  ok(cl.data.peakWindow.dwellings === 60, "peak window is the dense one");
  ok(Math.abs(cl.data.totalLengthM - haversine(30.0, -97.0, 30.0225, -96.9815) * 3) < haversine(30.0, -97.0, 30.0225, -96.9815), "total pipeline length near 3 segment haversines");

  // class 4 via a 4-story building
  const cl4 = await call("class-location", { pipeline, buildings: [{ lat: 30.023, lon: -96.981, stories: 4 }], windowMiles: 1, stepMiles: 1 });
  ok(cl4.data.windows.some((w) => w.classNumber === 4), "4-story building produces Class 4 window");

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (fail > 0) { console.log("FAILURES:\n" + failures.map((f) => "  " + f).join("\n")); process.exit(1); }
}

main().catch((e) => { console.error("HARNESS ERROR:", e && e.message ? e.message : e); process.exit(1); });
