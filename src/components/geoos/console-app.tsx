"use client";

// GEO OS Console: a deterministic geospatial command console. Commands are
// executed through the shared registry in lib/geoos/console-commands.ts:
// pure geometry runs against POST /api/geoos/console (with a verbatim local
// fallback when the route is unreachable), store-facing commands are applied
// in the browser. History walks with up/down, tab completes command names,
// jump/fit results give a Go to map button, GeoJSON results give Add as layer.

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { layerKey, useGeoOs } from "./store";
import { commandNames, getCommand, runConsole, splitCommand } from "@/lib/geoos/console-commands";
import type { ConsoleAction, ConsoleResult } from "@/lib/geoos/console-commands";

type Via = "local" | "server" | "local-fallback";

type Entry =
  | { id: number; kind: "cmd"; text: string }
  | { id: number; kind: "out"; result: ConsoleResult; via: Via };

type TableResult = Extract<ConsoleResult, { kind: "table" }>;
type JumpResult = Extract<ConsoleResult, { kind: "jump" }>;
type FitResult = Extract<ConsoleResult, { kind: "fit" }>;
type FcResult = Extract<ConsoleResult, { kind: "fc" }>;

const RESULT_LAYER_COLOR = "#38bdf8";

const CHIPS: { label: string; cmd: string }[] = [
  { label: "help", cmd: "help" },
  { label: "ver", cmd: "ver" },
  { label: "time", cmd: "time" },
  { label: "ll", cmd: "ll 24.8607 67.0011" },
  { label: "dist", cmd: "dist 52.52 13.405 48.8566 2.3522" },
  { label: "mgrs", cmd: "mgrs 42R TN 98038 51004" },
  { label: "area", cmd: 'area "POLYGON((67.0 24.86, 67.02 24.86, 67.02 24.88, 67.0 24.88, 67.0 24.86))"' },
  { label: "buffer 500 m", cmd: 'buffer "POLYGON((0 0, 0.01 0, 0.01 0.01, 0 0.01, 0 0))" 500' },
  { label: "bbox", cmd: 'bbox "POLYGON((2 49, 3 49, 3 50, 2 50, 2 49))"' },
  { label: "units km", cmd: "units km" },
  { label: "basemap satellite", cmd: "basemap satellite" },
  { label: "mode measure", cmd: "mode measure" },
];

const VALUE_SETS: Record<string, string[]> = {
  units: ["m", "km", "ft", "mi"],
  basemap: ["osm", "satellite", "topo"],
  mode: ["pan", "drawPoint", "drawLine", "drawPolygon", "measure", "note"],
};

const HISTORY_KEY = "geoos-console-history";

function loadHistory(): string[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === "string").slice(-200);
  } catch {
    return [];
  }
}

function saveHistory(history: string[]): void {
  try {
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(history.slice(-200)));
  } catch {
    // storage disabled: history stays in memory only
  }
}

// Tab completion: first token completes command names, second token completes
// the value sets of units / basemap / mode. Nothing else is guessed.
function completionFor(input: string): { value: string } | { options: string[] } | null {
  const endsSpace = /\s$/.test(input);
  const parts = input.trimStart().split(/\s+/);
  const first = (parts[0] ?? "").toLowerCase();
  if (!endsSpace && parts.length === 1) {
    if (first.length === 0) return null;
    const matches = commandNames().filter((n) => n.startsWith(first) && n !== first);
    if (matches.length === 1) return { value: `${matches[0]} ` };
    if (matches.length > 1) return { options: matches };
    return null;
  }
  const vals = VALUE_SETS[first];
  if (vals) {
    const last = endsSpace ? "" : (parts[parts.length - 1] ?? "").toLowerCase();
    const matches = vals.filter((v) => v.startsWith(last) && v !== last);
    if (matches.length === 1) return { value: `${input}${matches[0]} ` };
    if (matches.length > 1 && !endsSpace) return { options: matches };
  }
  return null;
}

