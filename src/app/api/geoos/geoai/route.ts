// GEO OS GeoAI API: catalogue department P. Classical machine learning from
// scratch on user-pasted vector attributes (a GeoJSON FeatureCollection of
// Point features sent inline in the request body; nothing is stored or
// fetched). All computation is delegated to the pure deterministic functions
// in src/lib/geoos/geoai.ts; this route adds validation, rate limiting and
// the capability description. This is classical ML only: no deep learning,
// no neural networks, no pretrained models, no satellite imagery inference.
//
// Determinism: every stochastic step is seeded with mulberry32 (kmeans seed,
// default 42), so identical requests produce byte-identical responses.

import { clientIp, jsonError, rateLimit } from "@/lib/geoos/http";
import {
  KRIGING_MAX_POINTS,
  ValidationError,
  anomalyScan,
  gaussianNB,
  idwCv,
  idwInterpolate,
  kmeans,
  kmeansElbow,
  knnClassifyLoo,
  knnRegressLoo,
  krigingLite,
  ols,
  olsPredict,
  type NbPriors,
} from "@/lib/geoos/geoai";

export const dynamic = "force-dynamic";

const ACTIONS = new Set(["kmeans", "knn", "bayes", "ols", "anomaly", "interpolate"]);
const ACTION_LIST = "kmeans, knn, bayes, ols, anomaly, interpolate";

type GeoAiBody = {
  action?: unknown;
  data?: unknown;
  params?: Record<string, unknown> | undefined;
};

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// ------------------------------------------------------------ SAMPLE dataset

// Synthetic land-cover-style SAMPLE. The attribute names describe the kind of
// quantity (NDVI-like vegetation index, elevation-like meters, distance-to-
// water-like meters) but every number is INVENTED demo data: SAMPLE, not real
// imagery, not real terrain. Marked as sample in the capability payload.
type SampleRow = { cls: "water" | "vegetation" | "urban"; ndvi: number; elevM: number; distWaterM: number };

const SAMPLE_ROWS: SampleRow[] = [
  { cls: "water", ndvi: -0.18, elevM: 1, distWaterM: 0 },
  { cls: "water", ndvi: -0.12, elevM: 3, distWaterM: 4 },
  { cls: "water", ndvi: -0.05, elevM: 5, distWaterM: 12 },
  { cls: "water", ndvi: 0.02, elevM: 2, distWaterM: 8 },
  { cls: "water", ndvi: -0.09, elevM: 6, distWaterM: 2 },
  { cls: "water", ndvi: 0.0, elevM: 4, distWaterM: 15 },
  { cls: "water", ndvi: -0.15, elevM: 0, distWaterM: 6 },
  { cls: "water", ndvi: 0.04, elevM: 7, distWaterM: 10 },
  { cls: "vegetation", ndvi: 0.52, elevM: 180, distWaterM: 90 },
  { cls: "vegetation", ndvi: 0.61, elevM: 140, distWaterM: 140 },
  { cls: "vegetation", ndvi: 0.74, elevM: 220, distWaterM: 60 },
  { cls: "vegetation", ndvi: 0.58, elevM: 130, distWaterM: 180 },
  { cls: "vegetation", ndvi: 0.8, elevM: 250, distWaterM: 120 },
  { cls: "vegetation", ndvi: 0.47, elevM: 160, distWaterM: 200 },
  { cls: "vegetation", ndvi: 0.66, elevM: 200, distWaterM: 75 },
  { cls: "vegetation", ndvi: 0.71, elevM: 115, distWaterM: 160 },
  { cls: "urban", ndvi: 0.12, elevM: 24, distWaterM: 120 },
  { cls: "urban", ndvi: 0.2, elevM: 40, distWaterM: 340 },
  { cls: "urban", ndvi: 0.09, elevM: 18, distWaterM: 90 },
  { cls: "urban", ndvi: 0.24, elevM: 55, distWaterM: 260 },
  { cls: "urban", ndvi: 0.16, elevM: 32, distWaterM: 400 },
  { cls: "urban", ndvi: 0.05, elevM: 12, distWaterM: 150 },
  { cls: "urban", ndvi: 0.22, elevM: 48, distWaterM: 220 },
  { cls: "urban", ndvi: 0.18, elevM: 28, distWaterM: 300 },
];

