import { db } from "@/lib/db";
import { jsonError } from "@/lib/geoos/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    const ds = await db.geoOsDataset.findUnique({
      where: { id },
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
        dataJson: true,
        previewDataUrl: true,
        createdAt: true,
      },
    });
    if (!ds) return jsonError(404, `dataset ${id} not found`);
    return Response.json({ dataset: { ...ds, geojson: JSON.parse(ds.dataJson) } });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    await db.geoOsDataset.delete({ where: { id } });
    return Response.json({ deleted: id });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}
