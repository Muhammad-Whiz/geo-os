"use client";

// GEO OS Status app: honest capability board, catalogue coverage, database
// state, and the roadmap basis. Nothing here is optimistic: every planned
// capability is stated as planned.
import { useEffect, useState } from "react";
import { Panel, Stat } from "./shared-ui";

type StatusBody = {
  version: string;
  catalogue: { features: number; departments: number; live: number; partial: number; planned: number };
  coveragePct: number;
  db: { ok: boolean; error: string | null; projects: number; datasets: number };
  capabilities: { capability: string; surface: string; state: string }[];
  roadmapBasis: string;
};

export function StatusApp() {
  const [s, setS] = useState<StatusBody | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/geoos/status")
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
        setS(body);
      })
      .catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  }, []);

  if (err) return <div className="rounded-md border border-rose-900 bg-rose-950/40 p-4 text-sm text-rose-200">Status failed to load: {err}</div>;
  if (!s) return <p className="animate-pulse text-sm text-zinc-500">Reading system status...</p>;

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Catalogue" value={s.catalogue.features.toLocaleString()} sub={`${s.catalogue.departments} departments`} />
        <Stat label="Live features" value={s.catalogue.live} sub={`${s.catalogue.partial} partial, ${s.catalogue.planned.toLocaleString()} planned`} />
        <Stat label="Live coverage" value={`${s.coveragePct}%`} sub="of the 1,290 feature catalogue" />
        <Stat label="Database" value={s.db.ok ? "connected" : "not configured"} sub={s.db.ok ? `${s.db.projects} projects, ${s.db.datasets} datasets` : s.db.error ?? "DATABASE_URL missing"} />
      </div>

      <Panel title="Capability board (honest)">
        <div className="max-h-96 overflow-y-auto scrollbar-thin">
          <table className="w-full text-sm" aria-label="capability board">
            <thead className="sticky top-0 bg-zinc-900 text-xs uppercase tracking-wider text-zinc-500">
              <tr><th className="px-3 py-2 text-left">Capability</th><th className="px-3 py-2 text-left">Surface</th><th className="px-3 py-2 text-left">State</th></tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {s.capabilities.map((c) => (
                <tr key={c.capability}>
                  <td className="px-3 py-2 text-zinc-200">{c.capability}</td>
                  <td className="px-3 py-2 text-zinc-400">{c.surface}</td>
                  <td className="px-3 py-2">
                    {c.state === "live" ? <span className="font-semibold text-emerald-400">LIVE</span> : <span className="text-zinc-500">PLANNED</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Roadmap basis">
        <p className="text-sm text-zinc-300">{s.roadmapBasis}</p>
        <p className="mt-2 text-xs text-zinc-500">
          Status semantics: LIVE = the named operation works end to end on real data and was verified in the browser during this build; PARTIAL = a slice works and the missing pieces are listed on each feature; PLANNED = no working implementation, documented in the catalogue.
        </p>
      </Panel>

      <Panel title="Version">
        <p className="text-sm text-zinc-300">GEO-OS v{s.version} - single page operating shell at /, Next.js 16 App Router, Prisma (SQLite sandbox, Postgres production), Leaflet, Turf geodesics, proj4, mgrs, shpjs, togeojson, html2canvas-pro, Open-Meteo, Nominatim, OSRM. All external services are keyless.</p>
      </Panel>
    </div>
  );
}
