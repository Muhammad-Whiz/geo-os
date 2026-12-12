// GEO OS Stats: pure descriptive and inferential statistics over attribute
// columns extracted from a stored FeatureCollection. No I/O here; the API
// route under /api/geoos/stats extracts columns and calls these functions.
//
// Statistical definitions are stated honestly and labeled at every call site:
// - percentiles use linear interpolation between closest ranks (R type 7,
//   numpy default): idx = (n-1)*p on the sorted values.
// - stddev is returned twice: population (divisor n) and sample (divisor n-1,
//   null when fewer than 2 values).
// - skewness and kurtosis are population (biased) moment estimators
//   m3/m2^(3/2) and m4/m2^2; kurtosis is NOT excess kurtosis.
// - histogram defaults to the Freedman-Diaconis bin width 2*IQR/n^(1/3).
// - correlation significance uses the two-sided t statistic with a hardcoded
//   t table (alpha 0.05, df 1..30) and the normal approximation (z 1.960)
//   for df>30, stated in the criticalBasis field.

import area from "@turf/area";

export type PropertyValue = string | number | boolean | null;

export type MinimalFeature = {
  geometry: { type: string; coordinates: unknown } | null;
  properties: Record<string, unknown> | null;
};

export type MinimalFc = {
  type: string;
  features: MinimalFeature[];
};

export type ColumnType = "numeric" | "categorical" | "boolean";

// Derived numeric column name for computed polygon area (square meters,
// geodesic via @turf/area). Offered whenever a dataset has polygon features.
export const AREA_COLUMN = "__area_m2";

export const T_CRITICAL_05_TWO_SIDED: Record<number, number> = {
  1: 12.706, 2: 4.303, 3: 3.182, 4: 2.776, 5: 2.571,
  6: 2.447, 7: 2.365, 8: 2.306, 9: 2.262, 10: 2.228,
  11: 2.201, 12: 2.179, 13: 2.16, 14: 2.145, 15: 2.131,
  16: 2.12, 17: 2.11, 18: 2.101, 19: 2.093, 20: 2.086,
  21: 2.08, 22: 2.074, 23: 2.069, 24: 2.064, 25: 2.06,
  26: 2.056, 27: 2.052, 28: 2.049, 29: 2.045, 30: 2.042,
};

// ---------------------------------------------------------------- extraction

export function isMissing(v: PropertyValue | undefined): boolean {
  return v === null || v === undefined || (typeof v === "string" && v.trim() === "");
}

// Coercion rule shared by detection, extraction and the API: finite numbers
// pass through; strings parse via Number() after trim; booleans, objects,
// Infinity and NaN are NOT coercible.
export function coerceNumber(v: PropertyValue | undefined): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const t = v.trim();
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function isPolygonal(geom: MinimalFeature["geometry"]): boolean {
  return geom !== null && (geom.type === "Polygon" || geom.type === "MultiPolygon");
}

export function featureArea(feature: MinimalFeature): number | null {
  if (!isPolygonal(feature.geometry)) return null;
  try {
    const a = area(feature as unknown as Parameters<typeof area>[0]);
    return Number.isFinite(a) ? a : null;
  } catch {
    return null;
  }
}

// Column values keyed by feature order. Missing property on a feature yields
// null so every column is aligned with the feature list.
export function columnValues(fc: MinimalFc, property: string): PropertyValue[] {
  return fc.features.map((f) => {
    if (property === AREA_COLUMN) return featureArea(f);
    const props = f.properties;
    if (!props || !(property in props)) return null;
    const v = props[property];
    if (v === undefined) return null;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean" || v === null) {
      return v;
    }
    // nested objects/arrays are kept as their JSON text, verbatim
    return JSON.stringify(v);
  });
}

export type PropertyInfo = { name: string; features: number; nonMissing: number };

