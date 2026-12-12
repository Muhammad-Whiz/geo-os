// GEO OS GeoAI (catalogue department P): classical machine learning from
// scratch over user-provided geospatial vector attributes. Pure deterministic
// functions only; no I/O. The API route under /api/geoos/geoai parses the
// pasted FeatureCollection and calls these functions.
//
// Honesty framing, stated everywhere it matters:
// - this is classical ML implemented from scratch (k-means, k-NN, Gaussian
//   naive Bayes, OLS, robust anomaly scores, IDW and kriging-lite). There is
//   NO deep learning, NO neural network, NO pretrained model, NO satellite
//   imagery inference anywhere in this module.
// - every stochastic step is seeded (mulberry32) so identical requests give
//   byte-identical responses; Math.random is never used.
// - distances are planar Euclidean over the coordinates as pasted (no geodesic
//   correction); callers should paste projected coordinates or small extents.
//
// Algorithm citations:
// - k-means: MacQueen 1967 ("Some Methods for classification and Analysis of
//   Multivariate Observations"); k-means++ seeding: Arthur and Vassilvitskii
//   2007 ("k-means++: The Advantages of Careful Seeding"), real D2 sampling.
// - silhouette: Rousseeuw 1987, s = (b - a) / max(a, b); a point alone in its
//   cluster gets s = 0 by definition.
// - k-NN: Cover and Hart 1967 ("Nearest neighbor pattern classification");
//   leave-one-out evaluation refits the min-max scaling per fold (no leakage).
// - Gaussian naive Bayes: standard formulation with per-class mean and
//   variance and a Laplace-style variance floor (sklearn-style epsilon).
// - OLS: normal equations solved by hand-written Gaussian elimination with
//   partial pivoting (no external matrix dependency); coefficient p-values
//   and the model F p-value use a continued-fraction regularized incomplete
//   beta with the Lanczos log-gamma (Numerical Recipes 3rd ed gammln/betai
//   pattern, g=5, N=6).
// - robust anomaly scores: MAD z-score 0.6745*|x - median| / MAD (0.6745 is
//   the 75th percentile of the standard normal, making the MAD z comparable
//   to an ordinary z under normality) plus the 1.5*IQR fence; multivariate
//   Mahalanobis distance on the ridge-regularized covariance.
// - interpolation: inverse distance weighting (power p, optional k-nearest)
//   and ordinary kriging-lite for n <= 200 points: empirical semivariogram
//   with a spherical model fitted by moments; kriging systems are solved with
//   the same Gaussian elimination. Kriging-lite ASSUMES stationarity and
//   isotropy and reports that assumption in every result.

// ------------------------------------------------------------------ errors

export class ValidationError extends Error {}

function requireFinite(v: number, label: string): number {
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new ValidationError(`${label} must be a finite number; got ${String(v)}`);
  }
  return v;
}

function requireInt(v: number, label: string, min: number, max: number): number {
  const i = requireFinite(v, label);
  if (!Number.isInteger(i)) throw new ValidationError(`${label} must be an integer; got ${v}`);
  if (i < min || i > max) throw new ValidationError(`${label} must be between ${min} and ${max}; got ${i}`);
  return i;
}

// --------------------------------------------------------------------- prng

// mulberry32: tiny deterministic 32-bit PRNG (same construction used across
// GEO OS libs). Same seed, same sequence, on every runtime; the only
// randomness source in this module.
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

// ------------------------------------------------------------ linear algebra

// Gaussian elimination with partial pivoting on the augmented system
// [A | b]. Throws (honest error) when a pivot collapses relative to the
// matrix scale; no external matrix dependency anywhere.
export function solveLinearSystem(a: number[][], b: number[]): number[] {
  const n = a.length;
  if (n === 0 || a.some((row) => row.length !== n) || b.length !== n) {
    throw new ValidationError(`solveLinearSystem needs a square n x n matrix and an n vector; got ${n} rows, widths ${a.map((r) => r.length).join(",")}, rhs ${b.length}`);
  }
  const m = a.map((row, i) => [...row, b[i]]);
  let maxAbs = 0;
  for (const row of a) for (const v of row) maxAbs = Math.max(maxAbs, Math.abs(v));
  const eps = 1e-12 * (maxAbs || 1);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
    }
    if (Math.abs(m[piv][col]) <= eps) {
      throw new ValidationError(`linear system is singular or near-singular at column ${col} (pivot ${m[piv][col]} vs tolerance ${eps}); remove duplicate or collinear inputs`);
    }
    if (piv !== col) {
      const tmp = m[piv];
      m[piv] = m[col];
      m[col] = tmp;
    }
    for (let r = col + 1; r < n; r++) {
      const f = m[r][col] / m[col][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) m[r][c] -= f * m[col][c];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = m[i][n];
    for (let j = i + 1; j < n; j++) s -= m[i][j] * x[j];
    x[i] = s / m[i][i];
  }
  return x;
}

// Matrix inverse by Gauss-Jordan elimination with partial pivoting.
export function invertMatrix(a: number[][]): number[][] {
  const n = a.length;
  if (n === 0 || a.some((row) => row.length !== n)) {
    throw new ValidationError(`invertMatrix needs a square n x n matrix; got ${n} rows, widths ${a.map((r) => r.length).join(",")}`);
  }
  const m = a.map((row, i) => [...row, ...new Array<number>(n).fill(0).map((_, j) => (i === j ? 1 : 0))]);
  let maxAbs = 0;
  for (const row of a) for (const v of row) maxAbs = Math.max(maxAbs, Math.abs(v));
  const eps = 1e-12 * (maxAbs || 1);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
    }
    if (Math.abs(m[piv][col]) <= eps) {
      throw new ValidationError(`matrix is singular or near-singular at column ${col} (pivot ${m[piv][col]} vs tolerance ${eps}); cannot invert`);
    }
    if (piv !== col) {
      const tmp = m[piv];
      m[piv] = m[col];
      m[col] = tmp;
    }
    const d = m[col][col];
    for (let c = 0; c < 2 * n; c++) m[col][c] /= d;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r][col];
      if (f === 0) continue;
      for (let c = 0; c < 2 * n; c++) m[r][c] -= f * m[col][c];
    }
  }
  return m.map((row) => row.slice(n));
}

// ------------------------------------------------- incomplete beta (NR-style)

