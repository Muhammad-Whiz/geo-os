// GEO OS export API: turns a stored dataset or posted features into a vector
// artifact. Text formats stream with their proper content type, binary
// formats (kmz, shapefile zip) stream as octet-stream, every artifact carries
// a content-disposition filename. Errors come back verbatim, never blanked.
import { db } from "@/lib/db";
import { jsonError, clientIp, rateLimit } from "@/lib/geoos/http";
import { EXPORT_FORMATS, toCsv, toGeoJSON, toGpx, toKml, toKmz, toShapefileZip, toSvg, toWkt } from "@/lib/geoos/exporters";

export const dynamic = "force-dynamic";

const FORMAT_KEYS = new Set(EXPORT_FORMATS.map((f) => f.format));

export async function GET() {
  return Response.json({ formats: EXPORT_FORMATS });
}

function slugFilename(s: string): string {
  return (
    s
      .trim()
      .replace(/[^\w.-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 80) || "export"
  );
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 30, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 30 exports per minute; retry after ${rl.retryAfterSec}s`);
  let body: { format?: unknown; datasetId?: unknown; name?: unknown; features?: unknown; precision?: unknown; widthPx?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch (e) {
    return jsonError(400, `request body is not valid JSON: ${(e as Error).message}`);
  }
  const format = typeof body.format === "string" ? body.format : "";
  if (!FORMAT_KEYS.has(format)) {
    return jsonError(400, `format must be one of: ${EXPORT_FORMATS.map((f) => f.format).join(", ")}; got ${JSON.stringify(body.format ?? null)}`);
  }
  const info = EXPORT_FORMATS.find((f) => f.format === format)!;

  // precision and width options
  let precision: number | undefined;
  if (body.precision !== undefined && body.precision !== null) {
    if (!Number.isInteger(body.precision) || (body.precision as number) < 0 || (body.precision as number) > 12) {
      return jsonError(400, `precision must be an integer between 0 and 12; got ${JSON.stringify(body.precision)}`);
    }
    precision = body.precision as number;
  }
  let widthPx: number | undefined;
  if (body.widthPx !== undefined && body.widthPx !== null) {
    if (!Number.isInteger(body.widthPx) || (body.widthPx as number) < 100 || (body.widthPx as number) > 4000) {
      return jsonError(400, `widthPx must be an integer between 100 and 4000; got ${JSON.stringify(body.widthPx)}`);
    }
    widthPx = body.widthPx as number;
  }

  // resolve the FeatureCollection: explicit features win, else load the dataset
  let source: unknown;
  let sourceName: string | null = null;
  if (Array.isArray(body.features)) {
    source = { type: "FeatureCollection", features: body.features };
  } else if (body.features !== undefined && body.features !== null) {
    return jsonError(400, "features must be an array of GeoJSON Feature objects");
  } else if (typeof body.datasetId === "string" && body.datasetId.trim()) {
    const datasetId = body.datasetId.trim();
    let row: { name: string; dataJson: string } | null;
    try {
      row = await db.geoOsDataset.findUnique({ where: { id: datasetId }, select: { name: true, dataJson: true } });
    } catch (e) {
      return jsonError(500, `dataset lookup failed: ${(e as Error).message}`);
    }
    if (!row) return jsonError(400, `dataset ${datasetId} not found`);
    try {
      source = JSON.parse(row.dataJson);
    } catch (e) {
      return jsonError(500, `stored dataset ${datasetId} holds unparseable dataJson: ${(e as Error).message}`);
    }
    sourceName = row.name;
  } else {
    return jsonError(400, "provide datasetId (a stored dataset) or features (a GeoJSON Feature array); neither was sent");
  }

  const name = typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 120) : (sourceName ?? "export");

  try {
    let text: string | null = null;
    let binary: Buffer | null = null;
    let extraHeaders: Record<string, string> = {};
    switch (format) {
      case "geojson":
        text = JSON.stringify(toGeoJSON(source, { precision }));
        break;
      case "kml":
        text = toKml(source, name);
        break;
      case "kmz":
        binary = toKmz(source, name);
        break;
      case "csv":
        text = toCsv(source);
        break;
      case "gpx":
        text = toGpx(source, name);
        break;
      case "wkt": {
        const { lines, skipped } = toWkt(source);
        if (skipped > 0) extraHeaders["X-GEOOS-Skipped"] = String(skipped);
        text = lines.join("\n");
        break;
      }
      case "shapefile":
        binary = toShapefileZip(source, name);
        break;
      case "svg":
        text = toSvg(source, widthPx);
        break;
    }
    const filename = `${slugFilename(name)}.${info.extension}`;
    const headers: Record<string, string> = {
      "Content-Type": info.contentType,
      "Content-Disposition": `attachment; filename="${filename}"`,
      ...extraHeaders,
    };
    if (text !== null) {
      return new Response(text, { headers });
    }
    return new Response(new Uint8Array(binary as Buffer), { headers });
  } catch (e) {
    // conversion failures are user data errors: 400 with the verbatim reason
    return jsonError(400, e instanceof Error ? e.message : String(e));
  }
}
