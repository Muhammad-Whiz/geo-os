"use client";

// GEO OS Admin app: department S enterprise management workbench. Permission
// matrix, policy evaluator, append-only audit log, usage metering, quotas.
// Every result comes from POST /api/geoos/enterprise with the x-geoos-role
// header; roles are evaluated as presented (identity provider binding is a
// documented gap shown in the banner).

import { useEffect, useState } from "react";
import { Panel, Stat } from "./shared-ui";

type Json = Record<string, unknown>;

type Grant = { role: string; resource: string; actions: string[] };

type AuditRow = { id: string; actor: string; action: string; target: string; detailJson: string | null; createdAt: string };

type UsageRow = { route: string; day: string; count: number };

type QuotaRow = { resource: string; used: number; quota: number | null; pct: number | null; over: boolean };

type ProjectionRow = { days: number; todayCount: number; ratePerDay: number | null; projectedInHorizon: number | null; daysToLimit: number | null; alert: boolean; note: string };

export function AdminApp() {
  const [role, setRole] = useState("admin");
  const [grants, setGrants] = useState<Grant[]>([]);
  const [evalRole, setEvalRole] = useState("viewer");
  const [evalResource, setEvalResource] = useState("admin");
  const [evalAction, setEvalAction] = useState("manage");
  const [verdict, setVerdict] = useState<{ allowed: boolean; reason: string } | null>(null);
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [usage, setUsage] = useState<UsageRow[]>([]);
  const [quotaResource, setQuotaResource] = useState("datasets");
  const [quotaValue, setQuotaValue] = useState("100");
  const [quotas, setQuotas] = useState<QuotaRow[]>([]);
  const [projection, setProjection] = useState<ProjectionRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [grantActions, setGrantActions] = useState("");

  async function call<T>(action: string, payload: Json): Promise<T> {
    const res = await fetch("/api/geoos/enterprise", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-geoos-role": role },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = (await res.json()) as Json;
    if (!res.ok) {
      const reason = String(data.policyReason ?? data.error ?? `HTTP ${res.status}`);
      throw new Error(reason);
    }
    return data as T;
  }

  async function refresh() {
    try {
      const p = await call<{ grants: Grant[] }>("policy-list", {});
      setGrants(p.grants);
      const a = await call<{ rows: AuditRow[] }>("audit-list", { limit: 50 });
      setAuditRows(a.rows);
      const u = await call<{ rows: UsageRow[] }>("usage-stats", {});
      setUsage(u.rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  useEffect(() => {
    void refresh();
     
  }, []);

  async function run(action: string) {
    setBusy(action);
    setError(null);
    setStatus(null);
    try {
      if (action === "eval") setVerdict(await call("policy-eval", { role: evalRole, resource: evalResource, evalAction: evalAction }));
      else if (action === "grant") {
        if (grantActions.trim().length === 0) {
          setError("enter a comma separated action list first");
          return;
        }
        await call("policy-set", { role: evalRole, resource: evalResource, actions: grantActions.split(",").map((s) => s.trim()).filter(Boolean) });
        setStatus(`grant saved for ${evalRole} on ${evalResource}`);
        setGrantActions("");
        await refresh();
      } else if (action === "quota") {
        await call("quota-set", { resource: quotaResource, quota: Number(quotaValue) });
        const snap = await call<{ rows: QuotaRow[] }>("quota-snapshot", {});
        setQuotas(snap.rows);
        const proj = await call<ProjectionRow>("quota-projection", { resource: quotaResource });
        setProjection(proj);
        setStatus(`quota set on ${quotaResource}`);
        await refresh();
      } else if (action === "snapshot") {
        const snap = await call<{ rows: QuotaRow[] }>("quota-snapshot", {});
        setQuotas(snap.rows);
        const proj = await call<ProjectionRow>("quota-projection", { resource: quotaResource });
        setProjection(proj);
      } else if (action === "refresh") {
        await refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const btn = "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-50";
  const inp = "rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200";

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold text-zinc-100">Admin</h2>
        <span className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">dept S</span>
        <span className="text-[11px] text-zinc-500">RBAC, audit, metering, quotas; roles evaluated as presented</span>
      </div>
      <div className="rounded-md border border-amber-900 bg-amber-950/40 px-3 py-2 text-[11px] text-amber-300">
        Honest scope: roles arrive via the x-geoos-role header and the policy engine evaluates them as presented. Binding to an identity provider (SAML, OIDC, SCIM) is a named gap and not claimed anywhere.
      </div>
      {error ? <div className="rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-300 break-words">{error}</div> : null}
      {status ? <div className="rounded-md border border-emerald-900 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-300 break-words">{status}</div> : null}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-zinc-400">acting role</span>
        <select value={role} onChange={(e) => setRole(e.target.value)} className={inp}>
          {["admin", "editor", "viewer", "auditor"].map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <button className={btn} onClick={() => run("refresh")} disabled={busy !== null}>Refresh</button>
      </div>
      <div className="flex flex-wrap gap-6">
        <div className="flex min-w-[300px] flex-1 flex-col gap-3">
          <Panel title="Permission matrix (grants)">
            <table className="w-full text-left text-[11px]">
              <thead><tr className="text-zinc-500"><th className="pr-2">role</th><th className="pr-2">resource</th><th>actions</th></tr></thead>
              <tbody>
                {grants.map((g) => (
                  <tr key={`${g.role}-${g.resource}`}>
                    <td className="pr-2 text-zinc-200">{g.role}</td>
                    <td className="pr-2">{g.resource}</td>
                    <td>{g.actions.map((a) => (
                      <span key={a} className="mr-1 rounded border border-zinc-700 px-1 py-0.5 text-[10px] text-zinc-300">{a}</span>
                    ))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[10px] text-zinc-500">Edit grants with the evaluator: set role and resource, press Save grant, enter the comma separated actions.</p>
          </Panel>
          <Panel title="Policy evaluator">
            <div className="flex flex-wrap items-center gap-2">
              <select value={evalRole} onChange={(e) => setEvalRole(e.target.value)} className={inp}>
                {["admin", "editor", "viewer", "auditor", "custom-role"].map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <select value={evalResource} onChange={(e) => setEvalResource(e.target.value)} className={inp}>
                {["datasets", "projects", "exports", "admin", "api"].map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <select value={evalAction} onChange={(e) => setEvalAction(e.target.value)} className={inp}>
                {["read", "write", "delete", "manage"].map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <input value={grantActions} onChange={(e) => setGrantActions(e.target.value)} placeholder="read, write" className={`${inp} w-36`} />
              <button className={btn} onClick={() => run("eval")} disabled={busy !== null}>Evaluate</button>
              <button className={btn} onClick={() => run("grant")} disabled={busy !== null}>Save grant</button>
            </div>
            {verdict ? (
              <p className={`mt-2 text-xs break-words ${verdict.allowed ? "text-emerald-300" : "text-red-300"}`}>{verdict.allowed ? "ALLOW" : "DENY"}: {verdict.reason}</p>
            ) : null}
          </Panel>
        </div>
        <div className="flex min-w-[300px] flex-1 flex-col gap-3">
          <Panel title="Audit log (append only, last 50)">
            <table className="w-full text-left text-[11px]">
              <thead><tr className="text-zinc-500"><th className="pr-2">actor</th><th className="pr-2">action</th><th className="pr-2">target</th><th>time</th></tr></thead>
              <tbody>
                {auditRows.map((r) => (
                  <tr key={r.id}><td className="pr-2 text-zinc-200">{r.actor}</td><td className="pr-2">{r.action}</td><td className="pr-2">{r.target}</td><td>{new Date(r.createdAt).toISOString().slice(11, 19)}</td></tr>
                ))}
              </tbody>
            </table>
            {auditRows.length === 0 ? <p className="mt-1 text-xs text-zinc-500">No audit events yet.</p> : null}
          </Panel>
          <Panel title="Usage metering">
            <table className="w-full text-left text-[11px]">
              <thead><tr className="text-zinc-500"><th className="pr-2">route</th><th className="pr-2">day</th><th>count</th></tr></thead>
              <tbody>
                {usage.map((r) => (
                  <tr key={`${r.route}-${r.day}`}><td className="pr-2 text-zinc-200">{r.route}</td><td className="pr-2">{r.day}</td><td>{r.count}</td></tr>
                ))}
              </tbody>
            </table>
            {usage.length === 0 ? <p className="mt-1 text-xs text-zinc-500">No usage yet.</p> : null}
          </Panel>
          <Panel title="Quotas">
            <div className="flex flex-wrap items-center gap-2">
              <select value={quotaResource} onChange={(e) => setQuotaResource(e.target.value)} className={inp}>
                {["datasets", "projects", "layers", "metadata"].map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <input value={quotaValue} onChange={(e) => setQuotaValue(e.target.value)} className={`${inp} w-24`} />
              <button className={btn} onClick={() => run("quota")} disabled={busy !== null}>Set quota</button>
              <button className={btn} onClick={() => run("snapshot")} disabled={busy !== null}>Snapshot</button>
            </div>
            <table className="mt-2 w-full text-left text-[11px]">
              <thead><tr className="text-zinc-500"><th className="pr-2">resource</th><th className="pr-2">used</th><th className="pr-2">quota</th><th className="pr-2">pct</th><th>over</th></tr></thead>
              <tbody>
                {quotas.map((q) => (
                  <tr key={q.resource}>
                    <td className="pr-2 text-zinc-200">{q.resource}</td>
                    <td className="pr-2">{q.used}</td>
                    <td className="pr-2">{q.quota ?? "unset"}</td>
                    <td className="pr-2">{q.pct !== null ? `${q.pct.toFixed(1)}%` : "n/a"}</td>
                    <td>{q.over ? "yes" : "no"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {projection ? (
              <div className="mt-2 text-xs text-zinc-300">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Rate per day" value={projection.ratePerDay !== null ? projection.ratePerDay.toFixed(2) : "n/a"} />
                  <Stat label="Days to limit" value={projection.daysToLimit ?? "n/a"} />
                </div>
                <p className={`mt-1 text-[11px] ${projection.alert ? "text-amber-300" : "text-zinc-400"}`}>{projection.alert ? "ALERT: " : ""}{projection.note}</p>
              </div>
            ) : null}
          </Panel>
        </div>
      </div>
    </div>
  );
}