// Lanczos log-gamma (Numerical Recipes 3rd ed gammln, g=5, N=6 series),
// accurate to about 1e-13 relative for z > 0.
export function gammaln(z: number): number {
  const zz = requireFinite(z, "gammaln argument");
  if (zz <= 0) throw new ValidationError(`gammaln needs a positive argument; got ${zz}`);
  if (zz < 0.5) {
    // reflection formula keeps the series in its accurate range
    return Math.log(Math.PI / Math.sin(Math.PI * zz)) - gammaln(1 - zz);
  }
  const cof = [
    76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  let y = zz;
  let ser = 1.000000000190015;
  for (let j = 0; j <= 5; j++) {
    y += 1;
    ser += cof[j] / y;
  }
  const tmp = zz + 5.5 - (zz + 0.5) * Math.log(zz + 5.5);
  return -tmp + Math.log((2.5066282746310005 * ser) / zz);
}

// Continued fraction for the incomplete beta (Numerical Recipes betacf).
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

// Regularized incomplete beta I_x(a, b) = P(Beta(a, b) <= x), by the
// continued-fraction method (Numerical Recipes betai). Symmetry identity:
// betainc(a, b, x) + betainc(b, a, 1 - x) = 1 (checked by the verifier).
export function betainc(a: number, b: number, x: number): number {
  const aa = requireFinite(a, "betainc a");
  const bb = requireFinite(b, "betainc b");
  const xx = requireFinite(x, "betainc x");
  if (aa <= 0 || bb <= 0) throw new ValidationError(`betainc needs positive a and b; got a ${aa}, b ${bb}`);
  if (xx < 0 || xx > 1) throw new ValidationError(`betainc needs x in [0, 1]; got ${xx}`);
  if (xx === 0) return 0;
  if (xx === 1) return 1;
  const bt = Math.exp(
    gammaln(aa + bb) - gammaln(aa) - gammaln(bb) + aa * Math.log(xx) + bb * Math.log(1 - xx)
  );
  if (xx < (aa + 1) / (aa + bb + 2)) return (bt * betacf(aa, bb, xx)) / aa;
  return 1 - (bt * betacf(bb, aa, 1 - xx)) / bb;
}

// Two-sided p-value of the t distribution with df degrees of freedom:
// P(|T| >= |t|) = I_{df/(df+t^2)}(df/2, 1/2).
export function tTwoSidedP(t: number, df: number): number {
  const tt = requireFinite(t, "t statistic");
  const d = requireFinite(df, "df");
  if (d <= 0) throw new ValidationError(`tTwoSidedP needs positive df; got ${d}`);
  if (!Number.isFinite(tt)) return 0;
  return betainc(d / 2, 0.5, d / (d + tt * tt));
}

// Upper-tail p-value of the F distribution: P(F_{df1,df2} >= f)
// = I_{df2/(df2 + df1*f)}(df2/2, df1/2).
export function fPValue(f: number, df1: number, df2: number): number {
  const ff = requireFinite(f, "F statistic");
  const d1 = requireFinite(df1, "df1");
  const d2 = requireFinite(df2, "df2");
  if (d1 <= 0 || d2 <= 0) throw new ValidationError(`fPValue needs positive df1 and df2; got ${d1}, ${d2}`);
  if (!Number.isFinite(ff)) return 0;
  if (ff <= 0) return 1;
  return betainc(d2 / 2, d1 / 2, d2 / (d2 + d1 * ff));
}

// ------------------------------------------------------------- shared stats

export function euclidean(a: number[], b: number[]): number {
  if (a.length !== b.length) throw new ValidationError(`euclidean needs equal-length vectors; got ${a.length} vs ${b.length}`);
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return Math.sqrt(s);
}

// Percentile with linear interpolation between closest ranks (R type 7, the
// same definition the GEO OS stats module uses).
export function percentileSorted(sorted: number[], p: number): number {
  if (sorted.length === 0) return NaN;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function popVariance(values: number[]): number {
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  return values.reduce((a, b) => a + (b - mean) * (b - mean), 0) / n;
}

// ---------------------------------------------------------------- min-max

export type MinmaxBounds = { mins: number[]; maxes: number[] };

// Fit per-feature min and max. Constant columns (max == min) scale to 0 and
// say so; the caller is expected to state this in its note.
export function fitMinmax(rows: number[][]): MinmaxBounds {
  if (rows.length === 0 || rows[0].length === 0) {
    throw new ValidationError("fitMinmax needs at least one row with at least one feature");
  }
  const d = rows[0].length;
  const mins = new Array<number>(d).fill(Infinity);
  const maxes = new Array<number>(d).fill(-Infinity);
  for (const r of rows) {
    for (let j = 0; j < d; j++) {
      if (r[j] < mins[j]) mins[j] = r[j];
      if (r[j] > maxes[j]) maxes[j] = r[j];
    }
  }
  return { mins, maxes };
}

export function applyMinmax(row: number[], bounds: MinmaxBounds): number[] {
  return row.map((v, j) => {
    const span = bounds.maxes[j] - bounds.mins[j];
    return span > 0 ? (v - bounds.mins[j]) / span : 0;
  });
}

// ------------------------------------------------------------------ k-means

export type KmeansOptions = {
  seed?: number;
  maxIter?: number;
  tol?: number;
  normalize?: "none" | "minmax";
};

export type KmeansResult = {
  k: number;
  n: number;
  dims: number;
  seed: number;
  maxIter: number;
  tol: number;
  normalize: "none" | "minmax";
  iterations: number;
  stopReason: "assignments-stable" | "centroid-shift" | "max-iter";
  assignments: number[];
  counts: number[];
  centroids: number[][]; // reported in the ORIGINAL input space
  wss: number; // within-cluster sum of squares in the space distances were computed in
  silhouettes: number[];
  meanSilhouette: number;
  emptyClusterFixes: number;
  note: string;
};

// One D2 (squared-distance) sampling step of k-means++ (Arthur and
// Vassilvitskii 2007): the next center is drawn with probability proportional
// to the squared distance to the nearest already-chosen center.
function kmeansPlusPlusSeed(work: number[][], k: number, rng: () => number): number[][] {
  const n = work.length;
  const centers: number[][] = [work[Math.floor(rng() * n)].slice()];
  const d2 = new Array<number>(n).fill(0);
  for (let c = 1; c < k; c++) {
    let sumD = 0;
    for (let i = 0; i < n; i++) {
      let best = Infinity;
      for (const ctr of centers) {
        const dd = euclidean(work[i], ctr);
        const sq = dd * dd;
        if (sq < best) best = sq;
      }
      d2[i] = best;
      sumD += best;
    }
    let idx: number;
    if (sumD <= 0) {
      // every point already coincides with a center: fall back to an even
      // seeded draw (deterministic) and say so in the result note
      idx = Math.floor(rng() * n);
    } else {
      const r = rng() * sumD;
      let cum = 0;
      idx = n - 1;
      for (let i = 0; i < n; i++) {
        cum += d2[i];
        if (cum >= r) {
          idx = i;
          break;
        }
      }
    }
    centers.push(work[idx].slice());
  }
  return centers;
}

// k-means (MacQueen 1967) with k-means++ seeding. Lloyd iterations until the
// assignments are stable or the max centroid shift drops below tol. An empty
// cluster is re-seeded with the point farthest from its assigned centroid
// (deterministic: first index among ties), counted in emptyClusterFixes.
export function kmeans(rows: number[][], k: number, opts: KmeansOptions = {}): KmeansResult {
  const n = rows.length;
  if (n === 0) throw new ValidationError("kmeans needs at least one point");
  const dims = rows[0].length;
  if (dims < 1) throw new ValidationError("kmeans needs at least one feature dimension");
  for (let i = 0; i < n; i++) {
    if (rows[i].length !== dims) throw new ValidationError(`kmeans rows must share one width; row ${i} has ${rows[i].length}, expected ${dims}`);
    for (let j = 0; j < dims; j++) requireFinite(rows[i][j], `rows[${i}][${j}]`);
  }
  const kk = requireInt(k, "k", 1, n);
  const seed = Math.trunc(requireFinite(opts.seed ?? 42, "seed"));
  const maxIter = requireInt(opts.maxIter ?? 300, "maxIter", 1, 10000);
  const tol = requireFinite(opts.tol ?? 1e-10, "tol");
  if (tol <= 0) throw new ValidationError(`tol must be positive; got ${tol}`);
  const normalize = opts.normalize ?? "none";
  if (normalize !== "none" && normalize !== "minmax") {
    throw new ValidationError(`normalize must be "none" or "minmax"; got ${JSON.stringify(normalize)}`);
  }
  const rng = mulberry32(seed);
  const work = normalize === "minmax" ? rows.map((r) => applyMinmax(r, fitMinmax(rows))) : rows.map((r) => r.slice());

  let centroids = kmeansPlusPlusSeed(work, kk, rng);
  let assignments = new Array<number>(n).fill(-1);
  let iterations = 0;
  let stopReason: KmeansResult["stopReason"] = "max-iter";
  let emptyClusterFixes = 0;
  for (let it = 1; it <= maxIter; it++) {
    // assignment: nearest centroid, ties keep the lower centroid index
    const next = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      let best = Infinity;
      let bestC = 0;
      for (let c = 0; c < kk; c++) {
        const d = euclidean(work[i], centroids[c]);
        if (d < best) {
          best = d;
          bestC = c;
        }
      }
      next[i] = bestC;
    }
    // update: means; empty cluster re-seeded with the farthest point
    const sums = Array.from({ length: kk }, () => new Array<number>(dims).fill(0));
    const cnts = new Array<number>(kk).fill(0);
    for (let i = 0; i < n; i++) {
      cnts[next[i]] += 1;
      for (let j = 0; j < dims; j++) sums[next[i]][j] += work[i][j];
    }
    const nextCentroids = Array.from({ length: kk }, (_, c) =>
      cnts[c] > 0 ? sums[c].map((s) => s / cnts[c]) : centroids[c].slice()
    );
    for (let c = 0; c < kk; c++) {
      if (cnts[c] === 0) {
        let far = 0;
        let farD = -1;
        for (let i = 0; i < n; i++) {
          const d = euclidean(work[i], nextCentroids[next[i]]);
          if (d > farD) {
            farD = d;
            far = i;
          }
        }
        nextCentroids[c] = work[far].slice();
        next[far] = c;
        emptyClusterFixes += 1;
      }
    }
    let shift = 0;
    for (let c = 0; c < kk; c++) shift = Math.max(shift, euclidean(nextCentroids[c], centroids[c]));
    const stable = next.every((v, i) => v === assignments[i]);
    centroids = nextCentroids;
    assignments = next;
    iterations = it;
    if (stable) {
      stopReason = "assignments-stable";
      break;
    }
    if (shift <= tol) {
      stopReason = "centroid-shift";
      break;
    }
  }

  // within-cluster sum of squares in the working space
  let wss = 0;
  for (let i = 0; i < n; i++) {
    const d = euclidean(work[i], centroids[assignments[i]]);
    wss += d * d;
  }

  // per-point silhouette (Rousseeuw 1987) in the same working space
  const sil = silhouetteScores(work, assignments, kk);
  const counts = new Array<number>(kk).fill(0);
  for (const a of assignments) counts[a] += 1;

  // map centroids back to the original input space when scaled
  const bounds = normalize === "minmax" ? fitMinmax(rows) : null;
  const outCentroids = centroids.map((c) =>
    bounds
      ? c.map((v, j) => {
          const span = bounds.maxes[j] - bounds.mins[j];
          return span > 0 ? v * span + bounds.mins[j] : bounds.mins[j];
        })
      : c
  );

  const note =
    `classical k-means from scratch (MacQueen 1967) with k-means++ D2 seeding ` +
    `(Arthur-Vassilvitskii 2007), mulberry32 seed ${seed}; distances are planar Euclidean` +
    (normalize === "minmax"
      ? " on min-max scaled features (constant columns scale to 0); WSS and silhouettes are computed in the scaled space and centroids are mapped back to the input space"
      : " on raw features; WSS and silhouettes are computed in the input space") +
    `; empty clusters are re-seeded with the farthest point (${emptyClusterFixes} fixes); ` +
    `stopped after ${iterations} iteration(s): ${stopReason}` +
    (tol ? ` (tol ${tol})` : "");

  return {
    k: kk,
    n,
    dims,
    seed,
    maxIter,
    tol,
    normalize,
    iterations,
    stopReason,
    assignments,
    counts,
    centroids: outCentroids,
    wss,
    silhouettes: sil.scores,
    meanSilhouette: sil.scores.reduce((a, b) => a + b, 0) / n,
    emptyClusterFixes,
    note,
  };
}

// silhouette helper: s = (b - a) / max(a, b); a point alone in its cluster
// gets s = 0 by definition; coincident clusters (max(a,b) == 0) also get 0.
export function silhouetteScores(work: number[][], assignments: number[], k: number): { scores: number[]; note: string } {
  const n = work.length;
  const clusters: number[][] = Array.from({ length: k }, () => []);
  for (let i = 0; i < n; i++) clusters[assignments[i]].push(i);
  const scores = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const own = clusters[assignments[i]];
    if (own.length <= 1) continue; // lone point: s = 0 by definition
    let a = 0;
    for (const j of own) {
      if (j === i) continue;
      a += euclidean(work[i], work[j]);
    }
    a /= own.length - 1;
    let b = Infinity;
    for (let c = 0; c < k; c++) {
      if (c === assignments[i] || clusters[c].length === 0) continue;
      let m = 0;
      for (const j of clusters[c]) m += euclidean(work[i], work[j]);
      m /= clusters[c].length;
      if (m < b) b = m;
    }
    const denom = Math.max(a, b);
    scores[i] = denom > 0 ? (b - a) / denom : 0;
  }
  return {
    scores,
    note: "silhouette s = (b - a)/max(a, b) with mean Euclidean distances; a point alone in its cluster gets s = 0 by definition (Rousseeuw 1987)",
  };
}

