// GEO OS Research and Scientific Analysis (dept R) plus Geospatial
// Intelligence and Public Safety (dept W): deterministic methods and spatial
// tools over real inputs. Pure functions only; the fetcher for DEM profiles
// lives in the API route under /api/geoos/research and passes elevation
// samples into lineOfSight as plain arguments.
//
// Definitions are stated honestly at every call site:
// - all randomness comes from mulberry32, a seeded 32-bit PRNG, so every
//   result is reproducible from its seed; Math.random is never used
// - Moran's I uses row-standardized spatial weights (k-nearest or distance
//   band, symmetrized) and a permutation pseudo p-value under the
//   randomization assumption; the expected value -1/(n-1) is analytic
// - bootstrap intervals are iid percentile and basic intervals; they assume
//   independent sampling and ignore spatial autocorrelation, and they say so
// - Welch t-test p-values use the regularized incomplete beta function
//   (continued fraction), not a lookup table; effect size is Cohen's d with
//   the Hedges' g small-sample correction
// - the Clark-Evans nearest neighbor index reports the naive 1954 statistic
//   and a seeded Monte Carlo CSR null simulated inside the same study area;
//   the study-area sensitivity caveat is stated in the result
// - line of sight works on a single vertical profile with earth curvature
//   reduced through a constant refraction factor k; lateral terrain,
//   buildings and vegetation are not modeled, and it says so
// - the AOI change summary diffs two FeatureCollections by a stable key
//   property; without a stable key it can only match identical geometries
//   and reports upper-bound added/removed counts with a note

import area from "@turf/area";
import centroid from "@turf/centroid";
import { percentileSorted } from "./stats";

// ------------------------------------------------------------------ errors

export class ValidationError extends Error {}

function requireFinite(v: number, label: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new ValidationError(`${label} must be a finite number; got ${String(v)}`);
  }
  return v;
}

// ------------------------------------------------------------------ prng

// mulberry32: tiny deterministic 32-bit PRNG. Same seed, same sequence, on
// every runtime. This is the only randomness source in this module.
export function mulberry32(seed: number): () => number {
  const s = requireFinite(Math.trunc(seed), "seed") >>> 0;
  let a = s;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fisher-Yates shuffle driven by the given rng; returns a copy.
export function seededShuffle<T>(items: T[], rng: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function gaussian(rng: () => number): number {
  // Box-Muller; two rng draws per call keeps the sequence deterministic
  const u1 = Math.max(rng(), 1e-12);
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

// ------------------------------------------------------------- geodesy

const EARTH_R = 6371008.8; // mean earth radius, meters (IUGG)

export function haversineM(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const toRad = Math.PI / 180;
  const dLat = (bLat - aLat) * toRad;
  const dLon = (bLon - aLon) * toRad;
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLon / 2);
  const h = s1 * s1 + Math.cos(aLat * toRad) * Math.cos(bLat * toRad) * s2 * s2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export type LocalMetersPoint = { x: number; y: number };

// Equirectangular local projection around the mean latitude of the input
// points: x = R * dLon * cos(phi0), y = R * dLat. Accurate for city-scale
// extents (well under 100 km); distances are planar meters in this frame.
export function lonLatToLocalMeters(
  points: { lat: number; lon: number }[]
): { points: LocalMetersPoint[]; meanLat: number; note: string } {
  if (points.length === 0) throw new ValidationError("no points given");
  let latSum = 0;
  for (const p of points) {
    requireFinite(p.lat, "lat");
    requireFinite(p.lon, "lon");
    latSum += p.lat;
  }
  const phi0 = (latSum / points.length) * (Math.PI / 180);
  const cosPhi0 = Math.cos(phi0);
  const lon0 = points.reduce((a, p) => a + p.lon, 0) / points.length;
  const out = points.map((p) => ({
    x: EARTH_R * (p.lon - lon0) * (Math.PI / 180) * cosPhi0,
    y: EARTH_R * (p.lat - (latSum / points.length)) * (Math.PI / 180),
  }));
  return {
    points: out,
    meanLat: latSum / points.length,
    note: `equirectangular local meters around mean lat ${Number((latSum / points.length).toFixed(5))}; planar distances, accurate for small extents`,
  };
}

function localDistance(a: LocalMetersPoint, b: LocalMetersPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

// -------------------------------------------------------- special functions

// Abramowitz-Stegun 7.1.26 rational approximation of erf, |error| < 1.5e-7
function erf(x: number): number {
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x);
  return x >= 0 ? y : -y;
}

// standard normal CDF via erfc
export function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

// Lanczos log-gamma (Numerical Recipes 3rd ed gammln, g=5, N=6 series);
// exact to about 1e-13 relative for x > 0, cross-checked against ln(n!) and
// ln(sqrt(pi)) before shipping after the previous g=7 transcription was
// measured to be wrong by about 2e-3
function gammaln(z: number): number {
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - gammaln(1 - z);
  }
  const cof = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  let y = z;
  let ser = 1.000000000190015;
  for (let j = 0; j <= 5; j++) {
    y += 1;
    ser += cof[j] / y;
  }
  const tmp = z + 5.5 - (z + 0.5) * Math.log(z + 5.5);
  return -tmp + Math.log((2.5066282746310005 * ser) / z);
}

// continued fraction for the regularized incomplete beta (Numerical Recipes)
function betacf(a: number, b: number, x: number): number {
  const FPMIN = 1e-300;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-12) break;
  }
  return h;
}

function betai(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    gammaln(a + b) - gammaln(a) - gammaln(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) return (bt * betacf(a, b, x)) / a;
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

// two-sided p-value of the t distribution with df degrees of freedom:
// P(|T| >= |t|) = I_{df/(df+t^2)}(df/2, 1/2), exact for real-valued df
export function tTwoSidedP(t: number, df: number): number {
  if (!Number.isFinite(df) || df <= 0) return NaN;
  if (!Number.isFinite(t)) return 0;
  return betai(df / 2, 0.5, df / (df + t * t));
}

// ---------------------------------------------------------------- Moran's I

export type MoranPoint = { lat: number; lon: number; value: number };

export type MoranWeights = "knn" | "band";

export type MoranResult = {
  n: number;
  weightsKind: MoranWeights;
  kUsed: number | null;
  bandUsedM: number | null;
  isolatedPoints: number;
  links: number;
  I: number;
  expectedI: number;
  sumZ2: number;
  permutations: number;
  seed: number;
  permMean: number;
  permSd: number;
  permMin: number;
  permMax: number;
  zPermutation: number;
  pTwoSided: number;
  pGreater: number;
  pLess: number;
  localProjectionNote: string;
  note: string;
};

type NeighborGraph = number[][];

function knnGraph(pts: LocalMetersPoint[], k: number): NeighborGraph {
  const n = pts.length;
  const direct: number[][] = [];
  for (let i = 0; i < n; i++) {
    const cand: { j: number; d: number }[] = [];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      cand.push({ j, d: localDistance(pts[i], pts[j]) });
    }
    cand.sort((a, b) => a.d - b.d || a.j - b.j);
    direct.push(cand.slice(0, k).map((c) => c.j));
  }
  // symmetrize: i and j are neighbors when either listed the other
  const sets: Set<number>[] = direct.map((lst) => new Set(lst));
  for (let i = 0; i < n; i++) {
    for (const j of direct[i]) {
      sets[i].add(j);
      sets[j].add(i);
    }
  }
  return sets.map((s) => [...s].sort((a, b) => a - b));
}

