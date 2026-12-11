import { db } from "@/lib/db";
import { jsonError, clientIp, rateLimit } from "@/lib/geoos/http";
import { parseCsvToGeojson, parseGeojson, parseKml, parseKmz, parseShapefileZip } from "@/lib/geoos/ingest";
import { parseGpkg, parseGml, parseDxf } from "@/lib/geoos/vector-drivers";
import { parseGeoTiff } from "@/lib/geoos/raster-drivers";

export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024 * 1024; // 8 MB of raw text

export async function GET() {
  try {
    const datasets = await db.geoOsDataset.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        name: true,
        format: true,
        featureCount: true,
        pointCount: true,
        lineCount: true,
        polygonCount: true,
        sizeBytes: true,
        bboxMinLon: true,
        bboxMinLat: true,
        bboxMaxLon: true,
        bboxMaxLat: true,
        metaJson: true,
        createdAt: true,
      },
    });
    return Response.json({ datasets });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 20, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 20 imports per minute; retry after ${rl.retryAfterSec}s`);
  try {
    const body = (await req.json()) as { name?: string; format?: string; content?: string };
    const BINARY_FORMATS = new Set(["kmz", "shapefile", "gpkg", "geotiff"]);
    const format = body.format === "csv" || body.format === "geojson" || body.format === "kml" || body.format === "kmz" || body.format === "shapefile" || body.format === "gpkg" || body.format === "gml" || body.format === "dxf" || body.format === "geotiff" ? body.format : null;
    if (!format) return jsonError(400, "format must be geojson, csv, kml, kmz, shapefile (a zipped .shp), gpkg (GeoPackage), gml, dxf, or geotiff (.tif/.tiff/.cog)");
    const content = body.content ?? "";
    if (!content.trim()) return jsonError(400, "content is empty");
    const name = (body.name ?? "").trim() || `import ${new Date().toISOString().slice(0, 16)}`;

    let result;
    let size: number;
    if (BINARY_FORMATS.has(format)) {
      // binary drivers: content is base64; enforce the 8 MB cap on decoded bytes
      let buf: Buffer;
      try {
        buf = Buffer.from(content, "base64");
      } catch (e) {
        return jsonError(400, `content is not valid base64: ${(e as Error).message}`);
      }
      if (!buf.length) return jsonError(400, "content decoded to zero bytes; the base64 payload is malformed");
      size = buf.length;
      if (size > MAX_BYTES) {
        return jsonError(413, `decoded content is ${(size / 1048576).toFixed(2)} MB; the limit is 8.00 MB`);
      }
      result = format === "kmz" ? parseKmz(buf) : format === "gpkg" ? await parseGpkg(buf) : format === "geotiff" ? await parseGeoTiff(buf) : await parseShapefileZip(buf);
    } else {
      size = Buffer.byteLength(content, "utf8");
      if (size > MAX_BYTES) {
        return jsonError(413, `content is ${(size / 1048576).toFixed(2)} MB; the limit is 8.00 MB`);
      }
      result = format === "csv" ? parseCsvToGeojson(content) : format === "kml" ? parseKml(content) : format === "gml" ? parseGml(content) : format === "dxf" ? parseDxf(content) : parseGeojson(content);
    }
    const ds = await db.geoOsDataset.create({
      data: {
        name: name.slice(0, 120),
        format,
        featureCount: result.featureCount,
        pointCount: result.pointCount,
        lineCount: result.lineCount,
        polygonCount: result.polygonCount,
        sizeBytes: size,
        bboxMinLon: result.bbox?.[0] ?? null,
        bboxMinLat: result.bbox?.[1] ?? null,
        bboxMaxLon: result.bbox?.[2] ?? null,
        bboxMaxLat: result.bbox?.[3] ?? null,
        metaJson: JSON.stringify(result.meta),
        dataJson: JSON.stringify(result.geojson),
        previewDataUrl: typeof (result as { previewDataUrl?: unknown }).previewDataUrl === "string" ? (result as { previewDataUrl: string }).previewDataUrl : null,
      },
    });
    const { dataJson: _omit, ...summary } = ds;
    return Response.json({ dataset: summary }, { status: 201 });
  } catch (e) {
    // validation and parse failures are user errors: 400 with the verbatim reason
    const msg = e instanceof Error ? e.message : String(e);
    return jsonError(400, msg);
  }
}
