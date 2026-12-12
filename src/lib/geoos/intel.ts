// GEO OS Intel: geospatial intelligence and public safety math (catalogue
// department W). Pure deterministic functions over user-supplied point data.
// No I/O, no network, no mock data. The API route under /api/geoos/intel adds
// validation and rate limiting; the UI app under components/geoos/intel-app.tsx
// renders the results. Every failure throws a verbatim Error message and is
// never blanked.
//
// Documented models and citations (stated, not hidden):
//   - Distances: spherical haversine on the mean Earth radius
//     R = 6371008.8 m (IUGG mean radius). No ellipsoid correction; city scale
//     error vs WGS84 geodesics stays under ~0.3 percent.
//   - Local projection: equirectangular (plate carree) around an origin:
//     x = R*(lon-lon0)*pi/180*cos(lat0), y = R*(lat-lat0)*pi/180. Valid for
//     extents under 50 km: the x-scale factor is cos(lat0)/cos(lat), whose
//     relative error is about (dLat/2)^2 in radians, i.e. <= 3.1e-5 relative
//     at a 50 km offset (about 1.5 m per 50 km). The assertEquirectExtent
//     helper enforces the 50 km bound on every axis and throws verbatim.
//   - Hotspot KDE: isotropic Gaussian kernel evaluated on a planar grid in the
//     projected meter space. Bandwidth rules per Silverman, B.W. (1986),
//     "Density Estimation for Statistics and Data Analysis", Chapman and Hall:
//     rule of thumb h = 0.9*min(sd, IQR/1.34)*n^(-1/5) (eq 3.28 applied to the
//     pooled centered coordinates of both axes, 2n values); Scott, D.W. (1992),
//     "Multivariate Density Estimation", h = n^(-1/(d+4))*sd with d=2, i.e.
//     n^(-1/6)*sd. Bandwidth comparison uses leave-one-out likelihood
//     cross-validation (Silverman 1986, section 3.4.2): L(h) = sum_i
//     log( sum_{j != i} K_h(p_i - p_j) / (n-1) ).
//   - DBSCAN: Ester, M., Kriegel, H.-P., Sander, J., Xu, X. (1996), "A
//     Density-Based Algorithm for Discovering Clusters in Large Spatial
//     Databases with Noise", Proc. KDD 1996, pp 226-231. A point is CORE when
//     its eps-neighborhood (which includes the point itself, dist 0 <= eps)
//     holds at least minPts points; a non-core point inside a core point's
//     neighborhood is BORDER (reachable but not core); anything else is NOISE
//     labeled -1. A border point is claimed by the first cluster that reaches
//     it in input order (standard DBSCAN behavior, stated here).
//   - Watchlist: purely user-supplied static data. There is no tracking feed
//     of any kind; "last seen" is whatever timestamp the caller supplies.
//     Recency uses exponential decay with a caller-set half-life:
//     recency = 0.5^(ageMinutes / halfLifeMinutes). Combined priority score:
//     score = verdictFactor * recency with verdictFactor 1 inside, 0.5 near
//     (within 2x radius), 0 clear.
//   - Patrol corridor: segment-rectangle approximation. The corridor is the
//     union of per-segment rectangles of width 2*halfWidth plus two
//     semicircular endcaps at the route ends, area = 2*w*sum(L_i) + pi*w^2.
//     Interior joint overlap at polyline bends is NOT subtracted, so the
//     reported area overestimates the true Minkowski buffer wherever the
//     route turns; the note is carried in every result.
//   - Shift response: nearest-assignment math, NOT a dispatch simulation.
//     Each incident is assigned to the station with the minimum travel time
//     travelTimeMin = haversineM * detourRatio / (speedKph * 1000/60) and
//     percentiles use linear interpolation between closest ranks (R type 7).

export const EARTH_RADIUS_M = 6371008.8;
export const EQUIRECT_MAX_EXTENT_M = 50000;
export const KDE_MAX_POINTS = 2000;
export const KDE_MAX_CELLS = 10000;
export const KDE_MAX_LOO_CANDIDATES = 8;
export const DBSCAN_MAX_POINTS = 3000;
export const LOO_MIN_POINTS = 2;

export type LatLon = { lat: number; lon: number };
export type LocalXY = { x: number; y: number };

export class ValidationError extends Error {}

// ---------------------------------------------------------------- geo helpers

export function haversineM(a: LatLon, b: LatLon): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

// equirectangular projection around origin; meters on the local flat plane
export function equirectProject(p: LatLon, origin: LatLon): LocalXY {
  const rad = Math.PI / 180;
  return {
    x: EARTH_RADIUS_M * (p.lon - origin.lon) * rad * Math.cos(origin.lat * rad),
    y: EARTH_RADIUS_M * (p.lat - origin.lat) * rad,
  };
}

export function equirectUnproject(pt: LocalXY, origin: LatLon): LatLon {
  const rad = Math.PI / 180;
  return {
    lat: origin.lat + (pt.y / EARTH_RADIUS_M) / rad,
    lon: origin.lon + (pt.x / (EARTH_RADIUS_M * Math.cos(origin.lat * rad))) / rad,
  };
}

// enforces the documented 50 km validity bound of the equirectangular helper
export function assertEquirectExtent(coords: LocalXY[], label: string): { maxAbsXM: number; maxAbsYM: number } {
  let maxAbsX = 0;
  let maxAbsY = 0;
  for (const c of coords) {
    maxAbsX = Math.max(maxAbsX, Math.abs(c.x));
    maxAbsY = Math.max(maxAbsY, Math.abs(c.y));
  }
  if (maxAbsX > EQUIRECT_MAX_EXTENT_M || maxAbsY > EQUIRECT_MAX_EXTENT_M) {
    throw new ValidationError(
      `${label}: equirectangular validity bound exceeded (max |x| ${maxAbsX.toFixed(1)} m, max |y| ${maxAbsY.toFixed(1)} m); the local projection is documented for extents under ${EQUIRECT_MAX_EXTENT_M / 1000} km; split the study area or use a real projected CRS`
    );
  }
  return { maxAbsXM: maxAbsX, maxAbsYM: maxAbsY };
}

export function localDist(a: LocalXY, b: LocalXY): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

// ------------------------------------------------------------- small utilities