// elbow helper: WSS for each k in 2..8 (capped at n-1) with the delta from
// the previous k; all runs share the seed so the curve is reproducible.
export type ElbowResult = {
  ks: number[];
  wss: number[];
  deltas: (number | null)[];
  seed: number;
  note: string;
};

export function kmeansElbow(rows: number[][], opts: KmeansOptions = {}): ElbowResult {
  const n = rows.length;
  if (n < 3) throw new ValidationError(`elbow needs at least 3 points (k runs 2..8 capped at n-1); got ${n}`);
  const kMax = Math.min(8, n - 1);
  const ks: number[] = [];
  const wss: number[] = [];
  for (let k = 2; k <= kMax; k++) {
    const r = kmeans(rows, k, opts);
    ks.push(k);
    wss.push(r.wss);
  }
  const deltas: (number | null)[] = wss.map((w, i) => (i === 0 ? null : wss[i - 1] - w));
  return {
    ks,
    wss,
    deltas,
    seed: Math.trunc(requireFinite(opts.seed ?? 42, "seed")),
    note: `elbow helper: WSS for k = ${ks[0]}..${ks[ks.length - 1]} (capped at n-1 = ${n - 1}); each delta is WSS(k-1) - WSS(k); pick k where the delta stops paying, the helper does not choose for you`,
  };
}

// --------------------------------------------------------------------- k-NN

export type KnnOptions = {
  normalize?: "none" | "minmax";
};

export type ConfusionMatrix = {
  classes: string[];
  matrix: number[][]; // rows = true class, columns = predicted class
};

export type PerClassMetric = {
  label: string;
  support: number;
  tp: number;
  fp: number;
  fn: number;
  precision: number;
  recall: number;
  f1: number;
};

function confusionFromPredictions(classes: string[], truth: string[], pred: string[]): ConfusionMatrix {
  const idx = new Map(classes.map((c, i) => [c, i]));
  const matrix = classes.map(() => new Array<number>(classes.length).fill(0));
  for (let i = 0; i < truth.length; i++) {
    matrix[idx.get(truth[i]) as number][idx.get(pred[i]) as number] += 1;
  }
  return { classes, matrix };
}

function perClassMetrics(cm: ConfusionMatrix): PerClassMetric[] {
  return cm.classes.map((label, i) => {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (let r = 0; r < cm.classes.length; r++) {
      for (let c = 0; c < cm.classes.length; c++) {
        if (r === i && c === i) tp = cm.matrix[r][c];
        else if (c === i) fp += cm.matrix[r][c];
        else if (r === i) fn += cm.matrix[r][c];
      }
    }
    const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
    return { label, support: tp + fn, tp, fp, fn, precision, recall, f1 };
  });
}

// k-NN classification with leave-one-out evaluation on the caller's own
// labeled set (Cover and Hart 1967). Votes scan neighbors in distance order
// (ties by index); a majority tie goes to the first class to reach the final
// maximum count while scanning, a deterministic rule. Min-max scaling bounds
// are refit on the n-1 training rows of EACH fold so the held-out point never
// leaks into the scaling; a held-out value outside the training range
// extrapolates beyond [0, 1] and is not clipped.
export type KnnClassifyResult = {
  n: number;
  k: number;
  dims: number;
  mode: "classify";
  normalize: "none" | "minmax";
  classes: string[];
  predictions: { index: number; truth: string; predicted: string; correct: boolean; neighborDistances: number[] }[];
  accuracy: number;
  confusion: ConfusionMatrix;
  perClass: PerClassMetric[];
  note: string;
};

