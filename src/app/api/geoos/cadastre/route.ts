// GEO OS cadastre API: parcel register, adjacency, overlap detection, hull
// gaps and id lookup over stored polygon datasets. Errors leave this route
// verbatim: validation failures are 400s with the exact reason, unknown
// datasets are 404s, and non-polygon datasets are rejected with the counts
// that caused the rejection.

import { db } from "@/lib/db";
import { jsonError } from "@/lib/geoos/http";
import { adjacency, gapsWithinHull, overlapDetect, parcelLookup, parcelRegister } from "@/lib/geoos/cadastre";

export const dynamic = "force-dynamic";

const OPERATIONS = ["register", "adjacency", "overlap", "gaps", "lookup"] as const;
type Operation = (typeof OPERATIONS)[number];

type CadastreBody = {
  datasetId?: string;
  operation?: string;
  params?: { idProp?: string; query?: string };
};

type StoredFC = { type?: string; features?: unknown[] };

export async function GET() {
  return Response.json({
    app: "cadastre",
    description: "parcel register, adjacency graph, overlap suspects, hull gap area and id lookup over polygon datasets",
    operations: {
      register: "per-parcel rows: area, perimeter, centroid, ring and vertex counts, bbox, validity self-check, exact duplicate flag; sorted by area desc with totals",
      adjacency: "shared-boundary graph: full shared edges (2 common consecutive vertices, 1e-7 deg vertex tolerance) and weaker vertex-only contacts, per-parcel counts, isolated parcels",
      overlap: "pairwise overlap suspects (bbox prefilter then centroid-in-other-parcel, approximation, overlap areas unknown) plus exact duplicate-geometry detection (identical rings)",
      gaps: "convex hull (Andrew monotone chain) area minus sum of parcel areas; approximation (hull method)",
      lookup: "register rows whose parcel id contains the query substring (params.query required)",
    },
    request: { datasetId: "string", operation: "register | adjacency | overlap | gaps | lookup", params: { idProp: "optional property name for parcel ids", query: "required for lookup" } },
  });
}

export async function POST(req: Request) {
  let body: CadastreBody;
  try {
    body = (await req.json()) as CadastreBody;
  } catch (e) {
    return jsonError(400, `request body is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }

  const datasetId = typeof body.datasetId === "string" ? body.datasetId.trim() : "";
  if (!datasetId) return jsonError(400, "datasetId is required");

  const operation = body.operation;
  if (typeof operation !== "string" || !(OPERATIONS as readonly string[]).includes(operation)) {
    return jsonError(400, `unknown operation "${String(operation)}"; valid operations: ${OPERATIONS.join(", ")}`);
  }

  let ds: { id: string; name: string; dataJson: string } | null = null;
  try {
    ds = await db.geoOsDataset.findUnique({
      where: { id: datasetId },
      select: { id: true, name: true, dataJson: true },
    });
  } catch (e) {
    return jsonError(500, `dataset lookup failed: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!ds) return jsonError(404, `dataset ${datasetId} not found`);

  let fc: StoredFC;
  try {
    fc = JSON.parse(ds.dataJson) as StoredFC;
  } catch (e) {
    return jsonError(500, `stored dataJson of dataset "${ds.name}" (${datasetId}) is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!fc || fc.type !== "FeatureCollection" || !Array.isArray(fc.features)) {
    return jsonError(500, `stored dataJson of dataset "${ds.name}" (${datasetId}) is not a GeoJSON FeatureCollection`);
  }

  const features = fc.features as { geometry?: { type?: string } | null }[];
  const polygonCount = features.filter((f) => {
    const t = f?.geometry?.type;
    return t === "Polygon" || t === "MultiPolygon";
  }).length;
  if (polygonCount === 0) {
    return jsonError(
      400,
      `dataset "${ds.name}" (${datasetId}) has no polygon geometry: 0 Polygon/MultiPolygon features among ${features.length}; cadastre operations require polygon parcels`
    );
  }

  const params = body.params ?? {};
  const idProp = typeof params.idProp === "string" && params.idProp.trim() !== "" ? params.idProp.trim() : undefined;

  try {
    switch (operation as Operation) {
      case "register":
        return Response.json({ operation, datasetId, datasetName: ds.name, result: parcelRegister(fc as never, idProp) });
      case "adjacency":
        return Response.json({ operation, datasetId, datasetName: ds.name, result: adjacency(fc as never, idProp) });
      case "overlap":
        return Response.json({ operation, datasetId, datasetName: ds.name, result: overlapDetect(fc as never, idProp) });
      case "gaps":
        return Response.json({ operation, datasetId, datasetName: ds.name, result: gapsWithinHull(fc as never) });
      case "lookup": {
        const query = typeof params.query === "string" ? params.query : "";
        if (!query.trim()) return jsonError(400, "operation lookup requires params.query: a non-empty substring to match against parcel ids");
        return Response.json({ operation, datasetId, datasetName: ds.name, result: parcelLookup(fc as never, idProp, query) });
      }
    }
  } catch (e) {
    return jsonError(500, `cadastre operation "${operation}" failed on dataset "${ds.name}" (${datasetId}): ${e instanceof Error ? e.message : String(e)}`);
  }
}
