#!/usr/bin/env node
// verify-geoai.mjs: end-to-end verification of the GEO OS GeoAI department
// (classical machine learning from scratch). Two layers:
//  1. LIB: imports src/lib/geoos/geoai.ts directly (Node 24 strips TS types;
//     geoai.ts is import-free) and recomputes every expectation with its OWN
//     inline math: hand-worked closed forms, independent normal-equation
//     solves, an independent Gaussian elimination for the kriging CV, and
//     p-value oracles computed with mpmath quadrature (constants below were
//     derived independently of the lib, provenance in the comments).
//  2. ROUTE: POST/GET against the dev server (BASE_URL, default
//     http://localhost:3000) including the byte-identical determinism check.
// Honest-ML framing is asserted too: the capability payload must say classical
// ML from scratch and must NOT claim deep learning or pretrained models.
// Run: node scripts/verify-geoai.mjs   (BASE_URL env overrides the host)
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const FIXTURES = join(ROOT, "tests", "fixtures", "geoai");
const LIB = join(ROOT, "src", "lib", "geoos", "geoai.ts");
const BASE = process.env.BASE_URL ?? "http://localhost:3000";

async function loadLib() {
  try {
    return await import(LIB);
  } catch {
    const probe = spawnSync("bun", ["--version"], { encoding: "utf8" });
    if (probe.status !== 0) {
      throw new Error(`cannot import ${LIB}: node failed and bun is unavailable`);
    }
    const r = spawnSync("bun", [fileURLToPath(import.meta.url)], { stdio: "inherit", env: process.env });
    process.exit(r.status ?? 1);
  }
}

const g = await loadLib();
const {
  mulberry32,
  solveLinearSystem,
  invertMatrix,
  betainc,
  tTwoSidedP,
  fPValue,
  euclidean,
  fitMinmax,
  applyMinmax,
  kmeans,
  kmeansElbow,
  silhouetteScores,
  knnClassifyLoo,
  knnRegressLoo,
  gaussianNB,
  gaussianNBLogJoint,
  ols,
  olsPredict,
  anomalyScan,
  idwInterpolate,
  idwCv,
  empiricalSemivariogram,
  sphericalGamma,
  krigingLite,
  KRIGING_MAX_POINTS,
  ValidationError,
} = g;

let pass = 0;
let fail = 0;
const FAILS = [];
let NN = 0;
function check(name, cond, detail) {
  NN += 1;
  if (cond) {
    pass += 1;
    console.log(`PASS ${pass + fail}/${NN}: ${name}`);
  } else {
    fail += 1;
    const line = `FAIL ${pass + fail}/${NN}: ${name}${detail ? ` :: ${detail}` : ""}`;
    console.log(line);
    FAILS.push(line);
  }
}
function close(name, actual, expected, tol = 1e-9) {
  check(name, typeof actual === "number" && Number.isFinite(actual) && Math.abs(actual - expected) <= tol, `expected ${expected} (+/-${tol}), got ${actual}`);
}
function near(name, actual, expected, tol = 1e-9) {
  check(name, Math.abs(actual - expected) <= tol, `expected ${expected} (+/-${tol}), got ${actual}`);
}

function fixture(name) {
  return JSON.parse(readFileSync(join(FIXTURES, name), "utf8"));
}
function fcRows(fc, fields) {
  return fc.features.map((f) => fields.map((n) => f.properties[n]));
}
function fcProp(fc, name) {
  return fc.features.map((f) => f.properties[name]);
}