// linear interpolation between closest ranks (R type 7): idx = (n-1)*p
export function percentileSorted(sorted: number[], p: number): number {
  if (sorted.length === 0) return NaN;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const frac = idx - lo;
  return sorted[lo] + (sorted[hi] - sorted[lo]) * frac;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// pooled scale stats over the centered local coordinates of both axes
// concatenated (2n values): population sd (divisor 2n) and IQR (R type 7).
// These feed the Silverman and Scott bandwidth rules; the definition is
// stated here so every consumer and the verifier can reproduce it.
export function pooledScaleStats(local: LocalXY[]): {
  pooledN: number;
  pooledMean: number;
  pooledSd: number;
  pooledQ1: number;
  pooledQ3: number;
  pooledIqr: number;
} {
  const values: number[] = [];
  for (const p of local) values.push(p.x, p.y);
  const n2 = values.length;
  if (n2 === 0) throw new ValidationError("pooledScaleStats needs at least one coordinate");
  const mean = values.reduce((a, b) => a + b, 0) / n2;
  let ss = 0;
  for (const v of values) ss += (v - mean) * (v - mean);
  const sd = Math.sqrt(ss / n2);
  const sorted = [...values].sort((a, b) => a - b);
  const q1 = percentileSorted(sorted, 0.25);
  const q3 = percentileSorted(sorted, 0.75);
  return { pooledN: n2, pooledMean: mean, pooledSd: sd, pooledQ1: q1, pooledQ3: q3, pooledIqr: q3 - q1 };
}

// Silverman 1986 eq 3.28: h = 0.9 * min(sd, IQR/1.34) * n^(-1/5)
export function silvermanBandwidth(local: LocalXY[]): { hM: number; sd: number; iqr: number; formula: string } {
  const st = pooledScaleStats(local);
  const n = local.length;
  const robustSd = Math.min(st.pooledSd, st.pooledIqr / 1.34);
  const h = 0.9 * robustSd * Math.pow(n, -0.2);
  return {
    hM: h,
    sd: st.pooledSd,
    iqr: st.pooledIqr,
    formula: `h = 0.9 * min(sd ${st.pooledSd}, IQR/1.34 ${st.pooledIqr / 1.34}) * ${n}^(-1/5) = ${h} m (Silverman 1986 eq 3.28 on pooled centered coordinates)`,
  };
}

// Scott 1992 multivariate rule with d=2: h = n^(-1/6) * sd
export function scottBandwidth(local: LocalXY[]): { hM: number; sd: number; formula: string } {
  const st = pooledScaleStats(local);
  const n = local.length;
  const h = Math.pow(n, -1 / 6) * st.pooledSd;
  return {
    hM: h,
    sd: st.pooledSd,
    formula: `h = ${n}^(-1/6) * sd ${st.pooledSd} = ${h} m (Scott 1992 multivariate rule, d=2)`,
  };
}

// ------------------------------------------------------------------- KDE

export type KdePoint = LatLon;
export type KdeGridSpec = {
  cols?: unknown;
  rows?: unknown;
  cellSizeM?: unknown;
  xMinM?: unknown;
  xMaxM?: unknown;
  yMinM?: unknown;
  yMaxM?: unknown;
};

export type KdeCell = { row: number; col: number; xM: number; yM: number; lat: number; lon: number; density: number };

export type KdeLooRow = { label: string; hM: number; looLogLik: number; meanLogLik: number };

export type KdeResult = {
  n: number;
  projection: { origin: LatLon; maxAbsXM: number; maxAbsYM: number; validityNote: string };
  bandwidth: {
    requested: string;
    mode: "silverman" | "scott" | "fixed";
    usedHM: number;
    silvermanHM: number | null;
    scottHM: number | null;
    fixedHM: number | null;
    silvermanFormula: string | null;
    scottFormula: string | null;
    diagnostics: { pooledN: number; pooledSd: number; pooledIqr: number };
  };
  grid: { cols: number; rows: number; cellSizeM: number; xMinM: number; xMaxM: number; yMinM: number; yMaxM: number; cellAreaM2: number };
  cells: KdeCell[];
  densityUnits: string;
  maxDensity: number;
  totalMassApprox: number;
  topHotspots: { rank: number; row: number; col: number; xM: number; yM: number; lat: number; lon: number; density: number }[];
  loo: { computed: boolean; rows: KdeLooRow[]; bestLabel: string | null; note: string };
  notes: string[];
};

// isotropic Gaussian kernel sum at a point, in expected points per m2
function kdeDensityAt(local: LocalXY[], px: number, py: number, h: number): number {
  const n = local.length;
  const norm = 1 / (2 * Math.PI * h * h * n);
  let sum = 0;
  for (const p of local) {
    const dx = px - p.x;
    const dy = py - p.y;
    const d2 = dx * dx + dy * dy;
    sum += Math.exp(-d2 / (2 * h * h));
  }
  return norm * sum;
}

// leave-one-out likelihood cross-validation score (log scale), Silverman 1986
// section 3.4.2: sum over i of log( sum_{j != i} K_h(p_i - p_j) / (n-1) )
export function looLogLik(local: LocalXY[], h: number): { looLogLik: number; meanLogLik: number } {
  const n = local.length;
  const norm = 1 / (2 * Math.PI * h * h * (n - 1));
  let total = 0;
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dx = local[i].x - local[j].x;
      const dy = local[i].y - local[j].y;
      s += Math.exp(-(dx * dx + dy * dy) / (2 * h * h));
    }
    total += Math.log(norm * s);
  }
  return { looLogLik: total, meanLogLik: total / n };
}

function intInRange(v: unknown, label: string, lo: number, hi: number): number {
  if (typeof v !== "number" || !Number.isFinite(v) || !Number.isInteger(v) || v < lo || v > hi) {
    throw new ValidationError(`${label} must be an integer between ${lo} and ${hi}; got ${JSON.stringify(v) ?? String(v)}`);
  }
  return v;
}

function posNum(v: unknown, label: string): number {
  if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
    throw new ValidationError(`${label} must be a finite number greater than 0; got ${JSON.stringify(v) ?? String(v)}`);
  }
  return v;
}

export type KdeInput = {
  points: KdePoint[];
  bandwidthMode: "silverman" | "scott" | "fixed";
  fixedHM: number | null;
  gridSpec: KdeGridSpec;
  origin: LatLon | null;
  topN: number;
  looCandidatesHM: number[];
};