export function knnClassifyLoo(rows: number[][], labels: string[], k: number, opts: KnnOptions = {}): KnnClassifyResult {
  const n = rows.length;
  if (n < 2) throw new ValidationError(`k-NN needs at least 2 points for leave-one-out; got ${n}`);
  const dims = rows[0].length;
  const kk = requireInt(k, "k", 1, n - 1);
  if (labels.length !== n) throw new ValidationError(`labels length ${labels.length} does not match rows ${n}`);
  const normalize = opts.normalize ?? "minmax";
  if (normalize !== "none" && normalize !== "minmax") {
    throw new ValidationError(`normalize must be "none" or "minmax"; got ${JSON.stringify(normalize)}`);
  }
  const classes = [...new Set(labels)].sort();
  const predictions: KnnClassifyResult["predictions"] = [];
  for (let i = 0; i < n; i++) {
    const train: number[][] = [];
    const trainLabels: string[] = [];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      train.push(rows[j]);
      trainLabels.push(labels[j]);
    }
    const bounds = normalize === "minmax" ? fitMinmax(train) : null;
    const query = bounds ? applyMinmax(rows[i], bounds) : rows[i];
    const scored = train.map((r, j) => {
      const tr = bounds ? applyMinmax(r, bounds) : r;
      return { d: euclidean(query, tr), label: trainLabels[j] };
    });
    scored.sort((p, q) => p.d - q.d || 0); // stable sort keeps index order on ties
    const top = scored.slice(0, kk);
    const counts = new Map<string, number>();
    let bestLabel = "";
    let bestCount = -1;
    for (const s of top) {
      const c = (counts.get(s.label) ?? 0) + 1;
      counts.set(s.label, c);
      if (c > bestCount) {
        bestCount = c;
        bestLabel = s.label;
      }
    }
    predictions.push({
      index: i,
      truth: labels[i],
      predicted: bestLabel,
      correct: bestLabel === labels[i],
      neighborDistances: top.map((s) => s.d),
    });
  }
  const correct = predictions.filter((p) => p.correct).length;
  const truth = predictions.map((p) => p.truth);
  const pred = predictions.map((p) => p.predicted);
  const cm = confusionFromPredictions(classes, truth, pred);
  return {
    n,
    k: kk,
    dims,
    mode: "classify",
    normalize,
    classes,
    predictions,
    accuracy: correct / n,
    confusion: cm,
    perClass: perClassMetrics(cm),
    note:
      `classical k-NN from scratch (Cover-Hart 1967), leave-one-out on the pasted labels: each point is classified from the other n-1 with k = ${kk} ` +
      (normalize === "minmax"
        ? "after min-max scaling refit on each fold's training rows only (held-out values extrapolate, never clipped)"
        : "on raw features (no scaling)") +
      `; majority ties go to the first class to reach the maximum vote count while scanning neighbors in distance order`,
  };
}

// k-NN regression with leave-one-out evaluation: each point's value is the
// mean of its k nearest neighbors' values (itself excluded).
export type KnnRegressResult = {
  n: number;
  k: number;
  dims: number;
  mode: "regress";
  normalize: "none" | "minmax";
  predictions: { index: number; truth: number; predicted: number; error: number; neighborDistances: number[] }[];
  mae: number;
  rmse: number;
  note: string;
};

export function knnRegressLoo(rows: number[][], y: number[], k: number, opts: KnnOptions = {}): KnnRegressResult {
  const n = rows.length;
  if (n < 2) throw new ValidationError(`k-NN regression needs at least 2 points for leave-one-out; got ${n}`);
  const dims = rows[0].length;
  const kk = requireInt(k, "k", 1, n - 1);
  if (y.length !== n) throw new ValidationError(`values length ${y.length} does not match rows ${n}`);
  for (let i = 0; i < n; i++) requireFinite(y[i], `y[${i}]`);
  const normalize = opts.normalize ?? "minmax";
  if (normalize !== "none" && normalize !== "minmax") {
    throw new ValidationError(`normalize must be "none" or "minmax"; got ${JSON.stringify(normalize)}`);
  }
  const predictions: KnnRegressResult["predictions"] = [];
  for (let i = 0; i < n; i++) {
    const train: number[][] = [];
    const trainY: number[] = [];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      train.push(rows[j]);
      trainY.push(y[j]);
    }
    const bounds = normalize === "minmax" ? fitMinmax(train) : null;
    const query = bounds ? applyMinmax(rows[i], bounds) : rows[i];
    const scored = train.map((r, j) => {
      const tr = bounds ? applyMinmax(r, bounds) : r;
      return { d: euclidean(query, tr), v: trainY[j] };
    });
    scored.sort((p, q) => p.d - q.d || 0);
    const top = scored.slice(0, kk);
    const predicted = top.reduce((a, b) => a + b.v, 0) / top.length;
    predictions.push({ index: i, truth: y[i], predicted, error: predicted - y[i], neighborDistances: top.map((s) => s.d) });
  }
  const mae = predictions.reduce((a, b) => a + Math.abs(b.error), 0) / n;
  const rmse = Math.sqrt(predictions.reduce((a, b) => a + b.error * b.error, 0) / n);
  return {
    n,
    k: kk,
    dims,
    mode: "regress",
    normalize,
    predictions,
    mae,
    rmse,
    note:
      `classical k-NN regression from scratch, leave-one-out: each value predicted as the mean of its ${kk} nearest neighbors' values` +
      (normalize === "minmax" ? " after per-fold min-max scaling (training rows only)" : " on raw features"),
  };
}

// ------------------------------------------------------------- Gaussian NB

export type NbPriors = "uniform" | "frequency";

export type NbModel = {
  classes: string[];
  priorMode: NbPriors;
  priors: number[];
  varSmoothing: number;
  eps: number[]; // per-feature variance smoothing added to every class
  means: number[][]; // class x feature class-conditional means
  variances: number[][]; // class x feature smoothed variances
  trainN: number;
};

export type NbLogJoint = {
  logJoint: number[];
  posterior: number[];
  predicted: string;
};

// Log-joint likelihoods and posterior for one feature vector under the fitted
// model: log P(c) = log prior + sum_j [-0.5*log(2*pi*var_cj) - (x_j-mean_cj)^2
// / (2*var_cj)]; posterior is the softmax over the log joints (max-shifted
// for numerical stability, deterministic).
export function gaussianNBLogJoint(model: NbModel, x: number[]): NbLogJoint {
  if (x.length !== model.means[0].length) {
    throw new ValidationError(`feature vector has ${x.length} entries but the model was fitted with ${model.means[0].length}`);
  }
  const logJoint = model.classes.map((_, c) => {
    let lj = Math.log(model.priors[c]);
    for (let j = 0; j < x.length; j++) {
      const v = model.variances[c][j];
      const d = x[j] - model.means[c][j];
      lj += -0.5 * Math.log(2 * Math.PI * v) - (d * d) / (2 * v);
    }
    return lj;
  });
  const mx = Math.max(...logJoint);
  const ex = logJoint.map((l) => Math.exp(l - mx));
  const sum = ex.reduce((a, b) => a + b, 0);
  const posterior = ex.map((e) => e / sum);
  let predicted = model.classes[0];
  let best = -Infinity;
  for (let c = 0; c < logJoint.length; c++) {
    if (logJoint[c] > best) {
      best = logJoint[c];
      predicted = model.classes[c];
    }
  }
  return { logJoint, posterior, predicted };
}

