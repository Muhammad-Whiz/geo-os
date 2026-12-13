// GEO OS Survey (coastal and hydrographic): department N methods. Sounding
// QC with robust outlier detection, IDW bathymetric gridding, marching
// squares depth contours, shoalest-sounding selection, DSAS-style transect
// change analysis, sea level rise inundation with sea connectivity flood
// fill, and NOAA CO-OPS tide ingestion with a reduced harmonic fit. Real
// computation only; the NOAA fetch is the only network call and failures
// surface verbatim.

import { ValidationError } from "@/lib/geoos/intel";

function requireCond(cond: boolean, message: string): void {
  if (!cond) throw new ValidationError(message);
}

export type Sounding = { lat: number; lon: number; depthM: number };

export type SoundingQcResult = {
  kept: Sounding[];
  rejected: { index: number; sounding: Sounding; reason: string }[];
  duplicateCount: number;
  medianDepthM: number;
  madDepthM: number;
  bounds: [number, number, number, number];
  note: string;
};

export function soundingQc(soundings: Sounding[], zThreshold = 3.5): SoundingQcResult {
  requireCond(Array.isArray(soundings) && soundings.length >= 5, "sounding QC needs at least 5 soundings");
  for (let i = 0; i < soundings.length; i++) {
    const s = soundings[i];
    requireCond(Number.isFinite(s.lat) && s.lat >= -90 && s.lat <= 90, `soundings[${i}].lat out of domain`);
    requireCond(Number.isFinite(s.lon) && s.lon >= -180 && s.lon <= 180, `soundings[${i}].lon out of domain`);
    requireCond(Number.isFinite(s.depthM), `soundings[${i}].depthM must be a finite number`);
  }
  const depths = soundings.map((s) => s.depthM).sort((a, b) => a - b);
  const median = depths[Math.floor(depths.length / 2)];
  const absDev = depths.map((d) => Math.abs(d - median)).sort((a, b) => a - b);
  const mad = absDev[Math.floor(absDev.length / 2)] || 1e-9;
  const kept: Sounding[] = [];
  const rejected: SoundingQcResult["rejected"] = [];
  let duplicateCount = 0;
  const seen = new Set<string>();
  for (let i = 0; i < soundings.length; i++) {
    const s = soundings[i];
    const key = `${s.lat.toFixed(6)},${s.lon.toFixed(6)}`;
    if (seen.has(key)) {
      duplicateCount++;
      rejected.push({ index: i, sounding: s, reason: `duplicate coordinate ${key}` });
      continue;
    }
    seen.add(key);
    const robustZ = (0.6745 * (s.depthM - median)) / mad;
    if (Math.abs(robustZ) > zThreshold) rejected.push({ index: i, sounding: s, reason: `depth residual robust z ${robustZ.toFixed(2)} exceeds ${zThreshold} (median ${median}, MAD ${mad.toFixed(3)})` });
    else kept.push(s);
  }
  const lats = kept.map((s) => s.lat);
  const lons = kept.map((s) => s.lon);
  return {
    kept,
    rejected,
    duplicateCount,
    medianDepthM: median,
    madDepthM: mad,
    bounds: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)],
    note: "outliers via modified z-score on median absolute deviation (Iglewicz and Hoaglin)",
  };
}

export type GridResult = {
  rows: number;
  cols: number;
  cellDeg: number;
  minLon: number;
  minLat: number;
  depths: number[][];
  minDepthM: number;
  maxDepthM: number;
  cellSizeMeters: number;
  usedCount: number;
  note: string;
};

