// GEO OS Stats API: descriptive and inferential statistics over dataset
// attributes stored in GeoOsDataset.dataJson (a GeoJSON FeatureCollection).
// Errors are verbatim and never blanked; property-not-found errors list the
// real property names available on the dataset.

import { db } from "@/lib/db";
import { jsonError, clientIp, rateLimit } from "@/lib/geoos/http";
import {
  AREA_COLUMN,
  alignNumericPair,
  columnProfile,
  columnValues,
  compareGroups,
  correlationMatrix,
  extractNumbers,
  histogram,
  listProperties,
  outlierZScore,
  pearson,
  spearman,
  type MinimalFc,
  type PropertyValue,
} from "@/lib/geoos/stats";

export const dynamic = "force-dynamic";

const OPERATIONS = new Set(["profile", "histogram", "correlation", "outliers", "anova"]);
const OPERATION_LIST = "profile, histogram, correlation, outliers, anova";
const MAX_MATRIX_COLUMNS = 25;

type StatsBody = {
  datasetId?: unknown;
  operation?: unknown;
  params?: Record<string, unknown> | undefined;
};

type LoadedDataset = {
  id: string;
  name: string;
  format: string;
  featureCount: number;
  dataJson: string;
};

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function strParam(params: Record<string, unknown> | undefined, key: string): string | undefined {
  const v = params?.[key];
  return typeof v === "string" ? v : undefined;
}

function numParam(params: Record<string, unknown> | undefined, key: string): number | undefined {
  const v = params?.[key];
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return undefined;
}

async function loadFc(datasetId: string): Promise<{ dataset: LoadedDataset; fc: MinimalFc } | { error: { status: number; message: string } }> {
  const dataset = await db.geoOsDataset.findUnique({
    where: { id: datasetId },
    select: { id: true, name: true, format: true, featureCount: true, dataJson: true },
  });
  if (!dataset) return { error: { status: 404, message: `dataset "${datasetId}" not found` } };
  let doc: unknown;
  try {
    doc = JSON.parse(dataset.dataJson);
  } catch (e) {
    return { error: { status: 400, message: `stored dataJson is not valid JSON: ${(e as Error).message}` } };
  }
  const type = (doc as { type?: string } | null)?.type;
  const features = (doc as { features?: unknown[] } | null)?.features;
  if (type !== "FeatureCollection" || !Array.isArray(features)) {
    return { error: { status: 400, message: `stored content type is ${String(type)}; expected FeatureCollection` } };
  }
  if (features.length === 0) {
    return { error: { status: 400, message: `dataset "${dataset.name}" has no features to analyze` } };
  }
  return {
    dataset,
    fc: {
      type: "FeatureCollection",
      features: features as MinimalFc["features"],
    },
  };
}

function datasetSummary(dataset: LoadedDataset) {
  return { id: dataset.id, name: dataset.name, format: dataset.format, featureCount: dataset.featureCount };
}