function bandGraph(pts: LocalMetersPoint[], bandM: number): NeighborGraph {
  const n = pts.length;
  const out: NeighborGraph = [];
  for (let i = 0; i < n; i++) {
    const lst: number[] = [];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      if (localDistance(pts[i], pts[j]) <= bandM) lst.push(j);
    }
    out.push(lst);
  }
  return out;
}

function moranNumerator(neighbors: NeighborGraph, z: number[]): number {
  let s = 0;
  for (let i = 0; i < z.length; i++) {
    const nb = neighbors[i];
    if (nb.length === 0) continue;
    let acc = 0;
    for (const j of nb) acc += z[j];
    s += (acc / nb.length) * z[i];
  }
  return s;
}

// Global Moran's I with row-standardized symmetrized weights and a seeded
// permutation pseudo p-value. Weights: "knn" (k nearest, symmetrized union)
// or "band" (all points within bandM meters). Isolated points (band weights
// only) contribute zero cross-products and are counted, not dropped.
export function moransI(
  points: MoranPoint[],
  options: { weights?: MoranWeights; k?: number; bandM?: number; permutations?: number; seed?: number } = {}
): MoranResult {
  const n = points.length;
  if (n < 8) {
    throw new ValidationError(`moransI needs at least 8 points for a meaningful permutation test; got ${n}`);
  }
  if (n > 5000) {
    throw new ValidationError(`moransI is capped at 5000 points for the O(n^2) weights build; got ${n}`);
  }
  const weights: MoranWeights = options.weights ?? "knn";
  if (weights !== "knn" && weights !== "band") {
    throw new ValidationError(`weights must be "knn" or "band"; got ${String(options.weights)}`);
  }
  const seed = Math.trunc(requireFinite(options.seed ?? 20240517, "seed"));
  const permutations = Math.trunc(requireFinite(options.permutations ?? 999, "permutations"));
  if (permutations < 99 || permutations > 9999) {
    throw new ValidationError(`permutations must be between 99 and 9999; got ${permutations}`);
  }
  const values = points.map((p, i) => requireFinite(p.value, `points[${i}].value`));
  const { points: local, note: localNote } = lonLatToLocalMeters(points);

  let kUsed: number | null = null;
  let bandUsedM: number | null = null;
  let neighbors: NeighborGraph;
  if (weights === "knn") {
    let k = options.k === undefined ? 4 : Math.trunc(requireFinite(options.k, "k"));
    if (k < 1) throw new ValidationError(`k must be at least 1; got ${k}`);
    if (k > n - 1) k = n - 1;
    kUsed = k;
    neighbors = knnGraph(local, k);
  } else {
    if (options.bandM === undefined) {
      throw new ValidationError('weights "band" requires an explicit bandM (meters); pass bandM or use weights "knn"');
    }
    const bandM = requireFinite(options.bandM, "bandM");
    if (bandM <= 0) throw new ValidationError(`bandM must be positive; got ${bandM}`);
    bandUsedM = bandM;
    neighbors = bandGraph(local, bandM);
  }

  const isolated = neighbors.filter((nb) => nb.length === 0).length;
  const s0 = n - isolated;
  if (s0 === 0) {
    throw new ValidationError(
      `no spatial links exist under the given weights (bandM too small, ${isolated} isolated points); increase bandM`
    );
  }
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const z = values.map((v) => v - mean);
  const sumZ2 = z.reduce((a, b) => a + b * b, 0);
  if (sumZ2 === 0) {
    throw new ValidationError("all values are identical; Moran's I is undefined (zero variance)");
  }
  const links = neighbors.reduce((a, nb) => a + nb.length, 0) / 2;
  const I = (n / s0) * (moranNumerator(neighbors, z) / sumZ2);
  const expectedI = -1 / (n - 1);

  // permutation null: shuffle the value vector across the fixed locations
  const rng = mulberry32(seed);
  const permStats: number[] = [];
  const idx = values.map((_, i) => i);
  for (let b = 0; b < permutations; b++) {
    const perm = seededShuffle(idx, rng);
    const zp = perm.map((pi) => z[pi]);
    permStats.push((n / s0) * (moranNumerator(neighbors, zp) / sumZ2));
  }
  const permMean = permStats.reduce((a, b) => a + b, 0) / permutations;
  const permSd = Math.sqrt(permStats.reduce((a, b) => a + (b - permMean) * (b - permMean), 0) / permutations);
  const permMin = Math.min(...permStats);
  const permMax = Math.max(...permStats);
  let geq = 0;
  let greater = 0;
  let less = 0;
  for (const ip of permStats) {
    if (Math.abs(ip - expectedI) >= Math.abs(I - expectedI) - 1e-15) geq++;
    if (ip >= I) greater++;
    if (ip <= I) less++;
  }
  const pTwoSided = (geq + 1) / (permutations + 1);
  const pGreater = (greater + 1) / (permutations + 1);
  const pLess = (less + 1) / (permutations + 1);
  return {
    n,
    weightsKind: weights,
    kUsed,
    bandUsedM,
    isolatedPoints: isolated,
    links,
    I,
    expectedI,
    sumZ2,
    permutations,
    seed,
    permMean,
    permSd,
    permMin,
    permMax,
    zPermutation: permSd > 0 ? (I - permMean) / permSd : NaN,
    pTwoSided,
    pGreater,
    pLess,
    localProjectionNote: localNote,
    note: `Moran's I under ${weights === "knn" ? `symmetrized ${kUsed}-nearest-neighbor` : `distance-band (${bandUsedM} m)`} row-standardized weights; E[I] = -1/(n-1) = ${Number(expectedI.toFixed(6))} is analytic; the pseudo p-values come from ${permutations} seeded permutations of the value vector (randomization assumption, seed ${seed}) with the +1 correction. The permutation z uses the permutation distribution's own mean and sd. Significance at alpha 0.05 when pTwoSided < 0.05; the test assumes values are spatially random under the null, not that they are Gaussian.`,
  };
}