export function gridBathymetry(soundings: Sounding[], cellDeg: number, power = 2): GridResult {
  requireCond(Array.isArray(soundings) && soundings.length >= 4, "gridding needs at least 4 soundings");
  requireCond(Number.isFinite(cellDeg) && cellDeg > 0 && cellDeg <= 0.1, "cellDeg must be in (0, 0.1]");
  const minLon = Math.min(...soundings.map((s) => s.lon));
  const maxLon = Math.max(...soundings.map((s) => s.lon));
  const minLat = Math.min(...soundings.map((s) => s.lat));
  const maxLat = Math.max(...soundings.map((s) => s.lat));
  const cols = Math.max(2, Math.ceil((maxLon - minLon) / cellDeg) + 1);
  const rows = Math.max(2, Math.ceil((maxLat - minLat) / cellDeg) + 1);
  requireCond(rows * cols <= 1000000, `grid too large: ${rows} x ${cols}; increase cellDeg`);
  const depths: number[][] = [];
  let minD = Infinity;
  let maxD = -Infinity;
  for (let r = 0; r < rows; r++) {
    const row: number[] = [];
    for (let c = 0; c < cols; c++) {
      const lat = minLat + r * cellDeg;
      const lon = minLon + c * cellDeg;
      let wSum = 0;
      let vSum = 0;
      for (const s of soundings) {
        const dLat = (lat - s.lat) * 111320;
        const dLon = (lon - s.lon) * 111320 * Math.cos((lat * Math.PI) / 180);
        const d2 = dLat * dLat + dLon * dLon;
        if (d2 === 0) {
          wSum = 1;
          vSum = s.depthM;
          break;
        }
        const w = 1 / Math.pow(d2, power / 2);
        wSum += w;
        vSum += w * s.depthM;
      }
      const v = vSum / wSum;
      row.push(v);
      if (v < minD) minD = v;
      if (v > maxD) maxD = v;
    }
    depths.push(row);
  }
  const latMid = (minLat + maxLat) / 2;
  return {
    rows,
    cols,
    cellDeg,
    minLon,
    minLat,
    depths,
    minDepthM: minD,
    maxDepthM: maxD,
    cellSizeMeters: cellDeg * 111320 * Math.cos((latMid * Math.PI) / 180),
    usedCount: soundings.length,
    note: `inverse distance weighted interpolation, power ${power}, on a ${rows} x ${cols} grid; exact at sounding locations when the cell center coincides`,
  };
}

export type ContourResult = {
  levels: number[];
  lines: { level: number; segments: [number, number][][]; geojson: { type: "FeatureCollection"; features: { type: "Feature"; properties: { level: number }; geometry: { type: "MultiLineString"; coordinates: [number, number][][] } }[] } };
  note: string;
};

// marching squares over the grid; each cell edge crossing a level emits a
// segment in grid coordinates mapped back to lon/lat
export function depthContours(grid: GridResult, levels: number[]): ContourResult {
  requireCond(Array.isArray(levels) && levels.length > 0, "levels must be a non-empty array");
  const { depths, rows, cols, minLon, minLat, cellDeg } = grid;
  const features: ContourResult["lines"]["geojson"]["features"] = [];
  const perLevelSegments: [number, number][][][] = [];
  for (const level of levels) {
    const segments: [number, number][][] = [];
    const seg = (r1: number, c1: number, r2: number, c2: number): void => {
      const x1 = minLon + c1 * cellDeg;
      const y1 = minLat + r1 * cellDeg;
      const x2 = minLon + c2 * cellDeg;
      const y2 = minLat + r2 * cellDeg;
      segments.push([[x1, y1], [x2, y2]]);
    };
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const tl = depths[r][c] - level;
        const tr = depths[r][c + 1] - level;
        const br = depths[r + 1][c + 1] - level;
        const bl = depths[r + 1][c] - level;
        const code = (tl > 0 ? 8 : 0) | (tr > 0 ? 4 : 0) | (br > 0 ? 2 : 0) | (bl > 0 ? 1 : 0);
        if (code === 0 || code === 15) continue;
        // edge midpoints via linear interpolation toward the crossing
        const top: [number, number] = [r, c + tl / (tl - tr)];
        const right: [number, number] = [r + tr / (tr - br), c + 1];
        const bottom: [number, number] = [r + 1, c + bl / (bl - br)];
        const left: [number, number] = [r + bl / (bl - tl), c];
        const segAt = (p: [number, number], q: [number, number]): void => {
          const x1 = minLon + p[1] * cellDeg;
          const y1 = minLat + p[0] * cellDeg;
          const x2 = minLon + q[1] * cellDeg;
          const y2 = minLat + q[0] * cellDeg;
          segments.push([[x1, y1], [x2, y2]]);
        };
        switch (code) {
          case 1: case 14: segAt(left, bottom); break;
          case 2: case 13: segAt(bottom, right); break;
          case 3: case 12: segAt(left, right); break;
          case 4: case 11: segAt(top, right); break;
          case 6: case 9: segAt(top, bottom); break;
          case 7: case 8: segAt(left, top); break;
          case 5: segAt(left, top); segAt(bottom, right); break;
          case 10: segAt(top, right); segAt(left, bottom); break;
        }
      }
    }
    perLevelSegments.push(segments);
    features.push({ type: "Feature", properties: { level }, geometry: { type: "MultiLineString", coordinates: segments } });
  }
  return {
    levels,
    lines: { level: levels[0], segments: perLevelSegments[0], geojson: { type: "FeatureCollection", features } },
    note: "marching squares with linear edge interpolation; segments are unordered pieces, ready for display or downstream smoothing",
  };
}