function numericPropertyNames(fc: MinimalFc, names: string[]): string[] {
  return names.filter((n) => columnProfile(columnValues(fc, n)).detectedType === "numeric");
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const datasetId = url.searchParams.get("datasetId");
    const capabilities = {
      app: "stats",
      operations: [
        { id: "profile", params: { property: "required" }, description: "type detection, coercion report, numeric/categorical/boolean profile" },
        { id: "histogram", params: { property: "required", bins: "optional integer 1..500 (default Freedman-Diaconis)" }, description: "binned counts with exact bin edges" },
        { id: "correlation", params: { propertyX: "optional", propertyY: "optional; omit both for the full numeric matrix" }, description: "Pearson t significance plus Spearman rank rho, or a pairwise matrix" },
        { id: "outliers", params: { property: "required", threshold: "optional positive number (default 3)" }, description: "z-score outliers against population stddev" },
        { id: "anova", params: { property: "required numeric", groupsProperty: "required categorical" }, description: "one-way ANOVA between/within variance with F statistic" },
      ],
      notes: [
        `property "${AREA_COLUMN}" (geodesic polygon area in m2 via @turf/area) is offered as a derived numeric column when a dataset has polygon features`,
        "numeric detection: a column is numeric when at least 80% of its non-null values coerce to finite numbers; the coercion report always states the non-numeric count",
        "significance uses a hardcoded t table (two-sided alpha 0.05, df 1..30) and the normal approximation for df>30",
      ],
    };
    if (!datasetId) return Response.json(capabilities);
    const loaded = await loadFc(datasetId);
    if ("error" in loaded) return jsonError(loaded.error.status, loaded.error.message);
    const properties = listProperties(loaded.fc).map((p) => ({
      ...p,
      detectedType: columnProfile(columnValues(loaded.fc, p.name)).detectedType,
    }));
    return Response.json({ ...capabilities, dataset: datasetSummary(loaded.dataset), properties });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 120, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 120 stats requests per minute; retry after ${rl.retryAfterSec}s`);
  let body: StatsBody;
  try {
    body = (await req.json()) as StatsBody;
  } catch (e) {
    return jsonError(400, `request body is not valid JSON: ${(e as Error).message}`);
  }
  const datasetId = typeof body.datasetId === "string" ? body.datasetId : "";
  if (!datasetId) return jsonError(400, "datasetId is required");
  const operation = typeof body.operation === "string" ? body.operation : "";
  if (!OPERATIONS.has(operation)) return jsonError(400, `operation must be one of ${OPERATION_LIST}; got "${operation}"`);
  const params = body.params;
  try {
    const loaded = await loadFc(datasetId);
    if ("error" in loaded) return jsonError(loaded.error.status, loaded.error.message);
    const { dataset, fc } = loaded;
    const properties = listProperties(fc);
    const names = properties.map((p) => p.name);
    const base = { dataset: datasetSummary(dataset), operation };

    const requireProperty = (key: string): string => {
      const p = strParam(params, key);
      if (!p || !p.trim()) throw new HttpError(400, `operation "${operation}" requires a "${key}" property parameter; available properties: ${names.join(", ")}`);
      if (!names.includes(p)) throw new HttpError(400, `property "${p}" not found; available properties: ${names.join(", ")}`);
      return p;
    };

    const numericColumn = (p: string): number[] => {
      const raw = columnValues(fc, p);
      const ex = extractNumbers(raw);
      if (ex.numbers.length === 0) {
        throw new HttpError(400, `property "${p}" has no numeric values (missing ${ex.missing}, non-numeric ${ex.nonNumeric}); this operation needs numbers`);
      }
      return ex.numbers;
    };

    if (operation === "profile") {
      const p = requireProperty("property");
      const raw = columnValues(fc, p);
      return Response.json({ ...base, property: p, result: columnProfile(raw) });
    }

    if (operation === "histogram") {
      const p = requireProperty("property");
      const raw = columnValues(fc, p);
      const prof = columnProfile(raw);
      if (prof.detectedType !== "numeric") {
        const distinct = prof.categorical ? prof.categorical.distinct : prof.boolean ? prof.boolean.trueCount + prof.boolean.falseCount : 0;
        throw new HttpError(400, `property "${p}" is ${prof.detectedType} (${distinct} distinct ${prof.detectedType === "categorical" ? "values" : "states"}); histogram needs a numeric property. Numeric properties: ${numericPropertyNames(fc, names).join(", ") || "none"}`);
      }
      const bins = numParam(params, "bins");
      if (bins !== undefined && (!Number.isInteger(bins) || bins < 1 || bins > 500)) {
        throw new HttpError(400, `bins must be an integer between 1 and 500; got ${bins}`);
      }
      const numbers = numericColumn(p);
      return Response.json({ ...base, property: p, result: histogram(numbers, bins) });
    }

    if (operation === "correlation") {
      const px = strParam(params, "propertyX");
      const py = strParam(params, "propertyY");
      if ((px && !py) || (!px && py)) {
        throw new HttpError(400, `a pairwise correlation needs both propertyX and propertyY; omit both for the full numeric matrix. Available properties: ${names.join(", ")}`);
      }
      if (px && py) {
        for (const [key, p] of [["propertyX", px], ["propertyY", py]] as const) {
          if (!names.includes(p)) throw new HttpError(400, `property "${p}" (${key}) not found; available properties: ${names.join(", ")}`);
        }
        const a = columnValues(fc, px);
        const b = columnValues(fc, py);
        const aligned = alignNumericPair(a, b);
        if (aligned.x.length < 3) {
          throw new HttpError(400, `correlation needs at least 3 complete pairs over "${px}" and "${py}"; found ${aligned.x.length} (skipped ${aligned.skipped} features with missing or non-numeric values)`);
        }
        return Response.json({
          ...base,
          mode: "pair",
          propertyX: px,
          propertyY: py,
          result: {
            pearson: pearson(aligned.x, aligned.y),
            spearman: spearman(aligned.x, aligned.y),
            skipped: aligned.skipped,
          },
        });
      }
      const numericProps = properties
        .filter((p) => p.name !== AREA_COLUMN || p.nonMissing > 0)
        .map((p) => ({ name: p.name, values: columnValues(fc, p.name) }))
        .filter((p) => columnProfile(p.values).detectedType === "numeric");
      if (numericProps.length < 2) {
        throw new HttpError(400, `correlation matrix needs at least 2 numeric properties; found ${numericProps.length} (${numericProps.map((p) => p.name).join(", ") || "none"}). All properties: ${names.join(", ")}`);
      }
      if (numericProps.length > MAX_MATRIX_COLUMNS) {
        throw new HttpError(400, `correlation matrix is limited to ${MAX_MATRIX_COLUMNS} numeric properties; this dataset has ${numericProps.length} (${numericProps.slice(0, 10).map((p) => p.name).join(", ")}...)`);
      }
      return Response.json({ ...base, mode: "matrix", result: correlationMatrix(numericProps) });
    }

    if (operation === "outliers") {
      const p = requireProperty("property");
      const threshold = numParam(params, "threshold") ?? 3;
      if (!Number.isFinite(threshold) || threshold <= 0) {
        throw new HttpError(400, `threshold must be a positive finite number; got ${threshold}`);
      }
      const numbers = numericColumn(p);
      return Response.json({ ...base, property: p, result: outlierZScore(numbers, threshold) });
    }

    // anova
    const p = requireProperty("property");
    const gp = strParam(params, "groupsProperty");
    if (!gp || !gp.trim()) throw new HttpError(400, `anova requires a "groupsProperty" parameter (the categorical property defining groups); available properties: ${names.join(", ")}`);
    if (!names.includes(gp)) throw new HttpError(400, `property "${gp}" (groupsProperty) not found; available properties: ${names.join(", ")}`);
    const numbers = numericColumn(p);
    const groupRaw = columnValues(fc, gp);
    const used: number[] = [];
    const labels: string[] = [];
    let skippedMissingGroup = 0;
    for (let i = 0; i < numbers.length; i++) {
      const g = groupRaw[i];
      if (g === null || g === undefined || (typeof g === "string" && g.trim() === "")) {
        skippedMissingGroup += 1;
        continue;
      }
      used.push(numbers[i]);
      labels.push(String(g));
    }
    const distinctGroups = new Set(labels).size;
    if (distinctGroups < 2) {
      throw new HttpError(400, `anova needs at least 2 groups in "${gp}"; found ${distinctGroups}${skippedMissingGroup > 0 ? ` (${skippedMissingGroup} features skipped with missing group label)` : ""}`);
    }
    if (used.length <= distinctGroups) {
      throw new HttpError(400, `anova needs more values than groups; found ${used.length} values across ${distinctGroups} groups`);
    }
    return Response.json({
      ...base,
      property: p,
      groupsProperty: gp,
      result: { ...compareGroups(used, labels), skippedMissingGroup },
    });
  } catch (e) {
    if (e instanceof HttpError) return jsonError(e.status, e.message);
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}
