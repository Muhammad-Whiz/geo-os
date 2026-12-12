#!/usr/bin/env node
// verify-stats.mjs: end-to-end verification of the GEO OS Stats app against
// the live dev server on port 3000. Creates real datasets with KNOWN
// deterministic distributions and asserts exact statistics, independent
// recomputation, and verbatim error handling. No mocks; everything goes over
// HTTP like the UI does.

const BASE = "http://localhost:3000";

let pass = 0;
let fail = 0;
const failures = [];

function check(name, cond, detail) {
  if (cond) {
    pass += 1;
    console.log(`PASS ${name}`);
  } else {
    fail += 1;
    const line = `FAIL ${name}${detail ? ` | ${detail}` : ""}`;
    console.log(line);
    failures.push(line);
  }
}

function close(name, actual, expected, tol = 1e-9) {
  const ok = typeof actual === "number" && Number.isFinite(actual) && Math.abs(actual - expected) <= tol;
  check(name, ok, `expected ${expected} (+/-${tol}), got ${actual}`);
}

function exact(name, actual, expected) {
  check(name, actual === expected, `expected ${String(expected)} (${typeof expected}), got ${String(actual)} (${typeof actual})`);
}

async function postJson(path, body, retries = 10) {
  for (let attempt = 1; attempt <= retries; attempt++) {
    const res = await fetch(`${BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text.slice(0, 300) };
    }
    // dataset imports are rate limited to 20/min per IP and the sandbox IP is
    // shared with other verify runs; honor the stated retry window and wait
    if (res.status === 429 && attempt < retries) {
      const msg = typeof json?.error === "string" ? json.error : "";
      const stated = /retry after (\d+)s/.exec(msg);
      const waitSec = stated ? Number(stated[1]) + 2 : 8;
      console.log(`   (429 rate limited, waiting ${waitSec}s)`);
      await new Promise((r) => setTimeout(r, waitSec * 1000));
      continue;
    }
    return { status: res.status, body: json };
  }
  throw new Error("unreachable");
}

async function getJson(path) {
  const res = await fetch(`${BASE}${path}`);
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 300) };
  }
  return { status: res.status, body: json };
}

async function statsOp(datasetId, operation, params) {
  return postJson("/api/geoos/stats", { datasetId, operation, params });
}

// ---------------------------------------------------------------- fixtures

// dataset 1: 100 point features, deterministic known distributions
// x = 1..100 (arithmetic sequence)
// y = 2x noise-free, w = 101 - x (perfect anti-correlation)
// cat = alpha|beta|gamma by i % 3, zone = north|south by x <= 50
// flag = boolean alternating, note = string with nulls every 10th
// mixed = numeric string unless i % 5 === 0 -> exactly 80% coercible
// subset32 = x for the first 32 features, null afterwards (32 complete pairs,
// df 30: exercises the hardcoded t table row instead of the df>30 normal approx)
function buildSequenceFc() {
  const features = [];
  for (let i = 1; i <= 100; i++) {
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [-1 + i * 0.001, 50 + i * 0.001] },
      properties: {
        x: i,
        y: 2 * i,
        w: 101 - i,
        cat: i % 3 === 0 ? "alpha" : i % 3 === 1 ? "beta" : "gamma",
        zone: i <= 50 ? "north" : "south",
        flag: i % 2 === 0,
        note: i % 10 === 0 ? null : `site ${i}`,
        mixed: i % 5 === 0 ? "N/A" : String(i),
        subset32: i <= 32 ? i : null,
      },
    });
  }
  return { type: "FeatureCollection", features };
}

// dataset 2: 100 polygon features with a value column 1..99 plus one injected
// extreme outlier (1000) at feature index 99; polygons also exercise the
// derived __area_m2 column
function buildOutlierFc() {
  const features = [];
  for (let i = 1; i <= 100; i++) {
    const lon = -1 + i * 0.001;
    const lat = 50 + (i % 10) * 0.001;
    const value = i === 100 ? 1000 : i; // injected outlier at index 99
    features.push({
      type: "Feature",
      geometry: {
        type: "Polygon",
        coordinates: [[[lon, lat], [lon + 0.001, lat], [lon + 0.001, lat + 0.001], [lon, lat + 0.001], [lon, lat]]],
      },
      properties: { value, label: `parcel ${i}` },
    });
  }
  return { type: "FeatureCollection", features };
}

async function importDataset(name, fc) {
  const { status, body } = await postJson("/api/geoos/datasets", { name, format: "geojson", content: JSON.stringify(fc) });
  if (status !== 201 || !body.dataset) {
    throw new Error(`dataset import failed: HTTP ${status} ${JSON.stringify(body).slice(0, 300)}`);
  }
  return body.dataset;
}

// independent recomputation helpers (separate code paths from the server lib)
function independentPercentileLinear(values, p) {
  const s = [...values].sort((a, b) => a - b);
  const idx = (s.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return lo === hi ? s[lo] : s[lo] + (s[hi] - s[lo]) * (idx - lo);
}

function independentFdBinCount(values) {
  const n = values.length;
  const iqr = independentPercentileLinear(values, 0.75) - independentPercentileLinear(values, 0.25);
  const width = (2 * iqr) / Math.cbrt(n);
  const min = Math.min(...values);
  const max = Math.max(...values);
  return { width, binCount: Math.max(1, Math.ceil((max - min) / width)), iqr, min, max };
}

function independentHistogramCounts(values, binCount) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const width = (max - min) / binCount;
  const counts = new Array(binCount).fill(0);
  for (const v of values) {
    let idx = Math.floor((v - min) / width);
    if (idx >= binCount) idx = binCount - 1;
    if (idx < 0) idx = 0;
    counts[idx] += 1;
  }
  return counts;
}

// ---------------------------------------------------------------- main

async function main() {
  console.log(`verify-stats against ${BASE}`);

  // 0. capability JSON
  const cap = await getJson("/api/geoos/stats");
  exact("GET capability status 200", cap.status, 200);
  exact("GET capability app name", cap.body.app, "stats");
  const capOps = (cap.body.operations ?? []).map((o) => o.id);
  for (const op of ["profile", "histogram", "correlation", "outliers", "anova"]) {
    check(`GET capability lists operation ${op}`, capOps.includes(op), `found: ${capOps.join(",")}`);
  }

  // 1. import the sequence dataset
  const seqDs = await importDataset(`verify-stats sequence ${new Date().toISOString().slice(0, 19)}`, buildSequenceFc());
  check("sequence dataset imported with 100 features", seqDs.featureCount === 100, `featureCount ${seqDs.featureCount}`);
  const dsId = seqDs.id;

  // GET properties with detected types
  const props = await getJson(`/api/geoos/stats?datasetId=${dsId}`);
  exact("GET dataset properties status 200", props.status, 200);
  const propMap = new Map((props.body.properties ?? []).map((p) => [p.name, p]));
  for (const [name, expectedType] of [["x", "numeric"], ["y", "numeric"], ["w", "numeric"], ["mixed", "numeric"], ["cat", "categorical"], ["zone", "categorical"], ["note", "categorical"], ["flag", "boolean"]]) {
    check(`GET property ${name} detected ${expectedType}`, propMap.get(name)?.detectedType === expectedType, `got ${propMap.get(name)?.detectedType ?? "missing"}`);
  }
  check("GET properties has no __area_m2 for a points-only dataset", !propMap.has("__area_m2"), `props: ${[...propMap.keys()].join(",")}`);

  // 2. profile x: exact statistics on the 1..100 sequence
  const px = await statsOp(dsId, "profile", { property: "x" });
  exact("profile x status 200", px.status, 200);
  const nx = px.body.result.numeric;
  exact("profile x detectedType numeric", px.body.result.detectedType, "numeric");
  exact("profile x count", nx.count, 100);
  exact("profile x missing", nx.missing, 0);
  close("profile x mean 50.5", nx.mean, 50.5, 1e-12);
  close("profile x median 50.5", nx.median, 50.5, 1e-12);
  close("profile x min 1", nx.min, 1, 0);
  close("profile x max 100", nx.max, 100, 0);
  close("profile x p25 25.75 (linear interpolation on the sequence)", nx.p25, 25.75, 1e-12);
  close("profile x p75 75.25 (linear interpolation on the sequence)", nx.p75, 75.25, 1e-12);
  close("profile x IQR 49.5", nx.iqr, 49.5, 1e-12);
  // independent population variance via sum-of-squares identity:
  // sum (i - 50.5)^2 for i=1..100 is exactly 83325, so variance = 833.25
  const expectedVarPop = 83325 / 100;
  close("profile x stddev population matches independent computation (1e-9)", nx.stddevPopulation, Math.sqrt(expectedVarPop), 1e-9);
  close("profile x stddev sample matches independent computation (1e-9)", nx.stddevSample, Math.sqrt(83325 / 99), 1e-9);
  check("profile x skewness is 0 for the symmetric sequence", nx.skewness !== null && Math.abs(nx.skewness) < 1e-9, `skewness ${nx.skewness}`);
  // independent kurtosis: m4/m2^2 with m2 = 833.25
  let m4sum = 0;
  for (let i = 1; i <= 100; i++) {
    const d = i - 50.5;
    m4sum += d ** 4;
  }
  const expectedKurtosis = m4sum / 100 / (expectedVarPop ** 2);
  close("profile x kurtosis matches independent computation (1e-9)", nx.kurtosis, expectedKurtosis, 1e-9);
  check("profile x coercion reports 0 non-numeric", px.body.result.coercion.nonNumeric === 0 && px.body.result.coercion.coerced === 100, JSON.stringify(px.body.result.coercion));

  // 3. profile y, w: perfectly linear transforms
  const py = await statsOp(dsId, "profile", { property: "y" });
  close("profile y mean 101", py.body.result.numeric.mean, 101, 1e-12);
  const pw = await statsOp(dsId, "profile", { property: "w" });
  close("profile w mean 50.5 (mean of 100..1)", pw.body.result.numeric.mean, 50.5, 1e-12);
  close("profile w min 1 (descending)", pw.body.result.numeric.min, 1, 0);
  close("profile w max 100 (descending)", pw.body.result.numeric.max, 100, 0);

  // 4. profile cat / flag / note / mixed
  const pcat = await statsOp(dsId, "profile", { property: "cat" });
  exact("profile cat status 200", pcat.status, 200);
  exact("profile cat distinct 3", pcat.body.result.categorical.distinct, 3);
  exact("profile cat missing 0", pcat.body.result.categorical.missing, 0);
  const catTop = pcat.body.result.categorical.top;
  exact("profile cat top count is 3 entries", catTop.length, 3);
  const byValue = new Map(catTop.map((t) => [t.value, t]));
  exact("profile cat beta count 34", byValue.get("beta")?.count, 34);
  exact("profile cat beta share 0.34", byValue.get("beta")?.share, 0.34);
  exact("profile cat alpha count 33", byValue.get("alpha")?.count, 33);
  exact("profile cat gamma count 33", byValue.get("gamma")?.count, 33);
  check("profile cat top sorted by count desc", catTop[0].count >= catTop[1].count && catTop[1].count >= catTop[2].count, JSON.stringify(catTop));

  const pflag = await statsOp(dsId, "profile", { property: "flag" });
  exact("profile flag detectedType boolean", pflag.body.result.detectedType, "boolean");
  exact("profile flag trueCount 50", pflag.body.result.boolean.trueCount, 50);
  exact("profile flag falseCount 50", pflag.body.result.boolean.falseCount, 50);
  exact("profile flag missing 0", pflag.body.result.boolean.missing, 0);

  const pnote = await statsOp(dsId, "profile", { property: "note" });
  exact("profile note missing 10", pnote.body.result.categorical.missing, 10);
  exact("profile note distinct 90", pnote.body.result.categorical.distinct, 90);
  exact("profile note nonNull 90", pnote.body.result.categorical.nonNull, 90);

  const pmixed = await statsOp(dsId, "profile", { property: "mixed" });
  exact("profile mixed detectedType numeric (exactly 80% coercible)", pmixed.body.result.detectedType, "numeric");
  exact("profile mixed count 80", pmixed.body.result.numeric.count, 80);
  exact("profile mixed nonNumeric 20", pmixed.body.result.coercion.nonNumeric, 20);
  exact("profile mixed nonNumericShare 0.2", pmixed.body.result.coercion.nonNumericShare, 0.2);
  check("profile mixed non-numeric examples verbatim include N/A", pmixed.body.result.coercion.examples.includes("N/A"), JSON.stringify(pmixed.body.result.coercion.examples));
  close("profile mixed mean 50 (sum 4000 over 80 values)", pmixed.body.result.numeric.mean, 50, 1e-12);

  // 5. histogram x: Freedman-Diaconis default binning matches independent recomputation
  const hx = await statsOp(dsId, "histogram", { property: "x" });
  exact("histogram x status 200", hx.status, 200);
  const fd = independentFdBinCount([...Array(100).keys()].map((k) => k + 1));
  exact("histogram x method freedman-diaconis", hx.body.result.method, "freedman-diaconis");
  exact("histogram x binCount matches independent FD recomputation", hx.body.result.binCount, fd.binCount);
  close("histogram x requested FD width matches independent recomputation", hx.body.result.requestedBinWidth, fd.width, 1e-9);
  exact("histogram x total counts sum to 100", hx.body.result.bins.reduce((a, b) => a + b.count, 0), 100);
  close("histogram x first edge is min 1", hx.body.result.edges[0], 1, 1e-12);
  close("histogram x last edge is max 100", hx.body.result.edges[hx.body.result.edges.length - 1], 100, 1e-12);
  close("histogram x edge spacing is uniform", hx.body.result.edges[1] - hx.body.result.edges[0], 99 / fd.binCount, 1e-9);
  const fdCounts = independentHistogramCounts([...Array(100).keys()].map((k) => k + 1), fd.binCount);
  const apiCounts = hx.body.result.bins.map((b) => b.count);
  check("histogram x per-bin counts match independent recomputation", JSON.stringify(fdCounts) === JSON.stringify(apiCounts), `expected ${JSON.stringify(fdCounts)} got ${JSON.stringify(apiCounts)}`);

  // explicit bins request
  const hx10 = await statsOp(dsId, "histogram", { property: "x", bins: 10 });
  exact("histogram x explicit 10 bins", hx10.body.result.binCount, 10);
  exact("histogram x explicit method", hx10.body.result.method, "explicit");
  const counts10 = independentHistogramCounts([...Array(100).keys()].map((k) => k + 1), 10);
  const apiCounts10 = hx10.body.result.bins.map((b) => b.count);
  check("histogram x explicit per-bin counts match independent recomputation", JSON.stringify(counts10) === JSON.stringify(apiCounts10), `expected ${JSON.stringify(counts10)} got ${JSON.stringify(apiCounts10)}`);

  // 6. pearson / spearman exactness
  const cxy = await statsOp(dsId, "correlation", { propertyX: "x", propertyY: "y" });
  exact("correlation x,y status 200", cxy.status, 200);
  exact("correlation x,y pearson r is exactly 1.0", cxy.body.result.pearson.r, 1);
  exact("correlation x,y pearson significant", cxy.body.result.pearson.significant, true);
  exact("correlation x,y pearson n 100", cxy.body.result.pearson.n, 100);
  check("correlation x,y t statistic reported infinite honestly", cxy.body.result.pearson.tStat === null && /infinite/.test(cxy.body.result.pearson.note ?? ""), JSON.stringify(cxy.body.result.pearson));
  exact("correlation x,y spearman rho is exactly 1.0", cxy.body.result.spearman.rho.r, 1);
  check("correlation x,y spearman notes no ties", /no ties present/.test(cxy.body.result.spearman.note), cxy.body.result.spearman.note);

  const cxw = await statsOp(dsId, "correlation", { propertyX: "x", propertyY: "w" });
  exact("correlation x,w pearson r is exactly -1.0 (anti-correlated)", cxw.body.result.pearson.r, -1);
  exact("correlation x,w significant", cxw.body.result.pearson.significant, true);

  // 7. correlation matrix significance flags
  const cm = await statsOp(dsId, "correlation", {});
  exact("correlation matrix status 200", cm.status, 200);
  exact("correlation matrix mode", cm.body.mode, "matrix");
  const matrixCols = cm.body.result.columns;
  for (const c of ["x", "y", "w", "mixed"]) {
    check(`correlation matrix includes numeric column ${c}`, matrixCols.includes(c), `columns: ${matrixCols.join(",")}`);
  }
  for (const c of ["cat", "flag", "zone", "note"]) {
    check(`correlation matrix excludes non-numeric column ${c}`, !matrixCols.includes(c), `columns: ${matrixCols.join(",")}`);
  }
  const cell = (a, b) => cm.body.result.cells.find((c) => (c.x === a && c.y === b) || (c.x === b && c.y === a));
  const cxyCell = cell("x", "y");
  check("matrix x-y cell significant true", cxyCell?.significant === true, JSON.stringify(cxyCell));
  exact("matrix x-y cell r exactly 1", cxyCell?.r, 1);
  const cxwCell = cell("x", "w");
  check("matrix x-w cell significant true", cxwCell?.significant === true, JSON.stringify(cxwCell));
  exact("matrix x-w cell r exactly -1", cxwCell?.r, -1);
  const cmixedCell = cell("x", "mixed");
  exact("matrix x-mixed pairwise complete n 80", cmixedCell?.n, 80);
  close("matrix x-mixed r 1 on the pairwise-complete subset", cmixedCell?.r, 1, 1e-12);
  // df 32 - 2 = 30 lands exactly on the last hardcoded t table row
  const csubCell = cell("x", "subset32");
  exact("matrix x-subset32 pairwise complete n 32", csubCell?.n, 32);
  check("matrix x-subset32 uses the hardcoded t table (df 30)", /t table, two-sided alpha 0\.05, df 30/.test(csubCell?.criticalBasis ?? "") && csubCell?.criticalValue === 2.042, `basis: ${csubCell?.criticalBasis} value: ${csubCell?.criticalValue}`);
  close("matrix x-subset32 r 1", csubCell?.r, 1, 1e-12);
  const csubPair = await statsOp(dsId, "correlation", { propertyX: "x", propertyY: "subset32" });
  exact("pair x-subset32 status 200", csubPair.status, 200);
  exact("pair x-subset32 n 32", csubPair.body.result.pearson.n, 32);
  exact("pair x-subset32 r exactly 1", csubPair.body.result.pearson.r, 1);
  exact("pair x-subset32 critical value is the df 30 t row", csubPair.body.result.pearson.criticalValue, 2.042);
  check("pair x-subset32 basis names the t table", /t table/.test(csubPair.body.result.pearson.criticalBasis ?? ""), csubPair.body.result.pearson.criticalBasis);
  check("matrix cell critical value uses the normal approximation for df>30", cxyCell?.criticalBasis.includes("normal approximation for df>30") === true && cxyCell?.criticalValue === 1.96, `basis: ${cxyCell?.criticalBasis} value: ${cxyCell?.criticalValue}`);

  // 8. outliers: none on the clean sequence with threshold 3
  const ox = await statsOp(dsId, "outliers", { property: "x" });
  exact("outliers x status 200", ox.status, 200);
  exact("outliers x found none on the 1..100 sequence", ox.body.result.outliers.length, 0);
  check("outliers x max |z| < 3 on the clean sequence", ox.body.result.maxAbsZ !== null && ox.body.result.maxAbsZ < 3, `maxAbsZ ${ox.body.result.maxAbsZ}`);
  close("outliers x mean 50.5", ox.body.result.mean, 50.5, 1e-12);
  close("outliers x stddev population matches independent", ox.body.result.stddev, Math.sqrt(833.25), 1e-9);

  // 9. outliers on the constructed dataset: the injected 1000 must be flagged
  const outDs = await importDataset(`verify-stats outlier ${new Date().toISOString().slice(0, 19)}`, buildOutlierFc());
  const oo = await statsOp(outDs.id, "outliers", { property: "value" });
  exact("outliers value status 200", oo.status, 200);
  exact("outliers value flagged exactly 1 outlier", oo.body.result.outliers.length, 1);
  const inj = oo.body.result.outliers[0];
  exact("outliers flagged the injected point at index 99", inj?.index, 99);
  close("outliers flagged value 1000", inj?.value, 1000, 0);
  check("outliers flagged z above 3", inj?.z > 3, `z ${inj?.z}`);
  // independent z recomputation: mean = 59.5, pop stddev = sqrt(965390.25/100)
  let ssOut = 0;
  for (let i = 1; i <= 99; i++) ssOut += (i - 59.5) ** 2;
  ssOut += (1000 - 59.5) ** 2;
  const sdOut = Math.sqrt(ssOut / 100);
  close("outliers stddev matches independent computation (1e-9)", oo.body.result.stddev, sdOut, 1e-9);
  close("outliers z matches independent computation (1e-9)", inj?.z, (1000 - 59.5) / sdOut, 1e-9);
  check("outliers non-outlier max z stays below threshold", oo.body.result.maxAbsZ > 3 && oo.body.result.outliers.every((o) => o.index === 99), `maxAbsZ ${oo.body.result.maxAbsZ}`);

  // 9b. derived area column on the polygon dataset
  const parea = await getJson(`/api/geoos/stats?datasetId=${outDs.id}`);
  const areaProp = (parea.body.properties ?? []).find((p) => p.name === "__area_m2");
  check("polygon dataset lists derived __area_m2 property", Boolean(areaProp), JSON.stringify((parea.body.properties ?? []).map((p) => p.name)));
  const pareaProfile = await statsOp(outDs.id, "profile", { property: "__area_m2" });
  exact("profile __area_m2 status 200", pareaProfile.status, 200);
  exact("profile __area_m2 numeric count 100", pareaProfile.body.result.numeric.count, 100);
  check("profile __area_m2 areas all positive", pareaProfile.body.result.numeric.min > 0, `min ${pareaProfile.body.result.numeric.min}`);

  // 10. ANOVA on two well-separated groups
  const av = await statsOp(dsId, "anova", { property: "x", groupsProperty: "zone" });
  exact("anova x by zone status 200", av.status, 200);
  const avGroups = new Map(av.body.result.groups.map((g) => [g.id, g]));
  exact("anova has 2 groups", av.body.result.k, 2);
  close("anova north mean 25.5", avGroups.get("north")?.mean, 25.5, 1e-12);
  close("anova south mean 75.5", avGroups.get("south")?.mean, 75.5, 1e-12);
  exact("anova north n 50", avGroups.get("north")?.n, 50);
  exact("anova south n 50", avGroups.get("south")?.n, 50);
  // independent F: SSB = 50*(25)^2*2 = 62500, SSW = 2*10412.5 = 20825, MSW = 20825/98
  const expectedF = 62500 / (20825 / 98);
  close("anova F matches independent computation (1e-9)", av.body.result.f, expectedF, 1e-9);
  check("anova F exceeds the guidance threshold of 4", av.body.result.f > 4, `F ${av.body.result.f}`);
  check("anova note states no p-value honestly", /No p-value is computed/.test(av.body.result.note), av.body.result.note);
  close("anova SS between 62500", av.body.result.ssBetween, 62500, 1e-9);
  close("anova SS within 20825", av.body.result.ssWithin, 20825, 1e-9);

  // 11. verbatim error handling
  const e1 = await statsOp(dsId, "profile", { property: "nope" });
  exact("unknown property status 400", e1.status, 400);
  check("unknown property error names the property verbatim", /property "nope" not found/.test(e1.body.error ?? ""), e1.body.error);
  check("unknown property error lists real available properties", /available properties: .*\bx\b/.test(e1.body.error ?? "") && (e1.body.error ?? "").includes("zone") && (e1.body.error ?? "").includes("mixed"), e1.body.error);

  const e2 = await statsOp(dsId, "histogram", { property: "cat" });
  exact("categorical histogram status 400", e2.status, 400);
  check("categorical histogram rejected verbatim", (e2.body.error ?? "").includes('property "cat" is categorical') && (e2.body.error ?? "").includes("histogram needs a numeric property"), e2.body.error);

  const e2b = await statsOp(dsId, "histogram", { property: "flag" });
  check("boolean histogram rejected verbatim", e2b.status === 400 && (e2b.body.error ?? "").includes('property "flag" is boolean'), e2b.body.error);

  const e3 = await statsOp(dsId, "outliers", { property: "cat" });
  check("categorical outliers rejected verbatim", e3.status === 400 && (e3.body.error ?? "").includes('property "cat" has no numeric values'), e3.body.error);

  const e4 = await statsOp(dsId, "anova", { property: "x" });
  check("anova without groupsProperty rejected verbatim", e4.status === 400 && (e4.body.error ?? "").includes('"groupsProperty"'), e4.body.error);

  const e5 = await statsOp(dsId, "anova", { property: "x", groupsProperty: "nope" });
  check("anova unknown groupsProperty rejected verbatim", e5.status === 400 && (e5.body.error ?? "").includes('property "nope" (groupsProperty) not found'), e5.body.error);

  const e6 = await statsOp("does-not-exist-000", "profile", { property: "x" });
  exact("unknown dataset status 404", e6.status, 404);
  check("unknown dataset error verbatim", (e6.body.error ?? "").includes('dataset "does-not-exist-000" not found'), e6.body.error);

  const e7 = await statsOp(dsId, "bogus", {});
  check("unknown operation rejected verbatim", e7.status === 400 && (e7.body.error ?? "").includes("operation must be one of profile, histogram, correlation, outliers, anova"), e7.body.error);

  const e8 = await statsOp(dsId, "histogram", { property: "x", bins: 0 });
  check("bins out of range rejected verbatim", e8.status === 400 && (e8.body.error ?? "").includes("bins must be an integer between 1 and 500"), e8.body.error);

  const e9 = await statsOp(dsId, "histogram", { property: "x", bins: 2.5 });
  check("non-integer bins rejected verbatim", e9.status === 400 && (e9.body.error ?? "").includes("bins must be an integer between 1 and 500"), e9.body.error);

  const e10 = await statsOp(dsId, "correlation", { propertyX: "x" });
  check("half pair correlation rejected verbatim", e10.status === 400 && (e10.body.error ?? "").includes("needs both propertyX and propertyY"), e10.body.error);

  const e11 = await statsOp(dsId, "outliers", { property: "x", threshold: -1 });
  check("negative threshold rejected verbatim", e11.status === 400 && (e11.body.error ?? "").includes("threshold must be a positive finite number"), e11.body.error);

  // 12. summary
  console.log("");
  console.log(`verify-stats: ${pass} passed, ${fail} failed out of ${pass + fail} checks`);
  if (fail > 0) {
    console.log("failures:");
    for (const f of failures) console.log(`  ${f}`);
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(`verify-stats crashed: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