export type ShoalResult = {
  cellDeg: number;
  selected: { lat: number; lon: number; depthM: number }[];
  cellsCovered: number;
  note: string;
};

export function shoalSelection(soundings: Sounding[], cellDeg: number): ShoalResult {
  requireCond(Array.isArray(soundings) && soundings.length >= 1, "shoal selection needs soundings");
  const cells = new Map<string, Sounding>();
  for (const s of soundings) {
    const cKey = Math.floor(s.lon / cellDeg);
    const rKey = Math.floor(s.lat / cellDeg);
    const key = `${rKey}:${cKey}`;
    const cur = cells.get(key);
    if (!cur || s.depthM < cur.depthM) cells.set(key, s);
  }
  return {
    cellDeg,
    selected: [...cells.values()].sort((a, b) => a.depthM - b.depthM),
    cellsCovered: cells.size,
    note: "shoalest (smallest depth) sounding per grid cell, chart selection convention",
  };
}

export type TransectResult = {
  transects: { geometry: { type: "LineString"; coordinates: [number, number][] }; properties: { offsetM: number; bearingDeg: number; nsmM: number; eprMPerYear: number; yearsBetween: number } }[];
  geojson: { type: "FeatureCollection"; features: unknown[] };
  summary: { count: number; meanNsmM: number; maxNsmM: number; minNsmM: number };
  note: string;
};

function rayIntersect(lat1: number, lon1: number, lat2: number, lon2: number, lat3: number, lon3: number, lat4: number, lon4: number): [number, number] | null {
  // standard 2D segment-segment intersection with x = lon, y = lat
  const x1 = lon1, y1 = lat1, x2 = lon2, y2 = lat2;
  const x3 = lon3, y3 = lat3, x4 = lon4, y4 = lat4;
  const d = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
  if (Math.abs(d) < 1e-15) return null;
  const t = ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / d;
  const u = ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / d;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    const px = x1 + t * (x2 - x1);
    const py = y1 + t * (y2 - y1);
    return [py, px];
  }
  return null;
}

