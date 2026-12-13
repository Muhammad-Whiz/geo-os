"use client";

// GEO OS Field app: department O field operations workbench. Form builder,
// dispatch summary, validated submissions, GPX import, visited coverage.
// Every result comes from POST /api/geoos/field.

import { useEffect, useState } from "react";
import { Panel, Stat } from "./shared-ui";

type Json = Record<string, unknown>;

type FieldDef = { key: string; label: string; type: "text" | "number" | "select" | "date" | "geometry"; required?: boolean; options?: string[]; min?: number; max?: number };

type FormRow = { id: string; title: string; description: string | null; fields: FieldDef[] };

type SummaryRow = { formId: string; title: string; submissions: number; lastRecordedAt: string | null; withGeometry: number; todayUtc: number };

type GpxResult = { waypoints: number; routes: number; note: string; stats: { pointCount: number; distanceM: number; durationS: number | null; movingS: number | null; elevationGainM: number; elevationLossM: number; minEleM: number | null; maxEleM: number | null; note: string } };

type CoverageResult = { totalCells: number; visitedCells: number; fraction: number; largestGapCells: number; largestGapMeters: number; note: string };

const SAMPLE_GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="geo-os-sample" xmlns="http://www.topografix.com/GPX/1/1">
  <wpt lat="24.8600" lon="67.0000"><ele>100</ele><name>start camp</name></wpt>
  <trk><name>sample transect</name><trkseg>
    <trkpt lat="24.8600" lon="67.0000"><ele>100</ele><time>2026-12-14T09:00:00Z</time></trkpt>
    <trkpt lat="24.8604" lon="67.0000"><ele>140</ele><time>2026-12-14T09:00:10Z</time></trkpt>
    <trkpt lat="24.8608" lon="67.0000"><ele>120</ele><time>2026-12-14T09:00:20Z</time></trkpt>
  </trkseg></trk>