// Property inventory over all features (not just the first one) plus the
// derived area column when at least one polygon feature exists.
export function listProperties(fc: MinimalFc): PropertyInfo[] {
  const order: string[] = [];
  const seen = new Map<string, PropertyInfo>();
  for (const f of fc.features) {
    const props = f.properties;
    if (!props) continue;
    for (const name of Object.keys(props)) {
      const hit = seen.get(name);
      if (hit) {
        hit.features += 1;
        if (!isMissing(columnValueRaw(props[name]))) hit.nonMissing += 1;
      } else {
        order.push(name);
        seen.set(name, { name, features: 1, nonMissing: isMissing(columnValueRaw(props[name])) ? 0 : 1 });
      }
    }
  }
  const out = order.map((n) => seen.get(n) as PropertyInfo);
  if (fc.features.some((f) => isPolygonal(f.geometry))) {
    out.push({ name: AREA_COLUMN, features: fc.features.length, nonMissing: fc.features.filter((f) => featureArea(f) !== null).length });
  }
  return out;
}

function columnValueRaw(v: unknown): PropertyValue {
  if (v === undefined) return null;
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean" || v === null) return v;
  return JSON.stringify(v);
}

// ------------------------------------------------------------ type detection

export type CoercionReport = {
  total: number;
  nonNull: number;
  missing: number;
  coerced: number;
  nonNumeric: number;
  nonNumericShare: number | null; // share of NON-NULL values that are not numeric
  examples: string[]; // first 5 non-numeric non-null values, verbatim
};

export type ExtractionReport = {
  numbers: number[];
  indices: number[];
  missing: number;
  nonNumeric: number;
  examples: string[];
};

export function extractNumbers(values: PropertyValue[]): ExtractionReport {
  const numbers: number[] = [];
  const indices: number[] = [];
  const examples: string[] = [];
  let missing = 0;
  let nonNumeric = 0;
  values.forEach((v, i) => {
    if (isMissing(v)) {
      missing += 1;
      return;
    }
    const n = coerceNumber(v);
    if (n === null) {
      nonNumeric += 1;
      if (examples.length < 5) examples.push(typeof v === "string" ? v : String(v));
      return;
    }
    numbers.push(n);
    indices.push(i);
  });
  return { numbers, indices, missing, nonNumeric, examples };
}

export function coercionReport(values: PropertyValue[], ex: ExtractionReport): CoercionReport {
  const nonNull = values.length - ex.missing;
  return {
    total: values.length,
    nonNull,
    missing: ex.missing,
    coerced: ex.numbers.length,
    nonNumeric: ex.nonNumeric,
    nonNumericShare: nonNull > 0 ? ex.nonNumeric / nonNull : null,
    examples: ex.examples,
  };
}

// Numeric when at least 80% of NON-NULL values coerce to finite numbers;
// boolean when every non-null value is a boolean (booleans are never
// numerically coercible, so this check precedes the numeric ratio);
// otherwise categorical.
export function detectType(values: PropertyValue[], ex?: ExtractionReport): { type: ColumnType; coercion: CoercionReport } {
  const report = ex ?? extractNumbers(values);
  const nonNull = values.length - report.missing;
  const allBoolean = values.every((v) => isMissing(v) || typeof v === "boolean");
  if (nonNull > 0 && allBoolean) {
    return { type: "boolean", coercion: coercionReport(values, report) };
  }
  if (nonNull > 0 && report.numbers.length / nonNull >= 0.8) {
    return { type: "numeric", coercion: coercionReport(values, report) };
  }
  return { type: "categorical", coercion: coercionReport(values, report) };
}

// ---------------------------------------------------------------- percentiles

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

// --------------------------------------------------------------- columnProfile

export type NumericProfile = {
  kind: "numeric";
  count: number;
  missing: number;
  nonNumeric: number;
  mean: number | null;
  min: number | null;
  max: number | null;
  median: number | null;
  p25: number | null;
  p75: number | null;
  iqr: number | null;
  stddevPopulation: number | null;
  stddevSample: number | null;
  skewness: number | null;
  kurtosis: number | null;
  percentileDefinition: string;
};

export type CategoricalTop = { value: string; count: number; share: number };

export type CategoricalProfile = {
  kind: "categorical";
  nonNull: number;
  distinct: number;
  missing: number;
  top: CategoricalTop[];
};

