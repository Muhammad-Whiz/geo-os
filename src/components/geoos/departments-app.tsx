"use client";

// GEO OS Departments app: the 26 departments of the catalogue with honest
// live coverage per department, per-department drilldown (feature list with
// status chips and live/partial/planned counts from the feature registry plus
// the catalogue), and the path into the catalogue for each one.
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { useGeoOs } from "./store";
import { DEPARTMENTS, loadCatalogue, loadLiveMap, statusFor } from "./types";
import type { FeatureStatus } from "./types";
import { Panel, StatusBadge } from "./shared-ui";

type DeptFeature = { id: string; name: string; status: FeatureStatus };

type DeptRow = {
  code: string;
  name: string;
  total: number;
  live: number;
  partial: number;
  planned: number;
  p0: number;
  complexity: Record<string, number>;
  provenance: Record<string, number>;
  liveNames: string[];
  feats: DeptFeature[];
};

export function DepartmentsApp() {
  const setCatalogueDept = useGeoOs((s) => s.setCatalogueDept);
  const setApp = useGeoOs((s) => s.setApp);
  const [rows, setRows] = useState<DeptRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([loadCatalogue(), loadLiveMap()])
      .then(([cat, lm]) => {
        if (!alive) return;
        const out: DeptRow[] = DEPARTMENTS.map((d) => {
          const feats = cat.filter((f) => f.dept === d.code);
          let live = 0, partial = 0, p0 = 0;
          const complexity: Record<string, number> = {};
          const provenance: Record<string, number> = {};
          const featRows: DeptFeature[] = feats.map((f) => {
            const st = statusFor(lm, f.id);
            if (st === "live") live++;
            else if (st === "partial") partial++;
            if (f.priority === "P0") p0++;
            complexity[f.complexity] = (complexity[f.complexity] ?? 0) + 1;
            provenance[f.provenance] = (provenance[f.provenance] ?? 0) + 1;
            return { id: f.id, name: f.name, status: st };
          });
          const liveNames = featRows.filter((f) => f.status === "live").map((f) => `${f.id} ${f.name}`);
          return {
            code: d.code,
            name: d.name,
            total: feats.length,
            live,
            partial,
            planned: feats.length - live - partial,
            p0,
            complexity,
            provenance,
            liveNames,
            feats: featRows,
          };
        });
        setRows(out);
      })
      .catch((e) => {
        if (alive) setErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, []);

  const totals = useMemo(() => {
    if (!rows) return { live: 0, partial: 0, planned: 0 };
    return {
      live: rows.reduce((a, r) => a + r.live, 0),
      partial: rows.reduce((a, r) => a + r.partial, 0),
      planned: rows.reduce((a, r) => a + r.planned, 0),
    };
  }, [rows]);

  if (err) return <div className="rounded-md border border-rose-900 bg-rose-950/40 p-4 text-sm text-rose-200">Departments failed to load: {err}</div>;
  if (!rows) return <p className="animate-pulse text-sm text-zinc-500">Aggregating 26 departments...</p>;

  return (
    <div className="grid gap-4">
      <Panel title="Department overview (26 departments, 1,290 features)">
        <p className="text-sm text-zinc-400">
          Platform-wide: <span className="font-semibold text-emerald-400">{totals.live} features live</span>,{" "}
          <span className="font-semibold text-amber-400">{totals.partial} partial</span>, {totals.planned.toLocaleString()} planned.
          Live means the named operation works end to end and was browser verified in this build; the per-department split below is the honest map, not a promise.
        </p>
      </Panel>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {rows.map((r) => (
          <div key={r.code} className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs font-mono text-zinc-500">Department {r.code}</div>
                <h3 className="text-sm font-semibold text-zinc-100">{r.name}</h3>
              </div>
              <div className="text-right text-xs">
                <div className="text-emerald-400 font-semibold">{r.live} live</div>
                <div className="text-amber-400">{r.partial} partial</div>
                <div className="text-zinc-500">{r.planned} planned</div>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-500">
              <span>{r.total.toLocaleString()} features</span>
              <span>{r.p0} P0</span>
              {Object.entries(r.complexity).map(([k, v]) => <span key={k}>{k}: {v}</span>)}
            </div>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-600">
              {Object.entries(r.provenance).map(([k, v]) => <span key={k}>{k}: {v}</span>)}
            </div>
            {r.liveNames.length ? (
              <div className="mt-2 text-xs text-emerald-300/90">backed by: {r.liveNames.join("; ")}</div>
            ) : (
              <div className="mt-2 text-xs text-zinc-600">no features fully live in this department yet; the roadmap sequences them by priority</div>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => setExpanded(expanded === r.code ? null : r.code)}
                aria-expanded={expanded === r.code}
                aria-controls={`dept-features-${r.code}`}
                aria-label={`${expanded === r.code ? "hide" : "show"} feature list for department ${r.code}`}
              >
                {expanded === r.code ? "Hide features" : "View features"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => { setCatalogueDept(r.code); setApp("catalogue"); }}
                aria-label={`browse department ${r.code} in catalogue`}
              >
                Browse in catalogue
              </Button>
            </div>
            {expanded === r.code ? (
              <div id={`dept-features-${r.code}`} className="mt-3 rounded-md border border-zinc-800 bg-zinc-950/60">
                <div className="flex flex-wrap gap-x-3 gap-y-1 border-b border-zinc-800 px-3 py-2 text-xs" role="status">
                  <span className="text-emerald-400">{r.live} live</span>
                  <span className="text-amber-400">{r.partial} partial</span>
                  <span className="text-zinc-500">{r.planned} planned</span>
                  <span className="text-zinc-600">{r.total.toLocaleString()} total</span>
                </div>
                <ul className="max-h-64 divide-y divide-zinc-800/60 overflow-y-auto scrollbar-thin" aria-label={`feature list for department ${r.code}`}>
                  {r.feats.map((f) => (
                    <li key={f.id} className="flex items-center gap-2 px-3 py-1.5 text-xs">
                      <span className="w-14 shrink-0 font-mono text-zinc-500">{f.id}</span>
                      <span className="min-w-0 flex-1 truncate text-zinc-300">{f.name}</span>
                      <StatusBadge status={f.status} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