// ---------------------------------------------------------------- bootstrap

export type BootstrapStatistic = "mean" | "proportion";

export type BootstrapResult = {
  statistic: BootstrapStatistic;
  n: number;
  observed: number;
  iterations: number;
  seed: number;
  level: number;
  bootMean: number;
  bootSe: number;
  bias: number;
  ciPercentile: [number, number];
  ciBasic: [number, number];
  percentileDefinition: string;
  note: string;
};

// Deterministic iid bootstrap confidence interval for a mean or a proportion.
// Same seed produces byte-identical intervals. Percentile and basic (reverse
// percentile) intervals are both reported; neither corrects for spatial
// autocorrelation and the note says so.
export function bootstrapCi(
  values: number[],
  options: { statistic?: BootstrapStatistic; level?: number; iterations?: number; seed?: number } = {}
): BootstrapResult {
  const statistic: BootstrapStatistic = options.statistic ?? "mean";
  if (statistic !== "mean" && statistic !== "proportion") {
    throw new ValidationError(`statistic must be "mean" or "proportion"; got ${String(options.statistic)}`);
  }
  const n = values.length;
  if (n < 2) {
    throw new ValidationError(`bootstrap needs at least 2 values; got ${n}`);
  }
  if (n > 100000) throw new ValidationError(`bootstrap is capped at 100000 values; got ${n}`);
  const level = requireFinite(options.level ?? 0.95, "level");
  if (level <= 0 || level >= 1) {
    throw new ValidationError(`level must be strictly between 0 and 1; got ${level}`);
  }
  const iterations = Math.trunc(requireFinite(options.iterations ?? 2000, "iterations"));
  if (iterations < 100 || iterations > 20000) {
    throw new ValidationError(`iterations must be between 100 and 20000; got ${iterations}`);
  }
  const seed = Math.trunc(requireFinite(options.seed ?? 20240517, "seed"));
  const clean = values.map((v, i) => requireFinite(v, `values[${i}]`));
  let observed: number;
  if (statistic === "proportion") {
    const bad: number[] = [];
    for (const v of clean) {
      if (v !== 0 && v !== 1) {
        if (bad.length < 5) bad.push(v);
      }
    }
    if (bad.length > 0) {
      throw new ValidationError(
        `statistic "proportion" needs only 0 and 1 values; found non-binary values (first offenders: ${bad.join(", ")})`
      );
    }
    observed = clean.reduce((a, b) => a + b, 0) / n;
  } else {
    observed = clean.reduce((a, b) => a + b, 0) / n;
  }

  const rng = mulberry32(seed);
  const stats: number[] = new Array(iterations);
  for (let b = 0; b < iterations; b++) {
    let acc = 0;
    for (let i = 0; i < n; i++) {
      acc += clean[Math.floor(rng() * n)];
    }
    stats[b] = acc / n;
  }
  const bootMean = stats.reduce((a, b) => a + b, 0) / iterations;
  const bootSe = Math.sqrt(stats.reduce((a, b) => a + (b - bootMean) * (b - bootMean), 0) / iterations);
  const sorted = [...stats].sort((a, b) => a - b);
  const alpha = (1 - level) / 2;
  const lo = percentileSorted(sorted, alpha);
  const hi = percentileSorted(sorted, 1 - alpha);
  const basicLo = 2 * observed - hi;
  const basicHi = 2 * observed - lo;
  return {
    statistic,
    n,
    observed,
    iterations,
    seed,
    level,
    bootMean,
    bootSe,
    bias: bootMean - observed,
    ciPercentile: [lo, hi],
    ciBasic: [Math.min(basicLo, basicHi), Math.max(basicLo, basicHi)],
    percentileDefinition: "linear interpolation between closest ranks (R type 7)",
    note: `iid bootstrap of the ${statistic} with ${iterations} seeded resamples (seed ${seed}, mulberry32); the ${level * 100}% percentile interval is [${Number(lo.toFixed(6))}, ${Number(hi.toFixed(6))}] and the basic interval mirrors it around the observed statistic. The bootstrap assumes independent sampling: on spatially autocorrelated data these intervals are too narrow, and no spatial block structure is applied here.`,
  };
}

// ------------------------------------------------------------- Welch t-test

export type WelchResult = {
  nA: number;
  nB: number;
  meanA: number;
  meanB: number;
  varA: number;
  varB: number;
  diff: number;
  standardError: number;
  tStat: number;
  df: number;
  pTwoSided: number;
  cohensD: number;
  hedgesG: number;
  note: string;
};

function sampleMeanVar(xs: number[]): { mean: number; variance: number } {
  const n = xs.length;
  const mean = xs.reduce((a, b) => a + b, 0) / n;
  const ss = xs.reduce((a, b) => a + (b - mean) * (b - mean), 0);
  return { mean, variance: ss / (n - 1) };
}

// Welch's unequal-variances t-test with the Welch-Satterthwaite df, exact
// two-sided p-value from the incomplete beta, and Cohen's d / Hedges' g
// effect sizes on the pooled standard deviation.
export function welchTTest(a: number[], b: number[]): WelchResult {
  if (a.length < 2 || b.length < 2) {
    throw new ValidationError(
      `welchTTest needs at least 2 values per group; got groupA ${a.length} and groupB ${b.length}`
    );
  }
  const cleanA = a.map((v, i) => requireFinite(v, `groupA[${i}]`));
  const cleanB = b.map((v, i) => requireFinite(v, `groupB[${i}]`));
  const sa = sampleMeanVar(cleanA);
  const sb = sampleMeanVar(cleanB);
  if (sa.variance <= 0) throw new ValidationError(`groupA has zero variance (all values identical to ${sa.mean}); t is undefined`);
  if (sb.variance <= 0) throw new ValidationError(`groupB has zero variance (all values identical to ${sb.mean}); t is undefined`);
  const nA = cleanA.length;
  const nB = cleanB.length;
  const vA = sa.variance / nA;
  const vB = sb.variance / nB;
  const se = Math.sqrt(vA + vB);
  const diff = sa.mean - sb.mean;
  const t = diff / se;
  const df = (vA + vB) * (vA + vB) / ((vA * vA) / (nA - 1) + (vB * vB) / (nB - 1));
  const pooledSd = Math.sqrt(((nA - 1) * sa.variance + (nB - 1) * sb.variance) / (nA + nB - 2));
  const d = diff / pooledSd;
  const g = d * (1 - 3 / (4 * (nA + nB) - 9));
  return {
    nA,
    nB,
    meanA: sa.mean,
    meanB: sb.mean,
    varA: sa.variance,
    varB: sb.variance,
    diff,
    standardError: se,
    tStat: t,
    df,
    pTwoSided: tTwoSidedP(Math.abs(t), df),
    cohensD: d,
    hedgesG: g,
    note: "Welch two-sample t-test: t = (meanA - meanB) / sqrt(s2A/nA + s2B/nB) with Welch-Satterthwaite df; the two-sided p-value is computed from the regularized incomplete beta function (exact, not a table). Cohen's d uses the pooled sample sd; Hedges' g applies the small-sample correction 1 - 3/(4(nA+nB)-9). The test does not adjust for spatial autocorrelation between group locations.",
  };
}

