import { catalogStats } from "@/lib/geo-os/catalog";
import { CRS_REGISTRY, verifyKnownAnswers } from "@/lib/geo-os/crs";
import { OsMapCanvas } from "@/components/geo/os-map-canvas";
import { CatalogBrowser } from "@/components/geo/catalog-browser";

const PHASES: { id: string; label: string; state: "done" | "active" | "queued" }[] = [
  { id: "Phase 0", label: "Earth Commons audit (what exists, counted not estimated)", state: "done" },
  { id: "Phase 1", label: "Shared geospatial core: canvas, CRS, caching, ingestion, models", state: "active" },
  { id: "Phase 2", label: "GEO-OS foundation: identity, workspace, project, dataset model", state: "queued" },
  { id: "Phase 3", label: "Professional GIS and surveying", state: "queued" },
  { id: "Phase 4", label: "Topography, remote sensing and terrain", state: "queued" },
  { id: "Phase 5", label: "3D, digital twins and advanced processing", state: "queued" },
  { id: "Phase 6", label: "Industry modules (agriculture, civil, planning, marine and more)", state: "queued" },
  { id: "Phase 7", label: "Geospatial AI", state: "queued" },
  { id: "Phase 8", label: "Enterprise, collaboration and marketplace", state: "queued" },
  { id: "Phase 9", label: "Advanced research and standards", state: "queued" },
];

const STATE_STYLES = {
  done: "text-emerald-300 border-emerald-800",
  active: "text-amber-300 border-amber-800",
  queued: "text-zinc-400 border-zinc-700",
} as const;

