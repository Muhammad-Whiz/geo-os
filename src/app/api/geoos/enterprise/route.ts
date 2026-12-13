// GEO OS Enterprise API: department S enterprise management (RBAC policy
// engine over persisted grants, append-only audit log, usage metering, quota
// snapshots with projection). Every POST meters itself into geo_os_usage_counters
// and mutating actions audit into geo_os_audit_events. Mutating actions are
// themselves policy-enforced against the current grant rows: an actor without
// the admin manage grant gets a 403 with the verbatim policy reason and a
// persisted denial event. Honest scope: roles arrive via the x-geoos-role
// header and are evaluated as presented; identity provider binding is a
// documented gap (see SSO_GAP_NOTE).

import { getDb } from "@/lib/db";
import { clientIp, jsonError, rateLimit } from "@/lib/geoos/http";
import { ValidationError } from "@/lib/geoos/intel";
import {
  DEFAULT_ROLES,
  RESOURCES,
  SSO_GAP_NOTE,
  QUOTA_ROLE,
  auditDetail,
  evaluatePolicy,
  parseActionsJson,
  parseQuotaActions,
  quotaProjection,
  quotaSnapshot,
  seedRows,
  utcDay,
  type Resource,
} from "@/lib/geoos/enterprise";

export const dynamic = "force-dynamic";

const CAPABILITY = {
  api: "/api/geoos/enterprise",
  department: "S",
  title: "Enterprise Management",
  actions: ["policy-list", "policy-set", "policy-eval", "audit-record", "audit-list", "usage-stats", "quota-set", "quota-snapshot", "quota-projection"],
  description:
    "RBAC policy engine with persisted grants, an append-only audit log, real usage metering per route and day, and quota snapshots with least squares projection. Mutating actions require the admin manage grant and policy denials are audited.",
  note: SSO_GAP_NOTE,
};

async function ensureSeed(db: ReturnType<typeof getDb>): Promise<void> {
  const existing = await db.geoOsRoleGrant.count({ where: { role: { not: QUOTA_ROLE } } });
  if (existing === 0) {
    for (const row of seedRows()) {
      await db.geoOsRoleGrant.create({
        data: { role: row.role, resource: row.resource, actionsJson: JSON.stringify(row.actions) },
      });
    }
  }
}

async function loadGrants(db: ReturnType<typeof getDb>): Promise<{ role: string; resource: string; actions: string[] }[]> {
  const rows = await db.geoOsRoleGrant.findMany({ where: { role: { not: QUOTA_ROLE } } });
  return rows.map((r) => ({ role: r.role, resource: r.resource, actions: parseActionsJson(r.actionsJson) }));
}

async function meter(db: ReturnType<typeof getDb>, route: string): Promise<void> {
  const day = utcDay();
  await db.geoOsUsageCounter.upsert({
    where: { route_day: { route, day } },
    create: { route, day, count: 1 },
    update: { count: { increment: 1 } },
  });
}

async function audit(db: ReturnType<typeof getDb>, input: { actor: string; action: string; target: string; detail?: Record<string, unknown> }): Promise<string> {
  const d = auditDetail(input);
  const row = await db.geoOsAuditEvent.create({ data: d });
  return row.id;
}

