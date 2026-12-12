"use client";

// GEO OS Help app: real product documentation served from
// public/geoos/help-content.json (same source as /api/geoos/help). Sections:
// getting started, per-app guides, a searchable API reference with copyable
// curl examples, data format tables, honest limitations, and a live registry
// snapshot computed from the feature registry (static import, read-only).
import { useMemo, useState } from "react";
import { Check, Copy, ExternalLink, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { HELP_CONTENT, HELP_SECTIONS, searchHelp } from "@/lib/geoos/help";
import type { HelpApiDoc, HelpSearchHit } from "@/lib/geoos/help";
import { CATALOGUE_TOTAL, FEATURE_REGISTRY, registryCounts } from "@/lib/geoos/feature-registry";
import { useGeoOs } from "./store";

type JsonSectionKey = (typeof HELP_SECTIONS)[number]["key"];
type SectionKey = JsonSectionKey | "registry";

const NAV: { key: SectionKey; title: string }[] = [...HELP_SECTIONS, { key: "registry", title: "Registry snapshot" }];

const METHOD_STYLES: Record<string, string> = {
  GET: "border-emerald-800 bg-emerald-950/50 text-emerald-300",
  POST: "border-amber-800 bg-amber-950/50 text-amber-300",
  PATCH: "border-sky-800 bg-sky-950/50 text-sky-300",
  DELETE: "border-red-800 bg-red-950/50 text-red-300",
};

async function copyWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the textarea path
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

function StatusChip({ status }: { status: string }) {
  const live = status === "live";
  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${live ? "border-emerald-800 bg-emerald-950/50 text-emerald-300" : "border-amber-800 bg-amber-950/50 text-amber-300"}`}
    >
      {status}
    </span>
  );
}

function CurlBlock({ example, label }: { example: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-[11px] uppercase tracking-wide text-zinc-500">curl example</span>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-7 gap-1.5 border-zinc-800 px-2 text-xs text-zinc-300 hover:border-emerald-700 hover:text-emerald-300"
          aria-label={`Copy curl example for ${label}`}
          onClick={async () => {
            const ok = await copyWithFallback(example);
            if (ok) {
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            }
          }}
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre className="overflow-x-auto rounded-md border border-zinc-800 bg-zinc-950 p-2.5 font-mono text-[11px] leading-relaxed text-zinc-300" aria-label={`curl example for ${label}`}>
        {example}
      </pre>
    </div>
  );
}

function ApiRow({ api }: { api: HelpApiDoc }) {
  const [open, setOpen] = useState(false);
  const label = `${api.method} ${api.path}`;
  return (
    <li className="border-b border-zinc-800/70 last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-2 px-3 py-2.5 text-left hover:bg-zinc-900/60"
      >
        <span className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] ${METHOD_STYLES[api.method] ?? "border-zinc-700 text-zinc-300"}`}>
          {api.method}
        </span>
        <code className="min-w-0 break-all font-mono text-xs text-zinc-200">{api.path}</code>
        <span className="ml-auto hidden truncate text-xs text-zinc-500 sm:block sm:max-w-[40%]">{api.summary}</span>
      </button>
      {open ? (
        <div className="space-y-3 border-t border-zinc-800/70 bg-zinc-950/60 px-3 py-3 text-xs text-zinc-400">
          <p className="text-zinc-300">{api.summary}</p>
          {api.params.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[320px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-800 text-[10px] uppercase tracking-wide text-zinc-500">
                    <th className="py-1.5 pr-3 font-medium">Param</th>
                    <th className="py-1.5 pr-3 font-medium">In</th>
                    <th className="py-1.5 pr-3 font-medium">Required</th>
                    <th className="py-1.5 font-medium">Description</th>
                  </tr>
                </thead>
                <tbody>
                  {api.params.map((p) => (
                    <tr key={p.name} className="border-b border-zinc-800/60 last:border-b-0">
                      <td className="py-1.5 pr-3 font-mono text-zinc-200">{p.name}</td>
                      <td className="py-1.5 pr-3">{p.in}</td>
                      <td className="py-1.5 pr-3">{p.required ? "yes" : "no"}</td>
                      <td className="py-1.5">{p.description}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p>No parameters.</p>
          )}
          <div>
            <span className="mb-1 block text-[11px] uppercase tracking-wide text-zinc-500">response</span>
            <pre className="overflow-x-auto rounded-md border border-zinc-800 bg-zinc-950 p-2.5 font-mono text-[11px] leading-relaxed text-zinc-300">{api.response}</pre>
          </div>
          <CurlBlock example={api.example} label={label} />
        </div>
      ) : null}
    </li>
  );
}

function Highlight({ text, tokens }: { text: string; tokens: string[] }) {
  if (!tokens.length) return <>{text}</>;
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = text.split(re);
  return (
    <>
      {parts.map((part, i) =>
        tokens.some((t) => part.toLowerCase() === t) ? (
          <mark key={i} className="rounded-sm bg-emerald-950/70 px-0.5 text-emerald-300">
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        ),
      )}
    </>
  );
}

function SearchResults({ query, hits, onOpenSection }: { query: string; hits: HelpSearchHit[]; onOpenSection: (k: SectionKey) => void }) {
  return (
    <div className="space-y-3" aria-label="Help search results">
      <p className="text-xs text-zinc-500" role="status">
        {hits.length} {hits.length === 1 ? "result" : "results"} for <span className="text-zinc-300">{query}</span> across titles, paths and bodies
      </p>
      {hits.length === 0 ? (
        <p className="rounded-md border border-zinc-800 bg-zinc-900 p-4 text-sm text-zinc-400">
          Nothing matched. Try an app name (export, raster, terrain), an endpoint path (/api/geoos/export), or a format (geotiff, gpx).
        </p>
      ) : (
        <ul className="grid gap-2">
          {hits.map((h) => (
            <li key={`${h.section}:${h.id}`}>
              <button
                type="button"
                onClick={() => onOpenSection(h.section as SectionKey)}
                className="w-full rounded-md border border-zinc-800 bg-zinc-900 p-3 text-left transition-colors hover:border-emerald-800 hover:bg-zinc-900/80"
                aria-label={`Open ${h.title} in ${h.sectionTitle}`}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">{h.sectionTitle}</span>
                  <span className="text-sm font-medium text-zinc-100">
                    <Highlight text={h.title} tokens={h.matched} />
                  </span>
                  {h.path ? <code className="font-mono text-[11px] text-zinc-500">{h.path}</code> : null}
                  <span className="ml-auto text-[10px] text-zinc-600">score {h.score}</span>
                </div>
                <p className="mt-1.5 line-clamp-2 text-xs text-zinc-400">
                  <Highlight text={h.snippet} tokens={h.matched} />
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function GettingStarted() {
  const s = HELP_CONTENT.sections["getting-started"];
  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-400">{s.intro}</p>
      <ol className="grid gap-2">
        {s.steps.map((step) => (
          <li key={step.n} className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-emerald-800 bg-emerald-950/50 text-xs font-semibold text-emerald-300" aria-hidden="true">
                {step.n}
              </span>
              <h3 className="text-sm font-medium text-zinc-100">{step.title}</h3>
              <code className="rounded border border-zinc-700 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">{step.app}</code>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">{step.body}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}

function AppsSection() {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {HELP_CONTENT.sections.apps.map((app) => (
        <article key={app.id} className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-zinc-100">{app.name}</h3>
            <code className="rounded border border-zinc-700 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">{app.id}</code>
            <StatusChip status={app.status} />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-zinc-400">{app.what}</p>
          {app.workflows.length ? (
            <div className="mt-2">
              <span className="text-[11px] uppercase tracking-wide text-zinc-500">key workflows</span>
              <ul className="mt-1 grid gap-1">
                {app.workflows.map((w) => (
                  <li key={w} className="flex gap-1.5 text-xs text-zinc-300">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
                    {w}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {app.tips.length ? (
            <div className="mt-2">
              <span className="text-[11px] uppercase tracking-wide text-zinc-500">tips</span>
              <ul className="mt-1 grid gap-1">
                {app.tips.map((t) => (
                  <li key={t} className="text-xs text-zinc-400">
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </article>
      ))}
    </div>
  );
}

function ApiSection() {
  const [subQ, setSubQ] = useState("");
  const entries = useMemo(() => {
    const q = subQ.trim().toLowerCase();
    if (!q) return HELP_CONTENT.sections.api;
    return HELP_CONTENT.sections.api.filter((a) => `${a.method} ${a.path} ${a.summary}`.toLowerCase().includes(q));
  }, [subQ]);
  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-400">
        All {HELP_CONTENT.sections.api.length} documented endpoints across 14 paths, read from the shipped route handlers. Click a row for parameters, the response shape and a copyable curl example. Errors always carry the verbatim reason in an {"{ error }"} body.
      </p>
      <div className="relative max-w-sm">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
        <Input
          value={subQ}
          onChange={(e) => setSubQ(e.target.value)}
          placeholder="Filter endpoints (export, terrain, reports...)"
          aria-label="Filter API reference"
          className="border-zinc-800 bg-zinc-900 pl-8 text-sm text-zinc-100 placeholder:text-zinc-500"
        />
      </div>
      <p className="text-xs text-zinc-500" role="status">
        showing {entries.length} of {HELP_CONTENT.sections.api.length} endpoints
      </p>
      <ul className="overflow-hidden rounded-md border border-zinc-800 bg-zinc-900">
        {entries.map((api) => (
          <ApiRow key={api.id} api={api} />
        ))}
      </ul>
      {entries.length === 0 ? <p className="rounded-md border border-zinc-800 bg-zinc-900 p-3 text-sm text-zinc-400">No endpoint matches that filter.</p> : null}
    </div>
  );
}

function FormatsSection() {
  const f = HELP_CONTENT.sections["data-formats"];
  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-sm font-semibold text-zinc-100">Import formats ({f.import.length})</h3>
        <div className="mt-2 overflow-x-auto rounded-md border border-zinc-800">
          <table className="w-full min-w-[420px] border-collapse text-left text-xs">
            <thead className="bg-zinc-900">
              <tr className="text-[10px] uppercase tracking-wide text-zinc-500">
                <th className="px-3 py-2 font-medium">Format</th>
                <th className="px-3 py-2 font-medium">Kind</th>
                <th className="px-3 py-2 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody>
              {f.import.map((row) => (
                <tr key={row.format} className="border-t border-zinc-800/70">
                  <td className="px-3 py-2 font-mono text-zinc-200">{row.format}</td>
                  <td className="px-3 py-2 text-zinc-400">{row.kind}</td>
                  <td className="px-3 py-2 text-zinc-400">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div>
        <h3 className="text-sm font-semibold text-zinc-100">Export formats ({f.export.length})</h3>
        <div className="mt-2 overflow-x-auto rounded-md border border-zinc-800">
          <table className="w-full min-w-[460px] border-collapse text-left text-xs">
            <thead className="bg-zinc-900">
              <tr className="text-[10px] uppercase tracking-wide text-zinc-500">
                <th className="px-3 py-2 font-medium">Format</th>
                <th className="px-3 py-2 font-medium">File</th>
                <th className="px-3 py-2 font-medium">Content type</th>
                <th className="px-3 py-2 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody>
              {f.export.map((row) => (
                <tr key={row.format} className="border-t border-zinc-800/70">
                  <td className="px-3 py-2 font-mono text-zinc-200">{row.format}</td>
                  <td className="px-3 py-2 font-mono text-zinc-400">.{row.extension}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-zinc-400">{row.contentType}</td>
                  <td className="px-3 py-2 text-zinc-400">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <ul className="grid gap-1.5 rounded-md border border-amber-900/60 bg-amber-950/20 p-3">
        {f.notes.map((n) => (
          <li key={n.slice(0, 48)} className="text-xs leading-relaxed text-amber-200/90">
            {n}
          </li>
        ))}
      </ul>
    </div>
  );
}

function KeyboardAndTips() {
  const kt = HELP_CONTENT.sections["keyboard-and-tips"];
  return (
    <div className="space-y-4">
      <div className="overflow-x-auto rounded-md border border-zinc-800">
        <table className="w-full min-w-[320px] border-collapse text-left text-xs">
          <thead className="bg-zinc-900">
            <tr className="text-[10px] uppercase tracking-wide text-zinc-500">
              <th className="px-3 py-2 font-medium">Keys</th>
              <th className="px-3 py-2 font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {kt.keyboard.map((row) => (
              <tr key={row.keys} className="border-t border-zinc-800/70">
                <td className="px-3 py-2 font-mono text-zinc-200">{row.keys}</td>
                <td className="px-3 py-2 text-zinc-400">{row.action}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="rounded-md border border-zinc-800 bg-zinc-900 p-3 text-xs leading-relaxed text-zinc-400">{kt.keyboardNote}</p>
      <div className="grid gap-2 md:grid-cols-2">
        {kt.tips.map((tip) => (
          <article key={tip.tip} className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
            <h3 className="text-xs font-semibold text-zinc-100">{tip.tip}</h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">{tip.detail}</p>
          </article>
        ))}
      </div>
    </div>
  );
}

function LimitationsSection() {
  return (
    <div className="grid gap-2">
      {HELP_CONTENT.sections.limitations.map((lim) => (
        <article key={lim.title} className="rounded-md border border-amber-900/60 bg-amber-950/20 p-3">
          <h3 className="text-sm font-semibold text-amber-200">{lim.title}</h3>
          <p className="mt-1 text-xs leading-relaxed text-amber-100/80">{lim.detail}</p>
        </article>
      ))}
    </div>
  );
}

function RegistrySnapshot() {
  const setApp = useGeoOs((s) => s.setApp);
  const counts = useMemo(() => registryCounts(), []);
  const liveSample = useMemo(() => FEATURE_REGISTRY.filter((e) => e.status === "live").slice(0, 6), []);
  const partialSample = useMemo(() => FEATURE_REGISTRY.filter((e) => e.status === "partial").slice(0, 3), []);
  const livePct = ((counts.live / CATALOGUE_TOTAL) * 100).toFixed(1);
  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-400">
        Live snapshot computed from src/lib/geoos/feature-registry.ts (read-only import), the same source the Status app and the footer use. The full 1,290 feature catalogue defines planned work across 26 departments.
      </p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-md border border-emerald-800 bg-emerald-950/40 p-3">
          <span className="block text-[10px] uppercase tracking-wide text-emerald-400">live</span>
          <span className="text-xl font-bold tabular-nums text-emerald-300">{counts.live}</span>
          <span className="block text-[10px] text-emerald-500/80">{livePct}% of catalogue</span>
        </div>
        <div className="rounded-md border border-amber-800 bg-amber-950/40 p-3">
          <span className="block text-[10px] uppercase tracking-wide text-amber-400">partial</span>
          <span className="text-xl font-bold tabular-nums text-amber-300">{counts.partial}</span>
          <span className="block text-[10px] text-amber-500/80">shipped with named gaps</span>
        </div>
        <div className="rounded-md border border-zinc-700 bg-zinc-900 p-3">
          <span className="block text-[10px] uppercase tracking-wide text-zinc-400">planned</span>
          <span className="text-xl font-bold tabular-nums text-zinc-200">{counts.planned}</span>
          <span className="block text-[10px] text-zinc-500">stated as planned, honestly</span>
        </div>
        <div className="rounded-md border border-zinc-700 bg-zinc-900 p-3">
          <span className="block text-[10px] uppercase tracking-wide text-zinc-400">registry entries</span>
          <span className="text-xl font-bold tabular-nums text-zinc-200">{counts.entries}</span>
          <span className="block text-[10px] text-zinc-500">ledger evidence per entry</span>
        </div>
      </div>
      <div className="rounded-md border border-zinc-800 bg-zinc-900 p-3">
        <span className="text-[11px] uppercase tracking-wide text-zinc-500">sample live entries</span>
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {liveSample.map((e) => (
            <li key={e.id}>
              <code className="rounded border border-emerald-800 bg-emerald-950/40 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300">{e.id}</code>
            </li>
          ))}
        </ul>
        <span className="mt-2.5 block text-[11px] uppercase tracking-wide text-zinc-500">sample partial entries</span>
        <ul className="mt-1.5 flex flex-wrap gap-1.5">
          {partialSample.map((e) => (
            <li key={e.id}>
              <code className="rounded border border-amber-800 bg-amber-950/40 px-1.5 py-0.5 font-mono text-[11px] text-amber-300">{e.id}</code>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          className="gap-1.5 bg-emerald-600 text-white hover:bg-emerald-500"
          onClick={() => setApp("status")}
          aria-label="Open the Status app for the full registry table"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          Open Status for the full table
        </Button>
        <span className="text-xs text-zinc-500">Registry source: src/lib/geoos/feature-registry.json</span>
      </div>
    </div>
  );
}

export function HelpApp() {
  const [query, setQuery] = useState("");
  const [section, setSection] = useState<SectionKey>("getting-started");
  const trimmed = query.trim();
  const hits = useMemo(() => (trimmed.length >= 2 ? searchHelp(trimmed) : []), [trimmed]);
  const searching = trimmed.length >= 2;

  const openSection = (k: SectionKey) => {
    setSection(k);
    setQuery("");
  };

  return (
    <section aria-label="Help" className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">Help</h2>
          <p className="text-xs text-zinc-500">
            {HELP_CONTENT.product} {HELP_CONTENT.productVersion} documentation, written from the shipped source
          </p>
        </div>
        <div className="relative w-full sm:max-w-md">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search the docs: apps, endpoints, formats..."
            aria-label="Search help content"
            className="border-zinc-800 bg-zinc-900 pl-8 text-sm text-zinc-100 placeholder:text-zinc-500"
          />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[200px_minmax(0,1fr)]">
        <nav aria-label="Help sections" className="min-w-0">
          <ul className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-thin lg:flex-col lg:overflow-visible lg:pb-0">
            {NAV.map((s) => {
              const active = !searching && section === s.key;
              return (
                <li key={s.key} className="shrink-0 lg:shrink">
                  <button
                    type="button"
                    onClick={() => openSection(s.key)}
                    aria-current={active ? "true" : undefined}
                    className={`w-full whitespace-nowrap rounded-md border px-3 py-2 text-left text-xs transition-colors lg:whitespace-normal ${
                      active
                        ? "border-emerald-800 bg-emerald-950/60 text-emerald-300"
                        : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                    }`}
                  >
                    {s.title}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="min-w-0">
          {searching ? (
            <SearchResults query={trimmed} hits={hits} onOpenSection={openSection} />
          ) : section === "getting-started" ? (
            <GettingStarted />
          ) : section === "apps" ? (
            <AppsSection />
          ) : section === "api" ? (
            <ApiSection />
          ) : section === "keyboard-and-tips" ? (
            <KeyboardAndTips />
          ) : section === "data-formats" ? (
            <FormatsSection />
          ) : section === "limitations" ? (
            <LimitationsSection />
          ) : (
            <RegistrySnapshot />
          )}
        </div>
      </div>
    </section>
  );
}