export type BooleanProfile = {
  kind: "boolean";
  trueCount: number;
  falseCount: number;
  missing: number;
  nonNull: number;
};

export type ColumnProfileResult = {
  detectedType: ColumnType;
  coercion: CoercionReport;
  numeric: NumericProfile | null;
  categorical: CategoricalProfile | null;
  boolean: BooleanProfile | null;
};

export function numericProfile(values: PropertyValue[], ex?: ExtractionReport): NumericProfile {
  const report = ex ?? extractNumbers(values);
  const xs = report.numbers;
  const n = xs.length;
  if (n === 0) {
    return {
      kind: "numeric",
      count: 0, missing: report.missing, nonNumeric: report.nonNumeric,
      mean: null, min: null, max: null, median: null, p25: null, p75: null, iqr: null,
      stddevPopulation: null, stddevSample: null, skewness: null, kurtosis: null,
      percentileDefinition: "linear interpolation between closest ranks (R type 7)",
    };
  }
  const sum = xs.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  let ss = 0;
  let s3 = 0;
  let s4 = 0;
  for (const x of xs) {
    const d = x - mean;
    ss += d * d;
    s3 += d * d * d;
    s4 += d * d * d * d;
  }
  const m2 = ss / n;
  const sorted = [...xs].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[n - 1];
  const median = percentileSorted(sorted, 0.5);
  const p25 = percentileSorted(sorted, 0.25);
  const p75 = percentileSorted(sorted, 0.75);
  const iqr = p75 - p25;
  const stddevPop = Math.sqrt(m2);
  const stddevSample = n >= 2 ? Math.sqrt(ss / (n - 1)) : null;
  const skewness = n >= 3 && m2 > 0 ? s3 / n / Math.pow(m2, 1.5) : null;
  const kurtosis = n >= 4 && m2 > 0 ? s4 / n / (m2 * m2) : null;
  return {
    kind: "numeric",
    count: n,
    missing: report.missing,
    nonNumeric: report.nonNumeric,
    mean, min, max, median, p25, p75, iqr,
    stddevPopulation: stddevPop,
    stddevSample,
    skewness,
    kurtosis,
    percentileDefinition: "linear interpolation between closest ranks (R type 7)",
  };
}