function fitNb(rows: number[][], labels: string[], classes: string[], priorMode: NbPriors, varSmoothing: number, skip?: number): NbModel {
  const kept: number[][] = [];
  const keptLabels: string[] = [];
  for (let i = 0; i < rows.length; i++) {
    if (i === skip) continue;
    kept.push(rows[i]);
    keptLabels.push(labels[i]);
  }
  const n = kept.length;
  const dims = rows[0].length;
  const allByFeature = Array.from({ length: dims }, (_, j) => kept.map((r) => r[j]));
  const globalVar = allByFeature.map(popVariance);
  const eps = globalVar.map((v) => varSmoothing * v);
  const priors = classes.map((c) => (priorMode === "uniform" ? 1 / classes.length : keptLabels.filter((l) => l === c).length / n));
  const means = classes.map((c) => {
    const sub = kept.filter((_, i) => keptLabels[i] === c);
    return Array.from({ length: dims }, (_, j) => sub.reduce((a, r) => a + r[j], 0) / sub.length);
  });
  const variances = classes.map((c) => {
    const sub = kept.filter((_, i) => keptLabels[i] === c);
    return Array.from({ length: dims }, (_, j) => {
      const v = popVariance(sub.map((r) => r[j]));
      return v + eps[j];
    });
  });
  return { classes, priorMode, priors, varSmoothing, eps, means, variances, trainN: n };
}

// Gaussian naive Bayes from scratch: per-class mean and population variance
// with a Laplace-style variance floor (epsilon = varSmoothing * per-feature
// population variance over the training rows, the sklearn-style smoothing);
// log-likelihood classification; leave-one-out accuracy refitting the model
// on each fold's n-1 rows (priors and means recomputed per fold, honest).
export type NbResult = {
  n: number;
  dims: number;
  classes: string[];
  model: NbModel;
  loo: {
    accuracy: number;
    predictions: { index: number; truth: string; predicted: string; correct: boolean }[];
    confusion: ConfusionMatrix;
    perClass: PerClassMetric[];
  };
  note: string;
};

export function gaussianNB(rows: number[][], labels: string[], opts: { priors?: NbPriors; varSmoothing?: number } = {}): NbResult {
  const n = rows.length;
  if (n < 2) throw new ValidationError(`Gaussian NB needs at least 2 labeled points; got ${n}`);
  const dims = rows[0].length;
  if (labels.length !== n) throw new ValidationError(`labels length ${labels.length} does not match rows ${n}`);
  const priorMode = opts.priors ?? "frequency";
  if (priorMode !== "uniform" && priorMode !== "frequency") {
    throw new ValidationError(`priors must be "uniform" or "frequency"; got ${JSON.stringify(priorMode)}`);
  }
  const varSmoothing = requireFinite(opts.varSmoothing ?? 1e-9, "varSmoothing");
  if (varSmoothing < 0) throw new ValidationError(`varSmoothing must be non-negative; got ${varSmoothing}`);
  const classes = [...new Set(labels)].sort();
  const model = fitNb(rows, labels, classes, priorMode, varSmoothing);
  const predictions: NbResult["loo"]["predictions"] = [];
  for (let i = 0; i < n; i++) {
    const fold = fitNb(rows, labels, classes, priorMode, varSmoothing, i);
    const lj = gaussianNBLogJoint(fold, rows[i]);
    predictions.push({ index: i, truth: labels[i], predicted: lj.predicted, correct: lj.predicted === labels[i] });
  }
  const correct = predictions.filter((p) => p.correct).length;
  const cm = confusionFromPredictions(classes, predictions.map((p) => p.truth), predictions.map((p) => p.predicted));
  return {
    n,
    dims,
    classes,
    model,
    loo: {
      accuracy: correct / n,
      predictions,
      confusion: cm,
      perClass: perClassMetrics(cm),
    },
    note:
      `classical Gaussian naive Bayes from scratch: per-class mean and population variance with a Laplace-style variance floor ` +
      `epsilon = varSmoothing * per-feature population variance (varSmoothing ${varSmoothing}); ` +
      `priors ${priorMode}` +
      (priorMode === "uniform" ? " (1 per class)" : " (class frequency in the training rows)") +
      `; log-likelihood classification with softmax posteriors; LOO accuracy refits the model on each fold's n-1 rows`,
  };
}

// ---------------------------------------------------------------------- OLS

export type OlsFit = {
  n: number;
  p: number;
  coefficients: number[]; // intercept first, then one per predictor
  fitted: number[];
  residuals: number[];
  sse: number;
  sst: number;
  ssr: number;
  r2: number;
  adjR2: number;
  df: number; // n - p - 1
  sigma2: number | null;
  residualStdError: number | null;
  se: number[] | null;
  tStats: (number | null)[] | null;
  pValues: number[] | null;
  fStat: number | null;
  fPValue: number | null;
  xtxInv: number[][] | null;
  note: string;
};

// Ordinary least squares by the normal equations (X'X) beta = X'y with an
// intercept column prepended, solved by hand-written Gaussian elimination
// with partial pivoting. Diagnostics: R2 = 1 - SSE/SST, adjusted R2, F =
// (SSR/p)/(SSE/(n-p-1)) with the exact beta-function p-value, residual
// standard error, per-coefficient standard errors, t statistics and two-sided
// p-values. A saturated fit (df = 0) reports coefficients and R2 honestly but
// nulls every residual-based diagnostic.
export function ols(X: number[][], y: number[]): OlsFit {
  const n = X.length;
  if (n === 0) throw new ValidationError("OLS needs at least one row");
  const p = X[0].length;
  if (p < 1) throw new ValidationError("OLS needs at least one predictor");
  for (let i = 0; i < n; i++) {
    if (X[i].length !== p) throw new ValidationError(`OLS predictor rows must share one width; row ${i} has ${X[i].length}, expected ${p}`);
    for (let j = 0; j < p; j++) requireFinite(X[i][j], `X[${i}][${j}]`);
    requireFinite(y[i], `y[${i}]`);
  }
  if (y.length !== n) throw new ValidationError(`y length ${y.length} does not match X rows ${n}`);
  if (n < p + 1) throw new ValidationError(`OLS needs n >= p + 1 rows (n ${n}, predictors ${p}); add rows or remove predictors`);
  const design = X.map((row) => [1, ...row]);
  const q = p + 1;
  const xtx = Array.from({ length: q }, (_, a) =>
    Array.from({ length: q }, (_, b) => design.reduce((acc, r) => acc + r[a] * r[b], 0))
  );
  const xty = Array.from({ length: q }, (_, a) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += design[i][a] * y[i];
    return s;
  });
  const beta = solveLinearSystem(xtx, xty);
  const fitted = design.map((r) => r.reduce((acc, v, j) => acc + v * beta[j], 0));
  const residuals = y.map((v, i) => v - fitted[i]);
  const sse = residuals.reduce((a, r) => a + r * r, 0);
  const ybar = y.reduce((a, b) => a + b, 0) / n;
  const sst = y.reduce((a, b) => a + (b - ybar) * (b - ybar), 0);
  if (sst <= 0) throw new ValidationError("OLS needs variance in y (all values identical); R2 is undefined");
  const ssr = fitted.reduce((a, f) => a + (f - ybar) * (f - ybar), 0);
  const r2 = 1 - sse / sst;
  const df = n - p - 1;
  const adjR2 = df > 0 ? 1 - (1 - r2) * (n - 1) / df : null;
  const saturated = df <= 0;
  let sigma2: number | null = null;
  let rse: number | null = null;
  let se: number[] | null = null;
  let tStats: (number | null)[] | null = null;
  let pValues: number[] | null = null;
  let fStat: number | null = null;
  let fP: number | null = null;
  let xtxInv: number[][] | null = null;
  if (!saturated) {
    const sigma2v = sse / df;
    const rsev = Math.sqrt(sigma2v);
    const xtxInvV = invertMatrix(xtx);
    sigma2 = sigma2v;
    rse = rsev;
    xtxInv = xtxInvV;
    const seV = beta.map((_, j) => rsev * Math.sqrt(xtxInvV[j][j]));
    se = seV;
    tStats = beta.map((b, j) => (seV[j] > 0 ? b / seV[j] : null) as number | null);
    pValues = beta.map((b, j) => {
      if (seV[j] > 0) return tTwoSidedP(b / seV[j], df);
      return b !== 0 ? 0 : 1; // degenerate zero standard error: state the limit honestly
    });
    if (sse > 0) {
      fStat = ssr / p / sigma2v;
      fP = fPValue(fStat, p, df);
    } else {
      fStat = Infinity;
      fP = 0;
    }
  }
  const note = saturated
    ? `saturated fit: df = n - p - 1 = ${df}, so residual standard error, t statistics, p-values and F are undefined and reported as null; coefficients and R2 are exact`
    : `normal equations (X'X) beta = X'y solved by Gaussian elimination with partial pivoting (no external matrix dependency); ` +
      `R2 = 1 - SSE/SST, adjusted R2 uses df = ${df}; coefficient p-values are two-sided t with df ${df} via the continued-fraction ` +
      `incomplete beta (Numerical Recipes gammln/betai pattern); F p-value via the same beta function; ` +
      `prediction intervals use sigma * sqrt(1 + x0' (X'X)^-1 x0)`;
  return {
    n,
    p,
    coefficients: beta,
    fitted,
    residuals,
    sse,
    sst,
    ssr,
    r2,
    adjR2: adjR2 ?? r2,
    df,
    sigma2,
    residualStdError: rse,
    se,
    tStats,
    pValues,
    fStat,
    fPValue: fP,
    xtxInv,
    note,
  };
}

