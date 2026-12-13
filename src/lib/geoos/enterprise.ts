// GEO OS Enterprise: department S enterprise management methods. Role-based
// access control policy engine with persisted grants, append-only audit log,
// usage metering counters, and quota snapshots with projection. Storage
// conventions: grants live in geo_os_role_grants (actionsJson holds a JSON
// array of action strings), quotas use role '__quota__' with the quota number
// serialized as a one-element array, audit events append to
// geo_os_audit_events, metering upserts geo_os_usage_counters on [route, day].
//
// HONEST SCOPE: there is no identity provider here. The caller presents a
// role (header x-geoos-role); the policy engine evaluates roles as presented.
// Binding to a real identity provider (SAML, OIDC, SCIM) is a documented gap
// and stays unplanned. Nothing in this module claims real authentication.

export const SSO_GAP_NOTE =
  "roles are presented by the caller and evaluated as presented; binding to an identity provider is a named gap";

export type Resource = "datasets" | "projects" | "exports" | "admin" | "api";

export const RESOURCES: Resource[] = ["datasets", "projects", "exports", "admin", "api"];

export const DEFAULT_ROLES = ["admin", "editor", "viewer", "auditor"] as const;

export const DEFAULT_MATRIX: Record<string, Partial<Record<Resource, string[]>>> = {
  admin: {
    datasets: ["read", "write", "delete"],
    projects: ["read", "write", "delete"],
    exports: ["read", "write", "delete"],
    admin: ["manage"],
    api: ["read", "write"],
  },
  editor: {
    datasets: ["read", "write"],
    projects: ["read", "write"],
    exports: ["read", "write"],
    api: ["read", "write"],
  },
  viewer: {
    datasets: ["read"],
    projects: ["read"],
    exports: ["read"],
    api: ["read"],
  },
  auditor: {
    datasets: ["read"],
    projects: ["read"],
    admin: ["manage"],
    api: ["read"],
  },
};

export function seedRows(): { role: string; resource: Resource; actions: string[] }[] {
  const rows: { role: string; resource: Resource; actions: string[] }[] = [];
  for (const [role, byRes] of Object.entries(DEFAULT_MATRIX)) {
    for (const [resource, actions] of Object.entries(byRes)) {
      rows.push({ role, resource: resource as Resource, actions });
    }
  }
  return rows;
}

export function parseActionsJson(raw: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new TypeError(`actionsJson is not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!Array.isArray(parsed)) throw new TypeError("actionsJson must be a JSON array");
  const actions = parsed.map((a) => {
    if (typeof a !== "string") throw new TypeError("actionsJson must contain only strings");
    return a;
  });
  return actions;
}

export type PolicyVerdict = { allowed: boolean; reason: string };

export function evaluatePolicy(grants: { role: string; resource: string; actions: string[] }[], role: string, resource: string, action: string): PolicyVerdict {
  const grant = grants.find((g) => g.role === role && g.resource === resource);
  if (!grant) return { allowed: false, reason: `resource grant missing: role "${role}" has no grant on resource "${resource}"` };
  if (!grant.actions.includes(action)) return { allowed: false, reason: `action not granted: role "${role}" on "${resource}" allows [${grant.actions.join(", ")}], not "${action}"` };
  return { allowed: true, reason: `grant found: role "${role}" on "${resource}" allows "${action}"` };
}

export type AuditEventInput = { actor: string; action: string; target: string; detail?: Record<string, unknown> };

export function auditDetail(input: AuditEventInput): { actor: string; action: string; target: string; detailJson: string } {
  return {
    actor: input.actor,
    action: input.action,
    target: input.target,
    detailJson: JSON.stringify(input.detail ?? {}),
  };
}

export type QuotaSnapshotRow = { resource: string; used: number; quota: number | null; pct: number | null; over: boolean };

export function quotaSnapshot(rows: { resource: string; used: number }[], quotas: Record<string, number>): QuotaSnapshotRow[] {
  return rows.map((r) => {
    const quota = quotas[r.resource] ?? null;
    const pct = quota !== null && quota > 0 ? (r.used / quota) * 100 : null;
    return { resource: r.resource, used: r.used, quota, pct, over: quota !== null && r.used > quota };
  });
}

// Least squares linear projection over real daily totals; honest about being
// a linear model on whatever history exists.
export function quotaProjection(dailyTotals: { day: string; count: number }[], quotaTotal: number | null, horizonDays = 30): {
  days: number;
  todayCount: number;
  ratePerDay: number | null;
  projectedInHorizon: number | null;
  daysToLimit: number | null;
  alert: boolean;
  note: string;
} {
  const n = dailyTotals.length;
  const todayCount = n > 0 ? dailyTotals[n - 1].count : 0;
  if (n < 2) {
    return { days: n, todayCount, ratePerDay: null, projectedInHorizon: null, daysToLimit: null, alert: todayCount > 0 && quotaTotal !== null && todayCount / quotaTotal > 0.8, note: "fewer than two days of usage history: no trend projection (stated, not faked)" };
  }
  const xs = dailyTotals.map((_, i) => i);
  const ys = dailyTotals.map((d) => d.count);
  const xMean = xs.reduce((a, b) => a + b, 0) / n;
  const yMean = ys.reduce((a, b) => a + b, 0) / n;
  const sxx = xs.reduce((a, x) => a + (x - xMean) ** 2, 0);
  const sxy = xs.reduce((a, x, i) => a + (x - xMean) * (ys[i] - yMean), 0);
  const slope = sxx === 0 ? 0 : sxy / sxx;
  const rate = Math.max(0, yMean + slope * (n - 1 - xMean));
  const projected = rate * horizonDays;
  const daysToLimit = quotaTotal !== null && rate > 0 ? Math.ceil(quotaTotal / rate) : null;
  const alert = (quotaTotal !== null && todayCount / quotaTotal > 0.8) || (daysToLimit !== null && daysToLimit <= horizonDays);
  return {
    days: n,
    todayCount,
    ratePerDay: rate,
    projectedInHorizon: projected,
    daysToLimit,
    alert,
    note: `least squares on ${n} daily totals; rate ${rate.toFixed(2)} per day, projected ${projected.toFixed(0)} over ${horizonDays} days`,
  };
}

export function utcDay(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function meterKey(route: string, day = utcDay()): string {
  return `${route} ${day}`;
}

export const QUOTA_ROLE = "__quota__";

export function parseQuotaActions(raw: string): number {
  const actions = parseActionsJson(raw);
  if (actions.length !== 1) throw new TypeError(`quota row expects exactly one serialized number, got ${actions.length}`);
  const n = Number(actions[0]);
  if (!Number.isFinite(n) || n < 0) throw new TypeError(`quota value must be a non-negative finite number, got ${String(actions[0])}`);
  return n;
}