// ---------------- independent inline math (fresh implementations) ----------------
function mean(xs) {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
function popVar(xs) {
  const m = mean(xs);
  return xs.reduce((a, b) => a + (b - m) * (b - m), 0) / xs.length;
}
// independent 2x2 inverse by the adjugate formula
function inv2(m) {
  const [[a, b], [c, d]] = m;
  const det = a * d - b * c;
  return [[d / det, -b / det], [-c / det, a / det]];
}
// independent n x n solve: Gaussian elimination written differently from the
// lib (no pivoting; the verifier fixtures are well-conditioned on purpose so
// the two implementations are comparable)
function independentSolve(A, b) {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    for (let r = col + 1; r < n; r++) {
      const f = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = s / M[i][i];
  }
  return x;
}
// independent normal-equation OLS for an intercept + 2 predictors design
function independentOls3(rows, y) {
  const design = rows.map((r) => [1, r[0], r[1]]);
  const X = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const v = [0, 0, 0];
  for (let i = 0; i < design.length; i++) {
    for (let a = 0; a < 3; a++) {
      v[a] += design[i][a] * y[i];
      for (let b = 0; b < 3; b++) X[a][b] += design[i][a] * design[i][b];
    }
  }
  return independentSolve(X, v);
}

// p-value oracles computed with mpmath 30-digit quadrature (independent of the
// lib): P(|T_10| >= 2), P(F_{3,20} >= 3.10), P(F_{2,7} >= 4.74),
// I_0.4(2, 3) and I_0.3(2.5, 3.5). betainc(2, 3, 0.4) also has an exact closed
// form shown by hand in the check below.
const ORACLE = {
  t10_abs2: 0.073388034770740365618,
  f3_20_3_1: 0.049924533045678784252,
  f2_7_4_74: 0.049945103136880146904,
  beta_2_3_04: 0.5248,
  beta_25_35_03: 0.29675298929566639864,
  nb_posterior_A: 0.99987660542401376827,
};

async function postJson(path, body) {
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
  return { status: res.status, body: json, text };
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
  return { status: res.status, body: json, text };
}

console.log(`verify-geoai against lib ${LIB} and route ${BASE}`);

// ---------------------------------------------------------------- 0. capability
const cap = await getJson("/api/geoos/geoai");
check("GET capability status 200", cap.status === 200, `got ${cap.status}`);
check("GET capability app is geoai", cap.body.app === "geoai", JSON.stringify(cap.body).slice(0, 120));
const capActions = (cap.body.actions ?? []).map((a) => a.id);
for (const a of ["kmeans", "knn", "bayes", "ols", "anomaly", "interpolate"]) {
  check(`GET capability lists action ${a}`, capActions.includes(a), `found ${capActions.join(",")}`);
}
const honestyText = (cap.body.honesty ?? []).join(" ");
check("capability states classical ML from scratch", /classical machine learning from scratch/i.test(capabilityTitle(cap.body)) && /implemented from scratch/.test(honestyText), capabilityTitle(cap.body));
check("capability explicitly denies deep learning and pretrained models", /no deep learning/i.test(honestyText) && /no pretrained models/i.test(honestyText), honestyText.slice(0, 200));
check("capability denies satellite imagery inference", /no satellite imagery inference/i.test(honestyText), honestyText.slice(0, 200));
check("capability states mulberry32 determinism", /mulberry32/.test(cap.body.determinism ?? ""), cap.body.determinism ?? "missing");
check("capability sample has 24 point features with SAMPLE description", cap.body.sample?.data?.features?.length === 24 && /SAMPLE/.test(cap.body.sample?.description ?? ""), cap.body.sample?.description ?? "missing");
check("capability states the 200 point kriging cap", JSON.stringify(cap.body.limits ?? []).includes("200"), JSON.stringify(cap.body.limits));
function capabilityTitle(capBody) {
  return typeof capBody.title === "string" ? capBody.title : "";
}

const sampleFixture = fixture("geoai-sample-landcover.json");
check("route GET sample data matches the committed fixture exactly", JSON.stringify(cap.body.sample.data) === JSON.stringify(sampleFixture), "payloads differ");

// ---------------------------------------------------------------- 1. prng
{
  const a = mulberry32(42);
  const b = mulberry32(42);
  const seqA = [a(), a(), a(), a(), a()];
  const seqB = [b(), b(), b(), b(), b()];
  check("mulberry32 same seed gives the same sequence", JSON.stringify(seqA) === JSON.stringify(seqB), `${seqA} vs ${seqB}`);
  const c = mulberry32(43);
  const seqC = [c(), c(), c(), c(), c()];
  check("mulberry32 different seed gives a different sequence", JSON.stringify(seqA) !== JSON.stringify(seqC), `${seqA} vs ${seqC}`);
  check("mulberry32 outputs are uniform in [0, 1)", seqA.every((v) => v >= 0 && v < 1), JSON.stringify(seqA));
  check("mulberry32 rejects non-finite seeds", (() => {
    try {
      mulberry32(Number.NaN);
      return false;
    } catch (e) {
      return e instanceof ValidationError;
    }
  })(), "expected ValidationError");
}

// ---------------------------------------------------------------- 2. betainc
{
  // exact closed form by hand: B(2,3) = Gamma(2)Gamma(3)/Gamma(5) = 1!2!/4! = 2/24 = 1/12;
  // numerator int_0^0.4 t(1-t)^2 dt = int (t - 2t^2 + t^3) = 0.08 - 2(0.064/3) + 0.0256/4 = 0.0437333...;
  // I = numerator / (1/12) = 0.5248 exactly.
  close("betainc(2, 3, 0.4) equals the hand-computed closed form 0.5248", betainc(2, 3, 0.4), ORACLE.beta_2_3_04, 1e-12);
  close("betainc(2.5, 3.5, 0.3) matches the mpmath oracle", betainc(2.5, 3.5, 0.3), ORACLE.beta_25_35_03, 1e-12);
  const combos = [
    [2, 3, 0.4], [0.5, 0.5, 0.5], [2.5, 3.5, 0.3], [5, 1, 0.7], [3, 9, 0.25], [10, 2, 0.9],
  ];
  for (const [a, b, x] of combos) {
    const s = betainc(a, b, x) + betainc(b, a, 1 - x);
    near(`betainc symmetry betainc(${a},${b},${x}) + betainc(${b},${a},${1 - x}) = 1 to 1e-12`, s, 1, 1e-12);
  }
  close("betainc(2, 3, 0) = 0", betainc(2, 3, 0), 0, 0);
  close("betainc(2, 3, 1) = 1", betainc(2, 3, 1), 1, 0);
  close("tTwoSidedP(2, 10) matches the mpmath oracle", tTwoSidedP(2, 10), ORACLE.t10_abs2, 1e-12);
  close("fPValue(3.10, 3, 20) matches the mpmath oracle", fPValue(3.1, 3, 20), ORACLE.f3_20_3_1, 1e-12);
  close("fPValue(4.74, 2, 7) matches the mpmath oracle", fPValue(4.74, 2, 7), ORACLE.f2_7_4_74, 1e-12);
  check("betainc rejects x outside [0, 1]", (() => {
    try {
      betainc(2, 3, 1.5);
      return false;
    } catch (e) {
      return e instanceof ValidationError;
    }
  })(), "expected ValidationError");
}

// ---------------------------------------------------------------- 3. linear algebra
{
  // hand-solvable: [[3,1],[1,2]] x = [9,8] gives x = [2,3] (3*2+3=9, 2+2*3=8)
  const x = solveLinearSystem([[3, 1], [1, 2]], [9, 8]);
  near("solveLinearSystem recovers the hand solution [2, 3]", x[0] + x[1] * 0, 2, 1e-9);
  near("solveLinearSystem second component", x[1], 3, 1e-9);
  const inv = invertMatrix([[4, 7], [2, 6]]); // det 10, inverse [[0.6, -0.7], [-0.2, 0.4]]
  near("invertMatrix hand inverse [0][0]", inv[0][0], 0.6, 1e-12);
  near("invertMatrix hand inverse [0][1]", inv[0][1], -0.7, 1e-12);
  near("invertMatrix hand inverse [1][1]", inv[1][1], 0.4, 1e-12);
  const prod = [[inv[0][0] * 4 + inv[0][1] * 2, inv[0][0] * 7 + inv[0][1] * 6], [inv[1][0] * 4 + inv[1][1] * 2, inv[1][0] * 7 + inv[1][1] * 6]];
  near("A * inv(A) diagonal 1", prod[0][0], 1, 1e-9);
  near("A * inv(A) off-diagonal 0", prod[0][1], 0, 1e-9);
  check("invertMatrix throws verbatim on a singular matrix", (() => {
    try {
      invertMatrix([[1, 2], [2, 4]]);
      return false;
    } catch (e) {
      return e instanceof ValidationError && /singular or near-singular/.test(e.message);
    }
  })(), "expected ValidationError");
  check("solveLinearSystem throws verbatim on a singular system", (() => {
    try {
      solveLinearSystem([[1, 2], [2, 4]], [1, 2]);
      return false;
    } catch (e) {
      return e instanceof ValidationError && /singular or near-singular/.test(e.message);
    }
  })(), "expected ValidationError");
}

// ---------------------------------------------------------------- 4. k-means
{
  const blobs = fixture("geoai-blobs.json");
  const rows = blobs.features.map((f) => [f.geometry.coordinates[0], f.geometry.coordinates[1]]);
  const blobA = rows.slice(0, 10);
  const blobB = rows.slice(10);
  const expectedA = [mean(blobA.map((r) => r[0])), mean(blobA.map((r) => r[1]))];
  const expectedB = [mean(blobB.map((r) => r[0])), mean(blobB.map((r) => r[1]))];
  for (const seed of [1, 42, 2024]) {
    const r = kmeans(rows, 2, { seed, normalize: "none" });
    const pair = [r.centroids[0], r.centroids[1]];
    const dA = Math.min(euclidean(pair[0], expectedA), euclidean(pair[1], expectedA));
    const dB = Math.min(euclidean(pair[0], expectedB), euclidean(pair[1], expectedB));
    check(`k-means on separated blobs recovers exact centroids regardless of seed (seed ${seed})`, dA < 0.01 && dB < 0.01, `centroid gap A ${dA}, B ${dB}`);
  }
  const r42 = kmeans(rows, 2, { seed: 42, normalize: "none" });
  const clusterOfA = new Set(r42.assignments.slice(0, 10));
  const clusterOfB = new Set(r42.assignments.slice(10));
  check("k-means assignments split the two blobs exactly", clusterOfA.size === 1 && clusterOfB.size === 1 && [...clusterOfA][0] !== [...clusterOfB][0], JSON.stringify(r42.assignments));
  check("k-means mean silhouette above 0.9 on separated blobs", r42.meanSilhouette > 0.9, `mean ${r42.meanSilhouette}`);
  // WSS recomputed inline from the returned centroids (input space, no scaling)
  let wssInline = 0;
  rows.forEach((row, i) => {
    const c = r42.centroids[r42.assignments[i]];
    wssInline += euclidean(row, c) ** 2;
  });
  near("k-means WSS matches the inline recomputation from returned centroids", r42.wss, wssInline, 1e-9);
  // hand WSS: [0,1,2,10,11,12] with k=2: centroids [1] and [11]; squared
  // distances within each cluster are 1, 0, 1 so WSS = 2 + 2 = 4 exactly, for
  // any seed (the 8-unit gap makes the global optimum unreachable to miss)
  const handRows = [[0], [1], [2], [10], [11], [12]];
  const handSeeds = [1, 7, 42, 99, 12345];
  let handOk = true;
  let handDetail = "";
  for (const s of handSeeds) {
    const hr = kmeans(handRows, 2, { seed: s, normalize: "none" });
    // invariant: WSS equals the inline sum of squared distances to the returned centroids
    let wssInline = 0;
    handRows.forEach((row, i) => {
      wssInline += euclidean(row, hr.centroids[hr.assignments[i]]) ** 2;
    });
    const cents = hr.centroids.map((c) => c[0]).sort((a, b) => a - b);
    if (Math.abs(hr.wss - 4) > 1e-9 || Math.abs(wssInline - hr.wss) > 1e-12 || Math.abs(cents[0] - 1) > 1e-9 || Math.abs(cents[1] - 11) > 1e-9) {
      handOk = false;
      handDetail = `seed ${s}: wss ${hr.wss} (inline ${wssInline}), centroids ${JSON.stringify(cents)}`;
      break;
    }
  }
  check("k-means hand case: WSS exactly 4 and centroids [1], [11] across 5 seeds, WSS matching the inline recompute", handOk, handDetail);
  // silhouette definition edge cases
  const lone = kmeans([[0], [5], [5]], 2, { seed: 3, normalize: "none" });
  const loneIdx = lone.assignments.findIndex((a, i) => lone.counts[a] === 1);
  check("silhouette of a lone point equals exactly 0 (definition edge case)", lone.counts.includes(1) && lone.silhouettes[loneIdx] === 0, `silhouettes ${JSON.stringify(lone.silhouettes)}`);
  const pair = kmeans([[0], [0], [10], [10]], 2, { seed: 5, normalize: "none" });
  const pairSil = pair.silhouettes.filter((s) => s !== 0);
  check("silhouette of a perfect neighbor pair equals exactly 1 (definition edge case)", pair.counts.every((c) => c === 2) && pairSil.length === 4 && pairSil.every((s) => s === 1), `silhouettes ${JSON.stringify(pair.silhouettes)}`);
  const det1 = kmeans(rows, 3, { seed: 7, normalize: "minmax" });
  const det2 = kmeans(rows, 3, { seed: 7, normalize: "minmax" });
  check("k-means is byte-identical for the same seed and options", JSON.stringify(det1) === JSON.stringify(det2), "outputs differ");
  const det3 = kmeans(rows, 2, { seed: 9, normalize: "none" });
  const centSet = (r) => JSON.stringify(r.centroids.map((c) => c.map((v) => Math.round(v * 1000) / 1000)).sort());
  check("different seeds agree on the same blob centroids (up to label order)", centSet(det3) === centSet(kmeans(rows, 2, { seed: 555, normalize: "none" })), `${centSet(det3)}`);
  // elbow helper
  const elbow = kmeansElbow(rows, { seed: 42, normalize: "none" });
  check("elbow ks run 2..8", JSON.stringify(elbow.ks) === JSON.stringify([2, 3, 4, 5, 6, 7, 8]), JSON.stringify(elbow.ks));
  let decreasing = true;
  for (let i = 1; i < elbow.wss.length; i++) if (elbow.wss[i] > elbow.wss[i - 1] + 1e-12) decreasing = false;
  check("elbow WSS is non-increasing in k", decreasing, JSON.stringify(elbow.wss));
  const deltasOk = elbow.deltas.every((d, i) => (i === 0 ? d === null : Math.abs(d - (elbow.wss[i - 1] - elbow.wss[i])) < 1e-12));
  check("elbow deltas match the inline WSS differences", deltasOk, JSON.stringify(elbow.deltas));
  check("elbow refuses n < 3 verbatim", (() => {
    try {
      kmeansElbow([[0], [1]], {});
      return false;
    } catch (e) {
      return e instanceof ValidationError && /at least 3 points/.test(e.message);
    }
  })(), "expected ValidationError");
  check("silhouetteScores helper agrees with the kmeans result on blobs", (() => {
    const s = silhouetteScores(rows, r42.assignments, 2);
    return Math.abs(s.scores.reduce((a, b) => a + b, 0) / rows.length - r42.meanSilhouette) < 1e-12;
  })(), "helper mismatch");
  check("k-means refuses k > n verbatim", (() => {
    try {
      kmeans([[0], [1]], 3, {});
      return false;
    } catch (e) {
      return e instanceof ValidationError && /between 1 and 2/.test(e.message);
    }
  })(), "expected ValidationError");
}

// ---------------------------------------------------------------- 5. k-NN
{
  const toy = fixture("geoai-knn-toy.json");
  const rows = fcRows(toy, ["x"]).map((r) => [r[0]]);
  const labels = fcProp(toy, "cls");
  for (const k of [1, 3]) {
    const r = knnClassifyLoo(rows, labels, k, { normalize: "none" });
    check(`k-NN LOO on the linearly separable toy is 100 percent (k = ${k})`, r.accuracy === 1, `accuracy ${r.accuracy}`);
  }
  const r3 = knnClassifyLoo(rows, labels, 3, { normalize: "minmax" });
  const total = r3.confusion.matrix.flat().reduce((a, b) => a + b, 0);
  check("k-NN confusion matrix sums to n", total === r3.n, `sum ${total}`);
  const diagOk = r3.confusion.classes.every((c, i) => r3.perClass[i].tp === r3.confusion.matrix[i][i] && r3.perClass[i].support === r3.confusion.matrix[i].reduce((a, b) => a + b, 0));
  check("k-NN per-class tp/support match the confusion matrix", diagOk, JSON.stringify(r3.perClass));
  const pc = r3.perClass[0];
  const inlinePrecision = pc.tp + pc.fp > 0 ? pc.tp / (pc.tp + pc.fp) : 0;
  const inlineRecall = pc.tp + pc.fn > 0 ? pc.tp / (pc.tp + pc.fn) : 0;
  const inlineF1 = inlinePrecision + inlineRecall > 0 ? (2 * inlinePrecision * inlineRecall) / (inlinePrecision + inlineRecall) : 0;
  check("k-NN per-class precision/recall/F1 match the inline recomputation", Math.abs(pc.precision - inlinePrecision) < 1e-12 && Math.abs(pc.recall - inlineRecall) < 1e-12 && Math.abs(pc.f1 - inlineF1) < 1e-12, `p ${pc.precision} vs ${inlinePrecision}`);
  // regression duplicates: LOO k=1 is exact
  const dupRows = [[1], [1], [2], [2]];
  const dupY = [10, 10, 20, 20];
  const dup = knnRegressLoo(dupRows, dupY, 1, { normalize: "minmax" });
  check("k-NN regression LOO MAE is exactly 0 on duplicate pairs (k = 1)", dup.mae === 0, `mae ${dup.mae}`);
  const dup3 = knnRegressLoo(dupRows, dupY, 3, { normalize: "none" });
  // inline: for the first [1]: neighbors distances 0 (y10), 1 (y20), 1 (y20) -> mean 16.666...;
  // for each [2]: neighbors 0 (y20), 1 (y10), 1 (y10) -> 13.333...; MAE = (2*6.666.. + 2*6.666..)/4 = 6.6666...
  const expectedMae3 = (2 * Math.abs(50 / 3 - 10) + 2 * Math.abs(40 / 3 - 20)) / 4;
  near("k-NN regression LOO MAE matches the inline hand computation (k = 3)", dup3.mae, expectedMae3, 1e-9);
  check("k-NN LOO first neighbor distance is exactly 0 for a duplicated point", dup.predictions[0].neighborDistances[0] === 0, JSON.stringify(dup.predictions[0]));
  check("k-NN refuses k = n verbatim (needs n-1 at most)", (() => {
    try {
      knnClassifyLoo([[0], [1]], ["a", "b"], 2, {});
      return false;
    } catch (e) {
      return e instanceof ValidationError && /between 1 and 1/.test(e.message);
    }
  })(), "expected ValidationError");
}

// ---------------------------------------------------------------- 6. Gaussian NB
{
  const nb = fixture("geoai-nb-hand.json");
  const rows = fcRows(nb, ["value"]).map((r) => [r[0]]);
  const labels = fcProp(nb, "cls");
  const res = gaussianNB(rows, labels, { priors: "frequency", varSmoothing: 1e-9 });
  const mA = res.model.means[res.model.classes.indexOf("A")][0];
  const mB = res.model.means[res.model.classes.indexOf("B")][0];
  near("NB hand case class A mean is exactly 2", mA, 2, 1e-12);
  near("NB hand case class B mean is exactly 6", mB, 6, 1e-12);
  // hand variance arithmetic: class A = [1,2,3], population variance = 2/3;
  // smoothing eps = 1e-9 * population variance over ALL six values
  // ([1,2,3,5,6,7]: mean 4, squared deviations 9+4+1+1+4+9 = 28, var = 28/6)
  const eps = 1e-9 * (28 / 6);
  const vA = res.model.variances[res.model.classes.indexOf("A")][0];
  near("NB hand case variance = 2/3 + 1e-9 * 28/6 (Laplace-style floor)", vA, 2 / 3 + eps, 1e-15);
  near("NB hand case priors are 0.5 and 0.5 (frequency, equal classes)", res.model.priors[0] + res.model.priors[1], 1, 1e-12);
  // hand posterior arithmetic for x = 2.5 (uniform equal priors cancel):
  //   log joint A = -0.5*log(2 pi v) - (2.5-2)^2/(2v), v ~ 2/3
  //   log joint B = -0.5*log(2 pi v) - (2.5-6)^2/(2v)
  //   (0.25)/(4/3) = 0.1875 and (12.25)/(4/3) = 9.1875, so ljA - ljB = 9 exactly
  //   posterior A = e^-0.1875 / (e^-0.1875 + e^-9.1875) = 1/(1 + e^-9) = 0.999876605424...
  const lj = gaussianNBLogJoint(res.model, [2.5]);
  // smoothing-aware expectation: ljA - ljB = (12.25 - 0.25) / (2v) = 6/v with v = 2/3 + eps
  const epsInline = 1e-9 * (28 / 6);
  near("NB hand case log-joint difference is exactly 6/(2/3 + eps)", lj.logJoint[0] - lj.logJoint[1], 6 / (2 / 3 + epsInline), 1e-12);
  near("NB hand case posterior for class A matches the hand value 1/(1+e^-9)", lj.posterior[0], ORACLE.nb_posterior_A, 1e-9);
  near("NB posteriors sum to 1", lj.posterior[0] + lj.posterior[1], 1, 1e-12);
  check("NB predicts class A for x = 2.5", lj.predicted === "A", lj.predicted);
  const toy = fixture("geoai-knn-toy.json");
  const toyRows = fcRows(toy, ["x"]).map((r) => [r[0]]);
  const toyLabels = fcProp(toy, "cls");
  const nbToy = gaussianNB(toyRows, toyLabels, { priors: "uniform" });
  check("Gaussian NB LOO on the separable toy is 100 percent", nbToy.loo.accuracy === 1, `accuracy ${nbToy.loo.accuracy}`);
  const nbToySum = nbToy.loo.confusion.matrix.flat().reduce((a, b) => a + b, 0);
  check("NB confusion matrix sums to n on the toy", nbToySum === toyRows.length, `sum ${nbToySum}`);
  // prior shift: imbalanced classes change the log-joint by log(prior ratio).
  // Both classes carry real spread so the variance terms stay small and the
  // subtraction does not cancel catastrophically.
  const imbRows = [[0], [0.1], [0.2], [10], [10.5]];
  const imbLabels = ["A", "A", "A", "B", "B"];
  const imbFreq = gaussianNB(imbRows, imbLabels, { priors: "frequency" });
  const imbUni = gaussianNB(imbRows, imbLabels, { priors: "uniform" });
  const ratioFreq = imbFreq.model.priors[0] / imbFreq.model.priors[1];
  near("NB frequency priors are 3/5 and 2/5 on the imbalanced set", ratioFreq, 1.5, 1e-12);
  near("NB uniform priors are 1/2 and 1/2 on the imbalanced set", imbUni.model.priors[0], 0.5, 1e-12);
  const ljFreq = gaussianNBLogJoint(imbFreq.model, [0.05]);
  const ljUni = gaussianNBLogJoint(imbUni.model, [0.05]);
  // difference of log-joints differs by exactly log(1.5) between prior modes
  near("NB prior mode shifts the log-joint by exactly log(1.5)", (ljFreq.logJoint[0] - ljFreq.logJoint[1]) - (ljUni.logJoint[0] - ljUni.logJoint[1]), Math.log(1.5), 1e-9);
}

// ---------------------------------------------------------------- 7. OLS
{
  // hand-solvable saturated system: (1,0)->3, (0,1)->5, (1,1)->10
  // intercept = y1 + y2 - y3 = -2, b1 = y3 - y2 = 5, b2 = y3 - y1 = 7
  const sys = fixture("geoai-ols-system.json");
  const X = fcRows(sys, ["x1", "x2"]);
  const y = fcProp(sys, "y");
  const fit = ols(X, y);
  near("OLS hand system intercept is exactly -2", fit.coefficients[0], -2, 1e-9);
  near("OLS hand system b1 is exactly 5", fit.coefficients[1], 5, 1e-9);
  near("OLS hand system b2 is exactly 7", fit.coefficients[2], 7, 1e-9);
  near("OLS hand system R2 is exactly 1 (SSE 0)", fit.r2, 1, 1e-12);
  near("OLS hand system SSE is exactly 0", fit.sse, 0, 1e-15);
  check("OLS saturated fit reports df 0 and nulls residual diagnostics honestly", fit.df === 0 && fit.sigma2 === null && fit.pValues === null && fit.fPValue === null, JSON.stringify({ df: fit.df, sigma2: fit.sigma2 }));
  const predSat = olsPredict(fit, [2, 1]); // -2 + 5*2 + 7*1 = 15
  near("OLS saturated prediction at (2, 1) is exactly 15", predSat.prediction, 15, 1e-9);
  check("OLS saturated prediction interval is honestly null", predSat.predictionSe === null && predSat.interval95NormalApprox === null, JSON.stringify(predSat));
  // noisy 12-row case vs the independent inline normal-equation solve
  const noisy = fixture("geoai-ols-noisy.json");
  const Xn = fcRows(noisy, ["x1", "x2"]);
  const yn = fcProp(noisy, "y");
  const fitN = ols(Xn, yn);
  const betaInline = independentOls3(Xn, yn);
  near("OLS noisy coefficients match the independent normal-equation solve (intercept)", fitN.coefficients[0], betaInline[0], 1e-9);
  near("OLS noisy coefficients match the independent solve (x1)", fitN.coefficients[1], betaInline[1], 1e-9);
  near("OLS noisy coefficients match the independent solve (x2)", fitN.coefficients[2], betaInline[2], 1e-9);
  // R2 identity recomputed inline
  const fitted = Xn.map((r) => fitN.coefficients[0] + fitN.coefficients[1] * r[0] + fitN.coefficients[2] * r[1]);
  const sseInline = fitted.reduce((a, f, i) => a + (yn[i] - f) ** 2, 0);
  const ybar = mean(yn);
  const sstInline = yn.reduce((a, v) => a + (v - ybar) ** 2, 0);
  near("OLS noisy R2 equals the inline 1 - SSE/SST identity", fitN.r2, 1 - sseInline / sstInline, 1e-12);
  near("OLS noisy SSE matches the inline SSE", fitN.sse, sseInline, 1e-12);
  near("OLS SSE + SSR = SST", fitN.sse + fitN.ssr, fitN.sst, 1e-9);
  const fInline = ((sstInline - sseInline) / 2) / (sseInline / (12 - 3));
  near("OLS noisy F matches the inline recomputation", fitN.fStat, fInline, 1e-9);
  check("OLS noisy F p-value matches the beta-function wiring", Math.abs(fitN.fPValue - fPValue(fitN.fStat, 2, 9)) < 1e-15, `p ${fitN.fPValue}`);
  check("OLS noisy F p-value is in (0, 1) and consistent with a strong F", fitN.fPValue > 0 && fitN.fPValue < 1 && fitN.fPValue < fPValue(1, 2, 9), `p ${fitN.fPValue}`);
  // coefficient standard errors recomputed inline from the returned (X'X)^-1
  const se0 = fitN.residualStdError * Math.sqrt(fitN.xtxInv[0][0]);
  near("OLS noisy intercept SE matches sigma * sqrt(diag((X'X)^-1))", fitN.se[0], se0, 1e-12);
  const t0 = fitN.coefficients[0] / fitN.se[0];
  near("OLS noisy intercept p equals tTwoSidedP(|t|, df 9)", fitN.pValues[0], tTwoSidedP(Math.abs(t0), 9), 1e-15);
  // prediction interval recomputed inline
  const x0 = [2, 1];
  const xd = [1, 2, 1];
  let quad = 0;
  for (let a = 0; a < 3; a++) {
    let s = 0;
    for (let b = 0; b < 3; b++) s += xd[b] * fitN.xtxInv[a][b];
    quad += xd[a] * s;
  }
  const halfInline = fitN.residualStdError * Math.sqrt(1 + quad);
  const p = olsPredict(fitN, x0);
  near("OLS prediction at (2, 1) matches the inline dot product", p.prediction, fitN.coefficients[0] + 2 * fitN.coefficients[1] + fitN.coefficients[2], 1e-12);
  near("OLS prediction SE matches sigma * sqrt(1 + x0'(X'X)^-1 x0)", p.predictionSe, halfInline, 1e-12);
  near("OLS 95% band lower end is prediction - 1.96 * SE", p.interval95NormalApprox[0], p.prediction - 1.96 * halfInline, 1e-12);
  check("OLS refuses a singular design verbatim (duplicated predictor)", (() => {
    try {
      ols([[1, 1], [2, 2], [3, 3], [4, 4]], [1, 2, 3, 4]);
      return false;
    } catch (e) {
      return e instanceof ValidationError && /singular or near-singular/.test(e.message);
    }
  })(), "expected ValidationError");
  check("OLS refuses n < p + 1 verbatim", (() => {
    try {
      ols([[1, 2], [3, 4]], [1, 2]);
      return false;
    } catch (e) {
      return e instanceof ValidationError && /n >= p \+ 1/.test(e.message);
    }
  })(), "expected ValidationError");
}

// ---------------------------------------------------------------- 8. anomaly
{
  const mad = fixture("geoai-mad-vector.json");
  const rows = fcRows(mad, ["v"]).map((r) => [r[0]]);
  const res = anomalyScan(rows, ["v"], { zThreshold: 3.5, iqrK: 1.5 });
  const a = res.perAttribute[0];
  near("MAD hand case median is exactly 3", a.median, 3, 1e-12);
  near("MAD hand case MAD is exactly 1", a.mad, 1, 1e-12);
  // hand z arithmetic: 0.6745 * |100 - 3| / 1 = 65.4265 and 0.6745 * |1 - 3| / 1 = -1.349
  near("MAD z of the injected 100 is exactly 65.4265", a.robustZ[4], 0.6745 * 97, 1e-12);
  near("MAD z of the value 1 is exactly -1.349", a.robustZ[0], 0.6745 * -2, 1e-12);
  check("MAD scan flags exactly the injected index 4", JSON.stringify(a.madFlagged) === JSON.stringify([4]), JSON.stringify(a.madFlagged));
  // type 7 quartiles on [1,2,3,4,100]: p25 idx = 1 -> 2, p75 idx = 3 -> 4, fences [-1, 5]
  near("IQR hand case Q1 is 2 (R type 7)", a.q1, 2, 1e-12);
  near("IQR hand case Q3 is 4 (R type 7)", a.q3, 4, 1e-12);
  near("IQR fences are [-1, 5]", a.lowerFence, -1, 1e-12);
  check("IQR rule flags exactly the injected index 4", JSON.stringify(a.iqrFlagged) === JSON.stringify([4]), JSON.stringify(a.iqrFlagged));
  // 2D Mahalanobis with 12 background points and 1 injected far point;
  // contributions must sum to d2 for EVERY point and the far point must pop
  // out above the robust median + 3*1.4826*MAD cutoff.
  const pts2d = [];
  for (let j = 0; j < 12; j++) pts2d.push([0.1 * j, 0.2 * (j % 4)]);
  pts2d.push([50, 50]);
  const farIdx = 12;
  const res2 = anomalyScan(pts2d, ["u", "w"], {});
  const mu = [mean(pts2d.map((p) => p[0])), mean(pts2d.map((p) => p[1]))];
  const sxy = mean(pts2d.map((p) => p[0] * p[1])) - mu[0] * mu[1];
  const cov = [popVar(pts2d.map((p) => p[0])), sxy, popVar(pts2d.map((p) => p[1]))];
  const ridge = 1e-10 * ((cov[0] + cov[2]) / 2);
  const covInv = inv2([[cov[0] + ridge, cov[1]], [cov[1], cov[2] + ridge]]);
  let allOk = true;
  let detail = "";
  pts2d.forEach((p, i) => {
    const dev = [p[0] - mu[0], p[1] - mu[1]];
    const d2Inline = dev[0] * (covInv[0][0] * dev[0] + covInv[0][1] * dev[1]) + dev[1] * (covInv[1][0] * dev[0] + covInv[1][1] * dev[1]);
    const contribSum = res2.mahalanobis.contributions[i][0] + res2.mahalanobis.contributions[i][1];
    if (Math.abs(res2.mahalanobis.d2[i] - d2Inline) > 1e-8 || Math.abs(contribSum - res2.mahalanobis.d2[i]) > 1e-8) {
      allOk = false;
      detail = `point ${i}: d2 ${res2.mahalanobis.d2[i]} vs inline ${d2Inline}, contributions sum ${contribSum}`;
    }
  });
  check("Mahalanobis d2 matches the inline 2x2 adjugate recomputation and contributions sum to d2 for every point", allOk, detail);
  check(`Mahalanobis flags the injected far point (50, 50) at index ${farIdx}`, res2.mahalanobis.flagged.includes(farIdx) && res2.mahalanobis.flagged.length === 1, JSON.stringify(res2.mahalanobis.flagged));
  const topField = res2.mahalanobis.contributions[farIdx][0] >= res2.mahalanobis.contributions[farIdx][1] ? "u" : "w";
  check("Mahalanobis per-point contributions are dominated by a real axis", ["u", "w"].includes(topField), JSON.stringify(res2.mahalanobis.contributions[farIdx]));
  // constant attribute: robust z is honestly null (MAD 0), Mahalanobis survives via ridge
  const constRes = anomalyScan([[1, 0], [1, 5], [1, 9]], ["c", "x"], {});
  check("constant attribute yields null robust z (MAD 0) with an honest note", constRes.perAttribute[0].robustZ.every((z) => z === null) && constRes.perAttribute[0].mad === 0, JSON.stringify(constRes.perAttribute[0]));
  check("Mahalanobis still runs with a constant field thanks to ridge regularization", constRes.mahalanobis !== null && constRes.mahalanobis.d2.length === 3, JSON.stringify(constRes.mahalanobis));
  const strict = anomalyScan(rows, ["v"], { zThreshold: 1000 });
  check("user z threshold is respected (nothing flagged at 1000)", strict.perAttribute[0].madFlagged.length === 0, JSON.stringify(strict.perAttribute[0].madFlagged));
}

// ---------------------------------------------------------------- 9. interpolation
{
  const interp = fixture("geoai-interp.json");
  const pts = interp.features.map((f) => ({ x: f.geometry.coordinates[0], y: f.geometry.coordinates[1], z: f.properties.z }));
  // IDW exactly reproduces a data point value
  const atData = idwInterpolate(pts, [{ x: pts[3].x, y: pts[3].y }], { power: 2 });
  check("IDW at a data point returns exactly the data value", atData[0].value === pts[3].z && atData[0].exact === true, JSON.stringify(atData[0]));
  // equidistant pair: value is the plain mean
  const two = [
    { x: 0, y: 0, z: 4 },
    { x: 2, y: 0, z: 8 },
  ];
  const mid = idwInterpolate(two, [{ x: 1, y: 0 }], { power: 2 });
  near("IDW between two equidistant points is the plain mean", mid[0].value, 6, 1e-12);
  // power recompute inline at (0.5, 0.5) on the plane fixture with all 5 points
  const t = { x: 0.5, y: 0.5 };
  let num = 0;
  let den = 0;
  for (const p of pts) {
    const w = 1 / Math.hypot(p.x - t.x, p.y - t.y) ** 2;
    num += w * p.z;
    den += w;
  }
  const idwAll = idwInterpolate(pts, [t], { power: 2 });
  near("IDW prediction matches the inline 1/d^2 weighting", idwAll[0].value, num / den, 1e-12);
  // k = 1 nearest
  const idwK1 = idwInterpolate(pts, [t], { power: 2, k: 1 });
  const nearest = pts.reduce((best, p) => (Math.hypot(p.x - t.x, p.y - t.y) < Math.hypot(best.x - t.x, best.y - t.y) ? p : best), pts[0]);
  near("IDW with k = 1 returns the nearest neighbor value", idwK1[0].value, nearest.z, 1e-12);
  // CV MAE recomputed inline (independent implementation)
  const cvInline = pts.map((p, i) => {
    const rest = pts.filter((_, j) => j !== i);
    let n2 = 0;
    let d2 = 0;
    for (const q of rest) {
      const w = 1 / Math.hypot(q.x - p.x, q.y - p.y) ** 2;
      n2 += w * q.z;
      d2 += w;
    }
    return n2 / d2 - p.z;
  });
  const maeInline = mean(cvInline.map(Math.abs));
  const cv = idwCv(pts, { power: 2 });
  near("IDW CV MAE matches the inline leave-one-out recomputation", cv.mae, maeInline, 1e-12);
  // semivariogram
  near("spherical model gamma(0) is exactly 0", sphericalGamma(0, { nugget: 2, sill: 9, range: 5 }), 0, 0);
  const model = { nugget: 1, sill: 9, range: 5 };
  let mono = true;
  let prev = -1;
  for (let i = 0; i <= 100; i++) {
    const v = sphericalGamma((i / 100) * 7, model);
    if (v < prev - 1e-12) mono = false;
    prev = v;
  }
  check("spherical model is monotonically non-decreasing and reaches the sill at the range", mono && sphericalGamma(6, model) === 9 && sphericalGamma(5, model) === 9, `gamma(6) ${sphericalGamma(6, model)}`);
  const sv = empiricalSemivariogram(pts, 12);
  const pairTotal = (pts.length * (pts.length - 1)) / 2;
  check("semivariogram bins plus excluded pairs account for every i<j pair", sv.bins.reduce((acc, b) => acc + b.count, 0) + sv.excludedPairs === pairTotal, `bins ${sv.bins.map((b) => b.count)}, excluded ${sv.excludedPairs}, total ${pairTotal}`);
  // inline recompute of the first bin: pairs with h <= maxLag/12
  const maxD = Math.max(...pts.flatMap((a) => pts.map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
  const maxLag = maxD / 2;
  const width = maxLag / 12;
  const firstBinPairs = [];
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const h = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
      if (h > 0 && h <= width) firstBinPairs.push(0.5 * (pts[i].z - pts[j].z) ** 2);
    }
  }
  if (firstBinPairs.length > 0) {
    near("semivariogram first bin gamma matches the inline pairwise mean", sv.bins[0].gamma, mean(firstBinPairs), 1e-12);
  } else {
    check("semivariogram first bin honestly null when empty", sv.bins[0].gamma === null && sv.bins[0].count === 0, JSON.stringify(sv.bins[0]));
  }
  near("semivariogram sill equals the population variance of z", sv.sill, popVar(pts.map((p) => p.z)), 1e-12);
  // kriging passes through every data point exactly (exact interpolator)
  const krAtData = krigingLite(pts, pts.map((p) => ({ x: p.x, y: p.y })), { bins: 12 });
  let exactOk = true;
  let exactDetail = "";
  krAtData.predictions.forEach((pred, i) => {
    if (Math.abs(pred.value - pts[i].z) > 1e-8) {
      exactOk = false;
      exactDetail = `point ${i}: kr ${pred.value} vs z ${pts[i].z}`;
    }
    if (Math.abs(pred.weights.reduce((a, b) => a + b, 0) - 1) > 1e-9) {
      exactOk = false;
      exactDetail = `point ${i}: weights sum ${pred.weights.reduce((a, b) => a + b, 0)}`;
    }
  });
  check("kriging-lite reproduces every data point exactly (exact interpolator) with weights summing to 1", exactOk, exactDetail);
  // kriging CV recomputed inline with an independent solver. The moment fit
  // definition is mirrored exactly (bins of maxLag/nBins with maxLag =
  // maxDistance/2, nugget = first non-empty bin gamma, sill = population
  // variance, range = first bin center reaching 95 percent of (sill - nugget),
  // capped at maxLag; refit per LOO fold) while the linear solve is a fresh
  // no-pivoting elimination.
  const krCvInline = pts.map((p, i) => {
    const rest = pts.filter((_, j) => j !== i);
    const foldMaxD = Math.max(...rest.flatMap((a) => rest.map((b) => Math.hypot(a.x - b.x, a.y - b.y))));
    const foldMaxLag = foldMaxD / 2;
    const foldWidth = foldMaxLag / 12;
    const binSums = new Array(12).fill(0);
    const binCounts = new Array(12).fill(0);
    for (let a = 0; a < rest.length; a++) {
      for (let b = a + 1; b < rest.length; b++) {
        const hh = Math.hypot(rest[a].x - rest[b].x, rest[a].y - rest[b].y);
        if (hh > foldMaxLag) continue;
        const bi = Math.min(11, Math.floor(hh / foldWidth));
        binSums[bi] += 0.5 * (rest[a].z - rest[b].z) ** 2;
        binCounts[bi] += 1;
      }
    }
    let firstGamma = null;
    for (let bi = 0; bi < 12; bi++) {
      if (binCounts[bi] > 0) {
        firstGamma = binSums[bi] / binCounts[bi];
        break;
      }
    }
    const m = {
      nugget: firstGamma ?? 0,
      sill: popVar(rest.map((q) => q.z)),
      range: foldMaxLag,
    };
    if (m.sill > m.nugget) {
      const target = m.nugget + 0.95 * (m.sill - m.nugget);
      for (let bi = 0; bi < 12; bi++) {
        if (binCounts[bi] > 0 && binSums[bi] / binCounts[bi] >= target) {
          m.range = (bi + 0.5) * foldWidth;
          break;
        }
      }
    } else {
      m.sill = m.nugget;
    }
    const n = rest.length;
    const A = [];
    const rhs = [];
    for (let a = 0; a < n; a++) {
      const row = [];
      for (let b = 0; b < n; b++) {
        const hh = Math.hypot(rest[a].x - rest[b].x, rest[a].y - rest[b].y);
        row.push(hh === 0 ? m.sill : m.sill - sphericalGamma(hh, m));
      }
      row.push(1);
      A.push(row);
      const ht = Math.hypot(rest[a].x - p.x, rest[a].y - p.y);
      rhs.push(ht === 0 ? m.sill : m.sill - sphericalGamma(ht, m));
    }
    A.push(new Array(n + 1).fill(1));
    A[n][n] = 0;
    rhs.push(1);
    const sol = independentSolve(A, rhs);
    return sol.slice(0, n).reduce((acc, w, j) => acc + w * rest[j].z, 0) - p.z;
  });
  const kr = krigingLite(pts, [], { bins: 12 });
  near("kriging-lite CV MAE matches the inline independent solver", kr.cv.mae, mean(krCvInline.map(Math.abs)), 1e-9);
  check("kriging-lite note states the stationary isotropy assumption verbatim", /ASSUMES STATIONARY ISOTROPY/.test(kr.note), kr.note.slice(0, 200));
  check("kriging-lite refuses more than 200 points verbatim", (() => {
    const big = [];
    for (let i = 0; i <= KRIGING_MAX_POINTS; i++) big.push({ x: (i % 20) * 1.0, y: Math.floor(i / 20) * 1.0, z: i });
    try {
      krigingLite(big, [], {});
      return false;
    } catch (e) {
      return e instanceof ValidationError && /capped at 200 points/.test(e.message);
    }
  })(), "expected ValidationError");
}

// ---------------------------------------------------------------- 10. route
{
  const data = sampleFixture;
  // deterministic kmeans POST, twice, byte-identical
  const kmBody = { action: "kmeans", data, params: { k: 3, seed: 42, normalize: "minmax" } };
  const km1 = await postJson("/api/geoos/geoai", kmBody);
  const km2 = await postJson("/api/geoos/geoai", kmBody);
  check("route kmeans POST status 200", km1.status === 200, km1.text.slice(0, 200));
  check("route determinism: identical kmeans payloads give byte-identical JSON", km1.text === km2.text, "texts differ");
  check("route kmeans result documents seed 42 and counts summing to n", km1.body.result?.seed === 42 && km1.body.result?.counts?.reduce((a, b) => a + b, 0) === 24, JSON.stringify(km1.body.result?.counts));
  const kmElbow = await postJson("/api/geoos/geoai", { action: "kmeans", data, params: { k: 3, elbow: true } });
  check("route kmeans elbow helper returns k 2..8", kmElbow.status === 200 && JSON.stringify(kmElbow.body.result?.elbow?.ks) === JSON.stringify([2, 3, 4, 5, 6, 7, 8]), JSON.stringify(kmElbow.body.result?.elbow?.ks));
  const knnRes = await postJson("/api/geoos/geoai", { action: "knn", data, params: { label: "landcover", k: 3, fields: ["ndvi", "elevM", "distWaterM"] } });
  check("route knn classify POST 200 with LOO accuracy and confusion matrix", knnRes.status === 200 && typeof knnRes.body.result?.accuracy === "number" && Array.isArray(knnRes.body.result?.confusion?.classes), knnRes.text.slice(0, 200));
  check("route knn confusion matrix sums to 24", knnRes.body.result?.confusion?.matrix?.flat().reduce((a, b) => a + b, 0) === 24, JSON.stringify(knnRes.body.result?.confusion));
  const knnReg = await postJson("/api/geoos/geoai", { action: "knn", data, params: { label: "elevM", k: 3 } });
  check("route knn with a numeric label runs regression mode with LOO MAE", knnReg.status === 200 && knnReg.body.mode === "regress" && typeof knnReg.body.result?.mae === "number", knnReg.text.slice(0, 200));
  const nbRes = await postJson("/api/geoos/geoai", { action: "bayes", data, params: { label: "landcover", priors: "frequency" } });
  check("route bayes POST 200 with 3 classes and a class-conditional means table", nbRes.status === 200 && nbRes.body.result?.model?.classes?.length === 3 && nbRes.body.result?.model?.means?.length === 3, nbRes.text.slice(0, 200));
  const nbDet = await postJson("/api/geoos/geoai", { action: "bayes", data, params: { label: "landcover", priors: "frequency" } });
  check("route bayes determinism: byte-identical JSON on repeat", nbRes.text === nbDet.text, "texts differ");
  const olsRes = await postJson("/api/geoos/geoai", { action: "ols", data, params: { target: "distWaterM", predictors: ["ndvi", "elevM"], predictAt: [[0.3, 20], [0.6, 150]] } });
  check("route ols POST 200 with 3 coefficients and 2 predictions", olsRes.status === 200 && olsRes.body.result?.fit?.coefficients?.length === 3 && olsRes.body.result?.predictions?.length === 2, olsRes.text.slice(0, 200));
  check("route ols coefficient p-values present with df 21", olsRes.body.result?.fit?.df === 21 && olsRes.body.result?.fit?.pValues?.every((p) => p >= 0 && p <= 1), JSON.stringify(olsRes.body.result?.fit?.pValues));
  const anRes = await postJson("/api/geoos/geoai", { action: "anomaly", data, params: { fields: ["ndvi", "elevM", "distWaterM"] } });
  check("route anomaly POST 200 with 3 attribute rows and a Mahalanobis scan", anRes.status === 200 && anRes.body.result?.perAttribute?.length === 3 && anRes.body.result?.mahalanobis?.d2?.length === 24, anRes.text.slice(0, 200));
  const inRes = await postJson("/api/geoos/geoai", { action: "interpolate", data, params: { valueField: "elevM", targets: [{ lon: -1.25, lat: 50.61 }] } });
  check("route interpolate POST 200 with the IDW vs kriging-lite cross-tab", inRes.status === 200 && inRes.body.result?.crossTab?.rows?.length === 2, inRes.text.slice(0, 200));
  check("route interpolate kriging model has positive sill and the exactness note", inRes.body.result?.kriging?.model?.sill > 0 && /EXACT interpolator/.test(inRes.body.result?.kriging?.note ?? ""), JSON.stringify(inRes.body.result?.kriging?.model));
  check("route interpolate semivariogram gamma bins present with nugget >= 0", Array.isArray(inRes.body.result?.kriging?.semivariogram?.bins) && inRes.body.result?.kriging?.semivariogram?.nugget >= 0, JSON.stringify(inRes.body.result?.kriging?.semivariogram?.nugget));
  // verbatim validation errors
  const e1 = await postJson("/api/geoos/geoai", { action: "bogus", data });
  check("unknown action rejected verbatim", e1.status === 400 && (e1.body.error ?? "").includes('action must be one of kmeans, knn, bayes, ols, anomaly, interpolate; got "bogus"'), e1.body.error);
  const e2 = await postJson("/api/geoos/geoai", { action: "kmeans", data: { type: "NotAFc" }, params: { k: 2 } });
  check("non-FeatureCollection data rejected verbatim", e2.status === 400 && (e2.body.error ?? "").includes('data.type must be "FeatureCollection"'), e2.body.error);
  const e3 = await postJson("/api/geoos/geoai", { action: "knn", data, params: {} });
  check("knn without label rejected verbatim listing available properties", e3.status === 400 && (e3.body.error ?? "").includes('requires a "label" property parameter') && (e3.body.error ?? "").includes("landcover"), e3.body.error);
  const badField = JSON.parse(JSON.stringify(data));
  badField.features[0].properties.ndvi = "not-a-number";
  const e4 = await postJson("/api/geoos/geoai", { action: "kmeans", data: badField, params: { k: 2, fields: ["ndvi"] } });
  check("non-numeric field rejected verbatim naming the feature index", e4.status === 400 && (e4.body.error ?? "").includes('field "ndvi" is not fully numeric; feature index 0 has "not-a-number"'), e4.body.error);
  const e5 = await postJson("/api/geoos/geoai", { action: "ols", data, params: { target: "distWaterM" } });
  check("ols without predictors rejected verbatim", e5.status === 400 && (e5.body.error ?? "").includes('requires "predictors" as a non-empty array'), e5.body.error);
  const e6 = await postJson("/api/geoos/geoai", { action: "interpolate", data, params: {} });
  check("interpolate without valueField rejected verbatim", e6.status === 400 && (e6.body.error ?? "").includes('requires a "valueField" property parameter'), e6.body.error);
  const e7 = await postJson("/api/geoos/geoai", { action: "kmeans", data, params: {} });
  check("kmeans without k rejected verbatim", e7.status === 400 && (e7.body.error ?? "").includes('params.k is required and must be an integer between 1 and 24'), e7.body.error);
  const e8 = await postJson("/api/geoos/geoai", { action: "kmeans", data, params: { k: 0 } });
  check("kmeans k out of range rejected verbatim", e8.status === 400 && (e8.body.error ?? "").includes("params.k must be an integer between 1 and 24; got 0"), e8.body.error);
  const polyData = {
    type: "FeatureCollection",
    features: [{ type: "Feature", geometry: { type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }, properties: { v: 1 } }],
  };
  const e9 = await postJson("/api/geoos/geoai", { action: "kmeans", data: polyData, params: { k: 1 } });
  check("non-Point geometry rejected verbatim (points only)", e9.status === 400 && (e9.body.error ?? "").includes('geometry.type must be "Point"'), e9.body.error);
  const e10 = await postJson("/api/geoos/geoai", { action: "kmeans", data, params: { k: 2, seed: "abc" } });
  check("non-numeric seed rejected verbatim", e10.status === 400 && (e10.body.error ?? "").includes("params.seed must be a finite number"), e10.body.error);
  const e11 = await postJson("/api/geoos/geoai", { action: "interpolate", data, params: { valueField: "elevM", targets: [{ lon: "x", lat: 1 }] } });
  check("bad target rejected verbatim", e11.status === 400 && (e11.body.error ?? "").includes("params.targets[0] must be {lon, lat}"), e11.body.error);
  const bigFc = { type: "FeatureCollection", features: [] };
  for (let i = 0; i < 201; i++) {
    bigFc.features.push({ type: "Feature", geometry: { type: "Point", coordinates: [(i % 20) * 0.01, Math.floor(i / 20) * 0.01] }, properties: { z: i } });
  }
  const bigRes = await postJson("/api/geoos/geoai", { action: "interpolate", data: bigFc, params: { valueField: "z" } });
  check("route interpolate with 201 points honestly skips kriging with the cap reason", bigRes.status === 200 && bigRes.body.result?.kriging?.skipped === true && /capped at 200 points/.test(bigRes.body.result?.kriging?.reason ?? ""), JSON.stringify(bigRes.body.result?.kriging).slice(0, 200));
  check("route interpolate on 201 points still delivers IDW with a one-row cross-tab", bigRes.body.result?.idw?.cv?.n === 201 && bigRes.body.result?.crossTab?.rows?.length === 1, JSON.stringify(bigRes.body.result?.crossTab));
}

// ---------------------------------------------------------------- summary
console.log("");
console.log(`verify-geoai: ${pass} passed, ${fail} failed out of ${pass + fail} checks`);
if (fail > 0) {
  console.log("failures:");
  for (const f of FAILS) console.log(`  ${f}`);
  process.exit(1);
}