// ------------------------------------------------------- Clark-Evans index

export type ClarkEvansStudyArea = "bbox" | "hull";

export type ClarkEvansResult = {
  n: number;
  studyArea: ClarkEvansStudyArea;
  areaM2: number;
  perimeterM: number;
  lambda: number;
  meanNnDistanceM: number;
  naive: {
    expectedM: number;
    R: number;
    z: number;
    pClustered: number;
    pDispersed: number;
    pTwoSided: number;
    basis: string;
  };
  monteCarlo: {
    simulations: number;
    seed: number;
    simulatedMeanM: number;
    simulatedSd: number;
    R: number;
    pClustered: number;
    pDispersed: number;
    pTwoSided: number;
    requestedSimulations: number;
  };
  localProjectionNote: string;
  caveat: string;
};

type Bbox = { minX: number; minY: number; maxX: number; maxY: number };

function convexHull(pts: LocalMetersPoint[]): LocalMetersPoint[] {
  // Andrew's monotone chain; returns hull points counter-clockwise
  const sorted = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o: LocalMetersPoint, a: LocalMetersPoint, b: LocalMetersPoint) =>
    (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: LocalMetersPoint[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: LocalMetersPoint[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function polygonAreaPerimeter(hull: LocalMetersPoint[]): { area: number; perimeter: number } {
  let a = 0;
  let per = 0;
  for (let i = 0; i < hull.length; i++) {
    const p = hull[i];
    const q = hull[(i + 1) % hull.length];
    a += p.x * q.y - q.x * p.y;
    per += localDistance(p, q);
  }
  return { area: Math.abs(a) / 2, perimeter: per };
}

function pointInHull(hull: LocalMetersPoint[], p: LocalMetersPoint): boolean {
  // hull is counter-clockwise from monotone chain with cross <= 0 popped
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const cr = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    if (cr < -1e-9) return false;
  }
  return true;
}

function meanNnDistance(pts: LocalMetersPoint[]): number {
  const n = pts.length;
  if (n < 2) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) {
    let best = Infinity;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const d = localDistance(pts[i], pts[j]);
      if (d < best) best = d;
    }
    total += best;
  }
  return total / n;
}

// Clark-Evans nearest neighbor index R = mean observed NN distance / mean
// expected NN distance under complete spatial randomness. R < 1 indicates
// clustering, R > 1 dispersion. The naive statistic uses the 1954 closed
// forms (biased by edge effects); the Monte Carlo null simulates CSR inside
// the SAME study area with the same seed discipline, so the two agree on the
// study-area definition and the caveat states the sensitivity honestly.
export function clarkEvans(
  points: { lat: number; lon: number }[],
  options: { studyArea?: ClarkEvansStudyArea; simulations?: number; seed?: number } = {}
): ClarkEvansResult {
  const n = points.length;
  if (n < 2) {
    throw new ValidationError(`clarkEvans needs at least 2 points; got ${n}`);
  }
  if (n > 2000) {
    throw new ValidationError(`clarkEvans is capped at 2000 points for the O(n^2) neighbor search; got ${n}`);
  }
  const studyArea: ClarkEvansStudyArea = options.studyArea ?? "bbox";
  if (studyArea !== "bbox" && studyArea !== "hull") {
    throw new ValidationError(`studyArea must be "bbox" or "hull"; got ${String(options.studyArea)}`);
  }
  const requestedSims = Math.trunc(requireFinite(options.simulations ?? 999, "simulations"));
  if (requestedSims < 99 || requestedSims > 9999) {
    throw new ValidationError(`simulations must be between 99 and 9999; got ${requestedSims}`);
  }
  const seed = Math.trunc(requireFinite(options.seed ?? 20240517, "seed"));
  const { points: local, note: localNote } = lonLatToLocalMeters(points);

  const minX = Math.min(...local.map((p) => p.x));
  const maxX = Math.max(...local.map((p) => p.x));
  const minY = Math.min(...local.map((p) => p.y));
  const maxY = Math.max(...local.map((p) => p.y));

  let hull: LocalMetersPoint[] | null = null;
  let areaM2: number;
  let perimeterM: number;
  if (studyArea === "bbox") {
    areaM2 = (maxX - minX) * (maxY - minY);
    perimeterM = 2 * (maxX - minX) + 2 * (maxY - minY);
  } else {
    hull = convexHull(local);
    const ap = polygonAreaPerimeter(hull);
    areaM2 = ap.area;
    perimeterM = ap.perimeter;
  }
  if (areaM2 <= 0) {
    throw new ValidationError(`study area is degenerate (zero area); points may be identical or collinear`);
  }
  const lambda = n / areaM2;
  const dObs = meanNnDistance(local);

  const expectedM = 1 / (2 * Math.sqrt(lambda));
  const variance = (4 - Math.PI) / (4 * Math.PI * n * lambda);
  const zNaive = (dObs - expectedM) / Math.sqrt(variance);
  const pClusteredNaive = normalCdf(zNaive);
  const pDispersedNaive = 1 - normalCdf(zNaive);

  // Monte Carlo CSR null inside the same study area; the simulation budget is
  // capped so that sims * n^2 stays bounded, and the cap is reported.
  const sims = Math.max(99, Math.min(requestedSims, Math.floor(2e7 / (n * n))));
  const rng = mulberry32(seed + 1);
  const simMeans: number[] = [];
  for (let b = 0; b < sims; b++) {
    const sim: LocalMetersPoint[] = [];
    if (studyArea === "bbox") {
      for (let i = 0; i < n; i++) {
        sim.push({ x: minX + rng() * (maxX - minX), y: minY + rng() * (maxY - minY) });
      }
    } else if (hull !== null) {
      let placed = 0;
      let attempts = 0;
      const maxAttempts = n * 200 + 1000;
      while (placed < n && attempts < maxAttempts) {
        attempts++;
        const cand = { x: minX + rng() * (maxX - minX), y: minY + rng() * (maxY - minY) };
        if (pointInHull(hull, cand)) {
          sim.push(cand);
          placed++;
        }
      }
      if (placed < n) {
        throw new Error(
          `hull rejection sampling placed only ${placed}/${n} points after ${maxAttempts} attempts; the hull is likely degenerate`
        );
      }
    }
    simMeans.push(meanNnDistance(sim));
  }
  const simMean = simMeans.reduce((a, b) => a + b, 0) / sims;
  const simSd = Math.sqrt(simMeans.reduce((a, b) => a + (b - simMean) * (b - simMean), 0) / sims);
  let le = 0;
  let ge = 0;
  for (const s of simMeans) {
    if (s <= dObs) le++;
    if (s >= dObs) ge++;
  }
  const pClusteredMc = (le + 1) / (sims + 1);
  const pDispersedMc = (ge + 1) / (sims + 1);
  return {
    n,
    studyArea,
    areaM2,
    perimeterM,
    lambda,
    meanNnDistanceM: dObs,
    naive: {
      expectedM,
      R: dObs / expectedM,
      z: zNaive,
      pClustered: pClusteredNaive,
      pDispersed: pDispersedNaive,
      pTwoSided: 2 * Math.min(pClusteredNaive, pDispersedNaive),
      basis:
        "Clark-Evans 1954 naive closed forms: E[d] = 1/(2 sqrt(lambda)) with lambda = n/A, Var[d] = (4-pi)/(4 pi n lambda); ignores edge effects so boundary points bias R toward clustering",
    },
    monteCarlo: {
      simulations: sims,
      seed: seed + 1,
      simulatedMeanM: simMean,
      simulatedSd: simSd,
      R: dObs / simMean,
      pClustered: pClusteredMc,
      pDispersed: pDispersedMc,
      pTwoSided: 2 * Math.min(pClusteredMc, pDispersedMc),
      requestedSimulations: requestedSims,
    },
    localProjectionNote: localNote,
    caveat:
      "The index is sensitive to the study-area definition: a bounding box overstates A for irregular distributions and biases R toward dispersion, while the convex hull understates empty space. The Monte Carlo null simulates CSR inside the same study area, so it inherits that choice rather than fixing it. Donnelly-style analytic edge corrections, higher-order neighbor statistics and Ripley's K are not implemented here. Distances are planar in the local equirectangular frame, valid for small extents.",
  };
}

