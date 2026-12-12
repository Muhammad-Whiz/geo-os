"use client";

import { useEffect, useMemo, useState } from "react";
import type { CatalogFeature } from "@/lib/geo-os/catalog";

const COMPLEXITY_STYLES: Record<string, string> = {
  low: "text-emerald-300 border-emerald-800",
  medium: "text-amber-300 border-amber-800",
  high: "text-orange-300 border-orange-800",
  "very-high": "text-red-300 border-red-800",
};

export function CatalogBrowser() {
  const [features, setFeatures] = useState<CatalogFeature[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dept, setDept] = useState<string>("ALL");
  const [needle, setNeedle] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/catalog?limit=1300")
      .then(async (r) => {
        const body = (await r.json()) as {
          ok?: boolean;
          features?: CatalogFeature[];
          error?: string;
        };
        if (!r.ok || !body.ok || !body.features) {
          throw new Error(body.error ?? `catalog HTTP ${r.status}`);
        }
        return body.features;
      })
      .then((f) => {
        if (!cancelled) setFeatures(f);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const depts = useMemo(() => {
    if (!features) return [];
    return Array.from(new Set(features.map((f) => f.dept))).sort();
  }, [features]);

  const filtered = useMemo(() => {
    if (!features) return [];
    const needleLower = needle.trim().toLowerCase();
    return features.filter((f) => {
      if (dept !== "ALL" && f.dept !== dept) return false;
      if (!needleLower) return true;
      return `${f.id} ${f.name} ${f.description}`.toLowerCase().includes(needleLower);
    });
  }, [features, dept, needle]);

  return (
    <div className="rounded-lg border border-emerald-900/60 bg-[#0a100b] p-4">
      <div className="flex flex-wrap items-center gap-3 pb-3">
        <span className="text-sm font-semibold text-zinc-100">Feature catalogue of record</span>
        {features ? (
          <span className="text-xs text-zinc-400">
            {filtered.length} of {features.length} shown
          </span>
        ) : (
          <span className="text-xs text-amber-300">loading catalogue...</span>
        )}
        <select
          value={dept}
          onChange={(e) => setDept(e.target.value)}
          aria-label="Filter by department"
          className="ml-auto rounded-md border border-emerald-900/60 bg-[#070b08] px-2 py-1.5 text-xs text-zinc-200"
        >
          <option value="ALL">All departments</option>
          {depts.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <input
          value={needle}
          onChange={(e) => setNeedle(e.target.value)}
          placeholder="Search name or description"
          aria-label="Search the catalogue"
          className="w-56 rounded-md border border-emerald-900/60 bg-[#070b08] px-2 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-500"
        />
      </div>

      {error ? (
        <p className="rounded-md border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-300">
          catalogue unavailable: {error}
        </p>
      ) : null}

      {features ? (
        <div className="geo-scrollbar max-h-96 overflow-y-auto rounded-md border border-emerald-950/80">
          <ul className="divide-y divide-emerald-950/70">
            {filtered.map((f) => (
              <li key={f.id} className="px-3 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-emerald-300">{f.id}</span>
                  <span className="text-sm font-medium text-zinc-100">{f.name}</span>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[10px] uppercase tracking-wide ${
                      COMPLEXITY_STYLES[f.complexity] ?? "text-zinc-300 border-zinc-700"
                    }`}
                  >
                    {f.complexity}
                  </span>
                  <span className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-400">
                    {f.priority}
                  </span>
                  <span className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] text-zinc-400">
                    {f.provenance}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">{f.description}</p>
              </li>
            ))}
            {filtered.length === 0 ? (
              <li className="px-3 py-3 text-xs text-zinc-500">no features match the current filters</li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