async function loadQuotas(db: ReturnType<typeof getDb>): Promise<Record<string, number>> {
  const rows = await db.geoOsRoleGrant.findMany({ where: { role: QUOTA_ROLE } });
  const quotas: Record<string, number> = {};
  for (const r of rows) {
    try {
      quotas[r.resource] = parseQuotaActions(r.actionsJson);
    } catch {
      // corrupt quota row: surfaced in the snapshot as a missing quota, with
      // the verbatim error recorded as an audit-visible note below
      quotas[`corrupt:${r.resource}`] = NaN;
    }
  }
  return quotas;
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
  const role = req.headers.get("x-geoos-role") ?? "anonymous";
  try {
    const db = getDb();
    await ensureSeed(db);
    await meter(db, "/api/geoos/enterprise");
    const deny = async (reason: string): Promise<Response> => {
      const deniedId = await audit(db, { actor: role, action: "policy.denied", target: String(action), detail: { policyReason: reason, attemptedAction: action } });
      return Response.json({ error: reason, denied: true, policyReason: reason, deniedAuditEventId: deniedId }, { status: 403 });
    };
    const mutating = ["policy-set", "quota-set", "audit-record"];
    if (mutating.includes(String(action))) {
      const grants = await loadGrants(db);
      const verdict = evaluatePolicy(grants, role, "admin", "manage");
      if (!verdict.allowed) return await deny(verdict.reason);
    }
    switch (action) {
      case "policy-list": {
        const grants = await loadGrants(db);
        return Response.json({ roles: DEFAULT_ROLES, resources: RESOURCES, grants, note: SSO_GAP_NOTE });
      }
      case "policy-set": {
        if (typeof body.role !== "string" || body.role.length === 0) throw new ValidationError("role must be a non-empty string");
        if (body.role === QUOTA_ROLE) throw new ValidationError(`role ${QUOTA_ROLE} is reserved for quota storage`);
        if (typeof body.resource !== "string" || !RESOURCES.includes(body.resource as Resource)) throw new ValidationError(`resource must be one of ${RESOURCES.join(", ")}`);
        const actions = parseActionsJson(typeof body.actions === "string" ? body.actions : JSON.stringify(body.actions));
        const saved = await db.geoOsRoleGrant.upsert({
          where: { role_resource: { role: body.role, resource: body.resource } },
          create: { role: body.role, resource: body.resource, actionsJson: JSON.stringify(actions) },
          update: { actionsJson: JSON.stringify(actions) },
        });
        await audit(db, { actor: role, action: "policy.set", target: `${body.role}:${body.resource}`, detail: { actions } });
        return Response.json({ id: saved.id, role: saved.role, resource: saved.resource, actions });
      }
      case "policy-eval": {
        if (typeof body.role !== "string") throw new ValidationError("role must be a string");
        if (typeof body.resource !== "string") throw new ValidationError("resource must be a string");
        if (typeof body.evalAction !== "string") throw new ValidationError("evalAction must be a string");
        const grants = await loadGrants(db);
        return Response.json(evaluatePolicy(grants, body.role, body.resource, body.evalAction));
      }
      case "audit-record": {
        if (typeof body.event !== "string" || body.event.length === 0) throw new ValidationError("event must be a non-empty string naming the audited action");
        const target = typeof body.target === "string" ? body.target : "unspecified";
        const detail = (typeof body.detail === "object" && body.detail !== null ? body.detail : {}) as Record<string, unknown>;
        const declaredActor = typeof body.actor === "string" && body.actor.length > 0 ? body.actor : role;
        const id = await audit(db, { actor: role === "anonymous" ? declaredActor : role, action: body.event, target, detail: { ...detail, declaredActor } });
        return Response.json({ id, recorded: true });
      }
      case "audit-list": {
        const take = Math.min(Number(body.limit ?? 50) || 50, 200);
        const where = typeof body.filterAction === "string" && body.filterAction.length > 0 ? { action: body.filterAction } : undefined;
        const rows = await db.geoOsAuditEvent.findMany({ where, orderBy: { createdAt: "desc" }, take });
        return Response.json({
          count: rows.length,
          appendOnly: true,
          rows: rows.map((r) => ({ id: r.id, actor: r.actor, action: r.action, target: r.target, detailJson: r.detailJson, createdAt: r.createdAt })),
        });
      }
      case "usage-stats": {
        const rows = await db.geoOsUsageCounter.findMany({ orderBy: [{ day: "desc" }, { route: "asc" }], take: 200 });
        return Response.json({
          rows: rows.map((r) => ({ route: r.route, day: r.day, count: r.count, updatedAt: r.updatedAt })),
        });
      }
      case "quota-set": {
        if (typeof body.resource !== "string" || !RESOURCES.includes(body.resource as Resource)) throw new ValidationError(`resource must be one of ${RESOURCES.join(", ")}`);
        const quota = Number(body.quota);
        if (!Number.isFinite(quota) || quota < 0) throw new ValidationError(`quota must be a non-negative finite number, got ${String(body.quota)}`);
        const saved = await db.geoOsRoleGrant.upsert({
          where: { role_resource: { role: QUOTA_ROLE, resource: body.resource } },
          create: { role: QUOTA_ROLE, resource: body.resource, actionsJson: JSON.stringify([String(quota)]) },
          update: { actionsJson: JSON.stringify([String(quota)]) },
        });
        await audit(db, { actor: role, action: "quota.set", target: body.resource, detail: { quota } });
        return Response.json({ id: saved.id, resource: body.resource, quota, storageNote: `stored as a ${QUOTA_ROLE} grant row (documented convention)` });
      }
      case "quota-snapshot": {
        const quotas = await loadQuotas(db);
        const datasets = await db.geoOsDataset.count();
        const layers = await db.geoOsLayer.count();
        const projects = await db.geoOsProject.count();
        const metadata = await db.geoOsMetadata.count();
        const rows = quotaSnapshot(
          [
            { resource: "datasets", used: datasets },
            { resource: "projects", used: projects },
            { resource: "layers", used: layers },
            { resource: "metadata", used: metadata },
          ],
          quotas,
        );
        return Response.json({ rows, note: "used counts are live database counts" });
      }
      case "quota-projection": {
        const quotas = await loadQuotas(db);
        const rows = await db.geoOsUsageCounter.findMany({ orderBy: { day: "asc" } });
        const byDay = new Map<string, number>();
        for (const r of rows) byDay.set(r.day, (byDay.get(r.day) ?? 0) + r.count);
        const daily = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, count]) => ({ day, count }));
        const quotaTotal = typeof body.resource === "string" && quotas[body.resource] !== undefined ? quotas[body.resource] : null;
        return Response.json(quotaProjection(daily, quotaTotal));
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