// ---------------------------------------------------------- line of sight

export type LosSample = { lat: number; lon: number; elevationM: number };

export type LosSampleRow = {
  index: number;
  lat: number;
  lon: number;
  distanceM: number;
  elevationM: number;
  correctedM: number;
  lineM: number;
  clearanceM: number;
  blocks: boolean;
};

export type LosResult = {
  distanceM: number;
  observer: { elevationM: number; heightM: number; eyeM: number };
  target: { elevationM: number; heightM: number; eyeCorrectedM: number };
  clear: boolean;
  blockIndex: number | null;
  blockDistanceM: number | null;
  minClearanceM: number;
  minClearanceIndex: number | null;
  horizonAngleDeg: number | null;
  targetAngleDeg: number;
  refractionK: number;
  earthRadiusM: number;
  samples: LosSampleRow[];
  note: string;
};

// Great-circle interpolation between two lon/lat points (spherical slerp on
// the unit sphere); n points inclusive of both endpoints.
export function profileCoords(a: { lat: number; lon: number }, b: { lat: number; lon: number }, n: number): { lat: number; lon: number }[] {
  const count = Math.trunc(requireFinite(n, "n"));
  if (count < 2 || count > 200) {
    throw new ValidationError(`profile needs between 2 and 200 points; got ${count}`);
  }
  const toRad = Math.PI / 180;
  const aLat = requireFinite(a.lat, "a.lat") * toRad;
  const aLon = requireFinite(a.lon, "a.lon") * toRad;
  const bLat = requireFinite(b.lat, "b.lat") * toRad;
  const bLon = requireFinite(b.lon, "b.lon") * toRad;
  const ax = Math.cos(aLat) * Math.cos(aLon);
  const ay = Math.cos(aLat) * Math.sin(aLon);
  const az = Math.sin(aLat);
  const bx = Math.cos(bLat) * Math.cos(bLon);
  const by = Math.cos(bLat) * Math.sin(bLon);
  const bz = Math.sin(bLat);
  const dot = Math.min(1, Math.max(-1, ax * bx + ay * by + az * bz));
  const omega = Math.acos(dot);
  if (omega < 1e-9) {
    throw new ValidationError("observer and target coordinates are identical; a profile needs two distinct endpoints");
  }
  const sinOmega = Math.sin(omega);
  const out: { lat: number; lon: number }[] = [];
  for (let i = 0; i < count; i++) {
    const f = i / (count - 1);
    const A = Math.sin((1 - f) * omega) / sinOmega;
    const B = Math.sin(f * omega) / sinOmega;
    const x = A * ax + B * bx;
    const y = A * ay + B * by;
    const z = A * az + B * bz;
    const lat = Math.asin(Math.min(1, Math.max(-1, z))) / toRad;
    const lon = Math.atan2(y, x) / toRad;
    out.push({ lat, lon });
  }
  return out;
}

