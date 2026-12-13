// GEO OS RS API: department E remote sensing methods (spectral index library
// over user band grids with alignment enforcement, polygon zonal statistics
// over index grids, and index change between two dates with a threshold
// changed-pixel count). Computation is delegated to src/lib/geoos/rs.ts; this
// route adds typed validation with verbatim errors, rate limiting and the
// capability description. Bands are user-supplied arrays; no imagery is
// downloaded here.

import { clientIp, jsonError, rateLimit } from "@/lib/geoos/http";
import { ValidationError } from "@/lib/geoos/intel";
import {
  computeIndex,
  indexChange,
  parseBandGrid,
  sampleBands,
  sampleZones,
  zonalFromBandGrid,
  type BandGrid,
  type IndexName,
} from "@/lib/geoos/rs";

export const dynamic = "force-dynamic";

const CAPABILITY = {
  api: "/api/geoos/rs",
  department: "E",
  title: "Remote Sensing",
  actions: ["index", "zonal", "change", "sample"],
  description:
    "Spectral index library over aligned user band grids: NDVI, NDWI, NDBI, SAVI, EVI and NBR with per-pixel nodata preservation, 10-bin histograms and exact stats; polygon zonal statistics over index grids; per-pixel index change between two dates with a threshold changed count.",
  note: "Bands are user-supplied arrays; alignment across bands is enforced, never resampled silently.",
};

const INDEX_NAMES: IndexName[] = ["NDVI", "NDWI", "NDBI", "SAVI", "EVI", "NBR"];

function parseBands(raw: unknown): Record<string, BandGrid> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new ValidationError("bands must be an object keyed by band name (nir, red, green, swir1, swir2, blue)");
  const o = raw as Record<string, unknown>;
  const out: Record<string, BandGrid> = {};
  for (const [k, v] of Object.entries(o)) {
    out[k.toLowerCase()] = parseBandGrid(v, `bands.${k}`);
  }
  if (Object.keys(out).length === 0) throw new ValidationError("bands must contain at least one band grid");
  return out;
}

function parseFeatures(raw: unknown): { geometry: { type: string; coordinates: unknown } }[] {
  if (typeof raw !== "object" || raw === null) throw new ValidationError("zones must be a GeoJSON FeatureCollection");
  const o = raw as Record<string, unknown>;
  if (o.type !== "FeatureCollection" || !Array.isArray(o.features)) throw new ValidationError("zones must be a GeoJSON FeatureCollection with a features array");
  return o.features as { geometry: { type: string; coordinates: unknown } }[];
}

export async function GET() {
  return Response.json(CAPABILITY);
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 120, 60000);
  if (!rl.ok) return jsonError(429, `rate limit exceeded, retry after ${rl.retryAfterSec}s`);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonError(400, "request body must be valid JSON");
  }
  const action = body.action;
  try {
    switch (action) {
      case "sample": {
        return Response.json({ bands: sampleBands(), zones: sampleZones() });
      }
      case "index": {
        if (typeof body.index !== "string" || !INDEX_NAMES.includes(body.index as IndexName)) throw new ValidationError(`index must be one of ${INDEX_NAMES.join(", ")}`);
        const bands = parseBands(body.bands);
        const result = computeIndex(body.index as IndexName, bands);
        return Response.json({
          index: result.index,
          formula: result.formula,
          rows: result.rows,
          cols: result.cols,
          stats: result.stats,
          histogram: result.histogram,
          values: "omitted for size; use zonal for area summaries or change for deltas",
          note: "per-pixel nodata preserved: any NaN input yields NaN output, counted separately",
        });
      }
      case "zonal": {
        if (typeof body.index !== "string" || !INDEX_NAMES.includes(body.index as IndexName)) throw new ValidationError(`index must be one of ${INDEX_NAMES.join(", ")}`);
        const bands = parseBands(body.bands);
        const result = computeIndex(body.index as IndexName, bands);
        const features = parseFeatures(body.zones);
        const grid = { rows: result.rows, cols: result.cols, cellDeg: bands[Object.keys(bands)[0]].cellDeg, minLon: bands[Object.keys(bands)[0]].minLon, minLat: bands[Object.keys(bands)[0]].minLat };
        const z = zonalFromBandGrid(grid, result.values, features);
        return Response.json(z);
      }
      case "change": {
        if (typeof body.index !== "string" || !INDEX_NAMES.includes(body.index as IndexName)) throw new ValidationError(`index must be one of ${INDEX_NAMES.join(", ")}`);
        const bandsBefore = parseBands(body.bandsBefore);
        const bandsAfter = parseBands(body.bandsAfter);
        const before = computeIndex(body.index as IndexName, bandsBefore);
        const after = computeIndex(body.index as IndexName, bandsAfter);
        const threshold = Number(body.threshold ?? 0.2);
        const c = indexChange(before, after, threshold);
        return Response.json({ index: body.index, ...c, note: c.note });
      }
      default:
        return jsonError(400, `unknown action ${String(action)}; expected one of ${CAPABILITY.actions.join(", ")}`);
    }
  } catch (err) {
    if (err instanceof ValidationError) return jsonError(400, err.message);
    const message = err instanceof Error ? err.message : String(err);
    return jsonError(500, message);
  }
}
