import { db } from "@/lib/db";
import { jsonError, clientIp, rateLimit } from "@/lib/geoos/http";
import { parseCsvToGeojson, parseGeojson } from "@/lib/geoos/ingest";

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
    const format = body.format === "csv" ? "csv" : body.format === "geojson" ? "geojson" : null;
    if (!format) return jsonError(400, "format must be geojson or csv");
    const content = body.content ?? "";
    if (!content.trim()) return jsonError(400, "content is empty");
    const size = Buffer.byteLength(content, "utf8");
    if (size > MAX_BYTES) {
      return jsonError(413, `content is ${(size / 1048576).toFixed(2)} MB; the limit is 8.00 MB`);
    }
    const name = (body.name ?? "").trim() || `import ${new Date().toISOString().slice(0, 16)}`;
    const result = format === "csv" ? parseCsvToGeojson(content) : parseGeojson(content);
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
