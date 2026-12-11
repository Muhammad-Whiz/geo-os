import { db } from "@/lib/db";
import { jsonError } from "@/lib/geoos/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    const body = (await req.json()) as { name?: string; visible?: boolean; styleColor?: string };
    const data: Record<string, unknown> = {};
    if (typeof body.name === "string" && body.name.trim()) data.name = body.name.trim().slice(0, 120);
    if (typeof body.visible === "boolean") data.visible = body.visible;
    if (typeof body.styleColor === "string" && /^#[0-9a-fA-F]{6}$/.test(body.styleColor)) data.styleColor = body.styleColor;
    if (!Object.keys(data).length) return jsonError(400, "nothing to update");
    const layer = await db.geoOsLayer.update({ where: { id }, data });
    return Response.json({ layer });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}

export async function DELETE(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  try {
    await db.geoOsLayer.delete({ where: { id } });
    return Response.json({ deleted: id });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}