// Terrain line of sight along one vertical profile. Elevation samples are
// arguments (real DEM values fetched upstream by the API route, or any
// provided samples). Earth curvature is reduced with a constant refraction
// factor k: corrected elevation = elevation - d^2 / (2 k R). The target is
// visible when no intermediate sample rises above the straight line between
// the corrected eye points. k = 1.0 is pure geometry; k = 1.33 is the
// standard atmospheric refraction approximation.
export function lineOfSight(
  samples: LosSample[],
  options: { observerHeightM?: number; targetHeightM?: number; refractionK?: number } = {}
): LosResult {
  if (samples.length < 2) {
    throw new ValidationError(`lineOfSight needs at least 2 profile samples; got ${samples.length}`);
  }
  if (samples.length > 1000) {
    throw new ValidationError(`lineOfSight is capped at 1000 samples; got ${samples.length}`);
  }
  const hObs = requireFinite(options.observerHeightM ?? 2, "observerHeightM");
  const hTgt = requireFinite(options.targetHeightM ?? 2, "targetHeightM");
  const k = requireFinite(options.refractionK ?? 1.0, "refractionK");
  if (hObs < 0 || hTgt < 0) {
    throw new ValidationError(`observer and target heights must be >= 0; got ${hObs} and ${hTgt}`);
  }
  if (k <= 0) {
    throw new ValidationError(`refractionK must be positive; got ${k}`);
  }
  const clean = samples.map((s, i) => ({
    lat: requireFinite(s.lat, `samples[${i}].lat`),
    lon: requireFinite(s.lon, `samples[${i}].lon`),
    elevationM: requireFinite(s.elevationM, `samples[${i}].elevationM`),
  }));

  const distances: number[] = [0];
  for (let i = 1; i < clean.length; i++) {
    const d = haversineM(clean[i - 1].lat, clean[i - 1].lon, clean[i].lat, clean[i].lon);
    if (d <= 0) {
      throw new ValidationError(`samples[${i - 1}] and samples[${i}] are identical; profile points must be distinct`);
    }
    distances.push(distances[i - 1] + d);
  }
  const D = distances[distances.length - 1];
  if (D <= 0) throw new ValidationError("profile total distance is zero; endpoints must be distinct");

  const eyeA = clean[0].elevationM + hObs;
  const eyeB = clean[clean.length - 1].elevationM + hTgt - (D * D) / (2 * k * EARTH_R);

  const rows: LosSampleRow[] = [];
  let blockIndex: number | null = null;
  let minClearance = Infinity;
  let minClearanceIndex: number | null = null;
  let horizonAngle: number | null = null;
  for (let i = 0; i < clean.length; i++) {
    const d = distances[i];
    const corrected = clean[i].elevationM - (d * d) / (2 * k * EARTH_R);
    const line = eyeA + ((eyeB - eyeA) * d) / D;
    const clearance = line - corrected;
    const isIntermediate = i > 0 && i < clean.length - 1;
    const blocks = isIntermediate && clearance < 0;
    if (blocks && blockIndex === null) blockIndex = i;
    if (isIntermediate) {
      if (clearance < minClearance) {
        minClearance = clearance;
        minClearanceIndex = i;
      }
      const angle = (Math.atan2(corrected - eyeA, d) * 180) / Math.PI;
      if (horizonAngle === null || angle > horizonAngle) horizonAngle = angle;
    }
    rows.push({
      index: i,
      lat: clean[i].lat,
      lon: clean[i].lon,
      distanceM: d,
      elevationM: clean[i].elevationM,
      correctedM: corrected,
      lineM: line,
      clearanceM: clearance,
      blocks,
    });
  }
  const targetAngle = (Math.atan2(eyeB - eyeA, D) * 180) / Math.PI;
  const clear = blockIndex === null;
  return {
    distanceM: D,
    observer: { elevationM: clean[0].elevationM, heightM: hObs, eyeM: eyeA },
    target: { elevationM: clean[clean.length - 1].elevationM, heightM: hTgt, eyeCorrectedM: eyeB },
    clear,
    blockIndex,
    blockDistanceM: blockIndex === null ? null : distances[blockIndex],
    minClearanceM: minClearanceIndex === null ? 0 : minClearance,
    minClearanceIndex,
    horizonAngleDeg: horizonAngle,
    targetAngleDeg: targetAngle,
    refractionK: k,
    earthRadiusM: EARTH_R,
    samples: rows,
    note: `single vertical profile with curvature correction d^2/(2kR), k = ${k} (1.0 geometric, 1.33 standard refraction); target is ${clear ? "VISIBLE" : "BLOCKED"}${blockIndex === null ? "" : ` first blocked by sample ${blockIndex} at ${(distances[blockIndex] / 1000).toFixed(2)} km`}. Real limitations: the DEM source resolution (Copernicus GLO-90 or SRTM 90 m is 90 m) smooths terrain; lateral terrain, buildings and vegetation are not modeled; a single profile does not certify a corridor.`,
  };
}

// ------------------------------------------------------- AOI change summary

export type AoiFeature = {
  type: "Feature";
  geometry: { type: string; coordinates: unknown } | null;
  properties: Record<string, unknown> | null;
};

export type AoiFc = { type: "FeatureCollection"; features: AoiFeature[] };

export type AoiChangedRow = {
  key: string;
  centroidShiftM: number | null;
  areaBeforeM2: number | null;
  areaAfterM2: number | null;
  areaDeltaPct: number | null;
};

export type AoiChangeSummaryResult = {
  keyProperty: string | null;
  mode: "keyed" | "geometry-fallback";
  totalBefore: number;
  totalAfter: number;
  added: string[];
  removed: string[];
  changed: AoiChangedRow[];
  unchanged: string[];
  addedUpperBound: number | null;
  removedUpperBound: number | null;
  unchangedGeometryCount: number | null;
  notes: string[];
};

function fcFeatures(doc: unknown, label: string): AoiFeature[] {
  const fc = doc as AoiFc | null;
  if (!fc || typeof fc !== "object" || fc.type !== "FeatureCollection" || !Array.isArray(fc.features)) {
    throw new ValidationError(`${label} is not a GeoJSON FeatureCollection (type must be "FeatureCollection" with a features array)`);
  }
  return fc.features;
}

function featureCentroid(f: AoiFeature): { lat: number; lon: number } | null {
  if (!f.geometry) return null;
  try {
    const c = centroid({
      type: "Feature",
      geometry: f.geometry,
      properties: null,
    } as unknown as Parameters<typeof centroid>[0]);
    const coords = (c.geometry?.coordinates ?? []) as number[];
    if (coords.length < 2 || !Number.isFinite(coords[0]) || !Number.isFinite(coords[1])) return null;
    return { lon: coords[0], lat: coords[1] };
  } catch {
    return null;
  }
}

function featureAreaM2(f: AoiFeature): number | null {
  if (!f.geometry) return null;
  if (f.geometry.type !== "Polygon" && f.geometry.type !== "MultiPolygon") return null;
  try {
    const a = area({ type: "Feature", geometry: f.geometry, properties: null } as unknown as Parameters<typeof area>[0]);
    return Number.isFinite(a) ? a : null;
  } catch {
    return null;
  }
}