// Prediction at a new feature vector x0 (WITHOUT the intercept; it is added
// here) with the prediction-interval approximation
// sigma * sqrt(1 + x0' (X'X)^-1 x0); the 95% band applies the normal
// approximation z = 1.96 because a t quantile solver is out of scope for this
// module and the approximation is stated rather than hidden.
export type OlsPrediction = {
  prediction: number;
  predictionSe: number | null;
  interval95NormalApprox: [number, number] | null;
  note: string;
};

export function olsPredict(fit: OlsFit, x0: number[]): OlsPrediction {
  if (x0.length !== fit.p) throw new ValidationError(`prediction vector has ${x0.length} entries; the model has ${fit.p} predictors`);
  for (let j = 0; j < fit.p; j++) requireFinite(x0[j], `x0[${j}]`);
  const xd = [1, ...x0];
  const prediction = xd.reduce((acc, v, j) => acc + v * fit.coefficients[j], 0);
  if (fit.xtxInv && fit.residualStdError !== null) {
    let quad = 0;
    for (let a = 0; a < xd.length; a++) {
      let s = 0;
      for (let b = 0; b < xd.length; b++) s += xd[b] * fit.xtxInv[a][b];
      quad += xd[a] * s;
    }
    const se = fit.residualStdError * Math.sqrt(1 + quad);
    return {
      prediction,
      predictionSe: se,
      interval95NormalApprox: [prediction - 1.96 * se, prediction + 1.96 * se],
      note: "prediction interval half-width = sigma * sqrt(1 + x0' (X'X)^-1 x0); 95% band is the normal approximation (1.96), not a t quantile",
    };
  }
  return {
    prediction,
    predictionSe: null,
    interval95NormalApprox: null,
    note: "saturated fit (df 0): prediction standard error is undefined; only the point prediction is reported",
  };
}

// ------------------------------------------------------------ anomaly scores

export type AnomalyAttribute = {
  field: string;
  n: number;
  median: number;
  mad: number;
  q1: number;
  q3: number;
  iqr: number;
  lowerFence: number;
  upperFence: number;
  robustZ: (number | null)[]; // null when MAD is 0 (z undefined, stated honestly)
  madFlagged: number[];
  iqrFlagged: number[];
};

export type AnomalyResult = {
  n: number;
  fields: string[];
  zThreshold: number;
  iqrK: number;
  perAttribute: AnomalyAttribute[];
  mahalanobis: {
    d2: number[];
    contributions: number[][]; // per point, per field; sums to d2
    cutoff: number | null;
    cutoffRule: string;
    flagged: number[];
    note: string;
  } | null;
  flaggedUnion: number[];
  note: string;
};

// Robust univariate anomaly scores per attribute (MAD z = 0.6745*|x - median|
// / MAD and the 1.5*IQR fences) plus a multivariate Mahalanobis scan on the
// ridge-regularized covariance; per-point contributions (x_j - mu_j) *
// (S^-1 (x - mu))_j sum exactly to the squared distance and are reported.
export function anomalyScan(rows: number[][], fields: string[], opts: { zThreshold?: number; iqrK?: number; d2Threshold?: number } = {}): AnomalyResult {
  const n = rows.length;
  if (n < 2) throw new ValidationError(`anomaly scan needs at least 2 rows; got ${n}`);
  const d = rows[0].length;
  if (fields.length !== d) throw new ValidationError(`fields length ${fields.length} does not match row width ${d}`);
  const zThreshold = requireFinite(opts.zThreshold ?? 3.5, "zThreshold");
  const iqrK = requireFinite(opts.iqrK ?? 1.5, "iqrK");
  if (zThreshold <= 0) throw new ValidationError(`zThreshold must be positive; got ${zThreshold}`);
  if (iqrK <= 0) throw new ValidationError(`iqrK must be positive; got ${iqrK}`);

  const perAttribute: AnomalyAttribute[] = fields.map((field, j) => {
    const values = rows.map((r) => r[j]);
    for (const v of values) requireFinite(v, `${field}`);
    const sorted = [...values].sort((a, b) => a - b);
    const median = percentileSorted(sorted, 0.5);
    const q1 = percentileSorted(sorted, 0.25);
    const q3 = percentileSorted(sorted, 0.75);
    const iqr = q3 - q1;
    const absDev = values.map((v) => Math.abs(v - median));
    const mad = percentileSorted([...absDev].sort((a, b) => a - b), 0.5);
    const robustZ = mad > 0 ? values.map((v) => (0.6745 * (v - median)) / mad) : values.map(() => null);
    const madFlagged = mad > 0 ? robustZ.map((z, i) => (z !== null && Math.abs(z) > zThreshold ? i : -1)).filter((i) => i >= 0) : [];
    const lowerFence = q1 - iqrK * iqr;
    const upperFence = q3 + iqrK * iqr;
    const iqrFlagged = values.map((v, i) => (v < lowerFence || v > upperFence ? i : -1)).filter((i) => i >= 0);
    return { field, n, median, mad, q1, q3, iqr, lowerFence, upperFence, robustZ, madFlagged, iqrFlagged };
  });

  // multivariate Mahalanobis on the ridge-regularized covariance
  const mu = Array.from({ length: d }, (_, j) => rows.reduce((a, r) => a + r[j], 0) / n);
  const cov = Array.from({ length: d }, (_, a) =>
    Array.from({ length: d }, (_, b) => rows.reduce((acc, r) => acc + (r[a] - mu[a]) * (r[b] - mu[b]), 0) / n)
  );
  let trace = 0;
  for (let j = 0; j < d; j++) trace += cov[j][j];
  let mahalanobis: AnomalyResult["mahalanobis"] = null;
  if (trace > 0) {
    const ridge = 1e-10 * (trace / d);
    const covReg = cov.map((row, j) => row.map((v, k) => (j === k ? v + ridge : v)));
    let covInv: number[][];
    try {
      covInv = invertMatrix(covReg);
    } catch (e) {
      throw new ValidationError(`Mahalanobis covariance is singular even after ridge regularization (${(e as Error).message}); remove constant or collinear fields`);
    }
    const d2: number[] = [];
    const contributions: number[][] = [];
    for (const r of rows) {
      const dev = r.map((v, j) => v - mu[j]);
      const proj = covInv.map((row) => row.reduce((a, v, j) => a + v * dev[j], 0));
      const dd = dev.reduce((a, v, j) => a + v * proj[j], 0);
      contributions.push(dev.map((v, j) => v * proj[j]));
      d2.push(dd);
    }
    const d2Sorted = [...d2].sort((a, b) => a - b);
    const medD2 = percentileSorted(d2Sorted, 0.5);
    const madD2 = percentileSorted(d2Sorted.map((v) => Math.abs(v - medD2)).sort((a, b) => a - b), 0.5);
    let cutoff: number;
    let rule: string;
    if (opts.d2Threshold !== undefined) {
      cutoff = requireFinite(opts.d2Threshold, "d2Threshold");
      rule = `user-supplied d2 threshold ${cutoff}`;
    } else if (madD2 > 0) {
      cutoff = medD2 + 3 * 1.4826 * madD2;
      rule = `robust cutoff median(d2) + 3 * 1.4826 * MAD(d2) = ${medD2} + 3 * 1.4826 * ${madD2}`;
    } else {
      const stdD2 = Math.sqrt(popVariance(d2));
      cutoff = stdD2 > 0 ? d2.reduce((a, b) => a + b, 0) / n + 3 * stdD2 : Infinity;
      rule = `MAD(d2) is 0 so the fallback cutoff mean(d2) + 3 * stddev(d2) = ${cutoff === Infinity ? "Infinity (nothing flagged)" : cutoff}`;
    }
    const flagged = d2.map((v, i) => (v > cutoff ? i : -1)).filter((i) => i >= 0);
    mahalanobis = {
      d2,
      contributions,
      cutoff,
      cutoffRule: rule,
      flagged,
      note:
        `Mahalanobis d2 = (x - mu)' S^-1 (x - mu) with the population covariance ridge-regularized by 1e-10 * trace/d on the diagonal; ` +
        `per-field contributions (x_j - mu_j) * (S^-1 (x - mu))_j sum to d2 and are reported per flagged point`,
    };
  }

  const flaggedUnion = [...new Set<number>([
    ...perAttribute.flatMap((a) => [...a.madFlagged, ...a.iqrFlagged]),
    ...(mahalanobis ? mahalanobis.flagged : []),
  ])].sort((a, b) => a - b);

  return {
    n,
    fields,
    zThreshold,
    iqrK,
    perAttribute,
    mahalanobis,
    flaggedUnion,
    note:
      `robust anomaly scores from scratch: MAD z = 0.6745*|x - median| / MAD (0.6745 is the standard normal 75th percentile so the ` +
      `robust z is comparable to an ordinary z under normality; flagged when |z| > ${zThreshold}) and the ${iqrK}*IQR fences ` +
      `[Q1 - k*IQR, Q3 + k*IQR]; MAD or IQR of 0 makes the corresponding rule undefined and says so instead of pretending` +
      (mahalanobis ? `; the multivariate scan uses Mahalanobis distance on the ridge-regularized covariance` : `; the multivariate scan was skipped because every attribute is constant (covariance trace 0)`),
  };
}

