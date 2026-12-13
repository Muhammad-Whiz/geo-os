// GEO OS field verifier: persistence round trips, exact GPX/coverage math on
// planted fixtures, cleanup at the end.
const BASE = "http://localhost:3000/api/geoos/field";
let pass = 0, fail = 0;
const failures = [];
const createdForms = [];

function ok(cond, name) {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; failures.push(name); console.log(`FAIL ${name}`); }
}

async function call(action, payload = {}) {
  const res = await fetch(BASE, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = await res.json();
  return { status: res.status, data };
}

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371008.8, toR = (d) => (d * Math.PI) / 180;
  const a = Math.sin(toR(lat2 - lat1) / 2) ** 2 + Math.cos(toR(lat1)) * Math.cos(toR(lat2)) * Math.sin(toR(lon2 - lon1) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

// 3-point track: 40 m north then 40 m north again, 10 s apart, elevations
// 100 -> 140 -> 120. Expected distance = 2 x 40 m (within tolerance), gain 40,
// loss 20, duration 20 s, moving 20 s (all steps > 0.5 m/s).
const GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="geo-os-verifier" xmlns="http://www.topografix.com/GPX/1/1">
  <wpt lat="24.8600" lon="67.0000"><ele>100</ele><name>camp</name></wpt>
  <trk><name>v</name><trkseg>
    <trkpt lat="24.8600" lon="67.0000"><ele>100</ele><time>2026-12-14T09:00:00Z</time></trkpt>
    <trkpt lat="24.8604" lon="67.0000"><ele>140</ele><time>2026-12-14T09:00:10Z</time></trkpt>
    <trkpt lat="24.8608" lon="67.0000"><ele>120</ele><time>2026-12-14T09:00:20Z</time></trkpt>
  </trkseg></trk>
</gpx>`;

const FIELDS = [
  { key: "species", label: "Species", type: "select", required: true, options: ["neem", "acacia"] },
  { key: "dbh_cm", label: "DBH cm", type: "number", required: true, min: 1, max: 500 },
];

async function main() {
  const cap = await fetch(BASE).then((r) => r.json());
  ok(cap.api === "/api/geoos/field" && Array.isArray(cap.actions), "capability board");
  const bad = await call("nope");
  ok(bad.status === 400 && String(bad.data.error).includes("unknown action nope"), "unknown action verbatim 400");

  // form definition validation errors verbatim
  const dup = await call("form-create", { title: "dup", fields: [{ key: "a", label: "A", type: "text" }, { key: "a", label: "A2", type: "text" }] });
  ok(dup.status === 400 && String(dup.data.error).includes("duplicate key"), "duplicate field key verbatim 400");
  const noOpt = await call("form-create", { title: "noopt", fields: [{ key: "s", label: "S", type: "select" }] });
  ok(noOpt.status === 400 && String(noOpt.data.error).includes("options"), "select without options verbatim 400");

  // create + round trip
  const created = await call("form-create", { title: "field-verifier-form", fields: FIELDS });
  ok(created.status === 200 && typeof created.data.id === "string", "form-create persists");
  createdForms.push(created.data.id);
  const list = await call("form-list");
  const row = list.data.rows.find((r) => r.id === created.data.id);
  ok(Boolean(row) && JSON.stringify(row.fields) === JSON.stringify(FIELDS), "form-list round trips fields identically");

  // valid submission persists
  const sub = await call("submit", { formId: created.data.id, data: { species: "neem", dbh_cm: 42 }, geometry: { type: "Point", coordinates: [67.01, 24.86] }, collectedBy: "verifier" });
  ok(sub.status === 200 && typeof sub.data.id === "string", `valid submission persists: ${sub.status}`);
  const subs = await call("submission-list", { formId: created.data.id });
  const srow = subs.data.rows.find((r) => r.id === sub.data.id);
  ok(Boolean(srow) && srow.data.species === "neem" && srow.data.dbh_cm === 42, "submission-list returns parsed data");
  ok(srow.geometry && srow.geometry.type === "Point", "submission geometry persisted");

  // invalid submissions rejected with verbatim issues
  const missing = await call("submit", { formId: created.data.id, data: { dbh_cm: 42 } });
  ok(missing.status === 400 && String(missing.data.error).includes("species is required"), `missing required rejected verbatim: ${missing.data.error}`);
  const outOfRange = await call("submit", { formId: created.data.id, data: { species: "neem", dbh_cm: 999 } });
  ok(outOfRange.status === 400 && String(outOfRange.data.error).includes("above max"), `out of range rejected verbatim: ${outOfRange.data.error}`);
  const badOption = await call("submit", { formId: created.data.id, data: { species: "oak", dbh_cm: 10 } });
  ok(badOption.status === 400 && String(badOption.data.error).includes("not in options"), `bad option rejected verbatim: ${badOption.data.error}`);
  const unknownField = await call("submit", { formId: created.data.id, data: { species: "neem", dbh_cm: 10, rogue: 1 } });
  ok(unknownField.status === 400 && String(unknownField.data.error).includes("unknown field rogue"), `unknown field rejected verbatim: ${unknownField.data.error}`);

  // GPX: exact expected math
  const gpx = await call("gpx-import", { xml: GPX });
  ok(gpx.status === 200, `gpx-import 200: ${gpx.status}`);
  const legM = haversine(24.86, 67.0, 24.8604, 67.0);
  ok(Math.abs(gpx.data.stats.distanceM - 2 * legM) < 1, `gpx distance exact (2 legs of ${legM.toFixed(3)} m): ${gpx.data.stats.distanceM.toFixed(3)}`);
  ok(gpx.data.stats.durationS === 20, `duration exactly 20 s: ${gpx.data.stats.durationS}`);
  ok(gpx.data.stats.movingS === 20, `moving exactly 20 s: ${gpx.data.stats.movingS}`);
  ok(Math.abs(gpx.data.stats.elevationGainM - 40) < 1e-9, `gain exactly 40 m: ${gpx.data.stats.elevationGainM}`);
  ok(Math.abs(gpx.data.stats.elevationLossM - 20) < 1e-9, `loss exactly 20 m: ${gpx.data.stats.elevationLossM}`);
  ok(gpx.data.waypoints === 1, `one waypoint: ${gpx.data.waypoints}`);
  ok(gpx.data.stats.minEleM === 100 && gpx.data.stats.maxEleM === 140, "min/max elevation exact");
  const noTime = await call("gpx-import", { xml: GPX.replace(/<time>[^<]+<\/time>/g, "") });
  ok(noTime.status === 200 && noTime.data.stats.durationS === null && String(noTime.data.stats.note).includes("stated, not faked"), "untimed track honestly reports null duration");

  // coverage: 5 points along a 200 m line, radius 50 m, cellDeg 0.0005 over a fixed bbox
  const points = [[24.86, 67.0], [24.8605, 67.0], [24.861, 67.0], [24.8615, 67.0], [24.862, 67.0]];
  const cov = await call("coverage", { points, radiusM: 50, cellDeg: 0.0005, bbox: [66.9995, 24.8595, 67.0005, 24.8625] });
  ok(cov.status === 200, `coverage 200: ${cov.status}`);
  const latStepM = haversine(24.86, 67.0, 24.8605, 67.0);
  ok(Math.abs(cov.data.fraction - cov.data.visitedCells / cov.data.totalCells) < 1e-12, `fraction consistent with counts: ${cov.data.fraction}`);
  ok(cov.data.visitedCells > 0 && cov.data.visitedCells < cov.data.totalCells, `partial coverage real: ${cov.data.visitedCells}/${cov.data.totalCells}`);
  ok(cov.data.largestGapCells >= 0 && cov.data.largestGapMeters >= 0, `largest gap reported: ${cov.data.largestGapCells} cells, ${cov.data.largestGapMeters.toFixed(1)} m`);

  // dispatch summary counts match
  const sum = await call("summary");
  const frow = sum.data.rows.find((r) => r.formId === created.data.id);
  ok(Boolean(frow) && frow.submissions === 1 && frow.withGeometry === 1, `dispatch summary exact: subs=${frow?.submissions} geom=${frow?.withGeometry}`);

  // cleanup: delete created form (cascades submissions)
  for (const id of createdForms) {
    const del = await call("form-delete", { id });
    console.log(`cleanup: form ${id} delete ${del.status}`);
  }
  const afterList = await call("form-list");
  ok(!afterList.data.rows.some((r) => r.id === created.data.id), "form deleted (DB clean)");

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (fail > 0) { console.log("FAILURES:\n" + failures.map((f) => "  " + f).join("\n")); process.exit(1); }
}

main().catch((e) => { console.error("HARNESS ERROR:", e && e.message ? e.message : e); process.exit(1); });
