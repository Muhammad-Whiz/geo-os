// GEO OS Field API: department O GIS field operations (form builder with
// persisted form definitions, validated submissions, GPX import with track
// statistics, visited-area grid coverage). Persistence goes through the
// GeoOsFieldForm and GeoOsFieldSubmission tables; errors surface verbatim.

import { getDb } from "@/lib/db";
import { clientIp, jsonError, rateLimit } from "@/lib/geoos/http";
import { ValidationError } from "@/lib/geoos/intel";
import {
  dispatchSummary,
  gpxParse,
  trackStats,
  validateFormDef,
  validateSubmission,
  visitedCoverage,
  type FieldDef,
} from "@/lib/geoos/field";

export const dynamic = "force-dynamic";

const CAPABILITY = {
  api: "/api/geoos/field",
  department: "O",
  title: "GIS Field Operations",
  actions: ["form-create", "form-list", "form-delete", "submit", "submission-list", "submission-delete", "gpx-import", "coverage", "summary"],
  description:
    "Field data collection: persisted form definitions with server-side schema validation, validated submissions with optional geometry, GPX track import with distance/duration/elevation statistics, visited-area grid coverage with gap runs, and per-form dispatch summaries.",
  note: "Forms and submissions persist as real rows; results are computed, never sampled.",
};

