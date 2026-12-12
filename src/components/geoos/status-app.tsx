"use client";

// GEO OS Status app: honest capability board driven by the feature registry
// (static import, zero fetch for registry data), per-department progress over
// the 1,290 feature catalogue, registry health with ledger evidence lines,
// database state from /api/geoos/status, and the roadmap basis. Nothing here
// is optimistic: every planned capability is stated as planned, and every
// registry entry shows the ledger evidence backing its state.
import { useEffect, useMemo, useState } from "react";
import { Panel, Stat, StatusBadge } from "./shared-ui";
import {
  CATALOGUE_TOTAL,
  DEPARTMENTS_META,
  FEATURE_REGISTRY,
  registryByDept,
  registryCounts,
} from "@/lib/geoos/feature-registry";

type StatusBody = {
  version: string;
  db: { ok: boolean; error: string | null; projects: number; datasets: number };
  capabilities: { capability: string; surface: string; state: string }[];
  roadmapBasis: string;
};

export function StatusApp() {
  const counts = useMemo(() => registryCounts(), []);
  const byDept = useMemo(() => registryByDept(), []);
  const livePct = ((counts.live / CATALOGUE_TOTAL) * 100).toFixed(1);
  const [api, setApi] = useState<StatusBody | null>(null);
  const [apiErr, setApiErr] = useState<string | null>(null);
  const [openEvidence, setOpenEvidence] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/geoos/status")
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
        if (alive) setApi(body);
      })
      .catch((e) => {
        if (alive) setApiErr(e instanceof Error ? e.message : String(e));
      });
    return () => {
      alive = false;
    };
  }, []);

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        <Stat label="Catalogue" value={CATALOGUE_TOTAL.toLocaleString()} sub={`${DEPARTMENTS_META.length} departments`} />
        <Stat label="Live features" value={counts.live} sub={`${counts.partial} partial, ${counts.planned.toLocaleString()} planned`} />
        <Stat label="Live coverage" value={`${livePct}%`} sub={`of the ${CATALOGUE_TOTAL.toLocaleString()} feature catalogue`} />
        <Stat label="Registry entries" value={counts.entries} sub="each carries ledger evidence" />
        <Stat
          label="Database"
          value={api ? (api.db.ok ? "connected" : "not configured") : apiErr ? "unavailable" : "checking"}
          sub={api ? (api.db.ok ? `${api.db.projects} projects, ${api.db.datasets} datasets` : api.db.error ?? "DATABASE_URL missing") : (apiErr ?? "status API reading")}
        />
      </div>

      <Panel title={`Per-department progress (${DEPARTMENTS_META.length} departments, ${CATALOGUE_TOTAL.toLocaleString()} features)`}>
        <div className="max-h-96 overflow-y-auto rounded-md border border-zinc-800 scrollbar-thin">
          <table className="w-full min-w-[560px] text-sm" aria-label="per-department progress table">
            <thead className="sticky top-0 bg-zinc-900 text-xs uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-3 py-2 text-left">Dept</th>
                <th className="px-3 py-2 text-right">Target</th>
                <th className="px-3 py-2 text-right">Live</th>
                <th className="px-3 py-2 text-right">Partial</th>
                <th className="px-3 py-2 text-right">Planned</th>
                <th className="px-3 py-2 text-left">Progress</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {DEPARTMENTS_META.map((d) => {
                const r = byDept[d.code] ?? { live: 0, partial: 0 };
                const planned = d.target - r.live - r.partial;
                const liveW = (r.live / d.target) * 100;
                const partialW = (r.partial / d.target) * 100;
                return (
                  <tr key={d.code}>
                    <td className="px-3 py-2">
                      <span className="font-mono text-xs text-zinc-500">{d.code}</span>
                      <span className="ml-2 hidden text-zinc-300 md:inline">{d.name}</span>
                    </td>
                    <td className="px-3 py-2 text-right text-zinc-400">{d.target}</td>
                    <td className="px-3 py-2 text-right font-semibold text-emerald-400">{r.live}</td>
                    <td className="px-3 py-2 text-right text-amber-400">{r.partial}</td>
                    <td className="px-3 py-2 text-right text-zinc-500">{planned}</td>
                    <td className="px-3 py-2" aria-label={`${d.code} progress: ${r.live} live, ${r.partial} partial of ${d.target} features`}>
                      <div className="flex h-1.5 w-32 overflow-hidden rounded bg-zinc-800" aria-hidden="true">
                        <div className="h-full bg-emerald-500" style={{ width: `${liveW}%` }} />
                        <div className="h-full bg-amber-500" style={{ width: `${partialW}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          Bar width is computed from the real registry counts against the per-department catalogue target; targets are verified against the catalogue by scripts/verify-registry.mjs.
        </p>
      </Panel>

      <Panel title={`Registry health (${counts.entries} entries: ${counts.live} live, ${counts.partial} partial)`}>
        <p className="text-sm text-zinc-400">
          Every registry entry carries a ledger evidence line sourced from the build ledger and git history. Expand an entry to read its evidence.
        </p>
        <ul className="mt-3 grid gap-1.5" aria-label="feature registry entries">
          {FEATURE_REGISTRY.map((e) => {
            const open = openEvidence === e.id;
            return (
              <li key={e.id} className="rounded-md border border-zinc-800 bg-zinc-900/60">
                <button
                  type="button"
                  className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left hover:bg-zinc-900 focus:bg-zinc-900"
                  onClick={() => setOpenEvidence(open ? null : e.id)}
                  aria-expanded={open}
                  aria-controls={`registry-evidence-${e.id}`}
                  aria-label={`registry entry ${e.id}, ${e.status}, show evidence`}
                >
                  <StatusBadge status={e.status} />
                  <span className="font-mono text-xs text-zinc-500">{e.id}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-zinc-300">{e.tool}</span>
                  <span className="text-xs text-zinc-500">{open ? "hide evidence" : "evidence"}</span>
                </button>
                {open ? (
                  <div id={`registry-evidence-${e.id}`} className="border-t border-zinc-800 px-3 py-2 text-xs text-zinc-300">
                    <p>{e.evidence}</p>
                    {e.app ? <p className="mt-1 text-zinc-500">Surface: {e.app}</p> : null}
                    {e.gap ? <p className="mt-1 text-zinc-500">Remaining gap: {e.gap}</p> : null}
                    {e.gaps.length ? <p className="mt-1 text-zinc-600">Named spec gaps: {e.gaps.join("; ")}</p> : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-zinc-600">
          To append an entry: add one object to the entries array in src/lib/geoos/feature-registry.json, then run node scripts/geoos-live-map.mjs and node scripts/verify-registry.mjs.
        </p>
      </Panel>

      {api ? (
        <Panel title="Capability board (honest)">
          <div className="max-h-96 overflow-y-auto scrollbar-thin">
            <table className="w-full min-w-[420px] text-sm" aria-label="capability board">
              <thead className="sticky top-0 bg-zinc-900 text-xs uppercase tracking-wider text-zinc-500">
                <tr><th className="px-3 py-2 text-left">Capability</th><th className="px-3 py-2 text-left">Surface</th><th className="px-3 py-2 text-left">State</th></tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {api.capabilities.map((c) => (
                  <tr key={c.capability}>
                    <td className="px-3 py-2 text-zinc-200">{c.capability}</td>
                    <td className="px-3 py-2 text-zinc-400">{c.surface}</td>
                    <td className="px-3 py-2">
                      {c.state === "live" ? <span className="font-semibold text-emerald-400">LIVE</span> : c.state === "partial" ? <span className="text-amber-400">PARTIAL</span> : <span className="text-zinc-500">PLANNED</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : (
        <Panel title="Capability board (honest)">
          <p className="text-sm text-zinc-500">{apiErr ? `Status API unavailable: ${apiErr}. Registry sections above stay accurate without it.` : "Reading the status API..."}</p>
        </Panel>
      )}

      {api ? (
        <Panel title="Roadmap basis">
          <p className="text-sm text-zinc-300">{api.roadmapBasis}</p>
          <p className="mt-2 text-xs text-zinc-500">
            Status semantics: LIVE = the named operation works end to end on real data and was verified in the browser during this build; PARTIAL = a slice works and the missing pieces are listed on each feature; PLANNED = no working implementation, documented in the catalogue.
          </p>
        </Panel>
      ) : null}

      {api ? (
        <Panel title="Version">
          <p className="text-sm text-zinc-300">GEO-OS v{api.version} - single page operating shell at /, Next.js 16 App Router, Prisma (SQLite sandbox, Postgres production), Leaflet, Turf geodesics, proj4, mgrs, shpjs, togeojson, html2canvas-pro, geotiff.js, Open-Meteo, Nominatim, OSRM. All external services are keyless.</p>
        </Panel>
      ) : null}
    </div>
  );
}