export function categoricalProfile(values: PropertyValue[]): CategoricalProfile {
  const counts = new Map<string, number>();
  let missing = 0;
  let nonNull = 0;
  for (const v of values) {
    if (isMissing(v)) {
      missing += 1;
      continue;
    }
    nonNull += 1;
    const key = String(v);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const entries = [...counts.entries()];
  const top = entries
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .slice(0, 5)
    .map(([value, count]) => ({ value, count, share: nonNull > 0 ? count / nonNull : 0 }));
  return { kind: "categorical", nonNull, distinct: counts.size, missing, top };
}

export function booleanProfile(values: PropertyValue[]): BooleanProfile {
  let t = 0;
  let f = 0;
  let missing = 0;
  for (const v of values) {
    if (isMissing(v)) {
      missing += 1;
      continue;
    }
    if (v === true) t += 1;
    else if (v === false) f += 1;
  }
  return { kind: "boolean", trueCount: t, falseCount: f, missing, nonNull: t + f };
}

export function columnProfile(values: PropertyValue[]): ColumnProfileResult {
  const { type, coercion } = detectType(values);
  if (type === "numeric") {
    return { detectedType: type, coercion, numeric: numericProfile(values), categorical: null, boolean: null };
  }
  if (type === "boolean") {
    return { detectedType: type, coercion, numeric: null, categorical: null, boolean: booleanProfile(values) };
  }
  return { detectedType: type, coercion, numeric: null, categorical: categoricalProfile(values), boolean: null };
}

// ------------------------------------------------------------------ histogram

export type HistogramBin = { from: number; to: number; count: number };

export type HistogramResult = {
  n: number;
  binCount: number;
  method: "freedman-diaconis" | "explicit" | "fallback-sturges" | "single-bin";
  requestedBinWidth: number | null;
  usedBinWidth: number;
  edges: number[];
  bins: HistogramBin[];
  note: string;
};

export function histogram(values: number[], bins?: number): HistogramResult {
  if (values.length === 0) throw new Error("histogram needs at least one numeric value");
  if (bins !== undefined && (!Number.isInteger(bins) || bins < 1 || bins > 500)) {
    throw new Error(`bins must be an integer between 1 and 500; got ${bins}`);
  }
  const sorted = [...values].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const n = sorted.length;
  if (min === max) {
    return {
      n,
      binCount: 1,
      method: "single-bin",
      requestedBinWidth: null,
      usedBinWidth: 0,
      edges: [min, max],
      bins: [{ from: min, to: max, count: n }],
      note: `all ${n} values are identical (${min}); the range is zero so every value falls in one degenerate bin`,
    };
  }
  const range = max - min;
  let method: HistogramResult["method"];
  let requestedWidth: number | null = null;
  let binCount: number;
  let note: string;
  if (bins !== undefined) {
    method = "explicit";
    binCount = bins;
    note = `explicit request: ${bins} bins over range [${min}, ${max}]`;
  } else {
    const p25 = percentileSorted(sorted, 0.25);
    const p75 = percentileSorted(sorted, 0.75);
    const iqr = p75 - p25;
    requestedWidth = (2 * iqr) / Math.cbrt(n);
    if (iqr > 0 && requestedWidth > 0) {
      method = "freedman-diaconis";
      binCount = Math.max(1, Math.ceil(range / requestedWidth));
      note = `Freedman-Diaconis bin width = 2*IQR/n^(1/3) = 2*${iqr}/${n}^(1/3) = ${requestedWidth}; ${binCount} bins cover the range ${range}`;
    } else {
      // FD degenerates when the IQR is 0 (heavy ties): fall back to Sturges
      // bin count and say so instead of hiding it.
      method = "fallback-sturges";
      binCount = Math.max(1, Math.ceil(Math.log2(n) + 1));
      note = `IQR is 0 so the Freedman-Diaconis width is degenerate; fell back to Sturges bin count ceil(log2(${n})+1) = ${binCount}`;
    }
  }
  if (binCount > 200) {
    note += `; bin count capped from ${binCount} to 200`;
    binCount = 200;
  }
  const usedWidth = range / binCount;
  const edges = Array.from({ length: binCount + 1 }, (_, i) => min + i * usedWidth);
  const counts = new Array<number>(binCount).fill(0);
  for (const v of values) {
    let idx = Math.floor((v - min) / usedWidth);
    if (idx >= binCount) idx = binCount - 1; // the max value lands in the last bin
    if (idx < 0) idx = 0;
    counts[idx] += 1;
  }
  const histBins = counts.map((c, i) => ({ from: edges[i], to: edges[i + 1], count: c }));
  return { n, binCount, method, requestedBinWidth: requestedWidth, usedBinWidth: usedWidth, edges, bins: histBins, note };
}

// ---------------------------------------------------------------- correlation

export type CorrelationPair = {
  n: number;
  r: number | null;
  tStat: number | null;
  df: number;
  criticalValue: number;
  criticalBasis: string;
  significant: boolean;
  note: string | null;
};

export function tCriticalTwoSided05(df: number): { value: number; basis: string } {
  if (df <= 0) return { value: NaN, basis: "no degrees of freedom" };
  if (df <= 30) return { value: T_CRITICAL_05_TWO_SIDED[df], basis: `t table, two-sided alpha 0.05, df ${df}` };
  // beyond the hardcoded table rows the normal approximation is honest policy
  return { value: 1.96, basis: "normal approximation for df>30 (z 1.960, two-sided alpha 0.05)" };
}

export function pearson(x: number[], y: number[]): CorrelationPair {
  if (x.length !== y.length) throw new Error(`pearson needs equal length arrays; got ${x.length} and ${y.length}`);
  const n = x.length;
  const df = n - 2;
  const { value: criticalValue, basis: criticalBasis } = tCriticalTwoSided05(df);
  if (n < 3) {
    return { n, r: null, tStat: null, df, criticalValue, criticalBasis, significant: false, note: "at least 3 complete pairs are needed for the t significance test" };
  }
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += x[i];
    sy += y[i];
  }
  const mx = sx / n;
  const my = sy / n;
  let sxx = 0;
  let syy = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx;
    const dy = y[i] - my;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
  }
  if (sxx === 0 || syy === 0) {
    return { n, r: null, tStat: null, df, criticalValue, criticalBasis, significant: false, note: "variance is zero on at least one side; Pearson r is undefined" };
  }
  const r = sxy / Math.sqrt(sxx * syy);
  const oneMinus = 1 - r * r;
  if (oneMinus <= 0) {
    return { n, r, tStat: null, df, criticalValue, criticalBasis, significant: true, note: "r is exactly +/-1; the t statistic is infinite and the association is significant" };
  }
  const t = r * Math.sqrt(df / oneMinus);
  return { n, r, tStat: t, df, criticalValue, criticalBasis, significant: Math.abs(t) > criticalValue, note: null };
}

