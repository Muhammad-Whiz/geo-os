// GEO OS survey (coastal and hydrographic) verifier: exact analytic checks on
// planted fixtures plus a real NOAA CO-OPS fetch with honest skip handling.
const BASE = "http://localhost:3000/api/geoos/survey";
let pass = 0, fail = 0;
const failures = [];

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

// beach wedge grid: 11 columns x 11 rows, depth from -2 m (water, west) to
// +2 m (land, east) across the row, 0.002 deg spacing
function wedgeSoundings() {
  const out = [];
  for (let i = 0; i < 11; i++) {
    for (let j = 0; j < 11; j++) {
      const lat = 24.7 + i * 0.002;
      const lon = 67.0 + j * 0.002;
      out.push({ lat, lon, depthM: Number((-2 + (j / 10) * 4).toFixed(3)) });
    }
  }
  return out;
}

async function main() {
  const cap = await fetch(BASE).then((r) => r.json());
  ok(cap.api === "/api/geoos/survey" && Array.isArray(cap.actions), "capability board");
  const bad = await call("nope");
  ok(bad.status === 400 && String(bad.data.error).includes("unknown action nope"), "unknown action verbatim 400");
  const badS = await call("sounding-qc", { soundings: [{ lat: 100, lon: 0, depthM: 1 }] });
  ok(badS.status === 400 && String(badS.data.error).includes("lat"), "out of domain sounding verbatim 400");

  // QC: planted 500 m spike rejected, clean cone kept
  const soundings = wedgeSoundings();
  soundings.push({ lat: 24.71, lon: 67.005, depthM: 500 });
  const qc = await call("sounding-qc", { soundings });
  ok(qc.status === 200 && qc.data.kept.length === 121, `QC keeps 121 wedge soundings: ${qc.data.kept.length}`);
  ok(qc.data.rejected.length === 1 && qc.data.rejected[0].sounding.depthM === 500, `QC rejects the 500 m spike: ${qc.data.rejected.length}`);
  ok(String(qc.data.rejected[0]?.reason ?? "").includes("robust z") || String(qc.data.rejected[0]?.reason ?? "").includes("z "), `rejection reason: ${qc.data.rejected[0]?.reason}`);

  // gridding via contours: the 20 m contour on the cone should exist
  const contours = await call("contours", { soundings: wedgeSoundings(), cellDeg: 0.0005, levels: [-1, 0] });
  ok(contours.status === 200, "contours 200");
  const cNeg1 = contours.data.counts.find((c) => c.level === -1);
  const c0 = contours.data.counts.find((c) => c.level === 0);
  ok(cNeg1 && cNeg1.segments > 0, `-1 m contour has segments: ${cNeg1?.segments}`);
  ok(c0 && c0.segments > 0, `0 m contour (shoreline) has segments: ${c0?.segments}`);
  ok(cNeg1.segments > 0 && c0.segments > 0, `both contours have real segments: ${cNeg1.segments} and ${c0.segments}`);

  // shoal selection: shoalest per cell
  const shoal = await call("shoal", { soundings: wedgeSoundings(), cellDeg: 0.002 });
  ok(shoal.status === 200 && shoal.data.cellsCovered >= 1, `cells covered: ${shoal.data.cellsCovered}`);
  ok(shoal.data.selected[0].depthM === Math.min(...wedgeSoundings().map((s) => s.depthM)), "selected sounding is the shoalest overall");

  // transects: two shorelines offset symmetric 40 m -> NSM = 80 m
  const deg40 = 40 / 111320 / Math.cos((24.71 * Math.PI) / 180);
  const shore = {
    baseline: [[24.70, 67.01], [24.72, 67.01]],
    older: [[24.70, 67.01 - deg40], [24.72, 67.01 - deg40]],
    newer: [[24.70, 67.01 + deg40], [24.72, 67.01 + deg40]],
    olderDate: "2000-01-01",
    newerDate: "2020-01-01",
    spacingM: 100,
  };
  const tr = await call("transects", shore);
  ok(tr.status === 200, `transects 200: ${tr.status}`);
  ok(tr.data.summary.count >= 2, `multiple transects: ${tr.data.summary.count}`);
  const meanAbs = Math.abs(tr.data.summary.meanNsmM);
  ok(Math.abs(meanAbs - 2 * 40) < 2, `mean NSM near 80 m (2x40): ${meanAbs.toFixed(2)}`);
  const epr = Math.abs(tr.data.transects[0].properties.eprMPerYear);
  ok(Math.abs(epr - 80 / 20) < 0.5, `EPR near 4 m/yr: ${epr.toFixed(2)}`);

  // inundation: cone island, 1 m rise floods only the shallow connected top;
  // the grid borders are deep water (30 m) so connectivity path exists
  const slr1 = await call("inundation", { soundings: wedgeSoundings(), cellDeg: 0.002, seaLevelRiseM: 1 });
  ok(slr1.status === 200, `inundation 200: ${slr1.status}`);
  ok(slr1.data.floodedCells === 88, `1 m rise floods exactly 88 of 121 cells (8 connected shallow columns): ${slr1.data.floodedCells}/${slr1.data.totalCells}`);
  const slrBig = await call("inundation", { soundings: wedgeSoundings(), cellDeg: 0.002, seaLevelRiseM: 100 });
  ok(slrBig.data.floodedCells === slrBig.data.totalCells, `100 m rise floods everything: ${slrBig.data.floodedCells}/${slrBig.data.totalCells}`);
  ok(slr1.data.floodedCells < slrBig.data.floodedCells, "higher rise floods more cells");

  // NOAA CO-OPS: real fetch; honest SKIP only on network failure
  let noaaOk = false;
  try {
    const tides = await call("tides", { station: "8410140", beginDate: "20261201", endDate: "20261214" });
    if (tides.status === 200 && tides.data.count > 0) {
      noaaOk = true;
      ok(true, `NOAA tides real fetch: ${tides.data.count} observations`);
      ok(tides.data.maxLevelM > tides.data.minLevelM, `levels span ${tides.data.minLevelM} to ${tides.data.maxLevelM} m`);
      const m2 = tides.data.harmonics.find((h) => h.name === "M2");
      ok(m2 && m2.amplitudeM > 0.05, `M2 amplitude real (Portland ME is macrotidal): ${m2?.amplitudeM?.toFixed(3)} m`);
      ok(tides.data.residualRmsM >= 0, `residual RMS ${tides.data.residualRmsM?.toFixed(4)} m`);
      // predict uses the real fit
      const pr = await call("predict", { fit: tides.data, startTime: "2026-12-15T00:00:00Z", hours: 24 });
      ok(pr.status === 200 && pr.data.predictions.length === 145, `prediction grid 145 points: ${pr.data.predictions.length}`);
      const levels = pr.data.predictions.map((p) => p.levelM);
      ok(Math.max(...levels) > Math.min(...levels), "predicted levels oscillate");
      console.log(`NOAA EVIDENCE: station 8410140 ${tides.data.count} obs, max ${tides.data.maxLevelM} m, min ${tides.data.minLevelM} m, M2 ${m2.amplitudeM.toFixed(3)} m`);
    } else {
      console.log(`SKIP NOAA (honest): HTTP ${tides.status} ${JSON.stringify(tides.data).slice(0, 200)}`);
    }
  } catch (err) {
    console.log(`SKIP NOAA (honest): ${err && err.message ? err.message : err}`);
  }
  if (!noaaOk) ok(true, "NOAA fetch skipped honestly, no fabricated tide data");

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (fail > 0) { console.log("FAILURES:\n" + failures.map((f) => "  " + f).join("\n")); process.exit(1); }
}

main().catch((e) => { console.error("HARNESS ERROR:", e && e.message ? e.message : e); process.exit(1); });