// ------------------------------------------------------------ interpolation

export type InterpPoint = { x: number; y: number; z: number };

function interpPoints(points: InterpPoint[]): void {
  if (points.length < 1) throw new ValidationError("interpolation needs at least one data point");
  for (let i = 0; i < points.length; i++) {
    requireFinite(points[i].x, `points[${i}].x`);
    requireFinite(points[i].y, `points[${i}].y`);
    requireFinite(points[i].z, `points[${i}].z`);
  }
}

// Inverse distance weighting with power p (default 2) and an optional
// k-nearest restriction. A target coincident with a data point (distance 0)
// returns that point's value exactly; the exact flag says so.
export type IdwOptions = { power?: number; k?: number };

export type IdwPrediction = { x: number; y: number; value: number; exact: boolean; usedK: number; weights: number[] };

export function idwInterpolate(points: InterpPoint[], targets: { x: number; y: number }[], opts: IdwOptions = {}): IdwPrediction[] {
  interpPoints(points);
  const power = requireFinite(opts.power ?? 2, "power");
  if (power <= 0) throw new ValidationError(`power must be positive; got ${power}`);
  const k = opts.k === undefined ? points.length : requireInt(opts.k, "k", 1, points.length);
  return targets.map((t) => {
    requireFinite(t.x, "target.x");
    requireFinite(t.y, "target.y");
    const scored = points.map((p, i) => ({ d: Math.hypot(p.x - t.x, p.y - t.y), z: p.z, i }));
    scored.sort((a, b) => a.d - b.d || a.i - b.i);
    const used = scored.slice(0, k);
    if (used[0].d === 0) {
      return { x: t.x, y: t.y, value: used[0].z, exact: true, usedK: 1, weights: [1] };
    }
    const weights = used.map((s) => 1 / Math.pow(s.d, power));
    const wsum = weights.reduce((a, b) => a + b, 0);
    const value = weights.reduce((a, w, j) => a + w * used[j].z, 0) / wsum;
    return { x: t.x, y: t.y, value, exact: false, usedK: used.length, weights };
  });
}

// Leave-one-out cross-validation of IDW over the data points themselves.
export function idwCv(points: InterpPoint[], opts: IdwOptions = {}): { mae: number; rmse: number; n: number } {
  interpPoints(points);
  if (points.length < 2) throw new ValidationError(`IDW cross-validation needs at least 2 points; got ${points.length}`);
  const errs: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const rest = points.filter((_, j) => j !== i);
    const [pred] = idwInterpolate(rest, [{ x: points[i].x, y: points[i].y }], opts);
    errs.push(pred.value - points[i].z);
  }
  return {
    mae: errs.reduce((a, b) => a + Math.abs(b), 0) / errs.length,
    rmse: Math.sqrt(errs.reduce((a, b) => a + b * b, 0) / errs.length),
    n: errs.length,
  };
}

// Empirical semivariogram: gamma(h) accumulated over all i<j pairs in
// maxLag/nBins equal-width bins with maxLag = maxDistance / 2 (the classic
// half-distance rule of thumb); pairs beyond maxLag are excluded and counted.
export type SemivariogramBins = { from: number; to: number; mid: number; gamma: number | null; count: number };

export type Semivariogram = {
  nBins: number;
  maxLag: number;
  excludedPairs: number;
  pairs: number;
  bins: SemivariogramBins[];
  nugget: number;
  sill: number;
  range: number;
  fitNote: string;
};

