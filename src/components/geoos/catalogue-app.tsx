"use client";

// GEO OS Catalogue app: the full 1,290 feature master catalogue with search,
// filters and honest per-feature status (live / partial / planned) plus the
// complete research specification for every feature.
import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { FEATURE_REGISTRY } from "@/lib/geoos/feature-registry";
import { useGeoOs } from "./store";
import { DEPARTMENTS, loadCatalogue, loadLiveMap, statusFor } from "./types";
import type { CatFeature, FeatureStatus, LiveMap } from "./types";
import { StatusBadge, fmtNumber } from "./shared-ui";

const PAGE = 60;

export function CatalogueApp() {
  const catalogueDept = useGeoOs((s) => s.catalogueDept);
  const setCatalogueDept = useGeoOs((s) => s.setCatalogueDept);
  const [cat, setCat] = useState<CatFeature[] | null>(null);
  const [liveMap, setLiveMap] = useState<LiveMap | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [complexity, setComplexity] = useState("all");
  const [priority, setPriority] = useState("all");
  const [provenance, setProvenance] = useState("all");
  const [status, setStatus] = useState("all");
  const [shownState, setShownState] = useState<{ key: string; n: number }>({ key: "", n: PAGE });
  const filterKey = `${q}|${complexity}|${priority}|${provenance}|${status}|${catalogueDept ?? ""}`;
  const shown = shownState.key === filterKey ? shownState.n : PAGE;
  const [openFeature, setOpenFeature] = useState<CatFeature | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [c, lm] = await Promise.all([loadCatalogue(), loadLiveMap()]);
        if (!alive) return;
        setCat(c);
        setLiveMap(lm);
      } catch (e) {
        if (alive) setLoadErr(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const filtered = useMemo(() => {
    if (!cat || !liveMap) return [];
    const needle = q.trim().toLowerCase();
    return cat.filter((f) => {
      if (catalogueDept && f.dept !== catalogueDept) return false;
      if (needle && !(f.name.toLowerCase().includes(needle) || f.description.toLowerCase().includes(needle))) return false;
      if (complexity !== "all" && f.complexity !== complexity) return false;
      if (priority !== "all" && f.priority !== priority) return false;
      if (provenance !== "all" && f.provenance !== provenance) return false;
      if (status !== "all" && statusFor(liveMap, f.id) !== status) return false;
      return true;
    });
  }, [cat, liveMap, q, complexity, priority, provenance, status, catalogueDept]);

  const stats = useMemo(() => {
    if (!liveMap) return { live: 0, partial: 0, planned: 0 };
    let live = 0, partial = 0;
    for (const f of filtered) {
      const st = statusFor(liveMap, f.id);
      if (st === "live") live++;
      else if (st === "partial") partial++;
    }
    return { live, partial, planned: filtered.length - live - partial };
  }, [filtered, liveMap]);

  if (loadErr) {
    return <div className="rounded-md border border-rose-900 bg-rose-950/40 p-4 text-sm text-rose-200">Catalogue failed to load: {loadErr}</div>;
  }
  if (!cat || !liveMap) {
    return <div className="animate-pulse text-sm text-zinc-500">Loading the 1,290 feature catalogue...</div>;
  }

  const deptName = catalogueDept ? DEPARTMENTS.find((d) => d.code === catalogueDept)?.name : null;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="h-9 w-full max-w-md" placeholder="Search name or description" value={q} onChange={(e) => setQ(e.target.value)} aria-label="catalogue search" />
        <Select value={catalogueDept ?? "all"} onValueChange={(v) => setCatalogueDept(v === "all" ? null : v)}>
          <SelectTrigger className="h-9 w-[220px]" aria-label="department filter"><SelectValue placeholder="All departments" /></SelectTrigger>
          <SelectContent className="max-h-80">
            <SelectItem value="all">All departments</SelectItem>
            {DEPARTMENTS.map((d) => (
              <SelectItem key={d.code} value={d.code}>{d.code} - {d.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="flex h-9 overflow-hidden rounded-md border border-zinc-800 bg-zinc-900" role="group" aria-label="status filter">
          {(["all", "live", "partial", "planned"] as const).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setStatus(s)}
              className={cn(
                "h-full px-3 text-xs transition-colors",
                status === s ? "bg-zinc-800 font-semibold text-zinc-100" : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200",
              )}
            >
              {s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1)}
            </button>
          ))}
        </div>
        <Select value={complexity} onValueChange={setComplexity}>
          <SelectTrigger className="h-9 w-[130px]" aria-label="complexity filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">any complexity</SelectItem>
            <SelectItem value="low">low</SelectItem>
            <SelectItem value="medium">medium</SelectItem>
            <SelectItem value="high">high</SelectItem>
            <SelectItem value="very-high">very high</SelectItem>
          </SelectContent>
        </Select>
        <Select value={priority} onValueChange={setPriority}>
          <SelectTrigger className="h-9 w-[110px]" aria-label="priority filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">any priority</SelectItem>
            <SelectItem value="P0">P0</SelectItem>
            <SelectItem value="P1">P1</SelectItem>
            <SelectItem value="P2">P2</SelectItem>
            <SelectItem value="P3">P3</SelectItem>
          </SelectContent>
        </Select>
        <Select value={provenance} onValueChange={setProvenance}>
          <SelectTrigger className="h-9 w-[150px]" aria-label="provenance filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">any provenance</SelectItem>
            <SelectItem value="existing-industry">existing-industry</SelectItem>
            <SelectItem value="hybrid">hybrid</SelectItem>
            <SelectItem value="proposed">proposed</SelectItem>
          </SelectContent>
        </Select>
        {deptName ? (
          <Button size="sm" variant="ghost" onClick={() => setCatalogueDept(null)}>Clear department</Button>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-3 text-sm text-zinc-400" role="status">
        <span><span className="font-semibold text-zinc-100">{filtered.length.toLocaleString()}</span> features shown</span>
        <span className="text-emerald-400">{stats.live} live</span>
        <span className="text-amber-400">{stats.partial} partial</span>
        <span className="text-zinc-500">{stats.planned} planned</span>
        <span className="text-xs text-zinc-600">live = core operation working and browser verified; partial = a slice works, named operation not fully available; planned = roadmap</span>
      </div>

      <div className="max-h-[calc(100vh-360px)] min-h-[300px] overflow-y-auto rounded-lg border border-zinc-800 scrollbar-thin">
        <ul className="divide-y divide-zinc-800/60">
          {filtered.slice(0, shown).map((f) => (
            <li key={f.id}>
              <button
                type="button"
                className="flex w-full flex-wrap items-center gap-3 px-4 py-2.5 text-left hover:bg-zinc-900/70 focus:bg-zinc-900"
                onClick={() => setOpenFeature(f)}
                aria-label={`open feature ${f.id} ${f.name}`}
              >
                <span className="w-16 shrink-0 font-mono text-xs text-zinc-500">{f.id}</span>
                <span className="min-w-0 flex-1 truncate text-sm text-zinc-200">{f.name}</span>
                <span className="hidden shrink-0 text-xs text-zinc-500 md:inline">{f.complexity} / {f.priority}</span>
                <StatusBadge status={statusFor(liveMap, f.id)} />
              </button>
            </li>
          ))}
        </ul>
        {filtered.length > shown ? (
          <div className="p-3 text-center">
            <Button variant="outline" size="sm" onClick={() => setShownState({ key: filterKey, n: shown + PAGE })}>
              Load 60 more ({filtered.length - shown} remaining)
            </Button>
          </div>
        ) : null}
        {filtered.length === 0 ? <div className="p-6 text-center text-sm text-zinc-500">No features match the current filters.</div> : null}
      </div>

      <Dialog open={openFeature !== null} onOpenChange={(v) => !v && setOpenFeature(null)}>
        <DialogContent aria-describedby={undefined} className="max-h-[85vh] max-w-2xl overflow-y-auto border-zinc-700 bg-zinc-950">
          {openFeature && liveMap ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-3 text-lg">
                  <span className="font-mono text-sm text-zinc-500">{openFeature.id}</span>
                  {openFeature.name}
                  <StatusBadge status={statusFor(liveMap, openFeature.id)} />
                </DialogTitle>
              </DialogHeader>
              <FeatureDetail feature={openFeature} liveMap={liveMap} />
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FeatureDetail({ feature, liveMap }: { feature: CatFeature; liveMap: LiveMap }) {
  const status = statusFor(liveMap, feature.id);
  const entry = liveMap.live[feature.id] ?? liveMap.partial[feature.id];
  const reg = FEATURE_REGISTRY.find((r) => r.id === feature.id);
  const dept = DEPARTMENTS.find((d) => d.code === feature.dept);
  return (
    <div className="grid gap-4 text-sm">
      <div className="grid gap-2 text-zinc-300">
        <p>{feature.description}</p>
        <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
          <div className="text-xs uppercase tracking-wider text-zinc-500">User problem</div>
          <p className="mt-1 text-zinc-300">{feature.user_problem}</p>
        </div>
        <div className="text-zinc-400"><span className="text-zinc-500">Target user: </span>{feature.target_user}</div>
      </div>
      <div className="grid grid-cols-2 gap-2 text-xs md:grid-cols-4">
        <div className="rounded border border-zinc-800 p-2"><span className="text-zinc-500">Department</span><div className="text-zinc-200">{feature.dept} - {dept?.name}</div></div>
        <div className="rounded border border-zinc-800 p-2"><span className="text-zinc-500">Complexity</span><div className="text-zinc-200">{feature.complexity}</div></div>
        <div className="rounded border border-zinc-800 p-2"><span className="text-zinc-500">Priority</span><div className="text-zinc-200">{feature.priority}</div></div>
        <div className="rounded border border-zinc-800 p-2"><span className="text-zinc-500">Provenance</span><div className="text-zinc-200">{feature.provenance}</div></div>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider text-zinc-500">Required technical components</div>
        <ul className="mt-1 list-inside list-disc text-zinc-300">
          {feature.components.map((c) => <li key={c}>{c}</li>)}
        </ul>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider text-zinc-500">Dependencies</div>
        <div className="mt-1 text-zinc-300">{feature.dependencies.length ? feature.dependencies.join(", ") : "none listed"}</div>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider text-zinc-500">Commercial potential</div>
        <p className="mt-1 text-zinc-300">{feature.commercial}</p>
      </div>
      <div>
        <div className="text-xs uppercase tracking-wider text-zinc-500">Testing and validation requirements</div>
        <p className="mt-1 text-zinc-300">{feature.testing}</p>
      </div>
      <div className={status === "live" ? "rounded-md border border-emerald-800 bg-emerald-950/40 p-3" : status === "partial" ? "rounded-md border border-amber-800 bg-amber-950/40 p-3" : "rounded-md border border-zinc-800 bg-zinc-900 p-3"}>
        <div className="text-xs uppercase tracking-wider text-zinc-500">Status in this build</div>
        {status === "live" ? (
          <>
            <p className="mt-1 text-emerald-200">LIVE: {entry?.tool}</p>
            {entry?.note ? <p className="mt-1 text-xs text-emerald-300/80">{entry.note}</p> : null}
            <p className="mt-1 text-xs text-zinc-400">Spec gaps (roadmap): {(entry as { gaps?: string[] })?.gaps?.join("; ") ?? "none listed"}</p>
          </>
        ) : status === "partial" ? (
          <>
            <p className="mt-1 text-amber-200">PARTIAL: {entry?.tool}</p>
            <p className="mt-1 text-xs text-zinc-400">Missing: {entry?.gaps.join("; ")}</p>
          </>
        ) : (
          <p className="mt-1 text-zinc-400">PLANNED: documented in the catalogue and scheduled through the implementation roadmap phases. No working implementation claims are made for this feature in the current build.</p>
        )}
        {reg ? (
          <div className="mt-2 rounded border border-zinc-800 bg-zinc-900/60 p-2">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Registry evidence</div>
            <p className="mt-1 text-xs text-zinc-300">{reg.evidence}</p>
            {reg.app ? <p className="mt-1 text-xs text-zinc-500">Surface: {reg.app}</p> : null}
            {reg.gap ? <p className="mt-1 text-xs text-zinc-500">Remaining gap: {reg.gap}</p> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