function parseFieldDefs(raw: unknown): FieldDef[] {
  if (!Array.isArray(raw) || raw.length === 0) throw new ValidationError("fields must be a non-empty array of field definitions");
  return raw.map((f, i) => {
    if (typeof f !== "object" || f === null) throw new ValidationError(`fields[${i}] must be an object`);
    const o = f as Record<string, unknown>;
    if (typeof o.key !== "string" || o.key.length === 0) throw new ValidationError(`fields[${i}].key must be a non-empty string`);
    if (typeof o.label !== "string" || o.label.length === 0) throw new ValidationError(`fields[${i}].label must be a non-empty string`);
    const type = o.type;
    if (type !== "text" && type !== "number" && type !== "select" && type !== "date" && type !== "geometry")
      throw new ValidationError(`fields[${i}].type must be text | number | select | date | geometry, got ${String(type)}`);
    const def: FieldDef = { key: o.key, label: o.label, type };
    if (o.required !== undefined) def.required = Boolean(o.required);
    if (o.options !== undefined) {
      if (!Array.isArray(o.options) || !o.options.every((x) => typeof x === "string")) throw new ValidationError(`fields[${i}].options must be an array of strings`);
      def.options = o.options as string[];
    }
    if (o.min !== undefined) {
      const min = Number(o.min);
      if (!Number.isFinite(min)) throw new ValidationError(`fields[${i}].min must be a finite number`);
      def.min = min;
    }
    if (o.max !== undefined) {
      const max = Number(o.max);
      if (!Number.isFinite(max)) throw new ValidationError(`fields[${i}].max must be a finite number`);
      def.max = max;
    }
    return def;
  });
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
    const db = getDb();
    switch (action) {
      case "form-create": {
        if (typeof body.title !== "string" || body.title.length === 0) throw new ValidationError("title must be a non-empty string");
        const fields = parseFieldDefs(body.fields);
        const check = validateFormDef(fields);
        if (!check.ok) throw new ValidationError(`form definition invalid: ${check.issues.join("; ")}`);
        const created = await db.geoOsFieldForm.create({
          data: {
            title: body.title,
            description: typeof body.description === "string" ? body.description : null,
            fieldsJson: JSON.stringify(fields),
          },
        });
        return Response.json({ id: created.id, title: created.title, issues: check.issues });
      }
      case "form-list": {
        const rows = await db.geoOsFieldForm.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
        return Response.json({
          count: rows.length,
          rows: rows.map((r) => ({ id: r.id, title: r.title, description: r.description, fields: JSON.parse(r.fieldsJson) as FieldDef[], updatedAt: r.updatedAt })),
        });
      }
      case "form-delete": {
        if (typeof body.id !== "string") throw new ValidationError("id must be a string");
        const existing = await db.geoOsFieldForm.findUnique({ where: { id: body.id } });
        if (!existing) return jsonError(404, `form ${body.id} not found`);
        await db.geoOsFieldForm.delete({ where: { id: body.id } });
        return Response.json({ deleted: body.id });
      }
      case "submit": {
        if (typeof body.formId !== "string") throw new ValidationError("formId must be a string");
        const form = await db.geoOsFieldForm.findUnique({ where: { id: body.formId } });
        if (!form) return jsonError(404, `form ${body.formId} not found`);
        const fields = JSON.parse(form.fieldsJson) as FieldDef[];
        const check = validateSubmission(fields, body.data, body.geometry);
        if (!check.ok) throw new ValidationError(`submission invalid: ${check.issues.join("; ")}`);
        const created = await db.geoOsFieldSubmission.create({
          data: {
            formId: form.id,
            dataJson: JSON.stringify(check.cleaned),
            geometryJson: check.geometry === null ? null : JSON.stringify(check.geometry),
            collectedBy: typeof body.collectedBy === "string" ? body.collectedBy : null,
          },
        });
        return Response.json({ id: created.id, recordedAt: created.recordedAt, cleaned: check.cleaned });
      }
      case "submission-list": {
        const take = Math.min(Number(body.limit ?? 50) || 50, 200);
        const where = typeof body.formId === "string" ? { formId: body.formId } : undefined;
        const rows = await db.geoOsFieldSubmission.findMany({ where, orderBy: { recordedAt: "desc" }, take });
        return Response.json({
          count: rows.length,
          rows: rows.map((r) => ({
            id: r.id,
            formId: r.formId,
            data: JSON.parse(r.dataJson) as Record<string, unknown>,
            geometry: r.geometryJson ? (JSON.parse(r.geometryJson) as unknown) : null,
            collectedBy: r.collectedBy,
            recordedAt: r.recordedAt,
          })),
        });
      }
      case "submission-delete": {
        if (typeof body.id !== "string") throw new ValidationError("id must be a string");
        const existing = await db.geoOsFieldSubmission.findUnique({ where: { id: body.id } });
        if (!existing) return jsonError(404, `submission ${body.id} not found`);
        await db.geoOsFieldSubmission.delete({ where: { id: body.id } });
        return Response.json({ deleted: body.id });
      }
      case "gpx-import": {
        if (typeof body.xml !== "string") throw new ValidationError("xml must be a GPX string");
        const parsed = await gpxParse(body.xml);
        const stats = trackStats(parsed.points);
        return Response.json({ waypoints: parsed.waypoints, routes: parsed.routes, note: parsed.note, stats });
      }
      case "coverage": {
        if (!Array.isArray(body.points) || body.points.length === 0) throw new ValidationError("points must be a non-empty array of {lat, lon}");
        const points = (body.points as unknown[]).map((p, i) => {
          let lat: number;
          let lon: number;
          if (Array.isArray(p) && p.length >= 2) {
            lat = Number(p[0]);
            lon = Number(p[1]);
          } else if (typeof p === "object" && p !== null) {
            const o = p as Record<string, unknown>;
            lat = Number(o.lat);
            lon = Number(o.lon);
          } else {
            throw new ValidationError(`points[${i}] must be an object {lat, lon} or a [lat, lon] pair`);
          }
          if (!Number.isFinite(lat) || lat < -90 || lat > 90) throw new ValidationError(`points[${i}].lat out of domain`);
          if (!Number.isFinite(lon) || lon < -180 || lon > 180) throw new ValidationError(`points[${i}].lon out of domain`);
          return { lat, lon };
        });
        const radiusM = Number(body.radiusM ?? 50);
        const cellDeg = Number(body.cellDeg ?? 0.0005);
        const bboxRaw = body.bbox;
        let bbox: [number, number, number, number];
        if (Array.isArray(bboxRaw) && bboxRaw.length === 4) {
          bbox = bboxRaw.map(Number) as [number, number, number, number];
        } else {
          const lats = points.map((p) => p.lat);
          const lons = points.map((p) => p.lon);
          const pad = cellDeg;
          bbox = [Math.min(...lons) - pad, Math.min(...lats) - pad, Math.max(...lons) + pad, Math.max(...lats) + pad];
        }
        return Response.json(visitedCoverage(points, radiusM, bbox, cellDeg));
      }
      case "summary": {
        const forms = await db.geoOsFieldForm.findMany({ orderBy: { createdAt: "desc" }, take: 100 });
        const submissions = await db.geoOsFieldSubmission.findMany({ orderBy: { recordedAt: "desc" }, take: 2000 });
        return Response.json(dispatchSummary(forms.map((f) => ({ id: f.id, title: f.title })), submissions.map((s) => ({ formId: s.formId, geometryJson: s.geometryJson, recordedAt: s.recordedAt }))));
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