function sampleFc() {
  const within = new Map<string, number>();
  const features = SAMPLE_ROWS.map((r) => {
    const i = within.get(r.cls) ?? 0;
    within.set(r.cls, i + 1);
    const lon = -1.3 + 0.01 * i + (r.cls === "vegetation" ? 0.2 : r.cls === "urban" ? 0.4 : 0);
    const lat = 50.6 + 0.01 * Math.floor(i / 2) + (r.cls === "vegetation" ? 0.02 : r.cls === "urban" ? 0.04 : 0);
    return {
      type: "Feature",
      geometry: { type: "Point", coordinates: [lon, lat] },
      properties: { landcover: r.cls, ndvi: r.ndvi, elevM: r.elevM, distWaterM: r.distWaterM, sample: "SAMPLE synthetic land-cover-style values" },
    };
  });
  return { type: "FeatureCollection", features };
}

// ------------------------------------------------------------------ helpers

function asObject(v: unknown, label: string): Record<string, unknown> {
  if (v === null || typeof v !== "object" || Array.isArray(v)) {
    throw new HttpError(400, `${label} must be an object; got ${Array.isArray(v) ? "array" : typeof v}`);
  }
  return v as Record<string, unknown>;
}

function optNum(params: Record<string, unknown>, key: string): number | undefined {
  const v = params[key];
  if (v === undefined) return undefined;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  throw new HttpError(400, `params.${key} must be a finite number; got ${JSON.stringify(v) ?? String(v)}`);
}

function optInt(params: Record<string, unknown>, key: string, min: number, max: number, dflt: number): number {
  const num = params[key] === undefined ? dflt : (optNum(params, key) as number);
  if (!Number.isInteger(num)) throw new HttpError(400, `params.${key} must be an integer between ${min} and ${max}; got ${JSON.stringify(params[key]) ?? String(params[key])}`);
  if (num < min || num > max) throw new HttpError(400, `params.${key} must be an integer between ${min} and ${max}; got ${num}`);
  return num;
}

function requiredInt(params: Record<string, unknown>, key: string, min: number, max: number): number {
  if (params[key] === undefined) {
    throw new HttpError(400, `params.${key} is required and must be an integer between ${min} and ${max}`);
  }
  return optInt(params, key, min, max, 0);
}

function optStr(params: Record<string, unknown>, key: string): string | undefined {
  const v = params[key];
  return typeof v === "string" && v.trim() !== "" ? v : undefined;
}

function optBool(params: Record<string, unknown>, key: string, dflt: boolean): boolean {
  const v = params[key];
  if (v === undefined) return dflt;
  if (typeof v === "boolean") return v;
  throw new HttpError(400, `params.${key} must be a boolean; got ${JSON.stringify(v) ?? String(v)}`);
}

type ParsedTable = {
  n: number;
  lons: number[];
  lats: number[];
  propNames: string[];
  columns: Map<string, (string | number | null)[]>; // coerced numeric where possible, raw string otherwise
};

// Coercion rule (mirrors the GEO OS stats module): finite numbers pass; strings
// parse via Number() after trim; booleans, objects, Infinity and NaN do not.
function coerceCell(v: unknown): string | number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") {
    const t = v.trim();
    if (t === "") return null;
    const num = Number(t);
    if (Number.isFinite(num)) return num;
    return t;
  }
  if (typeof v === "boolean") return v ? "true" : "false";
  return JSON.stringify(v);
}

