"use client";

// GEO OS Governance app: department Q data governance workbench on real
// stored datasets. Profiling, geometry validity, ISO 19115 metadata,
// quality rules, lineage. Every result comes from POST /api/geoos/governance.

import { useEffect, useState } from "react";
import { Panel, Stat } from "./shared-ui";

type Json = Record<string, unknown>;

type DatasetRow = { id: string; name: string; featureCount: number };

type ProfileResult = {
  featureCount: number;
  geomTypes: Record<string, number>;
  bbox: [number, number, number, number] | null;
  columns: { key: string; inferredType: string; count: number; nullCount: number; uniqueCount: number; min?: number; max?: number; mean?: number; top?: { value: string; count: number }[] }[];
};

type ValidityResult = {
  featureCount: number;
  validFeatureCount: number;
  totalViolations: number;
  violations: Record<string, number>;
  notes: string[];
};

type DraftResult = { doc: Json; validation: { valid: boolean; issues: string[]; checked: string[] } };

type QualityResult = { rules: { id: string; kind: string; evaluated: number; violated: number; samples: { featureIndex: number; reason: string }[] }[]; evaluatedFeatures: number };

type LineageResult = { edges: { fromType: string; fromId: string; toType: string; toId: string; relation: string }[]; counts: Record<string, number> };

const SAMPLE_RULES = `[
  {"id": "req-name", "kind": "required-attribute", "attribute": "name"},
  {"id": "score-range", "kind": "numeric-range", "attribute": "score", "min": 0, "max": 100},
  {"id": "cat-allowed", "kind": "allowed-values", "attribute": "category", "values": ["residential", "commercial", "industrial"]},
  {"id": "geometry-present", "kind": "non-empty-geometry"}
]`;