export default function Home() {
  const stats = catalogStats();
  const fixtures = verifyKnownAnswers();
  const p = stats.provenance;
  const pr = stats.priority;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-emerald-950/80 bg-[#070b08]/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <span className="font-mono text-lg font-bold tracking-widest text-emerald-300">GEO-OS</span>
          <span className="hidden text-xs text-zinc-500 sm:inline">the professional geospatial operating system</span>
          <span className="ml-auto rounded-full border border-amber-800 bg-amber-950/30 px-3 py-1 text-xs text-amber-300">
            build loop: automated, hourly
          </span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16">
        <section className="geo-grid mt-8 rounded-xl border border-emerald-900/50 p-6 sm:p-10">
          <p className="font-mono text-xs uppercase tracking-widest text-emerald-400">
            26 departments, one workspace
          </p>
          <h1 className="mt-3 text-3xl font-bold leading-tight text-zinc-50 sm:text-5xl">
            The professional geospatial operating system
          </h1>
          <p className="mt-4 max-w-3xl text-sm leading-relaxed text-zinc-400 sm:text-base">
            GIS, land surveying, topography, cartography, remote sensing, drone mapping, 3D, hydrology,
            field operations and every other geospatial discipline, built on one shared open core.
            The engineering scope below is not a slogan: it is the catalogue of record, machine-validated,
            every entry carrying dependencies, provenance, complexity, priority and a test requirement.
          </p>
          <div className="mt-6 flex flex-wrap gap-2.5">
            {[
              `${stats.total} features specified`,
              `${stats.departments} departments A to Z`,
              `${pr.P0 ?? 0} P0 core features`,
              `${p["existing-industry"] ?? 0} documented in industry, ${p.hybrid ?? 0} hybrid, ${p.proposed ?? 0} proposed`,
            ].map((chip) => (
              <span
                key={chip}
                className="rounded-full border border-emerald-900/70 bg-[#0a100b] px-3.5 py-1.5 text-xs text-emerald-200"
              >
                {chip}
              </span>
            ))}
          </div>
        </section>

        <section className="mt-10">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-xl font-semibold text-zinc-100">Live system core</h2>
            <span className="text-xs text-zinc-500">Phase 1, first cut: real code, real data, keyless</span>
          </div>
          <div className="mt-4">
            <OsMapCanvas />
          </div>
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-emerald-900/60 bg-[#0a100b] p-4">
              <h3 className="text-sm font-semibold text-zinc-100">CRS service</h3>
              <p className="mt-1 text-xs text-zinc-400">
                Constrained registry, explicit definitions with provenance, on the fly transforms with
                measured round trip error. Registered codes today:
              </p>
              <ul className="mt-2 space-y-1">
                {Object.values(CRS_REGISTRY).map((c) => (
                  <li key={c.code} className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="font-mono text-emerald-300">{c.code}</span>
                    <span className="text-zinc-300">{c.name}</span>
                    <span className="text-zinc-500">{c.units}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg border border-emerald-900/60 bg-[#0a100b] p-4">
              <h3 className="text-sm font-semibold text-zinc-100">Known answer verification</h3>
              <p
                className={`mt-1 text-xs ${fixtures.passed ? "text-emerald-300" : "text-red-300"}`}
              >
                {fixtures.passed
                  ? `all ${fixtures.checks.length} fixture checks pass (measured at render time)`
                  : "fixture failures present, listed verbatim in /api/health"}
              </p>
              <ul className="geo-scrollbar mt-2 max-h-40 space-y-1 overflow-y-auto">
                {fixtures.checks.map((c) => (
                  <li key={c.name} className="text-xs text-zinc-400">
                    <span className={c.pass ? "text-emerald-400" : "text-red-400"}>{c.pass ? "pass" : "fail"}</span>{" "}
                    {c.name}: measured {c.measured} (expected {c.expected})
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="mt-10">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-xl font-semibold text-zinc-100">Browse the catalogue of record</h2>
            <span className="text-xs text-zinc-500">served live from /api/catalog, the same data the roadmap consumes</span>
          </div>
          <div className="mt-4">
            <CatalogBrowser />
          </div>
        </section>

        <section className="mt-10">
          <h2 className="text-xl font-semibold text-zinc-100">Build program</h2>
          <p className="mt-1 text-xs text-zinc-500">
            Sequenced, gated phases from the implementation roadmap. A phase that fails its gate does not
            open the next one.
          </p>
          <ul className="mt-4 grid gap-2.5 sm:grid-cols-2">
            {PHASES.map((phase) => (
              <li
                key={phase.id}
                className={`rounded-lg border bg-[#0a100b] px-4 py-3 ${STATE_STYLES[phase.state]}`}
              >
                <span className="font-mono text-xs">{phase.id}</span>
                <span className="ml-2 text-xs uppercase tracking-wide">
                  {phase.state === "done" ? "complete" : phase.state === "active" ? "in progress" : "queued"}
                </span>
                <p className="mt-1 text-sm text-zinc-200">{phase.label}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-10 rounded-xl border border-emerald-900/50 bg-[#0a100b] p-6">
          <h2 className="text-lg font-semibold text-zinc-100">What this deploy honestly is</h2>
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">
            Phase 1 first cut, shipped and deployed: a keyless map canvas with OpenStreetMap raster tiles and
            Natural Earth context, a CRS service whose fixture suite runs server side with measured errors,
            RFC 7946 GeoJSON ingestion validation with exact failure paths and rate limiting, the shared data
            models for Phase 2 persistence, and the full {stats.total} feature catalogue served through the
            API. Persistence, workspaces, surveying tools and the professional modules arrive in the phases
            above, each behind its acceptance criteria. No capability on this page is claimed beyond what the
            API demonstrates.
          </p>
          <p className="mt-3 text-xs text-zinc-500">
            API surface: /api/health, /api/catalog, /api/geo/transform, /api/geo/ingest. Basemap tiles
            (c) OpenStreetMap contributors. Vector context: Natural Earth, public domain.
          </p>
        </section>
      </main>

      <footer className="mt-auto border-t border-emerald-950/80 bg-[#060a07]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-zinc-500">
          <span>
            Built by{" "}
            <a
              href="https://muhammadwhiz.vercel.app"
              target="_blank"
              rel="noreferrer"
              className="text-emerald-300 hover:text-emerald-200"
            >
              MuhammadWhiz
            </a>
          </span>
          <span>
            catalogue of record: {stats.total} features, {stats.departments} departments, {pr.P0 ?? 0} P0
          </span>
        </div>
      </footer>
    </div>
  );
}