function parseData(data: unknown): ParsedTable {
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    throw new HttpError(400, `data must be a GeoJSON FeatureCollection object; got ${Array.isArray(data) ? "array" : typeof data}`);
  }
  const doc = data as { type?: unknown; features?: unknown };
  if (doc.type !== "FeatureCollection") {
    throw new HttpError(400, `data.type must be "FeatureCollection"; got ${JSON.stringify(doc.type) ?? String(doc.type)}`);
  }
  if (!Array.isArray(doc.features)) {
    throw new HttpError(400, "data.features must be an array of GeoJSON Point features");
  }
  const n = doc.features.length;
  if (n === 0) throw new HttpError(400, "data.features is empty; paste at least one Point feature");
  const lons: number[] = [];
  const lats: number[] = [];
  const order: string[] = [];
  const columns = new Map<string, (string | number | null)[]>();
  for (let i = 0; i < n; i++) {
    const f = asObject(doc.features[i], `data.features[${i}]`);
    if (f.type !== "Feature") {
      throw new HttpError(400, `data.features[${i}].type must be "Feature"; got ${JSON.stringify(f.type) ?? String(f.type)}`);
    }
    const geom = asObject(f.geometry, `data.features[${i}].geometry`);
    if (geom.type !== "Point") {
      throw new HttpError(400, `data.features[${i}].geometry.type must be "Point"; got ${JSON.stringify(geom.type) ?? String(geom.type)}. GeoAI runs on point vector attributes; other geometry types are out of scope`);
    }
    const coords = geom.coordinates;
    if (!Array.isArray(coords) || coords.length < 2 || !coords.every((c) => typeof c === "number" && Number.isFinite(c))) {
      throw new HttpError(400, `data.features[${i}].geometry.coordinates must be an array of at least 2 finite numbers [lon, lat]; got ${JSON.stringify(coords)}`);
    }
    lons.push(coords[0] as number);
    lats.push(coords[1] as number);
    const props = f.properties === null || f.properties === undefined ? {} : asObject(f.properties, `data.features[${i}].properties`);
    for (const name of Object.keys(props)) {
      if (!columns.has(name)) {
        columns.set(name, new Array<string | number | null>(n).fill(null));
        order.push(name);
      }
    }
    for (const name of order) {
      columns.get(name)![i] = name in props ? coerceCell(props[name]) : null;
    }
  }
  return { n, lons, lats, propNames: order, columns };
}

// A column is usable as a numeric feature when EVERY feature has a finite
// number; the verbatim error names the first offending feature index.
function numericMatrix(table: ParsedTable, fieldNames: string[] | null, label: string): { names: string[]; rows: number[][] } {
  const fullyNumeric = table.propNames.filter((name) => table.columns.get(name)!.every((v) => typeof v === "number"));
  const names = fieldNames ?? fullyNumeric;
  if (names.length === 0) {
    throw new HttpError(400, `${label}: no numeric fields available. Numeric properties (all ${table.n} features finite): ${fullyNumeric.join(", ") || "none"}. Add params.fields or paste numeric attributes`);
  }
  for (const name of names) {
    const col = table.columns.get(name);
    if (!col) throw new HttpError(400, `${label}: field "${name}" is not a property of the pasted data; available properties: ${table.propNames.join(", ")}`);
    for (let i = 0; i < table.n; i++) {
      if (typeof col[i] !== "number") {
        throw new HttpError(400, `${label}: field "${name}" is not fully numeric; feature index ${i} has ${JSON.stringify(col[i])} (missing or non-numeric). GeoAI needs every feature to carry a finite number for each used field`);
      }
    }
  }
  const rows = Array.from({ length: table.n }, (_, i) => names.map((name) => table.columns.get(name)![i] as number));
  return { names, rows };
}

function labelColumn(table: ParsedTable, name: string): string[] {
  const col = table.columns.get(name);
  if (!col) throw new HttpError(400, `label "${name}" is not a property of the pasted data; available properties: ${table.propNames.join(", ")}`);
  const out: string[] = [];
  for (let i = 0; i < table.n; i++) {
    const v = col[i];
    if (v === null) throw new HttpError(400, `label "${name}" is missing at feature index ${i}; every feature needs a label value`);
    out.push(typeof v === "number" ? String(v) : v);
  }
  return out;
}

function numericValueColumn(table: ParsedTable, name: string): number[] {
  const col = table.columns.get(name);
  if (!col) throw new HttpError(400, `valueField "${name}" is not a property of the pasted data; available properties: ${table.propNames.join(", ")}`);
  const out: number[] = [];
  for (let i = 0; i < table.n; i++) {
    const v = col[i];
    if (typeof v !== "number") {
      throw new HttpError(400, `valueField "${name}" is not fully numeric; feature index ${i} has ${JSON.stringify(v)} (missing or non-numeric)`);
    }
    out.push(v);
  }
  return out;
}

function fieldList(params: Record<string, unknown>): string[] | null {
  const v = params.fields;
  if (v === undefined) return null;
  if (!Array.isArray(v) || v.length === 0 || !v.every((s) => typeof s === "string" && s.trim() !== "")) {
    throw new HttpError(400, `params.fields must be a non-empty array of property names; got ${JSON.stringify(v)}`);
  }
  if (new Set(v).size !== v.length) throw new HttpError(400, `params.fields contains duplicates: ${JSON.stringify(v)}`);
  return v as string[];
}

