import { db } from "@/lib/db";
import { jsonError } from "@/lib/geoos/http";

export const dynamic = "force-dynamic";

// Create a layer in a project: either referencing an existing dataset or
// carrying an inline sketch GeoJSON FeatureCollection (drawn features, notes).
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      projectId?: string;
      datasetId?: string;
      name?: string;
      kind?: string;
      styleColor?: string;
      sketchJson?: unknown;
    };
    if (!body.projectId) return jsonError(400, "projectId is required");
    const project = await db.geoOsProject.findUnique({ where: { id: body.projectId } });
    if (!project) return jsonError(404, `project ${body.projectId} not found`);
    const name = (body.name ?? "").trim() || "Layer";
    const color = /^#[0-9a-fA-F]{6}$/.test(body.styleColor ?? "") ? (body.styleColor as string) : "#10b981";
    const kind = body.kind === "sketch" ? "sketch" : "dataset";
    if (kind === "dataset") {
      if (!body.datasetId) return jsonError(400, "datasetId is required for a dataset layer");
      const ds = await db.geoOsDataset.findUnique({ where: { id: body.datasetId } });
      if (!ds) return jsonError(404, `dataset ${body.datasetId} not found`);
      const layer = await db.geoOsLayer.create({
        data: { projectId: body.projectId, datasetId: body.datasetId, name: name.slice(0, 120), kind, styleColor: color },
      });
      return Response.json({ layer }, { status: 201 });
    }
    const sketch = body.sketchJson;
    if (!sketch || typeof sketch !== "object") return jsonError(400, "sketchJson (GeoJSON FeatureCollection) is required for a sketch layer");
    const fc = sketch as { type?: string; features?: unknown[] };
    if (fc.type !== "FeatureCollection" || !Array.isArray(fc.features)) {
      return jsonError(400, "sketchJson must be a GeoJSON FeatureCollection with a features array");
    }
    const layer = await db.geoOsLayer.create({
      data: {
        projectId: body.projectId,
        name: name.slice(0, 120),
        kind: "sketch",
        styleColor: color,
        sketchJson: JSON.stringify(fc),
      },
    });
    return Response.json({ layer }, { status: 201 });
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}
