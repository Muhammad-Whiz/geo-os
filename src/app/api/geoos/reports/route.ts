// GEO OS reports API: compose report documents from real database rows,
// render them to standalone HTML, and persist definitions in the SystemSetting
// table under "geoos-report:<id>" keys.
//   POST {action:"compose", doc: ReportInput} -> {doc: ComposedReportDoc}
//   POST {action:"render",  doc}             -> {html, doc}
//   POST {action:"save",    doc}             -> {id, key} (201)
//   GET ?id=<id>  -> {id, doc, updatedAt}
//   GET ?list=1   -> {reports: [{id, title, createdAt, updatedAt}]} (cap 20)
import { db } from "@/lib/db";
import { jsonError, clientIp, rateLimit } from "@/lib/geoos/http";
import {
  composeReportDoc,
  renderReportHtml,
  isComposedReportDoc,
  newReportId,
  ReportValidationError,
  type ComposedReportDoc,
  type ReportInput,
} from "@/lib/geoos/report-builder";

export const dynamic = "force-dynamic";

const KEY_PREFIX = "geoos-report:";
const LIST_CAP = 20;

function reportKey(id: string): string {
  return `${KEY_PREFIX}${id}`;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  const wantsList = url.searchParams.get("list");
  try {
    if (id) {
      const row = await db.systemSetting.findUnique({ where: { key: reportKey(id) } });
      if (!row) return jsonError(404, `no saved report under key ${reportKey(id)}`);
      let doc: unknown;
      try {
        doc = JSON.parse(row.value);
      } catch (e) {
        return jsonError(500, `saved report ${id} is corrupt: value is not valid JSON verbatim: ${(e as Error).message}`);
      }
      return Response.json({ id: row.key.slice(KEY_PREFIX.length), doc, updatedAt: row.updatedAt.toISOString() });
    }
    if (wantsList) {
      const rows = await db.systemSetting.findMany({
        where: { key: { startsWith: KEY_PREFIX } },
        orderBy: { updatedAt: "desc" },
        take: LIST_CAP,
      });
      const reports = rows.map((row) => {
        const id0 = row.key.slice(KEY_PREFIX.length);
        try {
          const parsed = JSON.parse(row.value) as { header?: { title?: string }; createdAt?: string };
          return {
            id: id0,
            title: (parsed?.header?.title ?? "").trim() || "(untitled report)",
            createdAt: typeof parsed?.createdAt === "string" ? parsed.createdAt : row.updatedAt.toISOString(),
            updatedAt: row.updatedAt.toISOString(),
          };
        } catch (e) {
          // a corrupt row still shows up in the list, with the verbatim reason
          return { id: id0, title: "(unreadable report definition)", createdAt: row.updatedAt.toISOString(), updatedAt: row.updatedAt.toISOString(), error: `value is not valid JSON: ${(e as Error).message}` };
        }
      });
      return Response.json({ reports, cap: LIST_CAP });
    }
    return jsonError(400, "pass ?id=<report id> to fetch one saved report, or ?list=1 for the saved report list");
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 30, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 30 report actions per minute; retry after ${rl.retryAfterSec}s`);
  let body: { action?: string; doc?: unknown };
  try {
    body = (await req.json()) as { action?: string; doc?: unknown };
  } catch (e) {
    return jsonError(400, `request body is not valid JSON: ${(e as Error).message}`);
  }
  const doc = body.doc;
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return jsonError(400, "doc must be a JSON object holding the report input or a composed report");
  }
  try {
    switch (body.action) {
      case "compose": {
        const composed = await composeReportDoc(doc as ReportInput);
        return Response.json({ doc: composed });
      }
      case "render": {
        // accept either an already composed doc or a raw input; raw inputs are
        // composed first so the rendered HTML always carries recomputed stats
        const composed = isComposedReportDoc(doc) ? (doc as ComposedReportDoc) : await composeReportDoc(doc as ReportInput);
        return Response.json({ html: renderReportHtml(composed), doc: composed });
      }
      case "save": {
        const composed = isComposedReportDoc(doc) ? (doc as ComposedReportDoc) : await composeReportDoc(doc as ReportInput);
        if (!composed.id) composed.id = newReportId();
        const key = reportKey(composed.id);
        await db.systemSetting.upsert({
          where: { key },
          update: { value: JSON.stringify(composed), updatedBy: "geoos-reports" },
          create: { key, value: JSON.stringify(composed), updatedBy: "geoos-reports" },
        });
        return Response.json({ id: composed.id, key }, { status: 201 });
      }
      default:
        return jsonError(400, 'action must be "compose", "render", or "save"');
    }
  } catch (e) {
    if (e instanceof ReportValidationError) return jsonError(400, e.message);
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}