export function transectChange(baseline: [number, number][], older: [number, number][], newer: [number, number][], spacingM: number, olderDate: string, newerDate: string, lengthM = 2000): TransectResult {
  requireCond(baseline.length >= 2 && older.length >= 2 && newer.length >= 2, "baseline and both shorelines need at least 2 vertices");
  requireCond(Number.isFinite(spacingM) && spacingM > 0, "spacingM must be positive");
  const olderTime = new Date(olderDate).getTime();
  const newerTime = new Date(newerDate).getTime();
  requireCond(!isNaN(olderTime) && !isNaN(newerTime), "olderDate and newerDate must be parseable dates");
  const years = (newerTime - olderTime) / (365.25 * 24 * 3600 * 1000);
  requireCond(years !== 0, "dates must differ");
  // walk along the baseline in ~spacing steps casting perpendicular transects
  const step = (a: [number, number], b: [number, number]): number => {
    const dLat = (b[0] - a[0]) * 111320;
    const dLon = (b[1] - a[1]) * 111320 * Math.cos(((a[0] + b[0]) / 2) * (Math.PI / 180));
    return Math.sqrt(dLat * dLat + dLon * dLon);
  };
  const segments: { a: [number, number]; b: [number, number]; len: number }[] = [];
  for (let i = 1; i < baseline.length; i++) segments.push({ a: baseline[i - 1], b: baseline[i], len: step(baseline[i - 1], baseline[i]) });
  const total = segments.reduce((acc, s) => acc + s.len, 0);
  const nTransects = Math.max(1, Math.floor(total / spacingM) + 1);
  const transects: TransectResult["transects"] = [];
  let walked = 0;
  let targetIdx = 0;
  for (let k = 0; k < nTransects; k++) {
    const target = k * spacingM;
    while (targetIdx < segments.length - 1 && walked + segments[targetIdx].len < target) {
      walked += segments[targetIdx].len;
      targetIdx++;
    }
    const seg = segments[targetIdx];
    const frac = seg.len > 0 ? (target - walked) / seg.len : 0;
    const pLat = seg.a[0] + frac * (seg.b[0] - seg.a[0]);
    const pLon = seg.a[1] + frac * (seg.b[1] - seg.a[1]);
    // perpendicular direction from the segment bearing
    const bearing = Math.atan2((seg.b[1] - seg.a[1]) * 111320 * Math.cos((pLat * Math.PI) / 180), (seg.b[0] - seg.a[0]) * 111320);
    const perpLat = Math.cos(bearing + Math.PI / 2);
    const perpLon = Math.sin(bearing + Math.PI / 2);
    const mLat = lengthM / 2 / 111320 * perpLat;
    const mLon = lengthM / 2 / (111320 * Math.cos((pLat * Math.PI) / 180)) * perpLon;
    const t1: [number, number] = [pLat - mLat, pLon - mLon];
    const t2: [number, number] = [pLat + mLat, pLon + mLon];
    // intersections with both shorelines: take the crossing nearest the baseline
    const findHit = (line: [number, number][]): [number, number] | null => {
      let best: [number, number] | null = null;
      let bestDist = Infinity;
      for (let i = 1; i < line.length; i++) {
        const hit = rayIntersect(t1[0], t1[1], t2[0], t2[1], line[i - 1][0], line[i - 1][1], line[i][0], line[i][1]);
        if (!hit) continue;
        const d = step([pLat, pLon], hit);
        if (d < bestDist) {
          bestDist = d;
          best = hit;
        }
      }
      return best;
    };
    const hitOld = findHit(older);
    const hitNew = findHit(newer);
    if (!hitOld || !hitNew) continue;
    const signed = (p: [number, number]): number => {
      const dLat = (p[0] - pLat) * 111320;
      const dLon = (p[1] - pLon) * 111320 * Math.cos((pLat * Math.PI) / 180);
      // sign relative to the perpendicular direction (positive seaward)
      return dLat * perpLat + dLon * perpLon;
    };
    const nsm = signed(hitNew) - signed(hitOld);
    transects.push({
      geometry: { type: "LineString", coordinates: [t1, t2] },
      properties: { offsetM: target, bearingDeg: ((bearing + Math.PI / 2) * 180) / Math.PI, nsmM: nsm, eprMPerYear: nsm / years, yearsBetween: years },
    });
  }
  requireCond(transects.length > 0, "no transect intersected both shorelines; check geometry");
  const nsms = transects.map((t) => t.properties.nsmM);
  return {
    transects,
    geojson: { type: "FeatureCollection", features: transects },
    summary: { count: transects.length, meanNsmM: nsms.reduce((a, b) => a + b, 0) / nsms.length, maxNsmM: Math.max(...nsms), minNsmM: Math.min(...nsms) },
    note: "DSAS-style end point rate: net shoreline movement between the two shorelines along evenly spaced perpendicular transects",
  };
}