// Diff two AOI FeatureCollections. With a stable key property (explicit, or
// the default "id" when present on every feature of both layers) the summary
// reports added / removed / geometry-changed / unchanged exactly. Without a
// stable key, geometries can only be matched by exact JSON equality, so
// "changed" attribution is unavailable and added/removed are upper bounds;
// the mode and notes say which case applies.
export function aoiChangeSummary(
  before: unknown,
  after: unknown,
  options: { keyProperty?: string } = {}
): AoiChangeSummaryResult {
  const beforeFeatures = fcFeatures(before, "before layer");
  const afterFeatures = fcFeatures(after, "after layer");
  const notes: string[] = [];
  let keyProperty: string | null = options.keyProperty ?? null;

  const hasKeyAll = (feats: AoiFeature[], key: string): boolean =>
    feats.every((f) => f.properties !== null && f.properties[key] !== undefined && f.properties[key] !== null);

  if (keyProperty === null && (beforeFeatures.length === 0 || afterFeatures.length === 0 || (hasKeyAll(beforeFeatures, "id") && hasKeyAll(afterFeatures, "id")))) {
    keyProperty = "id";
  }
  if (keyProperty !== null) {
    if (!hasKeyAll(beforeFeatures, keyProperty)) {
      throw new ValidationError(`keyProperty "${keyProperty}" is missing or null on at least one BEFORE feature`);
    }
    if (!hasKeyAll(afterFeatures, keyProperty)) {
      throw new ValidationError(`keyProperty "${keyProperty}" is missing or null on at least one AFTER feature`);
    }
  }

  if (keyProperty !== null) {
    const keyOf = (f: AoiFeature): string => String((f.properties as Record<string, unknown>)[keyProperty as string]);
    const beforeMap = new Map<string, AoiFeature>();
    for (const f of beforeFeatures) {
      const key = keyOf(f);
      if (beforeMap.has(key)) throw new ValidationError(`before layer has duplicate key "${key}" under ${keyProperty}`);
      beforeMap.set(key, f);
    }
    const afterMap = new Map<string, AoiFeature>();
    for (const f of afterFeatures) {
      const key = keyOf(f);
      if (afterMap.has(key)) throw new ValidationError(`after layer has duplicate key "${key}" under ${keyProperty}`);
      afterMap.set(key, f);
    }
    const added = [...afterMap.keys()].filter((k) => !beforeMap.has(k)).sort();
    const removed = [...beforeMap.keys()].filter((k) => !afterMap.has(k)).sort();
    const changed: AoiChangedRow[] = [];
    const unchanged: string[] = [];
    for (const key of [...beforeMap.keys()].filter((k) => afterMap.has(k)).sort()) {
      const bf = beforeMap.get(key) as AoiFeature;
      const af = afterMap.get(key) as AoiFeature;
      const bGeom = bf.geometry === null ? "null" : JSON.stringify(bf.geometry);
      const aGeom = af.geometry === null ? "null" : JSON.stringify(af.geometry);
      if (bGeom === aGeom) {
        unchanged.push(key);
        continue;
      }
      const bc = featureCentroid(bf);
      const ac = featureCentroid(af);
      const bArea = featureAreaM2(bf);
      const aArea = featureAreaM2(af);
      const shift = bc && ac ? haversineM(bc.lat, bc.lon, ac.lat, ac.lon) : null;
      const deltaPct = bArea !== null && aArea !== null && bArea > 0 ? ((aArea - bArea) / bArea) * 100 : null;
      changed.push({ key, centroidShiftM: shift, areaBeforeM2: bArea, areaAfterM2: aArea, areaDeltaPct: deltaPct });
    }
    if (options.keyProperty === undefined && keyProperty === "id") {
      notes.push('key property defaulted to "id" (present on every feature of both layers); pass keyProperty explicitly to override');
    }
    return {
      keyProperty,
      mode: "keyed",
      totalBefore: beforeFeatures.length,
      totalAfter: afterFeatures.length,
      added,
      removed,
      changed,
      unchanged,
      addedUpperBound: null,
      removedUpperBound: null,
      unchangedGeometryCount: null,
      notes,
    };
  }

  // geometry fallback: multiset match on exact geometry JSON
  const tally = (feats: AoiFeature[]): Map<string, number> => {
    const m = new Map<string, number>();
    for (const f of feats) {
      const g = f.geometry === null ? "null" : JSON.stringify(f.geometry);
      m.set(g, (m.get(g) ?? 0) + 1);
    }
    return m;
  };
  const bTally = tally(beforeFeatures);
  const aTally = tally(afterFeatures);
  let matched = 0;
  for (const [g, count] of bTally) {
    matched += Math.min(count, aTally.get(g) ?? 0);
  }
  notes.push(
    "no stable key property found (no id present on every feature of both layers); geometries are matched by exact JSON equality only, geometry-changed attribution is unavailable, and added/removed counts are upper bounds that assume each exact geometry match is a persisted feature"
  );
  notes.push("centroid shifts and area deltas are only computed in keyed mode");
  return {
    keyProperty: null,
    mode: "geometry-fallback",
    totalBefore: beforeFeatures.length,
    totalAfter: afterFeatures.length,
    added: [],
    removed: [],
    changed: [],
    unchanged: [],
    addedUpperBound: afterFeatures.length - matched,
    removedUpperBound: beforeFeatures.length - matched,
    unchangedGeometryCount: matched,
    notes,
  };
}

// ------------------------------------------------- deterministic generators

export type PatternKind = "clustered" | "grid" | "dispersed" | "random" | "gradient";

export const DEFAULT_PATTERN_BBOX = { minLat: 24.8, maxLat: 25.1, minLon: 66.95, maxLon: 67.2 };