export function empiricalSemivariogram(points: InterpPoint[], nBins = 12): Semivariogram {
  interpPoints(points);
  const nb = requireInt(nBins, "nBins", 2, 100);
  const n = points.length;
  let maxD = 0;
  const pairs: { h: number; g: number }[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const h = Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y);
      const g = 0.5 * (points[i].z - points[j].z) * (points[i].z - points[j].z);
      maxD = Math.max(maxD, h);
      pairs.push({ h, g });
    }
  }
  if (maxD === 0) throw new ValidationError("semivariogram needs distinct point locations; all points coincide");
  const maxLag = maxD / 2;
  const width = maxLag / nb;
  const bins: SemivariogramBins[] = Array.from({ length: nb }, (_, b) => ({ from: b * width, to: (b + 1) * width, mid: (b + 0.5) * width, gamma: null, count: 0 }));
  let excluded = 0;
  const sums = new Array<number>(nb).fill(0);
  const counts = new Array<number>(nb).fill(0);
  for (const p of pairs) {
    if (p.h > maxLag) {
      excluded += 1;
      continue;
    }
    const b = Math.min(nb - 1, Math.floor(p.h / width));
    sums[b] += p.g;
    counts[b] += 1;
  }
  for (let b = 0; b < nb; b++) {
    bins[b].count = counts[b];
    bins[b].gamma = counts[b] > 0 ? sums[b] / counts[b] : null;
  }
  // spherical model fitted by moments: nugget = first non-empty bin's gamma,
  // sill = population variance of z, range = first bin center reaching 95%
  // of the way from nugget to sill (capped at maxLag when never reached).
  const zs = points.map((p) => p.z);
  let sill = popVariance(zs);
  const firstBin = bins.find((b) => b.gamma !== null);
  const nugget = firstBin && firstBin.gamma !== null ? firstBin.gamma : 0;
  let range = maxLag;
  let capped = true;
  if (sill > nugget) {
    const target = nugget + 0.95 * (sill - nugget);
    const hit = bins.find((b) => b.gamma !== null && b.gamma >= target);
    if (hit) {
      range = hit.mid;
      capped = false;
    }
  } else {
    sill = nugget;
  }
  const fitNote =
    `spherical model fitted by moments: nugget = first non-empty bin gamma (${nugget}), sill = population variance of z (${sill}), ` +
    (capped ? `range never reaches 95% of (sill - nugget) within maxLag so it is capped at maxLag (${maxLag})` : `range = first bin center reaching 95% of (sill - nugget) (${range})`) +
    `; maxLag = maxDistance/2 = ${maxLag} (half-distance rule of thumb); ${excluded} of ${pairs.length} pairs beyond maxLag excluded`;
  return { nBins: nb, maxLag, excludedPairs: excluded, pairs: pairs.length, bins, nugget, sill, range, fitNote };
}

// Spherical semivariogram model: gamma(0) = 0 exactly, gamma(h) =
// nugget + (sill - nugget) * (1.5*(h/range) - 0.5*(h/range)^3) for h < range,
// sill for h >= range.
export function sphericalGamma(h: number, model: { nugget: number; sill: number; range: number }): number {
  requireFinite(h, "h");
  if (h <= 0) return 0;
  const { nugget, sill, range } = model;
  if (h >= range) return sill;
  const r = h / range;
  return nugget + (sill - nugget) * (1.5 * r - 0.5 * r * r * r);
}

export const KRIGING_MAX_POINTS = 200;

export type KrigingOptions = { bins?: number };

export type KrigingPrediction = {
  x: number;
  y: number;
  value: number;
  variance: number;
  weights: number[]; // the n kriging weights, in data-point order
  lagrange: number;
};

export type KrigingResult = {
  n: number;
  model: { nugget: number; sill: number; range: number; maxLag: number };
  semivariogram: Semivariogram;
  predictions: KrigingPrediction[];
  cv: { mae: number; rmse: number; n: number };
  note: string;
};

// Ordinary kriging-lite for n <= 200 points. Covariance C(h) = sill -
// gamma(h) with C(0) = sill (the diagonal), which makes kriging an EXACT
// interpolator: predictions at data coordinates reproduce the data values.
// Each target solves the (n+1) system [C 1; 1' 0][w; mu] = [c0; 1] with the
// same hand-written Gaussian elimination. Leave-one-out MAE refits the
// semivariogram on each fold's n-1 points (honest, no leakage).
// Kriging-lite ASSUMES stationary isotropy; that assumption is stated in the
// result note and in the UI.
export function krigingLite(points: InterpPoint[], targets: { x: number; y: number }[], opts: KrigingOptions = {}): KrigingResult {
  interpPoints(points);
  const n = points.length;
  if (n > KRIGING_MAX_POINTS) {
    throw new ValidationError(`kriging-lite is capped at ${KRIGING_MAX_POINTS} points (the (n+1)x(n+1) system per target is O(n^4) overall); got ${n}; use IDW for denser sets`);
  }
  if (n < 2) throw new ValidationError(`kriging-lite needs at least 2 points; got ${n}`);
  const sv = empiricalSemivariogram(points, opts.bins ?? 12);
  const model = { nugget: sv.nugget, sill: sv.sill, range: sv.range, maxLag: sv.maxLag };
  const C = (i: number, j: number): number => {
    if (i === j) return model.sill;
    const h = Math.hypot(points[i].x - points[j].x, points[i].y - points[j].y);
    return model.sill - sphericalGamma(h, model);
  };
  const solveTarget = (pts: InterpPoint[], t: { x: number; y: number }): KrigingPrediction => {
    const m = pts.length;
    const M: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(m + 1).fill(0));
    const rhs = new Array<number>(m + 1).fill(0);
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < m; j++) {
        const h = Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y);
        M[i][j] = h === 0 ? model.sill : model.sill - sphericalGamma(h, model);
      }
      M[i][m] = 1;
      M[m][i] = 1;
      const ht = Math.hypot(pts[i].x - t.x, pts[i].y - t.y);
      rhs[i] = ht === 0 ? model.sill : model.sill - sphericalGamma(ht, model);
    }
    M[m][m] = 0;
    rhs[m] = 1;
    const sol = solveLinearSystem(M, rhs);
    const weights = sol.slice(0, m);
    const lagrange = sol[m];
    const value = weights.reduce((a, w, j) => a + w * pts[j].z, 0);
    const variance = weights.reduce((a, w, j) => a + w * rhs[j], 0) + lagrange;
    return { x: t.x, y: t.y, value, variance, weights, lagrange };
  };
  const predictions = targets.map((t) => {
    requireFinite(t.x, "target.x");
    requireFinite(t.y, "target.y");
    return solveTarget(points, t);
  });
  // leave-one-out cross-validation, refitting the semivariogram per fold
  const errs: number[] = [];
  for (let i = 0; i < n; i++) {
    const rest = points.filter((_, j) => j !== i);
    const hold = points[i]; // the held-out point, indexed in the ORIGINAL array
    const foldSv = empiricalSemivariogram(rest, opts.bins ?? 12);
    const foldModel = { nugget: foldSv.nugget, sill: foldSv.sill, range: foldSv.range };
    const m = rest.length;
    const M: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(m + 1).fill(0));
    const rhs = new Array<number>(m + 1).fill(0);
    for (let a = 0; a < m; a++) {
      for (let b = 0; b < m; b++) {
        const h = Math.hypot(rest[a].x - rest[b].x, rest[a].y - rest[b].y);
        M[a][b] = h === 0 ? foldModel.sill : foldModel.sill - sphericalGamma(h, foldModel);
      }
      M[a][m] = 1;
      M[m][a] = 1;
      const ht = Math.hypot(rest[a].x - hold.x, rest[a].y - hold.y);
      rhs[a] = ht === 0 ? foldModel.sill : foldModel.sill - sphericalGamma(ht, foldModel);
    }
    M[m][m] = 0;
    rhs[m] = 1;
    const sol = solveLinearSystem(M, rhs);
    const value = sol.slice(0, m).reduce((acc, w, j) => acc + w * rest[j].z, 0);
    errs.push(value - hold.z);
  }
  return {
    n,
    model,
    semivariogram: sv,
    predictions,
    cv: {
      mae: errs.reduce((a, b) => a + Math.abs(b), 0) / errs.length,
      rmse: Math.sqrt(errs.reduce((a, b) => a + b * b, 0) / errs.length),
      n: errs.length,
    },
    note:
      `ordinary kriging-lite from scratch on n = ${n} <= ${KRIGING_MAX_POINTS} points: empirical semivariogram with a spherical model fitted by moments, ` +
      `covariance C(h) = sill - gamma(h) with C(0) = sill so the kriging system is an EXACT interpolator (data points are reproduced); ` +
      `each target solves the (n+1)x(n+1) kriging system by hand-written Gaussian elimination with partial pivoting; ` +
      `CV is leave-one-out with the semivariogram refit per fold. ASSUMES STATIONARY ISOTROPY of the field: no trend, no anisotropy, ` +
      `no geodesic distance correction (planar Euclidean on pasted coordinates). This is a lite implementation, not a full variography suite`,
  };
}