function withCoords(table: ParsedTable, rows: number[][], useCoords: boolean): number[][] {
  if (!useCoords) return rows;
  return rows.map((r, i) => [...r, table.lons[i], table.lats[i]]);
}

// --------------------------------------------------------------------- GET

export async function GET() {
  const sample = sampleFc();
  return Response.json({
    app: "geoai",
    title: "GeoAI: classical machine learning from scratch",
    honesty: [
      "classical machine learning implemented from scratch (k-means, k-NN, Gaussian naive Bayes, OLS, robust anomaly scores, IDW, kriging-lite); every algorithm is hand-written in src/lib/geoos/geoai.ts",
      "NO deep learning, NO neural networks, NO pretrained models, NO satellite imagery inference; everything runs on the vector attributes you paste",
      "every stochastic step is seeded (mulberry32); identical requests produce byte-identical responses",
      "distances are planar Euclidean on the pasted coordinates (no geodesic correction); use projected coordinates or small extents",
      `kriging-lite is capped at ${KRIGING_MAX_POINTS} points and ASSUMES STATIONARY ISOTROPY; it is a lite implementation, not a full variography suite`,
      "the SAMPLE dataset is synthetic land-cover-style demo data (NDVI-like, elevation-like, distance-to-water-like numbers); it is not real imagery or real terrain",
    ],
    actions: [
      { id: "kmeans", params: { k: "required int 1..n", seed: "optional int (default 42, documented in every result)", normalize: '"none" | "minmax" (default "minmax")', maxIter: "optional (default 300)", tol: "optional centroid-shift tolerance (default 1e-10)", elbow: "optional boolean (default false): WSS elbow helper over k = 2..8" }, description: "k-means with k-means++ D2 seeding (MacQueen 1967, Arthur-Vassilvitskii 2007), Lloyd iterations, WSS, per-point silhouettes, cluster sizes" },
      { id: "knn", params: { label: "required property name", k: "optional int 1..n-1 (default 3)", fields: "optional array of numeric property names (default all fully-numeric)", useCoords: "optional boolean (default false): append [lon, lat] to the feature vector", normalize: '"none" | "minmax" (default "minmax", refit per LOO fold)', mode: '"classify" | "regress" (default: classify unless the label column is fully numeric)' }, description: "k-NN (Cover-Hart 1967) with leave-one-out accuracy, confusion matrix, per-class precision/recall/F1, or LOO MAE/RMSE regression" },
      { id: "bayes", params: { label: "required property name", fields: "optional array of numeric property names", priors: '"uniform" | "frequency" (default "frequency")', varSmoothing: "optional non-negative number (default 1e-9)" }, description: "Gaussian naive Bayes from scratch: per-class means/variances with Laplace-style variance floor, log-likelihood classification, LOO accuracy, confusion matrix, class-conditional means table" },
      { id: "ols", params: { target: "required numeric property name", predictors: "required array of numeric property names (at least 1, distinct from target)", predictAt: "optional array of feature vectors (one array of p numbers each) for prediction with the interval approximation" }, description: "OLS by normal equations (hand-written Gaussian elimination with partial pivoting): R2, adjusted R2, F with exact beta-function p-value, residual standard error, coefficient table with t and p, prediction intervals sigma*sqrt(1 + x0'(X'X)^-1 x0)" },
      { id: "anomaly", params: { fields: "optional array of numeric property names", zThreshold: "optional positive number (default 3.5)", iqrK: "optional positive number (default 1.5)", d2Threshold: "optional number; default robust cutoff median(d2) + 3*1.4826*MAD(d2)" }, description: "robust z-scores via MAD (0.6745*|x - median|/MAD), 1.5*IQR fences per attribute, multivariate Mahalanobis on ridge-regularized covariance with per-field contributions" },
      { id: "interpolate", params: { valueField: "required numeric property name", targets: "optional array of {lon, lat} prediction locations", idwPower: "optional positive number (default 2)", idwK: "optional int 1..n nearest neighbors for IDW (default all)", bins: "optional int 2..100 semivariogram bins (default 12)" }, description: "IDW (power p, optional k-nearest) and ordinary kriging-lite (n <= 200, spherical semivariogram fitted by moments, exact interpolator) with leave-one-out MAE cross-tab for both" },
    ],
    limits: [
      `kriging-lite runs on at most ${KRIGING_MAX_POINTS} data points; the (n+1)x(n+1) system per target makes larger n impractical for a from-scratch solver`,
      "every used field must be finite on every feature (no imputation); the verbatim error names the first feature index that fails",
    ],
    determinism: "seeded mulberry32 PRNG everywhere (kmeans seed default 42, documented in each result); identical requests give byte-identical JSON",
    sample: {
      description: "SAMPLE: synthetic land-cover-style points (landcover classes water/vegetation/urban with NDVI-like, elevation-like and distance-to-water-like invented numbers). Send as body.data with any action in body.action and parameters in body.params.",
      data: sample,
      examplePayloads: [
        { action: "kmeans", data: "SAMPLE (above)", params: { k: 3, normalize: "minmax", elbow: true } },
        { action: "knn", data: "SAMPLE (above)", params: { label: "landcover", k: 3, fields: ["ndvi", "elevM", "distWaterM"] } },
        { action: "bayes", data: "SAMPLE (above)", params: { label: "landcover", priors: "frequency" } },
        { action: "ols", data: "SAMPLE (above)", params: { target: "distWaterM", predictors: ["ndvi", "elevM"] } },
        { action: "anomaly", data: "SAMPLE (above)", params: { fields: ["ndvi", "elevM", "distWaterM"] } },
        { action: "interpolate", data: "SAMPLE (above)", params: { valueField: "elevM", targets: [{ lon: -1.25, lat: 50.61 }] } },
      ],
    },
  });
}