export type InundationResult = {
  seaLevelRiseM: number;
  floodedCells: number;
  totalCells: number;
  floodedFraction: number;
  floodedAreaKm2: number;
  geojson: { type: "FeatureCollection"; features: { type: "Feature"; properties: Record<string, unknown>; geometry: { type: "Polygon"; coordinates: [number, number][][] } }[] };
  note: string;
};

// bathtub SLR: grid cells shallower than the rise flood only if connected to
// open water through flooded cells (4-connected flood fill from grid border
// water cells), so interior depressions below sea level stay dry honestly.
export function slrInundation(grid: GridResult, seaLevelRiseM: number, capFeatures = 5000): InundationResult {
  requireCond(Number.isFinite(seaLevelRiseM) && seaLevelRiseM > 0, "seaLevelRiseM must be a positive number");
  const { depths, rows, cols, minLon, minLat, cellDeg, cellSizeMeters } = grid;
  const flooded: boolean[] = new Array(rows * cols).fill(false);
  const queue: number[] = [];
  const isWater = (r: number, c: number): boolean => depths[r][c] < seaLevelRiseM;
  for (let c = 0; c < cols; c++) {
    if (isWater(0, c) && !flooded[c]) { flooded[c] = true; queue.push(c); }
    const idx = (rows - 1) * cols + c;
    if (isWater(rows - 1, c) && !flooded[idx]) { flooded[idx] = true; queue.push(idx); }
  }
  for (let r = 0; r < rows; r++) {
    const idxL = r * cols;
    if (isWater(r, 0) && !flooded[idxL]) { flooded[idxL] = true; queue.push(idxL); }
    const idxR = r * cols + (cols - 1);
    if (isWater(r, cols - 1) && !flooded[idxR]) { flooded[idxR] = true; queue.push(idxR); }
  }
  while (queue.length > 0) {
    const idx = queue.shift()!;
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const neighbors: [number, number][] = [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]];
    for (const [nr, nc] of neighbors) {
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const nIdx = nr * cols + nc;
      if (flooded[nIdx]) continue;
      if (isWater(nr, nc)) {
        flooded[nIdx] = true;
        queue.push(nIdx);
      }
    }
  }
  let floodedCount = 0;
  const features: InundationResult["geojson"]["features"] = [];
  outer: for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!flooded[r * cols + c]) continue;
      floodedCount++;
      if (features.length < capFeatures) {
        const lonA = minLon + c * cellDeg;
        const latA = minLat + r * cellDeg;
        features.push({
          type: "Feature",
          properties: { row: r, col: c, depthM: Number(depths[r][c].toFixed(3)) },
          geometry: { type: "Polygon", coordinates: [[[lonA, latA], [lonA + cellDeg, latA], [lonA + cellDeg, latA + cellDeg], [lonA, latA + cellDeg], [lonA, latA]]] },
        });
      }
    }
  }
  return {
    seaLevelRiseM,
    floodedCells: floodedCount,
    totalCells: rows * cols,
    floodedFraction: floodedCount / (rows * cols),
    floodedAreaKm2: (floodedCount * cellSizeMeters * cellSizeMeters) / 1e6,
    geojson: { type: "FeatureCollection", features },
    note: features.length >= capFeatures ? `polygon output capped at ${capFeatures} cells; counts cover the full grid` : "flood fill starts from border water cells; landlocked depressions below sea level stay dry (connectivity enforced)",
  };
}

const TIDE_CONSTITUENTS = [
  { name: "M2", periodH: 12.4206012 },
  { name: "S2", periodH: 12.0 },
  { name: "K1", periodH: 23.9344721 },
  { name: "O1", periodH: 25.8193379 },
];

export type TideSeries = { time: Date[]; levelM: number[] };

export type TideResult = {
  station: string;
  count: number;
  spanStart: string;
  spanEnd: string;
  maxLevelM: number;
  minLevelM: number;
  meanLevelM: number;
  gapCount: number;
  harmonics: { name: string; amplitudeM: number; phaseRad: number; periodH: number }[];
  residualRmsM: number;
  note: string;
};

