import { db } from "@/lib/db";
import { jsonError } from "@/lib/geoos/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const projects = await db.geoOsProject.findMany({
      orderBy: { updatedAt: "desc" },
      include: { layers: { select: { id: true } } },
    });
    return Response.json({
      projects: projects.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        centerLat: p.centerLat,
        centerLon: p.centerLon,
        zoom: p.zoom,
        basemap: p.basemap,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        layerCount: p.layers.length,
      })),
    });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { name?: string; description?: string; centerLat?: number; centerLon?: number; zoom?: number; basemap?: string };
    const name = (body.name ?? "").trim();
    if (!name) return jsonError(400, "project name is required");
    if (name.length > 120) return jsonError(400, "project name must be 120 characters or fewer");
    const clamp = (v: number | undefined, min: number, max: number, dflt: number) =>
      typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : dflt;
    const project = await db.geoOsProject.create({
      data: {
        name,
        description: body.description?.trim().slice(0, 500) || null,
        centerLat: clamp(body.centerLat, -85, 85, 30.3753),
        centerLon: clamp(body.centerLon, -180, 180, 69.3451),
        zoom: clamp(body.zoom, 2, 19, 6),
        basemap: ["osm", "satellite", "topo"].includes(body.basemap ?? "") ? (body.basemap as string) : "osm",
      },
    });
    return Response.json({ project }, { status: 201 });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}