</gpx>`;

export function FieldApp() {
  const [forms, setForms] = useState<FormRow[]>([]);
  const [summary, setSummary] = useState<SummaryRow[]>([]);
  const [formTitle, setFormTitle] = useState("Tree inventory");
  const [formFieldsText, setFormFieldsText] = useState(
    `[
  {"key": "species", "label": "Species", "type": "select", "required": true, "options": ["neem", "eucalyptus", "acacia"]},
  {"key": "dbh_cm", "label": "DBH (cm)", "type": "number", "required": true, "min": 1, "max": 500},
  {"key": "notes", "label": "Notes", "type": "text"}
]`,
  );
  const [selectedForm, setSelectedForm] = useState<string | null>(null);
  const [submitData, setSubmitData] = useState(`{"species": "neem", "dbh_cm": 42}`);
  const [submitGeom, setSubmitGeom] = useState(`{"type": "Point", "coordinates": [67.01, 24.86]}`);
  const [gpxText, setGpxText] = useState(SAMPLE_GPX);
  const [gpx, setGpx] = useState<GpxResult | null>(null);
  const [covText, setCovText] = useState(`{"radiusM": 50, "cellDeg": 0.0005, "points": [[24.86, 67.0], [24.8605, 67.0], [24.861, 67.0], [24.8615, 67.0], [24.862, 67.0]]}`);
  const [cov, setCov] = useState<CoverageResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  async function call<T>(action: string, payload: Json): Promise<T> {
    const res = await fetch("/api/geoos/field", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = (await res.json()) as Json;
    if (!res.ok) throw new Error(String(data.error ?? `HTTP ${res.status}`));
    return data as T;
  }

  async function refresh() {
    try {
      const list = await call<{ rows: FormRow[] }>("form-list", {});
      setForms(list.rows);
      const sum = await call<{ rows: SummaryRow[] }>("summary", {});
      setSummary(sum.rows);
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
      if (action === "form-create") {
        const fields = JSON.parse(formFieldsText) as unknown;
        const r = await call<{ id: string }>("form-create", { title: formTitle, fields });
        setStatus(`form created: ${r.id}`);
        await refresh();
      } else if (action === "submit") {
        if (!selectedForm) {
          setError("pick a form first");
          return;
        }
        const data = JSON.parse(submitData) as unknown;
        const geom = submitGeom.trim().length > 0 ? (JSON.parse(submitGeom) as unknown) : undefined;
        const r = await call<{ id: string }>("submit", { formId: selectedForm, data, geometry: geom });
        setStatus(`submission recorded: ${r.id}`);
        await refresh();
      } else if (action === "gpx-import") {
        setGpx(await call<GpxResult>("gpx-import", { xml: gpxText }));
      } else if (action === "coverage") {
        setCov(await call<CoverageResult>("coverage", JSON.parse(covText) as Json));
      } else if (action === "form-delete") {
        if (!selectedForm) {
          setError("pick a form first");
          return;
        }
        await call("form-delete", { id: selectedForm });
        setSelectedForm(null);
        setStatus("form deleted");
        await refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const btn = "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-50";
  const ta = "h-28 w-full rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300";

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold text-zinc-100">Field</h2>
        <span className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">dept O</span>
        <span className="text-[11px] text-zinc-500">forms, submissions, GPX, coverage; persisted rows, computed results</span>
      </div>
      {error ? <div className="rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-300 break-words">{error}</div> : null}
      {status ? <div className="rounded-md border border-emerald-900 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-300 break-words">{status}</div> : null}
      <div className="flex flex-wrap gap-6">
        <div className="flex min-w-[320px] flex-1 flex-col gap-3">
          <Panel title="Form builder">
            <div className="flex flex-wrap items-center gap-2">
              <input value={formTitle} onChange={(e) => setFormTitle(e.target.value)} className="flex-1 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200 min-w-[200px]" />
              <button className={btn} onClick={() => run("form-create")} disabled={busy !== null}>Create form</button>
            </div>
            <textarea value={formFieldsText} onChange={(e) => setFormFieldsText(e.target.value)} spellCheck={false} className={`${ta} mt-2`} />
          </Panel>
          <Panel title="Forms and dispatch summary">
            <table className="w-full text-left text-[11px]">
              <thead><tr className="text-zinc-500"><th className="pr-2">form</th><th className="pr-2">subs</th><th className="pr-2">geom</th><th className="pr-2">today</th><th>last</th></tr></thead>
              <tbody>
                {summary.map((r) => (
                  <tr key={r.formId}>
                    <td className="pr-2 text-zinc-200">{r.title}</td>
                    <td className="pr-2">{r.submissions}</td>
                    <td className="pr-2">{r.withGeometry}</td>
                    <td className="pr-2">{r.todayUtc}</td>
                    <td>{r.lastRecordedAt ? new Date(r.lastRecordedAt).toISOString().slice(11, 19) : "never"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {summary.length === 0 ? <p className="mt-1 text-xs text-zinc-500">No forms yet.</p> : null}
          </Panel>
        </div>
        <div className="flex min-w-[320px] flex-1 flex-col gap-3">
          <Panel title="Submit to form">
            <div className="flex flex-wrap items-center gap-2">
              <select value={selectedForm ?? ""} onChange={(e) => setSelectedForm(e.target.value || null)} className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200 max-w-[220px]">
                <option value="">pick form</option>
                {forms.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}
              </select>
              <button className={btn} onClick={() => run("submit")} disabled={busy !== null}>Submit</button>
              <button className={btn} onClick={() => run("form-delete")} disabled={busy !== null}>Delete form</button>
            </div>
            <textarea value={submitData} onChange={(e) => setSubmitData(e.target.value)} spellCheck={false} className={`${ta} mt-2 h-20`} />
            <textarea value={submitGeom} onChange={(e) => setSubmitGeom(e.target.value)} spellCheck={false} className={`${ta} mt-2 h-14`} />
          </Panel>
          <Panel title="GPX import and track stats">
            <textarea value={gpxText} onChange={(e) => setGpxText(e.target.value)} spellCheck={false} className={ta} />
            <div className="mt-2">
              <button className={btn} onClick={() => run("gpx-import")} disabled={busy !== null}>Import GPX</button>
            </div>
            {gpx ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Distance" value={`${(gpx.stats.distanceM).toFixed(1)} m`} />
                  <Stat label="Duration" value={gpx.stats.durationS !== null ? `${gpx.stats.durationS.toFixed(0)} s` : "n/a"} />
                  <Stat label="Elev gain" value={`${gpx.stats.elevationGainM.toFixed(0)} m`} />
                </div>
                <div>{gpx.stats.pointCount} points, {gpx.waypoints} waypoints, {gpx.routes} routes</div>
                <p className="text-[10px] text-zinc-500">{gpx.stats.note}</p>
              </div>
            ) : null}
          </Panel>
          <Panel title="Visited coverage">
            <textarea value={covText} onChange={(e) => setCovText(e.target.value)} spellCheck={false} className={ta} />
            <div className="mt-2">
              <button className={btn} onClick={() => run("coverage")} disabled={busy !== null}>Compute coverage</button>
            </div>
            {cov ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Fraction" value={`${(cov.fraction * 100).toFixed(2)}%`} />
                  <Stat label="Visited cells" value={`${cov.visitedCells}/${cov.totalCells}`} />
                  <Stat label="Largest gap" value={`${cov.largestGapCells} cells`} sub={`${cov.largestGapMeters.toFixed(0)} m`} />
                </div>
                <p className="text-[10px] text-zinc-500">{cov.note}</p>
              </div>
            ) : null}
          </Panel>
        </div>
      </div>
    </div>
  );
}