export function tideStats(series: TideSeries, station: string): TideResult {
  requireCond(series.time.length >= 24, "tide analysis needs at least 24 samples");
  requireCond(series.time.length === series.levelM.length, "time and level arrays must have equal length");
  const levels = series.levelM;
  const mean = levels.reduce((a, b) => a + b, 0) / levels.length;
  let gaps = 0;
  for (let i = 1; i < series.time.length; i++) {
    const dtMin = (series.time[i].getTime() - series.time[i - 1].getTime()) / 60000;
    if (dtMin > 90) gaps++;
  }
  // least squares harmonic fit: design matrix [1, sin(w t), cos(w t)] per constituent
  const t0 = series.time[0].getTime();
  const rows: number[][] = [];
  const ys: number[] = [];
  for (let i = 0; i < series.time.length; i++) {
    const tH = (series.time[i].getTime() - t0) / 3600000;
    const row: number[] = [1];
    for (const c of TIDE_CONSTITUENTS) {
      const w = (2 * Math.PI) / c.periodH;
      row.push(Math.sin(w * tH));
      row.push(Math.cos(w * tH));
    }
    rows.push(row);
    ys.push(levels[i] - mean);
  }
  // normal equations via Gaussian elimination (9x9)
  const p = rows[0].length;
  const ata: number[][] = Array.from({ length: p }, () => new Array(p).fill(0));
  const atb: number[] = new Array(p).fill(0);
  for (let i = 0; i < rows.length; i++) {
    for (let j = 0; j < p; j++) {
      atb[j] += rows[i][j] * ys[i];
      for (let k = 0; k < p; k++) ata[j][k] += rows[i][j] * rows[i][k];
    }
  }
  // solve ata x = atb
  const m = ata.map((r, i) => [...r, atb[i]]);
  for (let col = 0; col < p; col++) {
    let piv = col;
    for (let r = col + 1; r < p; r++) if (Math.abs(m[r][col]) > Math.abs(m[piv][col])) piv = r;
    if (Math.abs(m[piv][col]) < 1e-12) throw new ValidationError("harmonic fit singular: the time span is too short for these constituents");
    [m[col], m[piv]] = [m[piv], m[col]];
    for (let r = col + 1; r < p; r++) {
      const f = m[r][col] / m[col][col];
      for (let k = col; k <= p; k++) m[r][k] -= f * m[col][k];
    }
  }
  const beta = new Array(p).fill(0);
  for (let r = p - 1; r >= 0; r--) {
    let s = m[r][p];
    for (let k = r + 1; k < p; k++) s -= m[r][k] * beta[k];
    beta[r] = s / m[r][r];
  }
  const harmonics = TIDE_CONSTITUENTS.map((c, idx) => ({
    name: c.name,
    amplitudeM: Math.sqrt(beta[1 + idx * 2] ** 2 + beta[2 + idx * 2] ** 2),
    phaseRad: Math.atan2(beta[2 + idx * 2], beta[1 + idx * 2]),
    periodH: c.periodH,
  }));
  let rss = 0;
  for (let i = 0; i < rows.length; i++) {
    let pred = 0;
    for (let j = 0; j < p; j++) pred += rows[i][j] * beta[j];
    const resid = ys[i] - pred;
    rss += resid * resid;
  }
  return {
    station,
    count: levels.length,
    spanStart: series.time[0].toISOString(),
    spanEnd: series.time[series.time.length - 1].toISOString(),
    maxLevelM: Math.max(...levels),
    minLevelM: Math.min(...levels),
    meanLevelM: mean,
    gapCount: gaps,
    harmonics,
    residualRmsM: Math.sqrt(rss / rows.length),
    note: "least squares fit of 4 constituents (M2, S2, K1, O1) plus mean; a real but reduced model, not a full NOAA harmonic prediction",
  };
}