export function ConsoleApp() {
  const [entries, setEntries] = useState<Entry[]>(() => [
    {
      id: -1,
      kind: "out",
      via: "local",
      result: {
        kind: "text",
        lines: [
          "GEO OS console ready.",
          "type help for the command list; tab completes command names; up/down walks history",
          "geometry commands run through /api/geoos/console and fall back to local computation",
        ],
      },
    },
  ]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [layeredIds, setLayeredIds] = useState<number[]>([]);

  const idRef = useRef(1);
  const histIdxRef = useRef<number | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setHistory(loadHistory());
  }, []);

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries]);

  const pushText = useCallback(
    (lines: string[]) => {
      setEntries((prev) => [
        ...prev,
        { id: idRef.current++, kind: "out", via: "local", result: { kind: "text", lines } },
      ]);
    },
    [],
  );

  const applyAction = useCallback(
    (action: ConsoleAction) => {
      const s = useGeoOs.getState();
      if (action.type === "setUnits") {
        s.setMeasureUnits(action.value);
        return;
      }
      if (action.type === "setBasemap") {
        s.setBasemap(action.value);
        return;
      }
      if (action.type === "setMode") {
        s.setMapMode(action.value);
        return;
      }
      if (action.type === "ver") {
        void (async () => {
          try {
            const res = await fetch("/api/geoos/health");
            const b = (await res.json()) as { version?: string; db?: { ok?: boolean } };
            pushText([
              `GEO OS server version: ${b.version ?? "unknown"}`,
              `database: ${b.db?.ok ? "connected" : "not ok"}`,
            ]);
          } catch (e) {
            pushText([`health check failed: ${e instanceof Error ? e.message : String(e)}`]);
          }
        })();
      }
    },
    [pushText],
  );

  const submit = useCallback(
    async (rawInput: string) => {
      const raw = rawInput.trim();
      if (!raw || busy) return;
      setBusy(true);
      setEntries((prev) => [...prev, { id: idRef.current++, kind: "cmd", text: raw }]);
      setHistory((prev) => {
        const next = prev[prev.length - 1] === raw ? prev : [...prev, raw].slice(-200);
        saveHistory(next);
        return next;
      });
      histIdxRef.current = null;
      setDraft("");

      const { name } = splitCommand(raw);
      const def = name ? getCommand(name) : null;

      let result: ConsoleResult;
      let via: Via = "local";
      if (def && def.where === "server") {
        try {
          const res = await fetch("/api/geoos/console", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ command: raw }),
          });
          const body: unknown = await res.json();
          const parsed = body as { kind?: string; error?: string };
          if (res.ok && parsed && typeof parsed.kind === "string") {
            result = body as ConsoleResult;
            via = "server";
          } else {
            throw new Error(parsed?.error ?? `HTTP ${res.status}`);
          }
        } catch {
          result = await runConsole(raw);
          via = "local-fallback";
          const fallbackNote = "note: server unreachable, computed locally with the same registry";
          if (result.kind === "text" || result.kind === "jump" || result.kind === "fit" || result.kind === "fc" || result.kind === "client") {
            result = { ...result, lines: [...result.lines, fallbackNote] };
          } else if (result.kind === "table") {
            result = { ...result, note: [result.note, fallbackNote].filter(Boolean).join(" ") };
          }
        }
      } else {
        result = await runConsole(raw);
      }

      setEntries((prev) => [...prev, { id: idRef.current++, kind: "out", result, via }]);
      if (result.kind === "client") applyAction(result.action);
      setBusy(false);
    },
    [applyAction, busy],
  );

  const gotoJump = useCallback((r: JumpResult) => {
    const s = useGeoOs.getState();
    s.requestJump(r.lat, r.lon, r.zoom ?? 12);
    s.setApp("map");
    pushText([`jump requested: ${r.label} (map opened)`]);
  }, [pushText]);

  const gotoFit = useCallback((r: FitResult) => {
    const s = useGeoOs.getState();
    s.requestFit(r.bbox);
    s.setApp("map");
    pushText([`fit requested: bbox [${r.bbox.join(", ")}] (map opened)`]);
  }, [pushText]);

  const addAsLayer = useCallback(
    (id: number, r: FcResult) => {
      const s = useGeoOs.getState();
      const name = `console: ${r.label}`;
      s.addLayer({ key: layerKey(), name, kind: "result", color: RESULT_LAYER_COLOR, visible: true, fc: r.fc });
      setLayeredIds((prev) => [...prev, id]);
      pushText([`layer added: ${name} (kind result, color ${RESULT_LAYER_COLOR})`]);
    },
    [pushText],
  );

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const res = completionFor(draft);
      if (!res) return;
      if ("value" in res) {
        setDraft(res.value);
      } else {
        pushText([`completions for "${draft}": ${res.options.join("  ")}`]);
      }
      return;
    }
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      if (history.length === 0) return;
      e.preventDefault();
      const base = histIdxRef.current === null ? history.length : histIdxRef.current;
      const next = e.key === "ArrowUp" ? Math.max(0, base - 1) : Math.min(history.length, base + 1);
      histIdxRef.current = next;
      setDraft(next === history.length ? "" : history[next]);
    }
  };

  function renderResult(id: number, r: ConsoleResult, via: Via) {
    const viaTag = (
      <span className="ml-1.5 align-middle text-[10px] uppercase tracking-wide text-zinc-600">
        {via === "server" ? "[server]" : via === "local-fallback" ? "[local fallback]" : null}
      </span>
    );
    switch (r.kind) {
      case "text":
        return (
          <div className="grid gap-0.5">
            {r.lines.map((line, i) => (
              <div key={i} className="break-words whitespace-pre-wrap text-zinc-200">
                {line}
              </div>
            ))}
            {via !== "local" ? viaTag : null}
          </div>
        );
      case "table":
        return (
          <div>
            <div className="mb-1 text-zinc-400">
              {r.title}
              {via !== "local" ? viaTag : null}
            </div>
            <div className="overflow-x-auto">
              <div className="grid gap-x-5 gap-y-0.5" style={{ gridTemplateColumns: `repeat(${r.columns.length}, minmax(max-content, auto))` }}>
                {r.columns.map((c) => (
                  <div key={c} className="text-xs uppercase tracking-wide text-zinc-500">
                    {c}
                  </div>
                ))}
                {r.rows.flatMap((row, ri) =>
                  row.map((cell, ci) => (
                    <div key={`${ri}-${ci}`} className={`break-words ${ci === 0 ? "text-zinc-400" : "text-zinc-100"}`}>
                      {cell}
                    </div>
                  )),
                )}
              </div>
            </div>
            {r.note ? <div className="mt-1 text-zinc-500">{r.note}</div> : null}
          </div>
        );
      case "jump":
        return (
          <div>
            <div className="grid gap-0.5">
              {r.lines.map((line, i) => (
                <div key={i} className="break-words whitespace-pre-wrap text-zinc-200">
                  {line}
                </div>
              ))}
            </div>
            <div className="mt-2">
              <Button size="sm" variant="outline" onClick={() => gotoJump(r)} aria-label={`go to map at ${r.label}`}>
                Go to map
              </Button>
            </div>
          </div>
        );
      case "fit":
        return (
          <div>
            <div className="grid gap-0.5">
              {r.lines.map((line, i) => (
                <div key={i} className="break-words whitespace-pre-wrap text-zinc-200">
                  {line}
                </div>
              ))}
            </div>
            <div className="mt-2">
              <Button size="sm" variant="outline" onClick={() => gotoFit(r)} aria-label={`fit map to ${r.label}`}>
                Go to map
              </Button>
            </div>
          </div>
        );
      case "fc":
        return (
          <div>
            <div className="grid gap-0.5">
              {r.lines.map((line, i) => (
                <div key={i} className="break-words whitespace-pre-wrap text-zinc-200">
                  {line}
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={layeredIds.includes(id)}
                onClick={() => addAsLayer(id, r)}
                aria-label={`add ${r.label} as map layer`}
              >
                {layeredIds.includes(id) ? "Layer added" : "Add as layer"}
              </Button>
              <span className="text-zinc-500">{r.fc.features.length} feature, kind result</span>
            </div>
          </div>
        );
      case "client":
        return (
          <div className="grid gap-0.5">
            {r.lines.map((line, i) => (
              <div key={i} className="break-words whitespace-pre-wrap text-emerald-200">
                {line} [applied]
              </div>
            ))}
          </div>
        );
      case "error":
        return (
          <div className="grid gap-0.5">
            <div className="break-words text-amber-400" role="alert">
              {r.message}
            </div>
            {r.help ? <div className="break-words text-zinc-500">usage: {r.help}</div> : null}
            {r.suggestions && r.suggestions.length > 0 ? (
              <div className="break-words text-amber-300">did you mean: {r.suggestions.join(", ")}</div>
            ) : null}
          </div>
        );
      default:
        return null;
    }
  }

  return (
    <section aria-label="Console" className="grid gap-3">
      <div className="rounded-lg border border-zinc-800 bg-zinc-900">
        <div
          ref={logRef}
          role="log"
          aria-label="console output"
          aria-live="polite"
          className="h-[52vh] min-h-[280px] overflow-y-auto p-3 font-mono text-xs sm:text-sm"
        >
          {entries.map((entry) =>
            entry.kind === "cmd" ? (
              <div key={entry.id} className="mt-2 break-words text-emerald-300">
                <span aria-hidden="true">&gt; </span>
                {entry.text}
              </div>
            ) : (
              <div key={entry.id} className="mb-2 border-b border-zinc-800/60 pb-2 last:border-b-0">
                {renderResult(entry.id, entry.result, entry.via)}
              </div>
            ),
          )}
        </div>
        <div className="border-t border-zinc-800 p-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit(draft);
            }}
          >
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="font-mono text-emerald-400">
                &gt;
              </span>
              <input
                ref={inputRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={onKeyDown}
                aria-label="console command input"
                placeholder="type a command, e.g. help or dist 52.52 13.405 48.8566 2.3522"
                className="min-w-0 flex-1 bg-transparent font-mono text-sm text-zinc-100 outline-none placeholder:text-zinc-600"
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                disabled={busy}
              />
              <Button size="sm" type="submit" variant="outline" disabled={busy} aria-label="run command">
                Run
              </Button>
            </div>
          </form>
          <div className="mt-2 flex flex-wrap gap-1.5" aria-label="quick commands">
            {CHIPS.map((c) => (
              <button
                key={c.cmd}
                type="button"
                onClick={() => void submit(c.cmd)}
                disabled={busy}
                className="rounded-full border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-300 hover:border-emerald-700 hover:text-emerald-300 disabled:opacity-50"
                aria-label={`run ${c.label}`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="text-xs text-zinc-500">
        Deterministic console: commands are parsed by a hand written tokenizer (no eval), pure geometry runs on the
        console server route with a local fallback, and store-facing commands apply directly in this session. Errors
        are reported verbatim with usage. Long results wrap; tables scroll horizontally on narrow screens.
      </p>
    </section>
  );
}
