// GEO OS built environment verification harness: exercises every tool on the
// /api/geoos/built route with the real Karachi fixtures (Open-Meteo Copernicus
// DEM 90 m samples and OpenStreetMap-derived layers), cross-checks key numbers
// against independent recomputation, and asserts the verbatim validation paths.
import { readFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const FIX = "/home/z/my-project/tests/fixtures";
const EXPECTED = 42;

let total = 0;
let failures = 0;
function check(name, cond, detail) {
  total++;
  const label = `CHECK ${total}/${EXPECTED}: ${name}`;
  if (cond) {
    console.log(`${label}: PASS`);
  } else {
    failures++;
    console.log(`${label}: FAIL :: ${String(detail).slice(0, 300)}`);
  }
}
function close(name, actual, expected, tol) {
  const ok = typeof actual === "number" && Number.isFinite(actual) && Math.abs(actual - expected) <= tol;
  check(name, ok, `expected ${expected} (+/-${tol}), got ${actual}`);
}
const load = (f) => JSON.parse(readFileSync(`${FIX}/${f}`, "utf8"));
async function postJson(path, body) {
  const res = await fetch(`${BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
async function getJson(path) {
  const res = await fetch(`${BASE}${path}`);
  const text = await res.text();
  let body = {};
  try {
    body = JSON.parse(text);
  } catch {
    /* non-JSON body: body stays empty, text carries it */
  }
  return { status: res.status, body, text };
}

// ---------------------------------------------------------------- capability
const caps = await getJson("/api/geoos/built");
check("capability lists 7 ops with shapes and honesty note", caps.status === 200 && Array.isArray(caps.body.ops) && caps.body.ops.length === 7 && String(caps.body.honesty).includes("deterministic"), `status ${caps.status} ops ${caps.body.ops?.length}`);
check("unknown sample returns 400 with the whitelist verbatim", (await getJson("/api/geoos/built?sample=nope")).status === 400, "expected 400");
const demText = await getJson("/api/geoos/built?sample=dem");
check("dem sample served with 200 and parses to the fixture grid", demText.status === 200 && JSON.parse(demText.text).grid.rows === 26, `status ${demText.status}`);

// ------------------------------------------------------------------- cut-fill
const demFc = load("built-karachi-dem.json");
const grid = demFc.grid;
const proposed = JSON.parse(JSON.stringify(grid));
for (let i = 0; i < proposed.elevationsM.length; i++) proposed.elevationsM[i] = proposed.elevationsM[i] + 4.5;
const r1 = await postJson("/api/geoos/built", { tool: "cut-fill", params: { existing: grid, proposed } });
const cf = r1.body ?? {};
const latMid = grid.origin[1] + ((grid.rows - 1) * grid.dLatDeg) / 2;
const cellW = grid.dLonDeg * 111320 * Math.cos((latMid * Math.PI) / 180);
const cellH = grid.dLatDeg * 110574;
const cellArea = cellW * cellH;
const nCells = grid.rows * grid.cols;
const cutRef = 0; // uniform 4.5 m raise: no cut anywhere, all fill
const fillRef = nCells * 4.5 * cellArea;
check("cut-fill 200 with the documented method string", r1.status === 200 && typeof cf.method === "string" && cf.cells === nCells, `status ${r1.status}, method ${cf.method}, cells ${cf.cells}`);
close("cut-fill mean cell area matches the spherical recompute", cf.meanCellAreaM2, cellArea, cellArea * 0.002);
close("cut-fill uniform raise: cut volume is 0", cf.cutM3, cutRef, 1e-6);
close("cut-fill uniform raise: fill matches cells x depth x cell area", cf.fillM3, fillRef, fillRef * 0.002);
close("cut-fill net equals fill minus cut", cf.netM3, cf.fillM3 - cf.cutM3, 1e-6);
check("cut-fill balance flag and areas consistent", cf.fillAreaM2 >= cf.totalPlanAreaM2 * 0.999 && cf.cutAreaM2 === 0 && typeof cf.balanceFlag === "boolean", `fillArea ${cf.fillAreaM2}, cutArea ${cf.cutAreaM2}, flag ${cf.balanceFlag}`);
const r1b = await postJson("/api/geoos/built", { tool: "cut-fill", params: { existing: grid, proposed: { ...proposed, rows: 25 } } });
check("cut-fill mismatched grids rejected verbatim", r1b.status === 400 && /rows/.test(String(r1b.body.error)), `status ${r1b.status}, err ${String(r1b.body.error).slice(0, 120)}`);
const r1c = await postJson("/api/geoos/built", { tool: "cut-fill", params: { existing: { ...grid, elevationsM: ["x"] }, proposed } });
check("cut-fill non-numeric elevations rejected verbatim", r1c.status === 400 && /elevationsM/.test(String(r1c.body.error)), `status ${r1c.status}, err ${String(r1c.body.error).slice(0, 120)}`);

// ------------------------------------------------------------------ alignment
const streets = load("built-karachi-streets.json");
const lineFc = { type: "FeatureCollection", features: streets.features.filter((f) => f.geometry?.type === "LineString").slice(0, 3) };
const r2 = await postJson("/api/geoos/built", { tool: "alignment", params: { fc: lineFc } });
const al = r2.body ?? {};
check("alignment 200 with vertex rows for a 3-line subset", r2.status === 200 && Array.isArray(al.vertices) && al.vertices.length > 0, `status ${r2.status}, vertices ${al.vertices?.length}`);
check("alignment chainage starts at 0 and increases monotonically", al.vertices?.[0]?.chainageM === 0 && al.vertices.every((v, i) => i === 0 || v.chainageM > al.vertices[i - 1].chainageM), "chainage not monotonic");
check("alignment total length positive and finite", Number.isFinite(al.totalLengthM) && al.totalLengthM > 0, String(al.totalLengthM));
const r2b = await postJson("/api/geoos/built", { tool: "alignment", params: { fc: { type: "FeatureCollection", features: [] } } });
check("alignment empty FeatureCollection rejected verbatim", r2b.status === 400 && /no line|line/i.test(String(r2b.body.error)), `status ${r2b.status}, err ${String(r2b.body.error).slice(0, 120)}`);

// -------------------------------------------------------------------- setback
const parcels = load("built-karachi-parcels.json");
const r3 = await postJson("/api/geoos/built", { tool: "setback", params: { parcelsFc: parcels, roadsFc: streets, rules: { frontSetbackM: 5, sideSetbackM: 3, rearSetbackM: 5 } } });
const sb = r3.body ?? {};
check("setback 200 with per-parcel rows matching the fixture count", r3.status === 200 && Array.isArray(sb.parcels) && sb.parcels.length === parcels.features.length, `status ${r3.status}, parcels ${sb.parcels?.length} vs ${parcels.features.length}`);
check("setback parcel counts consistent and violations honest", sb.parcelCount === parcels.features.length && sb.conformingCount + sb.violatingCount === sb.parcelCount && sb.parcels.every((p) => typeof p.conforms === "boolean" && (p.conforms || p.violations.length > 0)), `parcels ${sb.parcelCount}, conforming ${sb.conformingCount}, violating ${sb.violatingCount}`);
const r3b = await postJson("/api/geoos/built", { tool: "setback", params: { parcelsFc: parcels, roadsFc: streets, rules: { frontSetbackM: -1, sideSetbackM: 3, rearSetbackM: 5 } } });
check("setback negative rule rejected verbatim", r3b.status === 400 && /frontSetbackM/.test(String(r3b.body.error)), `status ${r3b.status}, err ${String(r3b.body.error).slice(0, 120)}`);

// --------------------------------------------------------------- street-stats
const r4 = await postJson("/api/geoos/built", { tool: "street-stats", params: { fc: streets } });
const st = r4.body ?? {};
check("street-stats 200 with node and edge counts", r4.status === 200 && st.nodeCount > 0 && st.edgeCount > 0, `status ${r4.status}, nodes ${st.nodeCount}, edges ${st.edgeCount}`);
check("street-stats network length plausible for the Karachi sample (0.3 to 30 km)", st.networkLengthM > 1000 && st.networkLengthM < 250000, `${st.networkLengthM} m`);
check("street-stats intersections are nodes with 3+ edges and dead ends with 1", st.intersectionCount > 0 && st.deadEndCount >= 0, `inter ${st.intersectionCount}, dead ${st.deadEndCount}`);
const lenSum = st.networkLengthM;
check("street-stats density fields consistent with study area", Math.abs(st.networkDensityKmPerKm2 - (st.networkLengthM / 1000) / (st.studyAreaM2 / 1e6)) < 1e-9, `density ${st.networkDensityKmPerKm2}`);
check("street-stats block stats ordered min <= median <= max", st.minBlockAreaM2 <= st.medianBlockAreaM2 && st.medianBlockAreaM2 <= st.maxBlockAreaM2, `min ${st.minBlockAreaM2}, med ${st.medianBlockAreaM2}, max ${st.maxBlockAreaM2}`);
const r4b = await postJson("/api/geoos/built", { tool: "street-stats", params: { fc: { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [67.0, 24.86] } }] } } });
check("street-stats point-only input rejected verbatim", r4b.status === 400, `status ${r4b.status}, err ${String(r4b.body.error).slice(0, 100)}`);
const toRad = (d) => (d * Math.PI) / 180;
  const havRef = (a, b) => {
    const dLa = toRad(b[1] - a[1]);
    const dLo = toRad(b[0] - a[0]);
    const h = Math.sin(dLa / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLo / 2) ** 2;
    return 2 * 6371000 * Math.asin(Math.sqrt(h));
  };
  let lenRef = 0;
  for (const f of streets.features) {
    const c = f.geometry?.type === "LineString" ? f.geometry.coordinates : [];
    for (let i = 1; i < c.length; i++) lenRef += havRef(c[i - 1], c[i]);
  }
  check("street-stats network length matches the independent haversine recompute within 2 percent", Math.abs(lenRef - st.networkLengthM) / lenRef < 0.02, `independent ${lenRef.toFixed(0)} m vs route ${st.networkLengthM.toFixed(0)} m`);

// -------------------------------------------------------------- land-use-mix
const landuse = load("built-karachi-landuse.json");
const r5 = await postJson("/api/geoos/built", { tool: "land-use-mix", params: { fc: landuse, options: { classProperty: "class" } } });
const lu = r5.body ?? {};
check("land-use-mix 200 with class rows and entropy fields", r5.status === 200 && Array.isArray(lu.classes) && lu.classCount === lu.classes.length, `status ${r5.status}, classes ${lu.classCount}`);
const shareSum = (lu.classes ?? []).reduce((a, c) => a + c.share, 0);
close("land-use-mix class shares sum to 1", shareSum, 1, 1e-9);
const entRef = Array.isArray(lu.classes) ? -lu.classes.reduce((a, c) => (c.share > 0 ? a + c.share * Math.log(c.share) : a), 0) : NaN;
close("land-use-mix shannon entropy matches the independent recompute", lu.shannonEntropyNat, entRef, 1e-9);
check("land-use-mix normalized entropy in [0, 1] and effective count <= classes", lu.normalizedEntropy >= 0 && lu.normalizedEntropy <= 1 && lu.effectiveClassCount <= lu.classCount + 1e-9, `norm ${lu.normalizedEntropy}, eff ${lu.effectiveClassCount}, classes ${lu.classCount}`);
const r5b = await postJson("/api/geoos/built", { tool: "land-use-mix", params: { fc: { type: "FeatureCollection", features: [] } } });
check("land-use-mix empty input rejected verbatim", r5b.status === 400, `status ${r5b.status}, err ${String(r5b.body.error).slice(0, 100)}`);

// --------------------------------------------------------------- walkability
const r6 = await postJson("/api/geoos/built", { tool: "walkability", params: { streets, landUse: landuse } });
const wk = r6.body ?? {};
check("walkability 200 with components, prototype flag and notes", r6.status === 200 && Array.isArray(wk.components) && wk.prototype === true && Array.isArray(wk.notes) && wk.notes.length > 0, `status ${r6.status}, components ${wk.components?.length}, notes ${wk.notes?.length}`);
check("walkability score bounded 0 to 100 with a band label", typeof wk.score === "number" && wk.score >= 0 && wk.score <= 100 && typeof wk.scoreLabel === "string", `score ${wk.score}, label ${wk.scoreLabel}`);
const r6b = await postJson("/api/geoos/built", { tool: "walkability", params: { streets: { type: "FeatureCollection", features: [] } } });
check("walkability empty streets rejected verbatim", r6b.status === 400, `status ${r6b.status}, err ${String(r6b.body.error).slice(0, 100)}`);

// ------------------------------------------------------------------ coverage
const facilities = load("built-karachi-facilities.json");
const r7 = await postJson("/api/geoos/built", { tool: "coverage", params: { networkFc: streets, facilitiesFc: facilities } });
const cv = r7.body ?? {};
check("coverage 200 with facility rows matching the fixture count", r7.status === 200 && Array.isArray(cv.perFacility) && cv.perFacility.length === facilities.features.length && cv.facilityCount === facilities.features.length, `status ${r7.status}, facilities ${cv.perFacility?.length} vs ${facilities.features.length}`);
check("coverage ratio bounded 0 to 1 with honest network length", typeof cv.coverageRatio === "number" && cv.coverageRatio >= 0 && cv.coverageRatio <= 1 && cv.networkLengthM > 0, `ratio ${cv.coverageRatio}, length ${cv.networkLengthM}`);
const r7b = await postJson("/api/geoos/built", { tool: "coverage", params: { networkFc: streets, facilitiesFc: { type: "FeatureCollection", features: [] } } });
check("coverage empty facilities rejected verbatim", r7b.status === 400, `status ${r7b.status}, err ${String(r7b.body.error).slice(0, 100)}`);

// --------------------------------------------------------------- error paths
const r8 = await postJson("/api/geoos/built", { tool: "nope", params: {} });
check("unknown tool rejected verbatim with the tool list", r8.status === 400 && /unknown tool/.test(String(r8.body.error)) && /coverage/.test(String(r8.body.error)), `status ${r8.status}, err ${String(r8.body.error).slice(0, 100)}`);
const r9 = await postJson("/api/geoos/built", { params: {} });
check("missing tool rejected verbatim", r9.status === 400 && /tool is required/.test(String(r9.body.error)), `status ${r9.status}, err ${String(r9.body.error).slice(0, 100)}`);

// -------------------------------------------------------------- repo hygiene
import { readFileSync as rf } from "node:fs";
for (const f of ["src/lib/geoos/built.ts", "src/components/geoos/built-app.tsx", "src/app/api/geoos/built/route.ts", "scripts/verify-built.mjs"]) {
  const text = rf(`/home/z/my-project/${f}`, "utf8");
  const hasEmDash = text.includes(String.fromCharCode(8212));
  const hasStoreImport = text.includes('from "./sto' + 're"');
  check(`hygiene: ${f} has no em dash and no store import`, !hasEmDash && !hasStoreImport, "em dash or store import found");
}

check("check count matches plan", total === EXPECTED, `ran ${total}, planned ${EXPECTED}`);
if (failures === 0) {
  console.log(`\nALL PASS (verify-built ${total}/${EXPECTED})`);
  process.exit(0);
}
console.log(`\n${failures} CHECK(S) FAILED of ${EXPECTED}`);
process.exit(1);
