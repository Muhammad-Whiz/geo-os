// GEO OS surveying verifier: asserts EXACT analytic expectations through the
// live route on localhost:3000. Exit nonzero on failure.
const BASE = "http://localhost:3000/api/geoos/surveying";
let pass = 0, fail = 0;
const failures = [];

function ok(cond, name) {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; failures.push(name); console.log(`FAIL ${name}`); }
}

async function call(action, payload) {
  const res = await fetch(BASE, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = await res.json();
  return { status: res.status, data };
}

async function main() {
  const cap = await fetch(BASE).then((r) => r.json());
  ok(cap.api === "/api/geoos/surveying" && Array.isArray(cap.actions), "capability board");

  const bad = await call("nope", {});
  ok(bad.status === 400 && String(bad.data.error).includes("unknown action nope"), "unknown action verbatim 400");

  // traverse: exact 100 m square closes with a huge ratio; area is 10000 m2
  const sq = await call("traverse", {
    legs: [
      { from: "S1", to: "S2", bearingDeg: 90, distM: 100 },
      { from: "S2", to: "S3", bearingDeg: 180, distM: 100 },
      { from: "S3", to: "S4", bearingDeg: 270, distM: 100 },
      { from: "S4", to: "S1", bearingDeg: 0, distM: 100 },
    ],
    startLat: 24.86, startLon: 67.0,
  });
  ok(sq.status === 200, "traverse 200");
  ok(sq.data.linearMisclosureM < 1e-6, `exact square misclosure near zero: ${sq.data.linearMisclosureM.toExponential(3)}`);
  const ratioNum = Number(sq.data.closureRatio.split("in ")[1]);
  ok(ratioNum > 200000, `closure ratio better than 1:200000: got ${sq.data.closureRatio}`);
  ok(Math.abs(sq.data.areaM2 - 10000) < 1, `adjusted area 10000 m2 within 1 m2: ${sq.data.areaM2}`);
  ok(sq.data.perimeterM === 400, `perimeter 400 m: ${sq.data.perimeterM}`);
  ok(sq.data.adjustedCoords.length === 4, "4 adjusted stations");
  ok(Math.abs(sq.data.rawEnd.lat - 24.86) < 1e-9 && Math.abs(sq.data.rawEnd.lon - 67.0) < 1e-9, "raw end returns to start");

  // injected bearing error 0.5 deg on one leg: honest linear misclosure near
  // 100 * (2 * sin(0.25 deg)) = 0.873 m on the closing side
  const err = await call("traverse", {
    legs: [
      { from: "S1", to: "S2", bearingDeg: 90.5, distM: 100 },
      { from: "S2", to: "S3", bearingDeg: 180, distM: 100 },
      { from: "S3", to: "S4", bearingDeg: 270, distM: 100 },
      { from: "S4", to: "S1", bearingDeg: 0, distM: 100 },
    ],
    startLat: 24.86, startLon: 67.0,
  });
  ok(err.status === 200, "error traverse 200");
  const expectedMisclosure = 2 * 100 * Math.sin((0.5 * Math.PI) / 180 / 2);
  ok(Math.abs(err.data.linearMisclosureM - expectedMisclosure) < 0.02, `0.5 deg error misclosure ${err.data.linearMisclosureM.toFixed(4)} near ${expectedMisclosure.toFixed(4)} m`);
  ok(Math.abs(err.data.deflectionSumDeg - 360) < 1e-9, `deflection sum still 360: ${err.data.deflectionSumDeg}`);
  ok(err.data.areaM2 > 9900 && err.data.areaM2 < 10100, `perturbed area sane: ${err.data.areaM2}`);

  // unclosed traverse rejected verbatim
  const open = await call("traverse", {
    legs: [
      { from: "S1", to: "S2", bearingDeg: 90, distM: 100 },
      { from: "S2", to: "S3", bearingDeg: 180, distM: 100 },
    ],
    startLat: 24.86, startLon: 67.0,
  });
  ok(open.status === 400 && (String(open.data.error).includes("must close") || String(open.data.error).includes("at least 3 legs")), "open traverse verbatim 400");

  // level run: closure distributed exactly per setup count
  const lv = await call("level-run", {
    setups: [
      { bs: 1.5, fs: 0.5 },
      { bs: 2.0, fs: 1.0 },
      { bs: 1.0, fs: 2.5 },
    ],
    startElevation: 100, knownEndElevation: 100.5,
  });
  ok(lv.status === 200, "level run 200");
  // raw end: 100 + (1.5-0.5) + (2.0-1.0) + (1.0-2.5) = 100.5 exactly here
  ok(Math.abs(lv.data.endElevationRaw - 100.5) < 1e-12, `raw end 100.5: ${lv.data.endElevationRaw}`);
  ok(Math.abs(lv.data.closureErrorM) < 1e-12, `closure error 0: ${lv.data.closureErrorM}`);
  // with a deliberate closure: change known end to 100.7, closure = -0.2
  const lv2 = await call("level-run", {
    setups: [
      { bs: 1.5, fs: 0.5 },
      { bs: 2.0, fs: 1.0 },
      { bs: 1.0, fs: 2.5 },
    ],
    startElevation: 100, knownEndElevation: 100.7,
  });
  ok(Math.abs(lv2.data.closureErrorM - (-0.2)) < 1e-12, `closure error -0.2: ${lv2.data.closureErrorM}`);
  const lastAdj = lv2.data.setups[lv2.data.setups.length - 1].adjustedElevation;
  ok(Math.abs(lastAdj - 100.7) < 1e-12, `adjusted end equals known end exactly: ${lastAdj}`);
  ok(Math.abs(lv2.data.setups[2].correction - 0.2) < 1e-12, `full correction lands on last setup: ${lv2.data.setups[2].correction}`);
  ok(Math.abs(lv2.data.setups[0].correction - (0.2 / 3)) < 1e-12, `proportional corrections per setup count: ${lv2.data.setups[0].correction.toFixed(6)}`);

  // stakeout: point exactly 100 m north
  const st = await call("stakeout", {
    stationLat: 24.86, stationLon: 67.0, backsightAzimuthDeg: 0,
    points: [{ id: "D1", lat: 24.8608982, lon: 67.0 }],
  });
  ok(st.status === 200, "stakeout 200");
  const row = st.data.rows[0];
  const expectedDist = 0.0008982 * 111194.93;
  ok(Math.abs(row.distanceM - expectedDist) < 0.02, `stakeout distance matches ${expectedDist.toFixed(3)} m: ${row.distanceM.toFixed(3)}`);
  ok(Math.abs(row.azimuthDeg) < 0.01, `stakeout azimuth 0: ${row.azimuthDeg}`);
  ok(row.turnLabel.startsWith("right 0") || row.turnLabel.startsWith("left 0"), `turn label normalized: ${row.turnLabel}`);

  // solar: lat 30, lon 69 on 2026-06-21 12:00 UTC (afternoon local), elevation
  // should be high and azimuth south-ish; sunrise/sunset strings present
  // solar noon at lon 69 is about 07:24 UTC (12:00 minus 4x69 min plus equation of time)
  const sol = await call("solar", { lat: 30, lon: 69, dateUtc: "2026-06-21T07:24:00Z" });
  ok(sol.status === 200, "solar 200");
  ok(sol.data.elevationDeg > 70 && sol.data.elevationDeg < 95, `near-solar-noon elevation at lat 30 near declination 23.4: ${sol.data.elevationDeg.toFixed(1)}`);
  ok(sol.data.azimuthDeg > 150 && sol.data.azimuthDeg < 210, `azimuth near south at solar noon: ${sol.data.azimuthDeg.toFixed(1)}`);
  ok(typeof sol.data.sunriseUtc === "string" && typeof sol.data.sunsetUtc === "string", "sunrise and sunset present");
  // midnight elevation must be negative
  const solN = await call("solar", { lat: 30, lon: 69, dateUtc: "2026-06-21T17:30:00Z" });
  ok(solN.data.elevationDeg < 0, `night elevation negative: ${solN.data.elevationDeg.toFixed(1)}`);

  // geodesic inverse Karachi to Lahore: known ~1017 km
  const geo = await call("geodesic", { mode: "inverse", lat1: 24.86, lon1: 67.01, lat2: 31.5497, lon2: 74.3436 });
  ok(geo.status === 200, "geodesic 200");
  const km = geo.data.distanceM / 1000;
  ok(Math.abs(km - 1030) / 1030 < 0.01, `Karachi-Lahore within 1 percent of the standard ~1030 km figure: ${km.toFixed(2)}`);
  ok(geo.data.planarComparisonM > 0 && Math.abs(geo.data.planarComparisonM - geo.data.distanceM) / geo.data.distanceM < 0.005, `Vincenty and planar haversine agree within 0.5 percent: ${km.toFixed(2)} vs ${(geo.data.planarComparisonM / 1000).toFixed(2)}`);

  // geodesic direct: 100 m north from Karachi lands about 100 m away
  const dir = await call("geodesic", { mode: "direct", lat1: 24.86, lon1: 67.01, azimuth1Deg: 0, distM: 100 });
  ok(dir.status === 200, "direct 200");
  const back = await call("geodesic", { mode: "inverse", lat1: 24.86, lon1: 67.01, lat2: dir.data.lat, lon2: dir.data.lon });
  ok(Math.abs(back.data.distanceM - 100) < 0.01, `direct-then-inverse round trip 100 m: ${back.data.distanceM.toFixed(4)}`);
  // meridian meters per degree at lat 24.86 is about 110759, not the spherical 111320
  const meridianPerDeg = 110759;
  ok(Math.abs(dir.data.lat - 24.86 - 100 / meridianPerDeg) < 2e-6, `direct delta lat matches 100 m on the meridian: ${dir.data.lat - 24.86}`);

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (fail > 0) { console.log("FAILURES:\n" + failures.map((f) => "  " + f).join("\n")); process.exit(1); }
}

main().catch((e) => { console.error("HARNESS ERROR:", e && e.message ? e.message : e); process.exit(1); });