export function GovernanceApp() {
  const [datasets, setDatasets] = useState<DatasetRow[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<"profile" | "validity" | "metadata" | "quality" | "lineage">("profile");
  const [profile, setProfile] = useState<ProfileResult | null>(null);
  const [validity, setValidity] = useState<ValidityResult | null>(null);
  const [draft, setDraft] = useState<DraftResult | null>(null);
  const [metaText, setMetaText] = useState("");
  const [savedList, setSavedList] = useState<{ datasetId: string; standard: string; valid: boolean; issueCount: number }[]>([]);
  const [rulesText, setRulesText] = useState(SAMPLE_RULES);
  const [quality, setQuality] = useState<QualityResult | null>(null);
  const [lineage, setLineage] = useState<LineageResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  async function call<T>(action: string, payload: Json): Promise<T> {
    const res = await fetch("/api/geoos/governance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = (await res.json()) as Json;
    if (!res.ok) throw new Error(String(data.error ?? `HTTP ${res.status}`));
    return data as T;
  }

  async function refreshDatasets() {
    setError(null);
    try {
      const res = await fetch("/api/geoos/datasets", { cache: "no-store" });
      const data = (await res.json()) as Json;
      const rows = (Array.isArray(data.datasets) ? data.datasets : Array.isArray(data) ? data : []) as DatasetRow[];
      setDatasets(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  useEffect(() => {
    void refreshDatasets();
    void call<{ rows: { datasetId: string; standard: string; valid: boolean; issueCount: number }[] }>("list-metadata", {})
      .then((r) => setSavedList(r.rows))
      .catch(() => undefined);
  }, []);

  async function createSample() {
    setBusy("sample");
    setError(null);
    try {
      const r = await call<{ id: string }>("create-sample-dataset", {});
      await refreshDatasets();
      setSelected(r.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function run(action: string) {
    if (!selected) {
      setError("select a dataset first");
      return;
    }
    setBusy(action);
    setError(null);
    try {
      if (action === "profile") setProfile(await call<ProfileResult>("profile", { datasetId: selected }));
      else if (action === "validity") setValidity(await call<ValidityResult>("validity", { datasetId: selected }));
      else if (action === "draft-metadata") {
        const r = await call<DraftResult>("draft-metadata", { datasetId: selected });
        setDraft(r);
        setMetaText(JSON.stringify(r.doc, null, 2));
      } else if (action === "save-metadata") {
        const r = await call<{ valid: boolean; issueCount: number; issues: string[] }>("save-metadata", { datasetId: selected, doc: metaText });
        setStatus(`saved: valid=${r.valid}, issues=${r.issueCount}${r.issues.length > 0 ? ` (${r.issues.join("; ")})` : ""}`);
        const list = await call<{ rows: { datasetId: string; standard: string; valid: boolean; issueCount: number }[] }>("list-metadata", {});
        setSavedList(list.rows);
      } else if (action === "quality-run") {
        const parsed = JSON.parse(rulesText) as unknown[];
        setQuality(await call<QualityResult>("quality-run", { datasetId: selected, rules: parsed }));
      } else if (action === "lineage") {
        setLineage(await call<LineageResult>("lineage", {}));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const btn = "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-50";
  const tabBtn = (t: typeof tab) => `rounded-md px-2.5 py-1 text-xs ${tab === t ? "bg-emerald-950/60 text-emerald-300" : "text-zinc-400 hover:bg-zinc-900"}`;

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold text-zinc-100">Governance</h2>
        <span className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">dept Q</span>
        <span className="text-[11px] text-zinc-500">profiling, validity, ISO 19115 metadata, quality rules, lineage on real datasets</span>
      </div>
      {error ? <div className="rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-300 break-words">{error}</div> : null}
      {status ? <div className="rounded-md border border-emerald-900 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-300 break-words">{status}</div> : null}
      <div className="flex flex-wrap items-center gap-2">
        <select
          value={selected ?? ""}
          onChange={(e) => setSelected(e.target.value || null)}
          className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200 max-w-[280px]"
        >
          <option value="">select dataset</option>
          {datasets.map((d) => (
            <option key={d.id} value={d.id}>{d.name} ({d.featureCount})</option>
          ))}
        </select>
        <button className={btn} onClick={createSample} disabled={busy !== null}>Create demo sample</button>
        {(["profile", "validity", "metadata", "quality", "lineage"] as const).map((t) => (
          <button key={t} className={tabBtn(t)} onClick={() => setTab(t)}>{t}</button>
        ))}
      </div>
      {tab === "profile" ? (
        <Panel title="Column profiling">
          <button className={btn} onClick={() => run("profile")} disabled={busy !== null}>Profile dataset</button>
          {profile ? (
            <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
              <div className="grid grid-cols-2 gap-2">
                <Stat label="Features" value={profile.featureCount} />
                <Stat label="BBox" value={profile.bbox ? profile.bbox.map((v) => v.toFixed(3)).join(", ") : "no coords"} />
              </div>
              <div>Geometry types: {Object.entries(profile.geomTypes).map(([k, v]) => `${k}: ${v}`).join(", ") || "none"}</div>
              <table className="w-full text-left text-[11px]">
                <thead><tr className="text-zinc-500"><th className="pr-2">column</th><th className="pr-2">type</th><th className="pr-2">null</th><th className="pr-2">unique</th><th className="pr-2">min/max</th><th>top</th></tr></thead>
                <tbody>
                  {profile.columns.map((c) => (
                    <tr key={c.key}>
                      <td className="pr-2 text-zinc-200">{c.key}</td>
                      <td className="pr-2">{c.inferredType}</td>
                      <td className="pr-2">{c.nullCount}</td>
                      <td className="pr-2">{c.uniqueCount}</td>
                      <td className="pr-2">{c.min !== undefined ? `${c.min} / ${c.max}` : "n/a"}</td>
                      <td>{c.top ? c.top.map((t) => `${t.value}x${t.count}`).join(", ") : "n/a"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Panel>
      ) : null}
      {tab === "validity" ? (
        <Panel title="Geometry validity (RFC 7946)">
          <button className={btn} onClick={() => run("validity")} disabled={busy !== null}>Check validity</button>
          {validity ? (
            <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
              <div className="grid grid-cols-3 gap-2">
                <Stat label="Features" value={validity.featureCount} />
                <Stat label="Valid" value={validity.validFeatureCount} />
                <Stat label="Violations" value={validity.totalViolations} />
              </div>
              <table className="w-full text-left text-[11px]">
                <thead><tr className="text-zinc-500"><th className="pr-2">rule</th><th>count</th></tr></thead>
                <tbody>
                  {Object.entries(validity.violations).map(([k, v]) => (
                    <tr key={k}><td className="pr-2 text-zinc-200">{k}</td><td>{v}</td></tr>
                  ))}
                </tbody>
              </table>
              {validity.notes.map((n, i) => <p key={i} className="text-[10px] text-zinc-500">{n}</p>)}
            </div>
          ) : null}
        </Panel>
      ) : null}
      {tab === "metadata" ? (
        <Panel title="ISO 19115 core metadata">
          <div className="flex flex-wrap gap-2">
            <button className={btn} onClick={() => run("draft-metadata")} disabled={busy !== null}>Draft from dataset</button>
            <button className={btn} onClick={() => run("save-metadata")} disabled={busy !== null}>Validate and save</button>
          </div>
          {savedList.length > 0 ? (
            <p className="mt-2 text-[11px] text-zinc-400">saved: {savedList.map((r) => `${r.datasetId.slice(0, 8)} (${r.standard}, valid=${r.valid}, issues=${r.issueCount})`).join("; ")}</p>
          ) : null}
          <textarea
            value={metaText}
            onChange={(e) => setMetaText(e.target.value)}
            spellCheck={false}
            className="mt-2 h-56 w-full rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300"
          />
          {draft ? <p className="mt-1 text-[11px] text-zinc-400">draft validation: {draft.validation.valid ? "valid" : `invalid: ${draft.validation.issues.join("; ")}`}</p> : null}
        </Panel>
      ) : null}
      {tab === "quality" ? (
        <Panel title="Quality rule engine">
          <textarea
            value={rulesText}
            onChange={(e) => setRulesText(e.target.value)}
            spellCheck={false}
            className="h-40 w-full rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300"
          />
          <div className="mt-2">
            <button className={btn} onClick={() => run("quality-run")} disabled={busy !== null}>Run rules</button>
          </div>
          {quality ? (
            <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
              <table className="w-full text-left text-[11px]">
                <thead><tr className="text-zinc-500"><th className="pr-2">rule</th><th className="pr-2">kind</th><th className="pr-2">evaluated</th><th>violated</th></tr></thead>
                <tbody>
                  {quality.rules.map((r) => (
                    <tr key={r.id}><td className="pr-2 text-zinc-200">{r.id}</td><td className="pr-2">{r.kind}</td><td className="pr-2">{r.evaluated}</td><td>{r.violated}</td></tr>
                  ))}
                </tbody>
              </table>
              {quality.rules.flatMap((r) => r.samples.slice(0, 3).map((s) => (
                <p key={`${r.id}-${s.featureIndex}`} className="text-[10px] text-zinc-500">{r.id}: feature {s.featureIndex}: {s.reason}</p>
              )))}
            </div>
          ) : null}
        </Panel>
      ) : null}
      {tab === "lineage" ? (
        <Panel title="Lineage edges">
          <button className={btn} onClick={() => run("lineage")} disabled={busy !== null}>Trace lineage</button>
          {lineage ? (
            <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
              <div>Counts: {Object.entries(lineage.counts).map(([k, v]) => `${k}: ${v}`).join(", ")}</div>
              <table className="w-full text-left text-[11px]">
                <thead><tr className="text-zinc-500"><th className="pr-2">from</th><th className="pr-2">to</th><th>relation</th></tr></thead>
                <tbody>
                  {lineage.edges.map((e, i) => (
                    <tr key={i}><td className="pr-2 text-zinc-200">{e.fromType}:{String(e.fromId).slice(0, 10)}</td><td className="pr-2">{e.toType}:{String(e.toId).slice(0, 10)}</td><td>{e.relation}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Panel>
      ) : null}
    </div>
  );
}