// average ranks for ties (1-based); used by Spearman
export function averageRanks(values: number[]): number[] {
  const order = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const out = new Array<number>(values.length).fill(0);
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && order[j + 1].v === order[i].v) j += 1;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) out[order[k].i] = avg;
    i = j + 1;
  }
  return out;
}

export type SpearmanResult = { rho: CorrelationPair; note: string };

export function spearman(x: number[], y: number[]): SpearmanResult {
  const rx = averageRanks(x);
  const ry = averageRanks(y);
  const rho = pearson(rx, ry);
  const tied = new Set(x).size < x.length || new Set(y).size < y.length;
  return {
    rho,
    note: `Spearman rho is Pearson r over average ranks${tied ? "; ties get average ranks" : "; no ties present"}`,
  };
}

// pairwise complete alignment by feature index
export function alignNumericPair(a: PropertyValue[], b: PropertyValue[]): { x: number[]; y: number[]; skipped: number } {
  if (a.length !== b.length) throw new Error(`columns have different lengths: ${a.length} vs ${b.length}`);
  const x: number[] = [];
  const y: number[] = [];
  let skipped = 0;
  for (let i = 0; i < a.length; i++) {
    const nx = coerceNumber(a[i]);
    const ny = coerceNumber(b[i]);
    if (nx === null || ny === null) {
      skipped += 1;
      continue;
    }
    x.push(nx);
    y.push(ny);
  }
  return { x, y, skipped };
}

export type MatrixCell = {
  x: string;
  y: string;
  n: number;
  r: number | null;
  tStat: number | null;
  df: number;
  criticalValue: number;
  criticalBasis: string;
  significant: boolean;
};

export type CorrelationMatrixResult = {
  columns: string[];
  cells: MatrixCell[];
  note: string;
};

// Pairwise Pearson over all given numeric columns, aligned pairwise complete
// by index; each cell carries n and the alpha 0.05 significance flag.
export function correlationMatrix(columns: { name: string; values: PropertyValue[] }[]): CorrelationMatrixResult {
  const cells: MatrixCell[] = [];
  for (let i = 0; i < columns.length; i++) {
    for (let j = i + 1; j < columns.length; j++) {
      const { x, y } = alignNumericPair(columns[i].values, columns[j].values);
      const p = pearson(x, y);
      cells.push({
        x: columns[i].name,
        y: columns[j].name,
        n: p.n,
        r: p.r,
        tStat: p.tStat,
        df: p.df,
        criticalValue: p.criticalValue,
        criticalBasis: p.criticalBasis,
        significant: p.significant,
      });
    }
  }
  return {
    columns: columns.map((c) => c.name),
    cells,
    note: "pairwise Pearson over features where BOTH columns have a numeric value; significance compares |t| against the two-sided alpha 0.05 critical value stated per cell",
  };
}

// ------------------------------------------------------------------- outliers