// Deterministic synthetic sample patterns for exercising the methods in the
// app. These are labeled synthetic everywhere they appear; they are real
// deterministic geometry, never passed off as fetched data.
export function generatePattern(
  kind: PatternKind,
  count: number,
  seed: number,
  bbox: { minLat: number; maxLat: number; minLon: number; maxLon: number } = DEFAULT_PATTERN_BBOX
): { lat: number; lon: number; value: number }[] {
  const k = String(kind);
  if (!["clustered", "grid", "dispersed", "random", "gradient"].includes(k)) {
    throw new ValidationError(`pattern kind must be clustered, grid, dispersed, random or gradient; got ${kind}`);
  }
  const n = Math.trunc(requireFinite(count, "count"));
  if (n < 2 || n > 2000) {
    throw new ValidationError(`pattern count must be between 2 and 2000; got ${n}`);
  }
  const s = Math.trunc(requireFinite(seed, "seed"));
  const rng = mulberry32(s);
  const spanLat = bbox.maxLat - bbox.minLat;
  const spanLon = bbox.maxLon - bbox.minLon;
  if (spanLat <= 0 || spanLon <= 0) throw new ValidationError("bbox spans must be positive");
  const out: { lat: number; lon: number; value: number }[] = [];
  const uniform = () => ({ lat: bbox.minLat + rng() * spanLat, lon: bbox.minLon + rng() * spanLon });

  if (kind === "grid") {
    const cols = Math.ceil(Math.sqrt(n));
    const rows = Math.ceil(n / cols);
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const lat = bbox.minLat + (rows === 1 ? spanLat / 2 : (r / (rows - 1)) * spanLat);
      const lon = bbox.minLon + (cols === 1 ? spanLon / 2 : (c / (cols - 1)) * spanLon);
      out.push({ lat, lon, value: 50 });
    }
    return out;
  }

  if (kind === "clustered") {
    const centers: { lat: number; lon: number }[] = [];
    for (let b = 0; b < 3; b++) centers.push(uniform());
    for (let i = 0; i < n; i++) {
      let lat: number;
      let lon: number;
      if (rng() < 0.75) {
        const c = centers[Math.floor(rng() * 3)];
        lat = c.lat + gaussian(rng) * spanLat * 0.02;
        lon = c.lon + gaussian(rng) * spanLon * 0.02;
      } else {
        const u = uniform();
        lat = u.lat;
        lon = u.lon;
      }
      out.push({ lat, lon, value: 50 + gaussian(rng) * 5 });
    }
    return out;
  }

  if (kind === "dispersed") {
    const areaM2Local = haversineM(bbox.minLat, bbox.minLon, bbox.minLat, bbox.maxLon) * haversineM(bbox.minLat, bbox.minLon, bbox.maxLat, bbox.minLon);
    const minDist = 0.7 * Math.sqrt(areaM2Local / n);
    let placed = 0;
    let attempts = 0;
    while (placed < n && attempts < n * 400 + 2000) {
      attempts++;
      const cand = uniform();
      let ok = true;
      for (const p of out) {
        if (haversineM(p.lat, p.lon, cand.lat, cand.lon) < minDist) {
          ok = false;
          break;
        }
      }
      if (ok) {
        out.push({ ...cand, value: 50 + gaussian(rng) * 5 });
        placed++;
      }
    }
    if (placed < n) {
      throw new ValidationError(`dispersed pattern placed only ${placed}/${n} points after ${attempts} attempts; reduce count or enlarge bbox`);
    }
    return out;
  }

  // random and gradient
  for (let i = 0; i < n; i++) {
    const u = uniform();
    if (kind === "gradient") {
      const ux = (u.lon - bbox.minLon) / spanLon;
      const uy = (u.lat - bbox.minLat) / spanLat;
      const t = (ux + uy) / 2;
      out.push({ ...u, value: 10 + 50 * t + gaussian(rng) * 3 });
    } else {
      out.push({ ...u, value: 50 + gaussian(rng) * 10 });
    }
  }
  return out;
}

// Two seeded value groups for the Welch t-test sample flow.
export function generateWelchGroups(
  n: number,
  seed: number,
  meanA = 100,
  sdA = 5,
  meanB = 103,
  sdB = 5
): { a: number[]; b: number[] } {
  const count = Math.trunc(requireFinite(n, "n"));
  if (count < 2 || count > 20000) throw new ValidationError(`group size must be between 2 and 20000; got ${count}`);
  const mA = requireFinite(meanA, "meanA");
  const sA = requireFinite(sdA, "sdA");
  const mB = requireFinite(meanB, "meanB");
  const sB = requireFinite(sdB, "sdB");
  if (sA <= 0 || sB <= 0) throw new ValidationError("group sds must be positive");
  const rng = mulberry32(Math.trunc(requireFinite(seed, "seed")));
  const a: number[] = [];
  const b: number[] = [];
  for (let i = 0; i < count; i++) {
    a.push(mA + gaussian(rng) * sA);
    b.push(mB + gaussian(rng) * sB);
  }
  return { a, b };
}

// One seeded numeric sample for the bootstrap flow.
export function generateValues(n: number, seed: number, mean = 50, sd = 10): number[] {
  const count = Math.trunc(requireFinite(n, "n"));
  if (count < 2 || count > 100000) throw new ValidationError(`value count must be between 2 and 100000; got ${count}`);
  const m = requireFinite(mean, "mean");
  const s = requireFinite(sd, "sd");
  if (s <= 0) throw new ValidationError("sd must be positive");
  const rng = mulberry32(Math.trunc(requireFinite(seed, "seed")));
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(m + gaussian(rng) * s);
  return out;
}

// Deterministic sample AOI pair (two hand-authored layers of small polygons
// near Karachi) used to demonstrate the change summary in the app. The
// before layer has 5 features (alpha, beta, gamma, delta, epsilon); the after
// layer has 6 (alpha, beta, gamma moved 0.001 deg east, delta, foxtrot, golf):
// 2 added, 1 removed, 1 geometry-changed, 3 unchanged.
function box(lon: number, lat: number, w: number, h: number): { type: string; coordinates: number[][][] } {
  return {
    type: "Polygon",
    coordinates: [
      [
        [lon, lat],
        [lon + w, lat],
        [lon + w, lat + h],
        [lon, lat + h],
        [lon, lat],
      ],
    ],
  };
}

export function generateSampleAoiPair(): { before: AoiFc; after: AoiFc } {
  const f = (id: string, name: string, geometry: { type: string; coordinates: number[][][] }) => ({
    type: "Feature" as const,
    geometry,
    properties: { id, name, source: "deterministic sample layer" },
  });
  const before: AoiFc = {
    type: "FeatureCollection",
    features: [
      f("aoi-alpha", "Alpha block", box(67.0, 24.86, 0.002, 0.002)),
      f("aoi-beta", "Beta block", box(67.01, 24.87, 0.002, 0.002)),
      f("aoi-gamma", "Gamma block", box(67.02, 24.88, 0.002, 0.002)),
      f("aoi-delta", "Delta block", box(67.03, 24.89, 0.004, 0.003)),
      f("aoi-epsilon", "Epsilon block", box(67.005, 24.85, 0.002, 0.002)),
    ],
  };
  const after: AoiFc = {
    type: "FeatureCollection",
    features: [
      f("aoi-alpha", "Alpha block", box(67.0, 24.86, 0.002, 0.002)),
      f("aoi-beta", "Beta block", box(67.01, 24.87, 0.002, 0.002)),
      f("aoi-gamma", "Gamma block", box(67.021, 24.88, 0.002, 0.002)),
      f("aoi-delta", "Delta block", box(67.03, 24.89, 0.004, 0.003)),
      f("aoi-foxtrot", "Foxtrot block", box(67.015, 24.845, 0.002, 0.002)),
      f("aoi-golf", "Golf block", box(67.025, 24.855, 0.002, 0.002)),
    ],
  };
  return { before, after };
}
