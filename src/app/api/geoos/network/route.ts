// GEO OS network API: linear referencing and connectivity over line datasets.
// POST { datasetId, operation, params } runs one operation against the stored
// GeoJSON and returns the result plus GeoJSON overlays for map display.
// GET returns the capability document. All rejections are verbatim.
import { db } from "@/lib/db";
import { jsonError, clientIp, rateLimit } from "@/lib/geoos/http";
import {
  buildNetwork,
  chainage,
  connectivityReport,
  lineGeometryStats,
  pointAt,
  serviceAreaApprox,
  snapToNetwork,
} from "@/lib/geoos/network";

export const dynamic = "force-dynamic";

const OPERATIONS = ["build", "chainage", "pointAt", "snap", "serviceArea", "connectivity"] as const;

export async function GET() {
  return Response.json({
    app: "network",
    operations: [
      { id: "build", params: {}, description: "graph build: nodes, edges, components, total length" },
      { id: "chainage", params: { measureEveryM: "positive number, meters between stations" }, description: "cumulative stations along every line" },
      { id: "pointAt", params: { lineIndex: "integer", distanceM: "number, meters along the line" }, description: "interpolated position and bearing at a chainage" },
      { id: "snap", params: { lat: "number", lon: "number" }, description: "nearest point on any segment with its station" },
      { id: "serviceArea", params: { lat: "number", lon: "number", radiusM: "positive number" }, description: "edge-based reachable network approximation (Dijkstra)" },
      { id: "connectivity", params: {}, description: "components, cut nodes (brute force, 2000 node cap), orphan segments" },
    ],
    nodeMergeTolerance: "coordinates rounded to 6 decimals (about 0.11 m at the equator) merge into one node",
    lengthModel: "haversine on the mean Earth radius 6371008.8 m",
    snapModel: "point to segment in local meter space: 110540 m per degree lat, 111320*cos(lat) m per degree lon",
    serviceAreaModel: "approximation: edge-based Dijkstra from the nearest network vertex, no mid-segment splitting",
  });
}

function num(params: Record<string, unknown>, key: string): number {
  const v = params[key];
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  throw new Error(`params.${key} must be a number; got ${typeof v === "string" ? JSON.stringify(v) : String(v)}`);
}

function stationOverlay(stations: { lineIndex: number; distanceM: number; lat: number; lon: number }[]) {
  return {
    type: "FeatureCollection" as const,
    features: stations.map((s) => ({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [s.lon, s.lat] },
      properties: { lineIndex: s.lineIndex, distanceM: Math.round(s.distanceM * 1000) / 1000 },
    })),
  };
}

function pointOverlay(lat: number, lon: number, props: Record<string, unknown>) {
  return {
    type: "FeatureCollection" as const,
    features: [
      {
        type: "Feature" as const,
        geometry: { type: "Point" as const, coordinates: [lon, lat] },
        properties: props,
      },
    ],
  };
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 120, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 120 network operations per minute; retry after ${rl.retryAfterSec}s`);
  let body: { datasetId?: unknown; operation?: unknown; params?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch (e) {
    return jsonError(400, `request body is not valid JSON: ${(e as Error).message}`);
  }
  const datasetId = typeof body.datasetId === "string" ? body.datasetId : null;
  if (!datasetId) return jsonError(400, "datasetId is required (the id of an imported line dataset)");
  const operation = typeof body.operation === "string" ? body.operation : null;
  if (!operation) return jsonError(400, "operation is required: one of build, chainage, pointAt, snap, serviceArea, connectivity");
  if (!(OPERATIONS as readonly string[]).includes(operation)) {
    return jsonError(400, `unknown operation "${operation}"; expected one of build, chainage, pointAt, snap, serviceArea, connectivity`);
  }
  const params = (body.params ?? {}) as Record<string, unknown>;
  if (typeof params !== "object" || params === null || Array.isArray(params)) {
    return jsonError(400, "params must be a JSON object when present");
  }

  try {
    const dataset = await db.geoOsDataset.findUnique({ where: { id: datasetId } });
    if (!dataset) return jsonError(404, `dataset not found: ${datasetId}`);
    let fc: unknown;
    try {
      fc = JSON.parse(dataset.dataJson);
    } catch (e) {
      return jsonError(400, `dataset "${dataset.name}" stored content failed to parse as JSON: ${(e as Error).message}`);
    }
    const stats = lineGeometryStats(fc);
    if (stats.lineCount === 0) {
      const hist = Object.entries(stats.geometryHistogram)
        .map(([k, v]) => `${k} x${v}`)
        .join(", ");
      return jsonError(
        400,
        `dataset "${dataset.name}" contains no line geometries (geometry types: ${hist || "none"}); linear referencing needs LineString or MultiLineString features`,
      );
    }

    let result: unknown;
    let overlays: Record<string, unknown> | undefined;
    switch (operation) {
      case "build":
        result = buildNetwork(fc);
        break;
      case "chainage": {
        if (params.measureEveryM === undefined) {
          return jsonError(400, "chainage requires params.measureEveryM (positive number of meters between stations)");
        }
        const every = num(params, "measureEveryM");
        const r = chainage(fc, every);
        result = r;
        overlays = { chainageStations: stationOverlay(r.stations) };
        break;
      }
      case "pointAt": {
        if (params.lineIndex === undefined || params.distanceM === undefined) {
          return jsonError(400, "pointAt requires params.lineIndex (integer) and params.distanceM (meters along the line)");
        }
        const r = pointAt(fc, num(params, "lineIndex"), num(params, "distanceM"));
        result = r;
        overlays = { point: pointOverlay(r.lat, r.lon, { lineIndex: r.lineIndex, distanceM: r.distanceM, bearingDeg: r.bearingDeg }) };
        break;
      }
      case "snap": {
        if (params.lat === undefined || params.lon === undefined) {
          return jsonError(400, "snap requires params.lat and params.lon (decimal degrees of the query point)");
        }
        const r = snapToNetwork(fc, num(params, "lat"), num(params, "lon"));
        result = r;
        overlays = {
          snappedPoint: pointOverlay(r.lat, r.lon, {
            distanceM: Math.round(r.distanceM * 1000) / 1000,
            lineIndex: r.lineIndex,
            stationM: Math.round(r.stationM * 1000) / 1000,
          }),
          queryPoint: pointOverlay(r.query.lat, r.query.lon, { role: "query" }),
        };
        break;
      }
      case "serviceArea": {
        if (params.lat === undefined || params.lon === undefined || params.radiusM === undefined) {
          return jsonError(400, "serviceArea requires params.lat, params.lon and params.radiusM (positive meters)");
        }
        const r = serviceAreaApprox(fc, { lat: num(params, "lat"), lon: num(params, "lon") }, num(params, "radiusM"));
        result = r;
        overlays = { reachableEdges: r.reachableEdges, snappedPoint: pointOverlay(r.snapped.lat, r.snapped.lon, { role: "service area entry node" }) };
        break;
      }
      case "connectivity":
        result = connectivityReport(fc);
        break;
    }
    return Response.json({
      operation,
      datasetId,
      datasetName: dataset.name,
      ranAt: new Date().toISOString(),
      result,
      ...(overlays ? { overlays } : {}),
    });
  } catch (e) {
    // operation failures are user-input errors (validation, out of range):
    // return the verbatim reason with 400, never blanked
    return jsonError(400, e instanceof Error ? e.message : String(e));
  }
}