export function tidePredict(fit: TideResult, startTime: Date, hours: number, stepMin = 10): { time: string; levelM: number }[] {
  requireCond(Number.isFinite(hours) && hours > 0 && hours <= 720, "hours must be in (0, 720]");
  const t0fit = new Date(fit.spanStart).getTime();
  const out: { time: string; levelM: number }[] = [];
  const steps = Math.round((hours * 60) / stepMin);
  for (let i = 0; i <= steps; i++) {
    const tMin = i * stepMin;
    const when = new Date(startTime.getTime() + tMin * 60000);
    const tH = (when.getTime() - t0fit) / 3600000;
    let level = fit.meanLevelM;
    for (const h of fit.harmonics) {
      const w = (2 * Math.PI) / h.periodH;
      level += h.amplitudeM * Math.sin(w * tH + h.phaseRad);
    }
    out.push({ time: when.toISOString(), levelM: Number(level.toFixed(4)) });
  }
  return out;
}

export async function tideFetch(station: string, beginDate: string, endDate: string): Promise<TideSeries> {
  requireCond(/^\d{8}$/.test(beginDate), "beginDate must be YYYYMMDD");
  requireCond(/^\d{8}$/.test(endDate), "endDate must be YYYYMMDD");
  const url = `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=water_level&application=geo-os&begin_date=${beginDate}&end_date=${endDate}&datum=MLLW&station=${station}&time_zone=gmt&units=metric&format=json`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(url, { signal: controller.signal, cache: "no-store" });
  } catch (err) {
    clearTimeout(timeout);
    throw new ValidationError(`NOAA CO-OPS fetch failed for station ${station}: ${err instanceof Error ? err.message : String(err)}`);
  }
  clearTimeout(timeout);
  if (!res.ok) throw new ValidationError(`NOAA CO-OPS returned HTTP ${res.status} for station ${station}`);
  const data = (await res.json()) as { error?: { message?: string }; data?: { t: string; v: string }[] };
  if (data.error) throw new ValidationError(`NOAA CO-OPS error for station ${station}: ${data.error.message ?? "unknown"}`);
  requireCond(Array.isArray(data.data) && data.data.length > 0, `NOAA CO-OPS returned no water level rows for station ${station} in ${beginDate}..${endDate}`);
  const time: Date[] = [];
  const levelM: number[] = [];
  for (const row of data.data!) {
    const t = new Date(row.t.replace(" ", "T") + "Z");
    const v = Number(row.v);
    if (isNaN(t.getTime()) || !Number.isFinite(v)) continue;
    time.push(t);
    levelM.push(v);
  }
  return { time, levelM };
}

export function sampleSoundings(): Sounding[] {
  // sample input: a shallow cone island in a square lagoon with one planted
  // 500 m outlier spike; users edit this JSON freely
  const out: Sounding[] = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const lat = 24.7 + (i / (n - 1)) * 0.02;
      const lon = 67.0 + (j / (n - 1)) * 0.02;
      const dx = i - (n - 1) / 2;
      const dy = j - (n - 1) / 2;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const depth = Math.min(30, 5 + dist * 6);
      out.push({ lat, lon, depthM: Number(depth.toFixed(2)) });
    }
  }
  out.push({ lat: 24.71, lon: 67.01, depthM: 500 });
  return out;
}

export function sampleShorelines(): { baseline: [number, number][]; older: [number, number][]; newer: [number, number][]; olderDate: string; newerDate: string } {
  // sample input: a vertical baseline at lon 67.0 with shorelines offset
  // west (older, 2000) and east (newer, 2020) by 40 m
  const baseline: [number, number][] = [[24.7, 67.0], [24.72, 67.0]];
  const deg40m = 40 / 111320 / Math.cos((24.71 * Math.PI) / 180);
  const older: [number, number][] = [[24.7, 67.0 - deg40m], [24.72, 67.0 - deg40m]];
  const newer: [number, number][] = [[24.7, 67.0 + deg40m], [24.72, 67.0 + deg40m]];
  return { baseline, older, newer, olderDate: "2000-01-01", newerDate: "2020-01-01" };
}
