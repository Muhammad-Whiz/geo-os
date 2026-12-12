// GEO OS workflow execution and run records.
// POST /api/geoos/workflows/run  { workflowId, params } -> executes the
// playbook and persists the run record in SystemSetting under the unique key
// "geoos-wf-run:<id>" (value: JSON string). Step failures are recorded in the
// steps array with verbatim messages; the HTTP response is still the full
// record so the UI can render honest partial results.
// GET /api/geoos/workflows/run?runs=1   -> the 20 most recent run records
//                                          (metadata plus summary, newest first)
// GET /api/geoos/workflows/run?runId=.. -> one full run record with steps
import { clientIp, jsonError, rateLimit } from "@/lib/geoos/http";
import { executeWorkflow, getRunRecord, getTemplate, listRecentRuns, persistRunRecord } from "@/lib/geoos/workflows";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  try {
    if (url.searchParams.get("runs")) {
      const runs = await listRecentRuns(20);
      return Response.json({ runs });
    }
    const runId = url.searchParams.get("runId");
    if (runId) {
      const run = await getRunRecord(runId);
      if (!run) return jsonError(404, `no run record with id "${runId}"`);
      return Response.json({ run });
    }
    return jsonError(400, "usage: GET ?runs=1 for the 20 most recent run records, or ?runId=<id> for one full run record");
  } catch (e) {
    return jsonError(500, e instanceof Error ? e.message : String(e));
  }
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 30, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 30 workflow runs per minute; retry after ${rl.retryAfterSec}s`);
  let body: { workflowId?: unknown; params?: unknown };
  try {
    body = (await req.json()) as { workflowId?: unknown; params?: unknown };
  } catch (e) {
    return jsonError(400, `request body is not valid JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  const workflowId = typeof body.workflowId === "string" ? body.workflowId.trim() : "";
  if (!workflowId) return jsonError(400, 'body must be {"workflowId": string, "params": object}; workflowId is missing');
  if (!getTemplate(workflowId)) {
    return jsonError(400, `unknown workflowId "${workflowId}"; available: ${["L-road-buffer-impact", "M-density-proxy-audit", "V-hazard-proximity-census", "O-field-visit-route", "K-parcel-area-ledger"].join(", ")}`);
  }
  const params = body.params && typeof body.params === "object" && !Array.isArray(body.params) ? (body.params as Record<string, unknown>) : {};
  const record = await executeWorkflow(workflowId, params);
  try {
    await persistRunRecord(record);
  } catch (e) {
    // the run itself completed; persistence problems are reported honestly
    // instead of throwing the computed results away
    record.persistError = `run record was not persisted: ${e instanceof Error ? e.message : String(e)}`;
  }
  return Response.json({ run: record }, { status: 201 });
}
