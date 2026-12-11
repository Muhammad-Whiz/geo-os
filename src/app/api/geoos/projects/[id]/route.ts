import { db } from "@/lib/db";
import { jsonError } from "@/lib/geoos/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    const project = await db.geoOsProject.findUnique({
      where: { id },
      include: {
        layers: {
          orderBy: { createdAt: "asc" },
          include: { dataset: { select: { id: true, name: true, featureCount: true, format: true } } },
        },
      },
    });
    if (!project) return jsonError(404, `project ${id} not found`);
    return Response.json({ project });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}

export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    const body = (await req.json()) as {
      name?: string;
      description?: string;
      centerLat?: number;
      centerLon?: number;
      zoom?: number;
      basemap?: string;
    };
    const data: Record<string, unknown> = {};
    if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim().slice(0, 120);
    if (typeof body.description === "string") data.description = body.description.slice(0, 500);
    if (typeof body.centerLat === "number" && Number.isFinite(body.centerLat)) data.centerLat = Math.min(85, Math.max(-85, body.centerLat));
    if (typeof body.centerLon === "number" && Number.isFinite(body.centerLon)) data.centerLon = Math.min(180, Math.max(-180, body.centerLon));
    if (typeof body.zoom === "number" && Number.isFinite(body.zoom)) data.zoom = Math.min(19, Math.max(2, body.zoom));
    if (typeof body.basemap === "string" && ["osm", "satellite", "topo"].includes(body.basemap)) data.basemap = body.basemap;
    if (!Object.keys(data).length) return jsonError(400, "nothing to update");
    const project = await db.geoOsProject.update({ where: { id }, data });
    return Response.json({ project });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    await db.geoOsProject.delete({ where: { id } });
    return Response.json({ deleted: id });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}