export type OutlierResult = {
  n: number;
  threshold: number;
  mean: number;
  stddev: number;
  basis: string;
  maxAbsZ: number | null;
  outliers: { index: number; value: number; z: number }[];
  note: string;
};

// z = (x - mean) / population stddev; a value is an outlier when |z| > threshold.
export function outlierZScore(values: number[], threshold = 3): OutlierResult {
  if (values.length === 0) throw new Error("outlier detection needs at least one numeric value");
  if (!Number.isFinite(threshold) || threshold <= 0) throw new Error(`threshold must be a positive finite number; got ${threshold}`);
  const n = values.length;
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const ss = values.reduce((a, b) => a + (b - mean) * (b - mean), 0);
  const stddev = Math.sqrt(ss / n);
  const outliers: { index: number; value: number; z: number }[] = [];
  let maxAbsZ: number | null = null;
  if (stddev > 0) {
    values.forEach((v, i) => {
      const z = (v - mean) / stddev;
      const abs = Math.abs(z);
      if (maxAbsZ === null || abs > maxAbsZ) maxAbsZ = abs;
      if (abs > threshold) outliers.push({ index: i, value: v, z });
    });
  }
  return {
    n,
    threshold,
    mean,
    stddev,
    basis: "population stddev (divisor n)",
    maxAbsZ,
    outliers,
    note: stddev > 0
      ? `z = (value - mean)/population stddev; outlier when |z| > ${threshold}`
      : "stddev is 0 (all values identical) so z scores are undefined and no outlier can be flagged",
  };
}

// ---------------------------------------------------------------------- anova

export type AnovaGroup = { id: string; n: number; mean: number; sumSq: number };

export type AnovaResult = {
  k: number;
  n: number;
  grandMean: number;
  groups: AnovaGroup[];
  ssBetween: number;
  ssWithin: number;
  dfBetween: number;
  dfWithin: number;
  msBetween: number;
  msWithin: number;
  f: number | null;
  note: string;
};

// One-way ANOVA (between/within variance). No p-value is computed; the note
// states the F threshold guidance honestly.
export function compareGroups(values: number[], groupIds: string[]): AnovaResult {
  if (values.length !== groupIds.length) throw new Error(`values and groupIds differ in length: ${values.length} vs ${groupIds.length}`);
  if (values.length === 0) throw new Error("anova needs at least one value");
  const byGroup = new Map<string, number[]>();
  for (let i = 0; i < values.length; i++) {
    const g = groupIds[i];
    const arr = byGroup.get(g);
    if (arr) arr.push(values[i]);
    else byGroup.set(g, [values[i]]);
  }
  const groups: AnovaGroup[] = [...byGroup.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([id, xs]) => {
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      return { id, n: xs.length, mean: m, sumSq: xs.reduce((a, b) => a + (b - m) * (b - m), 0) };
    });
  const k = groups.length;
  const n = values.length;
  const grandMean = values.reduce((a, b) => a + b, 0) / n;
  const ssBetween = groups.reduce((a, g) => a + g.n * (g.mean - grandMean) * (g.mean - grandMean), 0);
  const ssWithin = groups.reduce((a, g) => a + g.sumSq, 0);
  const dfBetween = k - 1;
  const dfWithin = n - k;
  const msBetween = dfBetween > 0 ? ssBetween / dfBetween : null;
  const msWithin = dfWithin > 0 ? ssWithin / dfWithin : null;
  const f = msBetween !== null && msWithin !== null && msWithin > 0 ? msBetween / msWithin : null;
  const note = f !== null
    ? "one-way ANOVA: F = MSbetween/MSwithin. No p-value is computed; as guidance, with dfBetween around 1 to 4 and moderate dfWithin an F above roughly 4 indicates group separation at alpha 0.05. Consult an F table for exact critical values."
    : "F is undefined: MSwithin is 0 (values identical within groups) or degrees of freedom are exhausted (n <= k).";
  return {
    k, n, grandMean, groups,
    ssBetween, ssWithin,
    dfBetween, dfWithin,
    msBetween: msBetween ?? 0,
    msWithin: msWithin ?? 0,
    f,
    note,
  };
}