export function kdeCompute(input: KdeInput): KdeResult {
  const { points } = input;
  if (!Array.isArray(points) || points.length === 0) {
    throw new ValidationError("kde needs at least 1 point");
  }
  if (points.length > KDE_MAX_POINTS) {
    throw new ValidationError(`kde accepts at most ${KDE_MAX_POINTS} points; got ${points.length}`);
  }
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!Number.isFinite(p.lat) || p.lat < -90 || p.lat > 90) {
      throw new ValidationError(`points[${i}].lat must be a finite number in [-90, 90]; got ${JSON.stringify(p.lat) ?? String(p.lat)}`);
    }
    if (!Number.isFinite(p.lon) || p.lon < -180 || p.lon > 180) {
      throw new ValidationError(`points[${i}].lon must be a finite number in [-180, 180]; got ${JSON.stringify(p.lon) ?? String(p.lon)}`);
    }
  }

  const origin = input.origin ?? {
    lat: points.reduce((a, p) => a + p.lat, 0) / points.length,
    lon: points.reduce((a, p) => a + p.lon, 0) / points.length,
  };
  const local = points.map((p) => equirectProject(p, origin));
  const extent = assertEquirectExtent(local, "kde points");

  // bandwidth
  const sil = silvermanBandwidth(local);
  const sco = scottBandwidth(local);
  let usedH: number;
  if (input.bandwidthMode === "fixed") {
    if (input.fixedHM === null) throw new ValidationError(`bandwidth "fixed" requires bandwidthHM (a finite number greater than 0 and at most ${EQUIRECT_MAX_EXTENT_M})`);
    usedH = input.fixedHM;
  } else if (input.bandwidthMode === "scott") {
    if (sco.hM <= 0) throw new ValidationError("scott bandwidth is 0 because all points share one coordinate; pass bandwidth \"fixed\" with an explicit bandwidthHM instead");
    usedH = sco.hM;
  } else {
    if (sil.hM <= 0) throw new ValidationError("silverman bandwidth is 0 because all points share one coordinate (sd and IQR are 0); pass bandwidth \"fixed\" with an explicit bandwidthHM instead");
    usedH = sil.hM;
  }

  // grid: explicit extents or auto bbox padded by one cell
  const gs = input.gridSpec;
  let xMin: number;
  let xMax: number;
  let yMin: number;
  let yMax: number;
  let cols: number;
  let rows: number;
  let cellSize: number;
  const hasExplicit = gs.xMinM !== undefined || gs.xMaxM !== undefined || gs.yMinM !== undefined || gs.yMaxM !== undefined;
  if (hasExplicit) {
    const nums = [gs.xMinM, gs.xMaxM, gs.yMinM, gs.yMaxM];
    for (let i = 0; i < nums.length; i++) {
      if (typeof nums[i] !== "number" || !Number.isFinite(nums[i])) {
        throw new ValidationError(`grid extents xMinM, xMaxM, yMinM, yMaxM must all be finite numbers when any is given; index ${i} got ${JSON.stringify(nums[i]) ?? String(nums[i])}`);
      }
    }
    xMin = gs.xMinM as number;
    xMax = gs.xMaxM as number;
    yMin = gs.yMinM as number;
    yMax = gs.yMaxM as number;
    if (xMax <= xMin) throw new ValidationError(`grid xMaxM (${xMax}) must be greater than xMinM (${xMin})`);
    if (yMax <= yMin) throw new ValidationError(`grid yMaxM (${yMax}) must be greater than yMinM (${yMin})`);
    cols = intInRange(gs.cols, "grid.cols", 1, 200);
    rows = intInRange(gs.rows, "grid.rows", 1, 200);
    cellSize = (xMax - xMin) / cols;
  } else {
    cellSize = posNum(gs.cellSizeM, "grid.cellSizeM");
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of local) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    xMin = Math.floor(minX / cellSize) * cellSize - cellSize;
    xMax = Math.ceil(maxX / cellSize) * cellSize + cellSize;
    yMin = Math.floor(minY / cellSize) * cellSize - cellSize;
    yMax = Math.ceil(maxY / cellSize) * cellSize + cellSize;
    cols = Math.ceil((xMax - xMin) / cellSize);
    rows = Math.ceil((yMax - yMin) / cellSize);
    if (cols > 200 || rows > 200 || cols * rows > KDE_MAX_CELLS) {
      throw new ValidationError(
        `auto grid is ${cols} x ${rows} cells which exceeds the ${KDE_MAX_CELLS} cell cap (per-axis cap 200); increase grid.cellSizeM or pass explicit extents with cols/rows`
      );
    }
  }
  if (cols * rows > KDE_MAX_CELLS) {
    throw new ValidationError(`grid ${cols} x ${rows} = ${cols * rows} cells exceeds the ${KDE_MAX_CELLS} cell cap`);
  }
  const cellArea = cellSize * cellSize;
  if (cellArea <= 0) throw new ValidationError(`grid cellSizeM must be greater than 0; got ${cellSize}`);

  // evaluate density at every cell center
  const cells: KdeCell[] = [];
  let maxDensity = 0;
  let massSum = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = xMin + (c + 0.5) * ((xMax - xMin) / cols);
      const y = yMin + (r + 0.5) * ((yMax - yMin) / rows);
      const density = kdeDensityAt(local, x, y, usedH);
      const ll = equirectUnproject({ x, y }, origin);
      cells.push({ row: r, col: c, xM: x, yM: y, lat: ll.lat, lon: ll.lon, density });
      maxDensity = Math.max(maxDensity, density);
      massSum += density;
    }
  }
  const totalMass = massSum * cellArea;

  // top-N hotspot cells, ties broken by row then col for determinism
  const topN = Math.min(Math.max(1, input.topN), cells.length);
  const ranked = [...cells.keys()].sort((a, b) => cells[b].density - cells[a].density || cells[a].row - cells[b].row || cells[a].col - cells[b].col);
  const topHotspots = ranked.slice(0, topN).map((idx, k) => {
    const cell = cells[idx];
    return { rank: k + 1, row: cell.row, col: cell.col, xM: cell.xM, yM: cell.yM, lat: cell.lat, lon: cell.lon, density: cell.density };
  });

  // leave-one-out likelihood cross-validation across candidate bandwidths
  const looRows: KdeLooRow[] = [];
  let bestLabel: string | null = null;
  let looNote: string;
  if (points.length >= LOO_MIN_POINTS) {
    const candidates: { label: string; h: number }[] = [];
    if (sil.hM > 0) candidates.push({ label: "silverman", h: sil.hM });
    if (sco.hM > 0) candidates.push({ label: "scott", h: sco.hM });
    if (input.bandwidthMode === "fixed" && input.fixedHM !== null) candidates.push({ label: `fixed ${input.fixedHM}`, h: input.fixedHM });
    for (const h of input.looCandidatesHM) candidates.push({ label: `user ${h}`, h });
    const seenKeys = new Set<number>();
    const uniqueCandidates: { label: string; h: number }[] = [];
    for (const c of candidates) {
      if (!Number.isFinite(c.h) || c.h <= 0) {
        throw new ValidationError(`leave-one-out candidate bandwidth must be a finite number greater than 0; got ${JSON.stringify(c.h)}`);
      }
      if (c.h > EQUIRECT_MAX_EXTENT_M) {
        throw new ValidationError(`leave-one-out candidate bandwidth ${c.h} m exceeds the ${EQUIRECT_MAX_EXTENT_M} m validity bound of the local projection`);
      }
      const key = Math.round(c.h * 1e9);
      if (seenKeys.has(key)) continue; // duplicate bandwidth, evaluated once
      seenKeys.add(key);
      uniqueCandidates.push(c);
    }
    if (uniqueCandidates.length > KDE_MAX_LOO_CANDIDATES) {
      throw new ValidationError(`leave-one-out comparison is capped at ${KDE_MAX_LOO_CANDIDATES} unique candidate bandwidths; got ${uniqueCandidates.length}`);
    }
    let bestScore = -Infinity;
    for (const c of uniqueCandidates) {
      const s = looLogLik(local, c.h);
      looRows.push({ label: c.label, hM: c.h, looLogLik: s.looLogLik, meanLogLik: s.meanLogLik });
      if (s.looLogLik > bestScore) {
        bestScore = s.looLogLik;
        bestLabel = c.label;
      }
    }
    looNote = `leave-one-out likelihood cross-validation (Silverman 1986 section 3.4.2): L(h) = sum_i log( sum_{j != i} K_h(p_i - p_j) / (n-1) ); best of ${looRows.length} candidates: ${bestLabel}`;
  } else {
    looNote = `leave-one-out comparison needs at least ${LOO_MIN_POINTS} points; got ${points.length}`;
  }

  return {
    n: points.length,
    projection: {
      origin,
      maxAbsXM: extent.maxAbsXM,
      maxAbsYM: extent.maxAbsYM,
      validityNote: `equirectangular plate carree around origin (${origin.lat}, ${origin.lon}); documented for extents under ${EQUIRECT_MAX_EXTENT_M / 1000} km; x-scale relative error <= (dLat/2)^2 rad, about 3.1e-5 at the 50 km bound`,
    },
    bandwidth: {
      requested: input.bandwidthMode,
      mode: input.bandwidthMode,
      usedHM: usedH,
      silvermanHM: sil.hM > 0 ? sil.hM : null,
      scottHM: sco.hM > 0 ? sco.hM : null,
      fixedHM: input.bandwidthMode === "fixed" ? input.fixedHM : null,
      silvermanFormula: sil.formula,
      scottFormula: sco.formula,
      diagnostics: { pooledN: 2 * points.length, pooledSd: sil.sd, pooledIqr: sil.iqr },
    },
    grid: { cols, rows, cellSizeM: (xMax - xMin) / cols, xMinM: xMin, xMaxM: xMax, yMinM: yMin, yMaxM: yMax, cellAreaM2: cellArea },
    cells,
    densityUnits: "expected points per square meter: (1/n) * sum of unit-integral isotropic Gaussian kernels (2*pi*h^2 normalization)",
    maxDensity,
    totalMassApprox: totalMass,
    topHotspots,
    loo: { computed: looRows.length > 0, rows: looRows, bestLabel, note: looNote },
    notes: [
      "kernel density estimation is computed in the local projected meter space; densities are expected points per m2, so multiply by 1e6 for points per km2",
      `grid mass integral (sum of density * cell area) is ${totalMass}; a grid covering the full kernel support would integrate to 1 (edge truncation lowers it)`,
      "isotropic bandwidth: the same h is used on both axes; Silverman and Scott rules are applied to the pooled centered coordinates of both axes (2n values, population sd, IQR with R type 7 percentiles)",
    ],
  };
}

// ------------------------------------------------------------------- DBSCAN

export type DbscanPoint = LatLon;
export type DbscanCluster = {
  id: number;
  rank: number | null;
  count: number;
  coreCount: number;
  borderCount: number;
  memberIndices: number[];
  centroidLat: number;
  centroidLon: number;
  hullLocalM: [number, number][];
  hullAreaM2: number | null;
  density: number | null;
};