// -------------------------------------------------------------------- POST

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 120, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 120 geoai requests per minute; retry after ${rl.retryAfterSec}s`);
  let body: GeoAiBody;
  try {
    body = (await req.json()) as GeoAiBody;
  } catch (e) {
    return jsonError(400, `request body is not valid JSON: ${(e as Error).message}`);
  }
  const action = typeof body.action === "string" ? body.action : "";
  if (!ACTIONS.has(action)) {
    return jsonError(400, `action must be one of ${ACTION_LIST}; got "${action}"`);
  }
  const params = body.params === undefined ? {} : asObject(body.params, "params");
  try {
    const table = parseData(body.data);
    const base = { app: "geoai", action, n: table.n };

    if (action === "kmeans") {
      const k = requiredInt(params, "k", 1, table.n);
      const seed = optInt(params, "seed", 0, 4294967295, 42);
      const normalize = optStr(params, "normalize") ?? "minmax";
      if (normalize !== "none" && normalize !== "minmax") {
        throw new HttpError(400, `params.normalize must be "none" or "minmax"; got ${JSON.stringify(normalize)}`);
      }
      const fields = fieldList(params);
      const { rows } = numericMatrix(table, fields, "kmeans");
      const featureRows = withCoords(table, rows, optBool(params, "useCoords", false));
      const elbow = optBool(params, "elbow", false);
      const maxIter = optInt(params, "maxIter", 1, 10000, 300);
      const tolNum = optNum(params, "tol") ?? 1e-10;
      const result = kmeans(featureRows, k, { seed, normalize, maxIter, tol: tolNum });
      const elbowResult = elbow ? kmeansElbow(featureRows, { seed, normalize, maxIter, tol: tolNum }) : null;
      return Response.json({ ...base, result: { ...result, elbow: elbowResult } });
    }

    if (action === "knn") {
      const labelName = optStr(params, "label");
      if (!labelName) throw new HttpError(400, `action "knn" requires a "label" property parameter; available properties: ${table.propNames.join(", ")}`);
      if (table.n < 2) throw new HttpError(400, `k-NN needs at least 2 points for leave-one-out; got ${table.n}`);
      const k = optInt(params, "k", 1, table.n - 1, 3);
      const normalize = optStr(params, "normalize") ?? "minmax";
      if (normalize !== "none" && normalize !== "minmax") {
        throw new HttpError(400, `params.normalize must be "none" or "minmax"; got ${JSON.stringify(normalize)}`);
      }
      const modeParam = optStr(params, "mode");
      if (modeParam !== undefined && modeParam !== "classify" && modeParam !== "regress") {
        throw new HttpError(400, `params.mode must be "classify" or "regress"; got ${JSON.stringify(modeParam)}`);
      }
      const fields = fieldList(params);
      const { rows } = numericMatrix(table, fields, "knn");
      const featureRows = withCoords(table, rows, optBool(params, "useCoords", false));
      const labelCol = table.columns.get(labelName)!;
      const labelIsNumeric = labelCol.every((v) => typeof v === "number");
      const mode = modeParam ?? (labelIsNumeric ? "regress" : "classify");
      if (mode === "regress") {
        const y = numericValueColumn(table, labelName);
        return Response.json({ ...base, label: labelName, mode, fields: fields ?? "all numeric", result: knnRegressLoo(featureRows, y, k, { normalize }) });
      }
      const labels = labelColumn(table, labelName);
      if (new Set(labels).size < 2) {
        throw new HttpError(400, `label "${labelName}" has a single class (${labels[0]}); k-NN classification needs at least 2 distinct labels`);
      }
      return Response.json({ ...base, label: labelName, mode, fields: fields ?? "all numeric", result: knnClassifyLoo(featureRows, labels, k, { normalize }) });
    }

    if (action === "bayes") {
      const labelName = optStr(params, "label");
      if (!labelName) throw new HttpError(400, `action "bayes" requires a "label" property parameter; available properties: ${table.propNames.join(", ")}`);
      const priors = (optStr(params, "priors") ?? "frequency") as NbPriors;
      if (priors !== "uniform" && priors !== "frequency") {
        throw new HttpError(400, `params.priors must be "uniform" or "frequency"; got ${JSON.stringify(priors)}`);
      }
      const varSmoothing = optNum(params, "varSmoothing") ?? 1e-9;
      if (varSmoothing < 0) throw new HttpError(400, `params.varSmoothing must be non-negative; got ${varSmoothing}`);
      const fields = fieldList(params);
      const { rows } = numericMatrix(table, fields, "bayes");
      const labels = labelColumn(table, labelName);
      if (new Set(labels).size < 2) {
        throw new HttpError(400, `label "${labelName}" has a single class (${labels[0]}); naive Bayes needs at least 2 distinct labels`);
      }
      const result = gaussianNB(rows, labels, { priors, varSmoothing });
      return Response.json({ ...base, label: labelName, fields: fields ?? "all numeric", result });
    }

    if (action === "ols") {
      const target = optStr(params, "target");
      if (!target) throw new HttpError(400, `action "ols" requires a "target" property parameter; available properties: ${table.propNames.join(", ")}`);
      const predictorsRaw = params.predictors;
      if (!Array.isArray(predictorsRaw) || predictorsRaw.length === 0 || !predictorsRaw.every((s) => typeof s === "string")) {
        throw new HttpError(400, `action "ols" requires "predictors" as a non-empty array of property names; got ${JSON.stringify(predictorsRaw) ?? String(predictorsRaw)}. Available properties: ${table.propNames.join(", ")}`);
      }
      const predictors = predictorsRaw as string[];
      if (predictors.includes(target)) throw new HttpError(400, `predictors must not include the target "${target}"`);
      if (new Set(predictors).size !== predictors.length) throw new HttpError(400, `predictors contains duplicates: ${JSON.stringify(predictors)}`);
      const y = numericValueColumn(table, target);
      const X = numericMatrix(table, predictors, "ols").rows;
      const fit = ols(X, y);
      const predictAt = params.predictAt;
      let predictions: unknown = null;
      if (predictAt !== undefined) {
        if (!Array.isArray(predictAt)) throw new HttpError(400, `params.predictAt must be an array of feature vectors (arrays of ${predictors.length} numbers); got ${JSON.stringify(predictAt)}`);
        predictions = (predictAt as unknown[]).map((v, i) => {
          if (!Array.isArray(v) || v.length !== predictors.length || !v.every((x) => typeof x === "number" && Number.isFinite(x))) {
            throw new HttpError(400, `params.predictAt[${i}] must be an array of ${predictors.length} finite numbers (predictor order ${predictors.join(", ")}); got ${JSON.stringify(v)}`);
          }
          return { x0: v, ...olsPredict(fit, v as number[]) };
        });
      }
      return Response.json({ ...base, target, predictors, result: { fit, predictions } });
    }

    if (action === "anomaly") {
      const fields = fieldList(params);
      const zThreshold = optNum(params, "zThreshold") ?? 3.5;
      const iqrK = optNum(params, "iqrK") ?? 1.5;
      const d2Threshold = optNum(params, "d2Threshold");
      const { names, rows } = numericMatrix(table, fields, "anomaly");
      const result = anomalyScan(rows, names, { zThreshold, iqrK, d2Threshold });
      return Response.json({ ...base, fields: names, result });
    }

    // interpolate
    const valueField = optStr(params, "valueField");
    if (!valueField) throw new HttpError(400, `action "interpolate" requires a "valueField" property parameter; available properties: ${table.propNames.join(", ")}`);
    const z = numericValueColumn(table, valueField);
    const points = table.lons.map((lon, i) => ({ x: lon, y: table.lats[i], z: z[i] }));
    const idwPower = optNum(params, "idwPower") ?? 2;
    if (idwPower <= 0) throw new HttpError(400, `params.idwPower must be positive; got ${idwPower}`);
    const idwKRaw = optNum(params, "idwK");
    if (idwKRaw !== undefined && (!Number.isInteger(idwKRaw) || idwKRaw < 1 || idwKRaw > table.n)) {
      throw new HttpError(400, `params.idwK must be an integer between 1 and n (${table.n}); got ${idwKRaw}`);
    }
    const bins = optInt(params, "bins", 2, 100, 12);
    const targetsRaw = params.targets;
    let targets: { x: number; y: number }[] = [];
    if (targetsRaw !== undefined) {
      if (!Array.isArray(targetsRaw)) throw new HttpError(400, `params.targets must be an array of {lon, lat} objects; got ${JSON.stringify(targetsRaw)}`);
      targets = (targetsRaw as unknown[]).map((t, i) => {
        const o = asObject(t, `params.targets[${i}]`);
        const lon = o.lon ?? o.x;
        const lat = o.lat ?? o.y;
        if (typeof lon !== "number" || !Number.isFinite(lon) || typeof lat !== "number" || !Number.isFinite(lat)) {
          throw new HttpError(400, `params.targets[${i}] must be {lon, lat} with finite numbers; got ${JSON.stringify(t)}`);
        }
        return { x: lon, y: lat };
      });
    }
    const idwPredictions = idwInterpolate(points, targets, { power: idwPower, k: idwKRaw });
    const idwCvRes = idwCv(points, { power: idwPower, k: idwKRaw });
    let krigingResult: Record<string, unknown>;
    if (points.length > KRIGING_MAX_POINTS) {
      krigingResult = { skipped: true, reason: `kriging-lite is capped at ${KRIGING_MAX_POINTS} points; this dataset has ${points.length}; use IDW for denser sets` };
    } else {
      const kr = krigingLite(points, targets, { bins });
      krigingResult = { skipped: false, model: kr.model, semivariogram: kr.semivariogram, predictions: kr.predictions, cv: kr.cv, note: kr.note };
    }
    const krCv = krigingResult.skipped ? null : (krigingResult.cv as { mae: number; rmse: number });
    const crossTab = {
      rows: [
        { method: `IDW (power ${idwPower}, k ${idwKRaw ?? "all"})`, mae: idwCvRes.mae, rmse: idwCvRes.rmse },
        ...(krCv ? [{ method: "kriging-lite (spherical, moments fit)", mae: krCv.mae, rmse: krCv.rmse }] : []),
      ],
      n: idwCvRes.n,
      note:
        "leave-one-out cross-validation MAE and RMSE for both methods on the pasted points; kriging-lite refits the semivariogram per fold. " +
        "Lower MAE is better. Kriging-lite assumes stationary isotropy and passes through data points exactly when predicting them with the full set",
    };
    return Response.json({
      ...base,
      valueField,
      result: {
        n: points.length,
        valueField,
        idw: { power: idwPower, k: idwKRaw ?? points.length, predictions: idwPredictions, cv: idwCvRes },
        kriging: krigingResult,
        crossTab,
      },
    });
  } catch (e) {
    if (e instanceof HttpError) return jsonError(e.status, e.message);
    if (e instanceof ValidationError) return jsonError(400, e.message);
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}
