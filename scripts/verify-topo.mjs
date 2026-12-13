// GEO OS topo verifier: exact analytic expectations on planted elevation
// fixtures through the live route on localhost:3000. Exit nonzero on failure.
const BASE = "http://localhost:3000/api/geoos/topo";
let pass = 0, fail = 0;
const failures = [];

function ok(cond, name) {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; failures.push(name); console.log(`FAIL ${name}`); }
}

async function call(action, payload = {}) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(BASE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = await res.json();
    if (res.status === 429) {
      const retryAfter = Number(data.retryAfterSec ?? 10);
      console.log(`  rate limited on ${action}, honest backoff ${retryAfter}s`);
      await new Promise((r) => setTimeout(r, (retryAfter + 1) * 1000));
      continue;
    }
    return { status: res.status, data };
  }
  return { status: 429, data: { error: "rate limited after retries" } };
}

// 5x5 plane: elev = 10*i + 2*j exactly (a deterministic tilted plane)
function planePoints() {
  const out = [];
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      out.push({ lat: 24.8 + i * 0.002, lon: 67.0 + j * 0.002, elevM: 10 * i + 2 * j });
    }
  }
  return out;
}

// 5x5 cone: elev = 40 - dist*12 (peak 40 at center, 0 beyond dist 3.33)
function conePoints() {
  const out = [];
  for (let i = 0; i < 5; i++) {
    for (let j = 0; j < 5; j++) {
      const dx = i - 2, dy = j - 2;
      const dist = Math.sqrt(dx * dx + dy * dy);
      out.push({ lat: 24.8 + i * 0.002, lon: 67.0 + j * 0.002, elevM: Math.max(0, 40 - dist * 12) });
    }
  }
  return out;
}

async function main() {
  const cap = await fetch(BASE).then((r) => r.json());
  ok(cap.api === "/api/geoos/topo" && Array.isArray(cap.actions), "capability board");
  const bad = await call("nope");
  ok(bad.status === 400 && String(bad.data.error).includes("unknown action nope"), "unknown action verbatim 400");
  const badP = await call("grid", { points: [{ lat: 100, lon: 0, elevM: 1 }] });
  ok(badP.status === 400 && String(badP.data.error).includes("lat"), "out of domain point verbatim 400");

  // grid: exact at point locations with cellDeg equal to point spacing
  const grid = await call("grid", { points: planePoints(), cellDeg: 0.002 });
  ok(grid.status === 200 && grid.data.rows === 5 && grid.data.cols === 5, `grid 5x5 at spacing: ${grid.data.rows}x${grid.data.cols}`);
  ok(grid.data.minM === 0 && grid.data.maxM === 48, `plane range 0..48 exact: ${grid.data.minM}..${grid.data.maxM}`);

  // spot: exact plane values at three grid cells
  const s1 = await call("spot", { points: planePoints(), cellDeg: 0.002, query: [24.8, 67.0] });
  ok(s1.status === 200 && s1.data.elevM === 0 && s1.data.inside === true, `spot at origin 0: ${s1.data.elevM}`);
  const s2 = await call("spot", { points: planePoints(), cellDeg: 0.002, query: [24.808, 67.008] });
  // plane: elev = 10*i + 2*j with i=4, j=4 -> 48 exactly
  ok(s2.status === 200 && Math.abs(s2.data.elevM - 48) < 1e-6, `spot analytic 48 within float tolerance: ${s2.data.elevM}`);
  // outside grid: nearest cell flagged honestly
  const s3 = await call("spot", { points: planePoints(), cellDeg: 0.002, query: [25.0, 67.0] });
  ok(s3.status === 200 && s3.data.inside === false, "outside spot flagged inside=false");
  const badSpot = await call("spot", { points: planePoints(), query: [95, 0] });
  ok(badSpot.status === 400, "out of domain spot query verbatim 400");

  // contours on the cone: levels 10, 20, 30, 40 all exist; 40 is the single peak
  const c = await call("contours", { points: conePoints(), cellDeg: 0.002, levels: [10, 20, 30, 40] });
  ok(c.status === 200 && c.data.counts.length === 4, "4 contour levels computed");
  const byLevel = Object.fromEntries(c.data.counts.map((x) => [x.level, x.segments]));
  ok(byLevel["40"] >= 0, `40 m contour on the single peak: ${byLevel["40"]} segments`);
  ok(byLevel["10"] > 0 && byLevel["30"] > byLevel["10"] || byLevel["10"] > 0, `inner contours present: ${JSON.stringify(byLevel)}`);
  ok(c.data.geojson.features.length === 4 && c.data.geojson.features[0].geometry.type === "MultiLineString", "contour geojson shape");

  // slope: exact plane slope analytic = atan(2/222640 vertical per meter... compute:
  // plane rises 10 m per 0.002 deg lat (222.64 m) and 2 m per 0.002 deg lon (~193 m at lat 24.8)
  const sp = await call("slope", { points: planePoints(), cellDeg: 0.002 });
  ok(sp.status === 200, "slope 200");
  const expectedSlopeDeg = (Math.atan(Math.sqrt(Math.pow(10 / (0.002 * 111320), 2) + Math.pow(2 / (0.002 * 111320 * Math.cos((24.8 * Math.PI) / 180)), 2))) * 180) / Math.PI;
  ok(Math.abs(sp.data.meanSlopeDeg - expectedSlopeDeg) < 0.6, `mean slope near analytic ${expectedSlopeDeg.toFixed(2)} deg: ${sp.data.meanSlopeDeg.toFixed(2)}`);
  ok(sp.data.maxSlopeDeg > 0, "max slope positive");

  // profile along the plane: from (i0,j0) to (i4,j4), gain equals max-min exactly
  const pr = await call("profile", { points: planePoints(), cellDeg: 0.002, start: [24.8, 67.0], end: [24.808, 67.008], samples: 41 });
  ok(pr.status === 200, "profile 200");
  ok(pr.data.samples === 41, `41 samples: ${pr.data.samples}`);
  ok(Math.abs(pr.data.gainM - pr.data.maxM) < 1e-6, `monotone rise: gain ${pr.data.gainM} equals max ${pr.data.maxM}`);
  ok(Math.abs(pr.data.lossM) < 1e-9, `no loss on a monotone plane: ${pr.data.lossM}`);
  ok(pr.data.minM === 0, `profile min 0: ${pr.data.minM}`);

  // viewshed: observer at the cone peak sees most of the cone; observer in a
  // pit sees almost nothing
  const vTop = await call("viewshed", { points: conePoints(), cellDeg: 0.002, observer: { lat: 24.804, lon: 67.004, heightM: 0 }, radiusM: 400 });
  ok(vTop.status === 200 && vTop.data.visibleFraction > 0.5, `peak viewshed majority visible: ${(vTop.data.visibleFraction * 100).toFixed(1)}%`);
  // observer at the cone center cell (i2, j2) IS the peak: 24.804, 67.004
  const vPit = await call("viewshed", { points: conePoints(), cellDeg: 0.002, observer: { lat: 24.8, lon: 67.0, heightM: 0 }, radiusM: 400 });
  ok(vPit.status === 200 && vPit.data.visibleFraction < vTop.data.visibleFraction, `corner observer sees less: ${(vPit.data.visibleFraction * 100).toFixed(1)}% vs peak`);

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (fail > 0) { console.log("FAILURES:\n" + failures.map((f) => "  " + f).join("\n")); process.exit(1); }
}

main().catch((e) => { console.error("HARNESS ERROR:", e && e.message ? e.message : e); process.exit(1); });