export type DbscanResult = {
  n: number;
  epsM: number;
  minPts: number;
  metric: "projected" | "haversine";
  origin: LatLon | null;
  labels: number[];
  isCore: boolean[];
  clusters: DbscanCluster[];
  noiseIndices: number[];
  clusterCount: number;
  noiseCount: number;
  note: string;
};

// Andrew's monotone chain convex hull over local meter coordinates
export function convexHullLocal(points: LocalXY[]): [number, number][] {
  if (points.length < 3) return [];
  const sorted = [...points].sort((a, b) => (a.x !== b.x ? a.x - b.x : a.y - b.y));
  const cross = (o: LocalXY, a: LocalXY, b: LocalXY) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: LocalXY[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: LocalXY[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  const hull = lower.concat(upper);
  if (hull.length < 3) return [];
  return hull.map((p) => [p.x, p.y] as [number, number]);
}

export function shoelaceArea(ring: [number, number][]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

export type DbscanInput = {
  points: DbscanPoint[];
  epsM: number;
  minPts: number;
  metric: "projected" | "haversine";
  origin: LatLon | null;
};

export function dbscanCompute(input: DbscanInput): DbscanResult {
  const { points, epsM, minPts, metric } = input;
  if (!Array.isArray(points) || points.length === 0) {
    throw new ValidationError("dbscan needs at least 1 point");
  }
  if (points.length > DBSCAN_MAX_POINTS) {
    throw new ValidationError(`dbscan accepts at most ${DBSCAN_MAX_POINTS} points; got ${points.length}`);
  }
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    if (!Number.isFinite(p.lat) || p.lat < -90 || p.lat > 90) {
      throw new ValidationError(`points[${i}].lat must be a finite number in [-90, 90]; got ${JSON.stringify(p.lat) ?? String(p.lat)}`);
    }
    if (!Number.isFinite(p.lon) || p.lon < -180 || p.lon > 180) {
      throw new ValidationError(`points[${i}].lon must be a finite number in [-180, 180]; got ${JSON.stringify(p.lon) ?? String(p.lon)}`);
    }
  }
  if (typeof epsM !== "number" || !Number.isFinite(epsM) || epsM <= 0 || epsM > EQUIRECT_MAX_EXTENT_M) {
    throw new ValidationError(`epsM must be a finite number greater than 0 and at most ${EQUIRECT_MAX_EXTENT_M}; got ${JSON.stringify(epsM) ?? String(epsM)}`);
  }
  if (typeof minPts !== "number" || !Number.isInteger(minPts) || minPts < 1 || minPts > 100) {
    throw new ValidationError(`minPts must be an integer between 1 and 100; got ${JSON.stringify(minPts) ?? String(minPts)}`);
  }

  let origin: LatLon | null = null;
  let local: LocalXY[] | null = null;
  if (metric === "projected") {
    origin = input.origin ?? {
      lat: points.reduce((a, p) => a + p.lat, 0) / points.length,
      lon: points.reduce((a, p) => a + p.lon, 0) / points.length,
    };
    local = points.map((p) => equirectProject(p, origin as LatLon));
    assertEquirectExtent(local, "dbscan points");
  }
  const dist = (i: number, j: number): number => {
    if (metric === "haversine") return haversineM(points[i], points[j]);
    return localDist(local![i], local![j]);
  };

  const n = points.length;
  const labels = new Array<number>(n).fill(0); // 0 = unvisited/unlabeled, -1 noise, 1..k cluster
  const isCore = new Array<boolean>(n).fill(false);
  const neighborCache = new Map<number, number[]>();
  const regionQuery = (i: number): number[] => {
    const hit = neighborCache.get(i);
    if (hit) return hit;
    const out: number[] = [];
    for (let j = 0; j < n; j++) {
      if (dist(i, j) <= epsM) out.push(j); // includes i itself (dist 0)
    }
    neighborCache.set(i, out);
    return out;
  };

  let clusterId = 0;
  for (let i = 0; i < n; i++) {
    if (labels[i] !== 0) continue;
    const neighbors = regionQuery(i);
    if (neighbors.length < minPts) {
      labels[i] = -1; // provisional noise; may still be claimed as a border later
      continue;
    }
    clusterId += 1;
    labels[i] = clusterId;
    const queue = [...neighbors];
    for (let qi = 0; qi < queue.length; qi++) {
      const q = queue[qi];
      if (labels[q] === -1) labels[q] = clusterId; // border claim
      if (labels[q] !== 0) continue;
      labels[q] = clusterId;
      if (regionQuery(q).length >= minPts) {
        isCore[q] = true;
        for (const nb of regionQuery(q)) if (labels[nb] === 0 || labels[nb] === -1) queue.push(nb);
      }
    }
  }
  // core flags for the seeds and any point whose neighborhood qualified
  for (let i = 0; i < n; i++) {
    if (labels[i] > 0 && regionQuery(i).length >= minPts) isCore[i] = true;
  }

  const clusters: DbscanCluster[] = [];
  for (let c = 1; c <= clusterId; c++) {
    const members: number[] = [];
    for (let i = 0; i < n; i++) if (labels[i] === c) members.push(i);
    const coreCount = members.filter((i) => isCore[i]).length;
    const centroidLat = members.reduce((a, i) => a + points[i].lat, 0) / members.length;
    const centroidLon = members.reduce((a, i) => a + points[i].lon, 0) / members.length;
    const memberLocal = local !== null ? members.map((i) => local![i]) : members.map((i) => equirectProject(points[i], { lat: centroidLat, lon: centroidLon }));
    const hull = convexHullLocal(memberLocal);
    const hullArea = hull.length >= 3 ? shoelaceArea(hull) : null;
    clusters.push({
      id: c,
      rank: null,
      count: members.length,
      coreCount,
      borderCount: members.length - coreCount,
      memberIndices: members,
      centroidLat,
      centroidLon,
      hullLocalM: hull,
      hullAreaM2: hullArea,
      density: hullArea !== null && hullArea > 0 ? members.length / hullArea : null,
    });
  }
  // rank clusters by density descending (null density last), ties by id
  clusters.sort((a, b) => (b.density ?? -Infinity) - (a.density ?? -Infinity) || a.id - b.id);
  clusters.forEach((cl, i) => {
    cl.rank = i + 1;
  });

  const noiseIndices: number[] = [];
  for (let i = 0; i < n; i++) if (labels[i] === -1) noiseIndices.push(i);

  return {
    n,
    epsM,
    minPts,
    metric,
    origin,
    labels,
    isCore,
    clusters,
    noiseIndices,
    clusterCount: clusters.length,
    noiseCount: noiseIndices.length,
    note:
      `DBSCAN per Ester, Kriegel, Sander, Xu (KDD 1996): a point is CORE when its eps-neighborhood holds at least minPts points (the neighborhood includes the point itself); a non-core point inside a core neighborhood is BORDER (reachable but not core); everything else is NOISE labeled -1. ` +
      `A border point is claimed by the first cluster that reaches it in input order. ` +
      (metric === "haversine"
        ? "Metric: great-circle haversine distance on the mean Earth radius."
        : `Metric: planar distance in the equirectangular local meter space around origin (${origin?.lat}, ${origin?.lon}); hull areas are shoelace areas of the convex hull in that space.`),
  };
}

// ----------------------------------------------------------------- watchlist

export type WatchSubject = { id: string; label?: string; lat: number; lon: number; lastSeenIso: string };
export type WatchSite = { id: string; label?: string; lat: number; lon: number; alertRadiusM: number };

export type WatchRow = {
  subjectId: string;
  subjectLabel: string;
  siteId: string;
  siteLabel: string;
  distanceM: number;
  radiusM: number;
  ratio: number;
  verdict: "inside" | "near" | "clear";
  ageMinutes: number;
  recency: number;
  verdictFactor: number;
  priorityScore: number;
  formula: string;
};

export type WatchlistResult = {
  nowIso: string;
  halfLifeMinutes: number;
  subjectCount: number;
  siteCount: number;
  pairCount: number;
  rows: WatchRow[];
  priority: WatchRow[];
  includeClear: boolean;
  note: string;
};

export type WatchlistInput = {
  subjects: WatchSubject[];
  sites: WatchSite[];
  halfLifeMinutes: number;
  nowIso: string;
  includeClear: boolean;
};

const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;

export function watchlistCompute(input: WatchlistInput): WatchlistResult {
  const { subjects, sites } = input;
  if (!Array.isArray(subjects) || subjects.length === 0) throw new ValidationError("watchlist needs at least 1 subject");
  if (!Array.isArray(sites) || sites.length === 0) throw new ValidationError("watchlist needs at least 1 protected site");
  if (subjects.length > 200) throw new ValidationError(`watchlist accepts at most 200 subjects; got ${subjects.length}`);
  if (sites.length > 100) throw new ValidationError(`watchlist accepts at most 100 protected sites; got ${sites.length}`);
  if (subjects.length * sites.length > 20000) {
    throw new ValidationError(`watchlist pair grid ${subjects.length} x ${sites.length} exceeds the 20000 pair cap; split the request`);
  }
  if (typeof input.halfLifeMinutes !== "number" || !Number.isFinite(input.halfLifeMinutes) || input.halfLifeMinutes <= 0) {
    throw new ValidationError(`halfLifeMinutes must be a finite number greater than 0; got ${JSON.stringify(input.halfLifeMinutes) ?? String(input.halfLifeMinutes)}`);
  }
  if (typeof input.nowIso !== "string" || !ISO_PATTERN.test(input.nowIso) || Number.isNaN(Date.parse(input.nowIso))) {
    throw new ValidationError(`nowIso must be an ISO 8601 timestamp like 2025-06-01T12:00:00.000Z; got ${JSON.stringify(input.nowIso) ?? String(input.nowIso)}`);
  }
  const nowMs = Date.parse(input.nowIso);
  for (let i = 0; i < subjects.length; i++) {
    const s = subjects[i];
    if (typeof s.id !== "string" || !s.id.trim()) throw new ValidationError(`subjects[${i}].id must be a non-empty string; got ${JSON.stringify(s.id)}`);
    if (!Number.isFinite(s.lat) || s.lat < -90 || s.lat > 90) throw new ValidationError(`subjects[${i}].lat must be a finite number in [-90, 90]; got ${JSON.stringify(s.lat)}`);
    if (!Number.isFinite(s.lon) || s.lon < -180 || s.lon > 180) throw new ValidationError(`subjects[${i}].lon must be a finite number in [-180, 180]; got ${JSON.stringify(s.lon)}`);
    if (typeof s.lastSeenIso !== "string" || !ISO_PATTERN.test(s.lastSeenIso) || Number.isNaN(Date.parse(s.lastSeenIso))) {
      throw new ValidationError(`subjects[${i}].lastSeenIso must be an ISO 8601 timestamp like 2025-06-01T11:45:00.000Z; got ${JSON.stringify(s.lastSeenIso)}`);
    }
    if (Date.parse(s.lastSeenIso) > nowMs) {
      throw new ValidationError(`subjects[${i}] (${s.id}) lastSeenIso ${s.lastSeenIso} is after nowIso ${input.nowIso}; ages must be non-negative`);
    }
  }
  for (let i = 0; i < sites.length; i++) {
    const site = sites[i];
    if (typeof site.id !== "string" || !site.id.trim()) throw new ValidationError(`sites[${i}].id must be a non-empty string; got ${JSON.stringify(site.id)}`);
    if (!Number.isFinite(site.lat) || site.lat < -90 || site.lat > 90) throw new ValidationError(`sites[${i}].lat must be a finite number in [-90, 90]; got ${JSON.stringify(site.lat)}`);
    if (!Number.isFinite(site.lon) || site.lon < -180 || site.lon > 180) throw new ValidationError(`sites[${i}].lon must be a finite number in [-180, 180]; got ${JSON.stringify(site.lon)}`);
    if (typeof site.alertRadiusM !== "number" || !Number.isFinite(site.alertRadiusM) || site.alertRadiusM <= 0) {
      throw new ValidationError(`sites[${i}].alertRadiusM must be a finite number greater than 0; got ${JSON.stringify(site.alertRadiusM)}`);
    }
  }

  const rows: WatchRow[] = [];
  for (const sub of subjects) {
    const ageMinutes = (nowMs - Date.parse(sub.lastSeenIso)) / 60000;
    const recency = Math.pow(0.5, ageMinutes / input.halfLifeMinutes);
    for (const site of sites) {
      const distanceM = haversineM(sub, site);
      const verdict: WatchRow["verdict"] = distanceM <= site.alertRadiusM ? "inside" : distanceM <= 2 * site.alertRadiusM ? "near" : "clear";
      const verdictFactor = verdict === "inside" ? 1 : verdict === "near" ? 0.5 : 0;
      const priorityScore = verdictFactor * recency;
      rows.push({
        subjectId: sub.id,
        subjectLabel: typeof sub.label === "string" && sub.label ? sub.label : sub.id,
        siteId: site.id,
        siteLabel: typeof site.label === "string" && site.label ? site.label : site.id,
        distanceM,
        radiusM: site.alertRadiusM,
        ratio: distanceM / site.alertRadiusM,
        verdict,
        ageMinutes,
        recency,
        verdictFactor,
        priorityScore,
        formula: `score = ${verdictFactor} (verdict ${verdict}) x 0.5^(${Number(ageMinutes.toFixed(6))} min / ${input.halfLifeMinutes} min) = ${priorityScore}`,
      });
    }
  }
  const priority = rows
    .filter((r) => input.includeClear || r.verdict !== "clear")
    .sort((a, b) => b.priorityScore - a.priorityScore || a.distanceM - b.distanceM || a.subjectId.localeCompare(b.subjectId) || a.siteId.localeCompare(b.siteId));

  return {
    nowIso: input.nowIso,
    halfLifeMinutes: input.halfLifeMinutes,
    subjectCount: subjects.length,
    siteCount: sites.length,
    pairCount: rows.length,
    rows,
    priority,
    includeClear: input.includeClear,
    note:
      "Static user-supplied data only: there is no tracking feed; positions and last-seen timestamps are exactly what the caller supplied. " +
      "Verdicts: inside = great-circle distance <= alert radius, near = within 2x the radius, clear = beyond 2x. " +
      "Priority score = verdictFactor * 0.5^(ageMinutes / halfLifeMinutes) with verdictFactor 1 inside, 0.5 near, 0 clear.",
  };
}

// ------------------------------------------------------------------- patrol

export type PatrolPoi = { id: string; label?: string; lat: number; lon: number };
export type PatrolPoiRow = {
  id: string;
  label: string;
  lat: number;
  lon: number;
  distToRouteM: number;
  nearestChainageM: number;
  nearestLat: number;
  nearestLon: number;
  covered: boolean;
  detourM: number;
  coveragePerKm: number | null;
  insertAtChainageM: number | null;
  insertLat: number | null;
  insertLon: number | null;
};

export type PatrolResult = {
  routePositions: number;
  segments: number;
  routeLengthM: number;
  waypointSpacingM: number;
  corridor: { halfWidthM: number; areaM2: number; formula: string; approximationNote: string };
  pois: PatrolPoiRow[];
  coveredCount: number;
  totalCount: number;
  coveragePct: number;
  gaps: PatrolPoiRow[];
  insertionOrder: { rank: number; id: string; detourM: number; coveragePerKm: number | null; insertAtChainageM: number | null; insertLat: number | null; insertLon: number | null }[];
  notes: string[];
};

export type PatrolInput = {
  route: [number, number][]; // GeoJSON order [lon, lat]
  corridorHalfWidthM: number;
  waypointSpacingM: number;
  pois: PatrolPoi[];
};

// point-to-segment projection in the local meter plane; returns distance and
// the chainage (meters along the route) of the projection point
function pointToSegment(p: LocalXY, a: LocalXY, b: LocalXY, chainA: number, chainB: number): { dist: number; chain: number; x: number; y: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = a.x + t * dx;
  const qy = a.y + t * dy;
  return { dist: Math.hypot(p.x - qx, p.y - qy), chain: chainA + t * (chainB - chainA), x: qx, y: qy };
}

export function patrolCompute(input: PatrolInput): PatrolResult {
  const route = input.route;
  if (!Array.isArray(route) || route.length < 2) {
    throw new ValidationError(`patrol route needs at least 2 [lon, lat] positions; got ${Array.isArray(route) ? route.length : typeof route}`);
  }
  if (route.length > 500) throw new ValidationError(`patrol route accepts at most 500 positions; got ${route.length}`);
  for (let i = 0; i < route.length; i++) {
    const pos = route[i];
    if (!Array.isArray(pos) || pos.length < 2 || !Number.isFinite(pos[0]) || !Number.isFinite(pos[1])) {
      throw new ValidationError(`route[${i}] must be a [lon, lat] pair of finite numbers; got ${JSON.stringify(pos)}`);
    }
    if (pos[1] < -90 || pos[1] > 90) throw new ValidationError(`route[${i}].lat must be in [-90, 90]; got ${JSON.stringify(pos[1])}`);
    if (pos[0] < -180 || pos[0] > 180) throw new ValidationError(`route[${i}].lon must be in [-180, 180]; got ${JSON.stringify(pos[0])}`);
  }
  const w = input.corridorHalfWidthM;
  if (typeof w !== "number" || !Number.isFinite(w) || w < 1 || w > 5000) {
    throw new ValidationError(`corridorHalfWidthM must be a finite number between 1 and 5000; got ${JSON.stringify(w)}`);
  }
  const spacing = input.waypointSpacingM;
  if (typeof spacing !== "number" || !Number.isFinite(spacing) || spacing < 10 || spacing > 10000) {
    throw new ValidationError(`waypointSpacingM must be a finite number between 10 and 10000; got ${JSON.stringify(spacing)}`);
  }
  const pois = input.pois ?? [];
  if (pois.length > 500) throw new ValidationError(`patrol accepts at most 500 POIs; got ${pois.length}`);
  for (let i = 0; i < pois.length; i++) {
    const p = pois[i];
    if (typeof p.id !== "string" || !p.id.trim()) throw new ValidationError(`pois[${i}].id must be a non-empty string; got ${JSON.stringify(p.id)}`);
    if (!Number.isFinite(p.lat) || p.lat < -90 || p.lat > 90) throw new ValidationError(`pois[${i}].lat must be a finite number in [-90, 90]; got ${JSON.stringify(p.lat)}`);
    if (!Number.isFinite(p.lon) || p.lon < -180 || p.lon > 180) throw new ValidationError(`pois[${i}].lon must be a finite number in [-180, 180]; got ${JSON.stringify(p.lon)}`);
  }

  const pts: LatLon[] = route.map(([lon, lat]) => ({ lat, lon }));
  const origin: LatLon = {
    lat: pts.reduce((a, p) => a + p.lat, 0) / pts.length,
    lon: pts.reduce((a, p) => a + p.lon, 0) / pts.length,
  };
  const localRoute = pts.map((p) => equirectProject(p, origin));
  const poiLocal = pois.map((p) => equirectProject(p, origin));
  assertEquirectExtent([...localRoute, ...poiLocal], "patrol route/POIs");

  // geodesic route length: haversine segment sums
  const segmentLengths: number[] = [];
  let routeLengthM = 0;
  for (let i = 1; i < pts.length; i++) {
    const len = haversineM(pts[i - 1], pts[i]);
    segmentLengths.push(len);
    routeLengthM += len;
  }
  const cum: number[] = [0];
  for (const len of segmentLengths) cum.push(cum[cum.length - 1] + len);

  // corridor area: per-segment rectangles + two semicircular endcaps
  const corridorArea = 2 * w * routeLengthM + Math.PI * w * w;

  const poiRows: PatrolPoiRow[] = pois.map((p, idx) => {
    const pl = poiLocal[idx];
    let best = { dist: Infinity, chain: 0, x: 0, y: 0 };
    for (let i = 1; i < pts.length; i++) {
      const seg = pointToSegment(pl, localRoute[i - 1], localRoute[i], cum[i - 1], cum[i]);
      if (seg.dist < best.dist) best = seg;
    }
    const covered = best.dist <= w;
    const nearest = equirectUnproject({ x: best.x, y: best.y }, origin);
    const detourM = 2 * best.dist; // spur out and back
    const coveragePerKm = detourM > 0 ? 1 / (detourM / 1000) : null;
    // suggested insertion chainage: nearest multiple of the waypoint spacing
    const snapped = Math.max(0, Math.min(routeLengthM, Math.round(best.chain / spacing) * spacing));
    const snappedPoint = nearestOnRoute(snapped, localRoute, cum);
    const snappedLL = equirectUnproject(snappedPoint, origin);
    return {
      id: p.id,
      label: typeof p.label === "string" && p.label ? p.label : p.id,
      lat: p.lat,
      lon: p.lon,
      distToRouteM: best.dist,
      nearestChainageM: best.chain,
      nearestLat: nearest.lat,
      nearestLon: nearest.lon,
      covered,
      detourM,
      coveragePerKm,
      insertAtChainageM: covered ? null : snapped,
      insertLat: covered ? null : snappedLL.lat,
      insertLon: covered ? null : snappedLL.lon,
    };
  });

  const coveredCount = poiRows.filter((r) => r.covered).length;
  const gaps = poiRows.filter((r) => !r.covered).sort((a, b) => a.distToRouteM - b.distToRouteM || a.id.localeCompare(b.id));
  const insertionOrder = gaps
    .map((g) => ({ rank: 0, id: g.id, detourM: g.detourM, coveragePerKm: g.coveragePerKm, insertAtChainageM: g.insertAtChainageM, insertLat: g.insertLat, insertLon: g.insertLon }))
    .sort((a, b) => (b.coveragePerKm ?? -Infinity) - (a.coveragePerKm ?? -Infinity) || a.id.localeCompare(b.id))
    .map((row, i) => ({ ...row, rank: i + 1 }));

  return {
    routePositions: route.length,
    segments: route.length - 1,
    routeLengthM,
    waypointSpacingM: spacing,
    corridor: {
      halfWidthM: w,
      areaM2: corridorArea,
      formula: `area = 2 * w * sum(segment lengths) + pi * w^2 = 2 * ${w} * ${routeLengthM} + pi * ${w}^2 = ${corridorArea} m2`,
      approximationNote:
        "segment-rectangle approximation: per-segment rectangles of width 2*w plus two semicircular endcaps; interior joint overlap at bends is NOT subtracted, so the reported area overestimates the true Minkowski buffer wherever the route turns",
    },
    pois: poiRows,
    coveredCount,
    totalCount: poiRows.length,
    coveragePct: poiRows.length > 0 ? (100 * coveredCount) / poiRows.length : 0,
    gaps,
    insertionOrder,
    notes: [
      "route length is the sum of spherical haversine segment lengths on the mean Earth radius R = 6371008.8 m",
      "POI coverage tests the perpendicular distance from the POI to the nearest route segment in the equirectangular local meter space, clamped at segment endpoints (dist to segment, not infinite line)",
      `greedy insertion order maximizes coverage per added km: each uncovered POI needs a spur detour of 2 x perpendicular distance; coverage per km = 1 / detourKm; inserting a waypoint covers exactly 1 POI (no sharing)`,
      `suggested insertion chainage snaps the nearest route chainage to the ${spacing} m waypoint spacing grid (clamped to [0, route length])`,
    ],
  };
}

function nearestOnRoute(chain: number, localRoute: LocalXY[], cum: number[]): LocalXY {
  for (let i = 1; i < cum.length; i++) {
    if (chain <= cum[i] || i === cum.length - 1) {
      const t = cum[i] === cum[i - 1] ? 0 : (chain - cum[i - 1]) / (cum[i] - cum[i - 1]);
      const tt = Math.max(0, Math.min(1, t));
      return { x: localRoute[i - 1].x + tt * (localRoute[i].x - localRoute[i - 1].x), y: localRoute[i - 1].y + tt * (localRoute[i].y - localRoute[i - 1].y) };
    }
  }
  return localRoute[0];
}

// ------------------------------------------------------------------ response

export type ResponseStation = { id: string; label?: string; lat: number; lon: number; speedKph: number };
export type ResponseIncident = { id: string; lat: number; lon: number };

export type ResponseIncidentRow = {
  id: string;
  lat: number;
  lon: number;
  assignedStationId: string;
  assignedStationLabel: string;
  distanceM: number;
  travelTimeMin: number;
  verdict: "covered" | "marginal" | "uncovered";
  stationTimes: { stationId: string; travelTimeMin: number }[];
};

export type ResponseStationRow = {
  id: string;
  label: string;
  speedKph: number;
  assignedIncidentIds: string[];
  count: number;
  fairShare: number;
  delta: number;
  status: "over" | "under" | "balanced";
};

export type ResponseResult = {
  incidentCount: number;
  stationCount: number;
  detourRatio: number;
  maxResponseMin: number;
  rows: ResponseIncidentRow[];
  stations: ResponseStationRow[];
  percentiles: { p50Min: number; p90Min: number; method: string };
  summary: { covered: number; marginal: number; uncovered: number };
  note: string;
};

export type ResponseInput = {
  incidents: ResponseIncident[];
  stations: ResponseStation[];
  detourRatio: number;
  maxResponseMin: number;
};

export function responseCompute(input: ResponseInput): ResponseResult {
  const { incidents, stations } = input;
  if (!Array.isArray(incidents) || incidents.length === 0) throw new ValidationError("response needs at least 1 incident");
  if (!Array.isArray(stations) || stations.length === 0) throw new ValidationError("response needs at least 1 station");
  if (incidents.length > 2000) throw new ValidationError(`response accepts at most 2000 incidents; got ${incidents.length}`);
  if (stations.length > 50) throw new ValidationError(`response accepts at most 50 stations; got ${stations.length}`);
  if (typeof input.detourRatio !== "number" || !Number.isFinite(input.detourRatio) || input.detourRatio < 1 || input.detourRatio > 5) {
    throw new ValidationError(`detourRatio must be a finite number between 1 and 5; got ${JSON.stringify(input.detourRatio)}`);
  }
  if (typeof input.maxResponseMin !== "number" || !Number.isFinite(input.maxResponseMin) || input.maxResponseMin <= 0 || input.maxResponseMin > 120) {
    throw new ValidationError(`maxResponseMin must be a finite number between 0 (exclusive) and 120; got ${JSON.stringify(input.maxResponseMin)}`);
  }
  for (let i = 0; i < incidents.length; i++) {
    const inc = incidents[i];
    if (typeof inc.id !== "string" || !inc.id.trim()) throw new ValidationError(`incidents[${i}].id must be a non-empty string; got ${JSON.stringify(inc.id)}`);
    if (!Number.isFinite(inc.lat) || inc.lat < -90 || inc.lat > 90) throw new ValidationError(`incidents[${i}].lat must be a finite number in [-90, 90]; got ${JSON.stringify(inc.lat)}`);
    if (!Number.isFinite(inc.lon) || inc.lon < -180 || inc.lon > 180) throw new ValidationError(`incidents[${i}].lon must be a finite number in [-180, 180]; got ${JSON.stringify(inc.lon)}`);
  }
  for (let i = 0; i < stations.length; i++) {
    const st = stations[i];
    if (typeof st.id !== "string" || !st.id.trim()) throw new ValidationError(`stations[${i}].id must be a non-empty string; got ${JSON.stringify(st.id)}`);
    if (!Number.isFinite(st.lat) || st.lat < -90 || st.lat > 90) throw new ValidationError(`stations[${i}].lat must be a finite number in [-90, 90]; got ${JSON.stringify(st.lat)}`);
    if (!Number.isFinite(st.lon) || st.lon < -180 || st.lon > 180) throw new ValidationError(`stations[${i}].lon must be a finite number in [-180, 180]; got ${JSON.stringify(st.lon)}`);
    if (typeof st.speedKph !== "number" || !Number.isFinite(st.speedKph) || st.speedKph <= 0 || st.speedKph > 200) {
      throw new ValidationError(`stations[${i}].speedKph must be a finite number greater than 0 and at most 200; got ${JSON.stringify(st.speedKph)}`);
    }
  }

  const travelTimeMin = (a: LatLon, b: LatLon, speedKph: number) => (haversineM(a, b) * input.detourRatio) / ((speedKph * 1000) / 60);

  const rows: ResponseIncidentRow[] = incidents.map((inc) => {
    const times = stations
      .map((st) => ({ stationId: st.id, stationLabel: typeof st.label === "string" && st.label ? st.label : st.id, distanceM: haversineM(inc, st), travelTimeMin: travelTimeMin(inc, st, st.speedKph) }))
      .sort((a, b) => a.travelTimeMin - b.travelTimeMin || a.stationId.localeCompare(b.stationId));
    const best = times[0];
    const verdict: ResponseIncidentRow["verdict"] = best.travelTimeMin <= input.maxResponseMin ? "covered" : best.travelTimeMin <= 2 * input.maxResponseMin ? "marginal" : "uncovered";
    return {
      id: inc.id,
      lat: inc.lat,
      lon: inc.lon,
      assignedStationId: best.stationId,
      assignedStationLabel: best.stationLabel,
      distanceM: best.distanceM,
      travelTimeMin: best.travelTimeMin,
      verdict,
      stationTimes: times.map((t) => ({ stationId: t.stationId, travelTimeMin: t.travelTimeMin })),
    };
  });

  const k = stations.length;
  const n = incidents.length;
  const fairShare = n / k;
  const stationRows: ResponseStationRow[] = stations.map((st) => {
    const label = typeof st.label === "string" && st.label ? st.label : st.id;
    const assigned = rows.filter((r) => r.assignedStationId === st.id).map((r) => r.id);
    const count = assigned.length;
    const delta = count - fairShare;
    return {
      id: st.id,
      label,
      speedKph: st.speedKph,
      assignedIncidentIds: assigned,
      count,
      fairShare,
      delta,
      status: delta > 0.5 ? "over" : delta < -0.5 ? "under" : "balanced",
    };
  });

  const sortedTimes = rows.map((r) => r.travelTimeMin).sort((a, b) => a - b);
  const p50 = percentileSorted(sortedTimes, 0.5);
  const p90 = percentileSorted(sortedTimes, 0.9);
  const summary = {
    covered: rows.filter((r) => r.verdict === "covered").length,
    marginal: rows.filter((r) => r.verdict === "marginal").length,
    uncovered: rows.filter((r) => r.verdict === "uncovered").length,
  };

  return {
    incidentCount: n,
    stationCount: k,
    detourRatio: input.detourRatio,
    maxResponseMin: input.maxResponseMin,
    rows,
    stations: stationRows,
    percentiles: { p50Min: p50, p90Min: p90, method: "linear interpolation between closest ranks (R type 7) over the per-incident nearest-station travel times" },
    summary,
    note:
      `Nearest-assignment math, NOT a dispatch simulation: each incident is assigned to the station with the minimum travel time = haversine distance * detourRatio / speed (detourRatio ${input.detourRatio} stands in for the road network). ` +
      `Travel-time verdicts per incident: covered <= ${input.maxResponseMin} min, marginal <= ${2 * input.maxResponseMin} min, uncovered beyond that. ` +
      `Station load is compared against the fair share n/k = ${fairShare} with a +/-0.5 incident tolerance for the over/under/balanced status.`,
  };
}

// ------------------------------------------------------------------- samples
// Deterministic synthetic samples with realistic Karachi-local coordinates.
// Every sample is labeled SAMPLE; nothing here is real data.

export const SAMPLE_SEED = 20250601;
export const SAMPLE_ORIGIN: LatLon = { lat: 24.8607, lon: 67.0011 }; // central Karachi (Saddar area, used as a local reference only)
const DEG_PER_M = 180 / (Math.PI * EARTH_RADIUS_M);

function samplePoint(local: LocalXY): LatLon {
  return equirectUnproject(local, SAMPLE_ORIGIN);
}

export function sampleIncidents(seed: number = SAMPLE_SEED): { synthetic: true; note: string; referenceOrigin: LatLon; incidents: { id: string; lat: number; lon: number; type: string }[] } {
  const rng = mulberry32(seed);
  const incidents: { id: string; lat: number; lon: number; type: string }[] = [];
  const types = ["burglary", "street incident", "vehicle theft", "disturbance"];
  // two hot clusters around Saddar and Gulshan plus scatter, all synthetic
  const centers: LocalXY[] = [{ x: 0, y: 0 }, { x: 9200, y: 6100 }];
  const gaussian = () => {
    const u1 = Math.max(rng(), 1e-12);
    const u2 = rng();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  };
  let i = 0;
  for (const c of centers) {
    for (let k = 0; k < 15; k++) {
      const p = samplePoint({ x: c.x + gaussian() * 260, y: c.y + gaussian() * 260 });
      incidents.push({ id: `SAMPLE-INC-${String(++i).padStart(3, "0")}`, lat: p.lat, lon: p.lon, type: types[Math.floor(rng() * types.length) % types.length] });
    }
  }
  for (let k = 0; k < 10; k++) {
    const p = samplePoint({ x: (rng() - 0.5) * 18000, y: (rng() - 0.5) * 12000 });
    incidents.push({ id: `SAMPLE-INC-${String(++i).padStart(3, "0")}`, lat: p.lat, lon: p.lon, type: types[Math.floor(rng() * types.length) % types.length] });
  }
  return {
    synthetic: true,
    note: "SAMPLE data: 40 synthetic incidents generated with mulberry32 around two synthetic hotspots local to Karachi; these are not real incidents",
    referenceOrigin: SAMPLE_ORIGIN,
    incidents,
  };
}

export function sampleWatchlist(referenceNow = "2025-06-01T12:00:00.000Z"): {
  synthetic: true;
  note: string;
  referenceNow: string;
  halfLifeMinutes: number;
  subjects: WatchSubject[];
  sites: WatchSite[];
} {
  const subjects: WatchSubject[] = [
    { id: "SAMPLE-SUB-1", label: "SAMPLE subject A", lat: SAMPLE_ORIGIN.lat, lon: SAMPLE_ORIGIN.lon, lastSeenIso: "2025-06-01T11:45:00.000Z" },
    { id: "SAMPLE-SUB-2", label: "SAMPLE subject B", ...samplePoint({ x: 750, y: 0 }), lastSeenIso: "2025-06-01T11:15:00.000Z" },
    { id: "SAMPLE-SUB-3", label: "SAMPLE subject C", ...samplePoint({ x: 3900, y: 1000 }), lastSeenIso: "2025-06-01T10:30:00.000Z" },
    { id: "SAMPLE-SUB-4", label: "SAMPLE subject D", ...samplePoint({ x: 3250, y: 1000 }), lastSeenIso: "2025-06-01T10:00:00.000Z" },
  ];
  const sites: WatchSite[] = [
    { id: "SAMPLE-SITE-A", label: "SAMPLE protected site A", lat: SAMPLE_ORIGIN.lat, lon: SAMPLE_ORIGIN.lon, alertRadiusM: 500 },
    { id: "SAMPLE-SITE-B", label: "SAMPLE protected site B", ...samplePoint({ x: 3000, y: 1000 }), alertRadiusM: 300 },
  ];
  return {
    synthetic: true,
    note: "SAMPLE data: synthetic subjects and protected sites local to Karachi with fixed last-seen timestamps; static user-supplied style data, no tracking feed",
    referenceNow,
    halfLifeMinutes: 60,
    subjects,
    sites,
  };
}

export function samplePatrol(): { synthetic: true; note: string; route: [number, number][]; corridorHalfWidthM: number; waypointSpacingM: number; pois: PatrolPoi[] } {
  const route: [number, number][] = [
    [samplePoint({ x: 0, y: 0 }).lon, samplePoint({ x: 0, y: 0 }).lat],
    [samplePoint({ x: 0, y: 1800 }).lon, samplePoint({ x: 0, y: 1800 }).lat],
    [samplePoint({ x: 1600, y: 3000 }).lon, samplePoint({ x: 1600, y: 3000 }).lat],
    [samplePoint({ x: 3400, y: 3400 }).lon, samplePoint({ x: 3400, y: 3400 }).lat],
  ];
  const pois: PatrolPoi[] = [
    { id: "SAMPLE-POI-1", label: "SAMPLE school A", ...samplePoint({ x: 120, y: 900 }) },
    { id: "SAMPLE-POI-2", label: "SAMPLE clinic B", ...samplePoint({ x: 90, y: 1600 }) },
    { id: "SAMPLE-POI-3", label: "SAMPLE embassy C", ...samplePoint({ x: 320, y: 2200 }) },
    { id: "SAMPLE-POI-4", label: "SAMPLE stadium D", ...samplePoint({ x: 1500, y: 2500 }) },
    { id: "SAMPLE-POI-5", label: "SAMPLE market E", ...samplePoint({ x: 2900, y: 3100 }) },
    { id: "SAMPLE-POI-6", label: "SAMPLE depot F", ...samplePoint({ x: 3400, y: 3600 }) },
  ];
  return {
    synthetic: true,
    note: "SAMPLE data: synthetic patrol polyline and protected sites local to Karachi; not a real patrol plan",
    route,
    corridorHalfWidthM: 150,
    waypointSpacingM: 250,
    pois,
  };
}

export function sampleResponse(): { synthetic: true; note: string; stations: ResponseStation[]; incidents: ResponseIncident[]; detourRatio: number; maxResponseMin: number } {
  const stations: ResponseStation[] = [
    { id: "SAMPLE-ST-1", label: "SAMPLE station 1 (Saddar)", ...SAMPLE_ORIGIN, speedKph: 30 },
    { id: "SAMPLE-ST-2", label: "SAMPLE station 2 (east)", ...samplePoint({ x: 5000, y: 0 }), speedKph: 40 },
    { id: "SAMPLE-ST-3", label: "SAMPLE station 3 (north)", ...samplePoint({ x: 2500, y: 3000 }), speedKph: 25 },
  ];
  const incidentLocals: LocalXY[] = [
    { x: 0, y: 0 }, { x: 120, y: -240 }, { x: -300, y: 150 }, { x: 260, y: 320 },
    { x: 4600, y: 180 }, { x: 5300, y: -350 }, { x: 4900, y: 420 },
    { x: 2300, y: 2800 }, { x: 2700, y: 3200 }, { x: 2100, y: 3400 },
    { x: 1200, y: 1600 }, { x: 3300, y: 1400 },
  ];
  const incidents: ResponseIncident[] = incidentLocals.map((p, i) => {
    const ll = samplePoint(p);
    return { id: `SAMPLE-INC-${String(i + 1).padStart(3, "0")}`, lat: ll.lat, lon: ll.lon };
  });
  return {
    synthetic: true,
    note: "SAMPLE data: synthetic stations and incidents local to Karachi; response numbers are nearest-assignment math, not a dispatch simulation",
    stations,
    incidents,
    detourRatio: 1.3,
    maxResponseMin: 10,
  };
}
