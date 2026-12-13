// GEO OS Governance API: department Q data infrastructure methods (profiling,
// geometry validity, ISO 19115 core metadata drafting/validation/persistence,
// quality rule engine, lineage). Reads real datasets from the database via
// Prisma and persists real metadata rows in geo_os_metadata. Errors surface
// verbatim; nothing is faked.

import { getDb } from "@/lib/db";
import { clientIp, jsonError, rateLimit } from "@/lib/geoos/http";
import { ValidationError } from "@/lib/geoos/intel";
import {
  draftMetadata19115,
  geometryValidity,
  lineageEdges,
  parseFeatureCollection,
  profileDataset,
  qualityRules,
  validateMetadata19115,
  sampleFc,
  type MetadataDoc,
  type QualityRule,
} from "@/lib/geoos/governance";

export const dynamic = "force-dynamic";

const CAPABILITY = {
  api: "/api/geoos/governance",
  department: "Q",
  title: "Geospatial Data Infrastructure",
  actions: ["profile", "validity", "draft-metadata", "validate-metadata", "save-metadata", "list-metadata", "get-metadata", "quality-run", "lineage", "create-sample-dataset"],
  description:
    "Data governance on real stored datasets: column profiling, RFC 7946 geometry validity profiling, ISO 19115 core metadata drafting, validation and persistence, a six-kind quality rule engine, and lineage edge lists across datasets, layers, projects and metadata.",
  note: "Profiling and rules run on the stored FeatureCollection content; results are computed, never sampled.",
};

async function loadDataset(datasetId: string) {
  const db = getDb();
  const row = await db.geoOsDataset.findUnique({ where: { id: datasetId } });
  if (!row) throw new ValidationError(`dataset ${datasetId} not found`);
  let dataJson: unknown;
  try {
    dataJson = JSON.parse(row.dataJson);
  } catch (err) {
    throw new ValidationError(`dataset ${datasetId} dataJson is not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  return { row, parsed: parseFeatureCollection(dataJson, `dataset ${datasetId} dataJson`) };
}

function parseMetadataDoc(raw: unknown, where: string): MetadataDoc {
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as MetadataDoc;
    } catch (err) {
      throw new ValidationError(`${where} is not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  if (typeof raw === "object" && raw !== null) return raw as MetadataDoc;
  throw new ValidationError(`${where} must be an object or a JSON string`);
}

export async function GET() {
  return Response.json(CAPABILITY);
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 120, 60000);
  if (!rl.ok) return jsonError(429, `rate limit exceeded, retry after ${rl.retryAfterSec}s`);
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return jsonError(400, "request body must be valid JSON");
  }
  const action = body.action;
  try {
    switch (action) {
      case "create-sample-dataset": {
        const db = getDb();
        const name = typeof body.name === "string" && body.name.length > 0 ? body.name : `governance-sample-${Date.now()}`;
        const fc = sampleFc();
        const created = await db.geoOsDataset.create({
          data: {
            name,
            format: "geojson",
            featureCount: fc.features.length,
            sizeBytes: JSON.stringify(fc).length,
            metaJson: "governance sample with planted issues for validation demos",
            dataJson: JSON.stringify(fc),
          },
        });
        return Response.json({ id: created.id, name: created.name, featureCount: created.featureCount });
      }
      case "profile": {
        if (typeof body.datasetId !== "string") throw new ValidationError("datasetId must be a string");
        const { parsed } = await loadDataset(body.datasetId);
        return Response.json(profileDataset(parsed));
      }
      case "validity": {
        if (typeof body.datasetId !== "string") throw new ValidationError("datasetId must be a string");
        const { parsed } = await loadDataset(body.datasetId);
        return Response.json(geometryValidity(parsed));
      }
      case "draft-metadata": {
        if (typeof body.datasetId !== "string") throw new ValidationError("datasetId must be a string");
        const { row, parsed } = await loadDataset(body.datasetId);
        const doc = draftMetadata19115({
          datasetId: row.id,
          name: row.name,
          format: row.format,
          createdAt: row.createdAt?.toISOString?.() ?? undefined,
          metaJson: row.metaJson,
          bbox: parsed.bbox,
          featureCount: row.featureCount,
        });
        return Response.json({ doc, validation: validateMetadata19115(doc) });
      }
      case "validate-metadata": {
        return Response.json(validateMetadata19115(parseMetadataDoc(body.doc, "doc")));
      }
      case "save-metadata": {
        if (typeof body.datasetId !== "string") throw new ValidationError("datasetId must be a string");
        const doc = parseMetadataDoc(body.doc, "doc");
        const standard = typeof body.standard === "string" && body.standard.length > 0 ? body.standard : "iso19115-core";
        const validation = validateMetadata19115(doc);
        const db = getDb();
        const saved = await db.geoOsMetadata.upsert({
          where: { datasetId_standard: { datasetId: body.datasetId, standard } },
          create: { datasetId: body.datasetId, standard, contentJson: JSON.stringify(doc), valid: validation.valid, issueCount: validation.issues.length },
          update: { contentJson: JSON.stringify(doc), valid: validation.valid, issueCount: validation.issues.length },
        });
        return Response.json({ id: saved.id, valid: saved.valid, issueCount: saved.issueCount, issues: validation.issues, checked: validation.checked });
      }
      case "list-metadata": {
        const db = getDb();
        const rows = await db.geoOsMetadata.findMany({ orderBy: { updatedAt: "desc" }, take: 100 });
        return Response.json({
          count: rows.length,
          rows: rows.map((r) => ({ id: r.id, datasetId: r.datasetId, standard: r.standard, valid: r.valid, issueCount: r.issueCount, updatedAt: r.updatedAt })),
        });
      }
      case "get-metadata": {
        if (typeof body.datasetId !== "string") throw new ValidationError("datasetId must be a string");
        const standard = typeof body.standard === "string" && body.standard.length > 0 ? body.standard : "iso19115-core";
        const db = getDb();
        const row = await db.geoOsMetadata.findUnique({ where: { datasetId_standard: { datasetId: body.datasetId, standard } } });
        if (!row) return jsonError(404, `no metadata for dataset ${body.datasetId} at standard ${standard}`);
        return Response.json({ id: row.id, datasetId: row.datasetId, standard: row.standard, valid: row.valid, issueCount: row.issueCount, content: JSON.parse(row.contentJson) });
      }
      case "quality-run": {
        if (typeof body.datasetId !== "string") throw new ValidationError("datasetId must be a string");
        if (!Array.isArray(body.rules)) throw new ValidationError("rules must be an array");
        const { parsed } = await loadDataset(body.datasetId);
        return Response.json(qualityRules(parsed, body.rules as QualityRule[]));
      }
      case "lineage": {
        const db = getDb();
        const datasets = await db.geoOsDataset.findMany({ select: { id: true, name: true } });
        const layers = await db.geoOsLayer.findMany({ select: { id: true, name: true, projectId: true, datasetId: true } });
        const projects = await db.geoOsProject.findMany({ select: { id: true, name: true } });
        const metadata = await db.geoOsMetadata.findMany({ select: { datasetId: true, standard: true } });
        return Response.json(lineageEdges({ datasets, layers, projects, metadata }));
      }
      default:
        return jsonError(400, `unknown action ${String(action)}; expected one of ${CAPABILITY.actions.join(", ")}`);
    }
  } catch (err) {
    if (err instanceof ValidationError) return jsonError(400, err.message);
    const message = err instanceof Error ? err.message : String(err);
    return jsonError(500, message);
  }
}
