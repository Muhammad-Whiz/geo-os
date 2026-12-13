"use client";

// GEO OS RS app: department E remote sensing workbench. Spectral index suite
// over user band grids, polygon zonal statistics, index change. Every result
// comes from POST /api/geoos/rs.

import { useState } from "react";
import { Panel, Stat } from "./shared-ui";

type Json = Record<string, unknown>;

type IndexResult = { index: string; formula: string; rows: number; cols: number; stats: { min: number; max: number; mean: number; validCount: number; nodataCount: number }; histogram: number[] };

type ZonalResult = { polygons: number; results: { polygonIndex: number; featureCountLabel: string; validCount: number; nodataCount: number; min: number; max: number; mean: number; std: number; areaM2: number }[]; note: string };

type ChangeResult = { index: string; stats: { min: number; max: number; mean: number; validCount: number }; histogram: number[]; changedCount: number; threshold: number; note: string };

export function RsApp() {
  const [bandsText, setBandsText] = useState(`{"nir": {"name": "nir", "rows": 8, "cols": 8, "cellDeg": 0.001, "minLon": 67.0, "minLat": 24.8, "values": [[3500,3500,3500,3500,3500,3500,3500,3500],[3500,3500,3500,3500,3500,3500,3500,3500],[3500,3500,3500,3500,3500,3500,3500,3500],[1800,1800,1800,1800,1800,1800,1800,1800],[1800,1800,1800,1800,1800,1800,1800,1800],[1800,1800,1800,1800,1800,1800,1800,1800],[400,400,400,400,400,400,400,400],[400,400,400,400,400,400,400,400]]}, "red": {"name": "red", "rows": 8, "cols": 8, "cellDeg": 0.001, "minLon": 67.0, "minLat": 24.8, "values": [[800,800,800,800,800,800,800,800],[800,800,800,800,800,800,800,800],[800,800,800,800,800,800,800,800],[1500,1500,1500,1500,1500,1500,1500,1500],[1500,1500,1500,1500,1500,1500,1500,1500],[1500,1500,1500,1500,1500,1500,1500,1500],[300,300,300,300,300,300,300,300],[300,300,300,300,300,300,300,300]]}}`);
  const [index, setIndex] = useState("NDVI");
  const [indexResult, setIndexResult] = useState<IndexResult | null>(null);
  const [zonesText, setZonesText] = useState(``);
  const [zonal, setZonal] = useState<ZonalResult | null>(null);
  const [change, setChange] = useState<ChangeResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function call<T>(action: string, payload: Json): Promise<T> {
    const res = await fetch("/api/geoos/rs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = (await res.json()) as Json;
    if (!res.ok) throw new Error(String(data.error ?? `HTTP ${res.status}`));
    return data as T;
  }

  function parseBands(): Json {
    const parsed = JSON.parse(bandsText) as Json;
    if (typeof parsed !== "object" || parsed === null) throw new Error("bands must be a JSON object of band grids");
    return parsed;
  }

  async function run(action: string) {
    setBusy(action);
    setError(null);
    try {
      if (action === "index") {
        setIndexResult(await call<IndexResult>("index", { bands: parseBands(), index }));
      } else if (action === "zonal") {
        const zones = zonesText.trim().length > 0 ? (JSON.parse(zonesText) as Json) : ((await call<{ zones: Json }>("sample", {})).zones);
        setZonal(await call<ZonalResult>("zonal", { bands: parseBands(), index, zones }));
      } else if (action === "change") {
        setChange(await call<ChangeResult>("change", { bandsBefore: parseBands(), bandsAfter: parseBands(), index, threshold: 0.2 }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const btn = "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-50";
  const ta = "h-36 w-full rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300";

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold text-zinc-100">RS</h2>
        <span className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">dept E</span>
        <span className="text-[11px] text-zinc-500">spectral indices, zonal stats, change detection on your band grids</span>
      </div>
      {error ? <div className="rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-300 break-words">{error}</div> : null}
      <Panel title="Band grids (aligned, NaN or null as nodata)">
        <textarea value={bandsText} onChange={(e) => setBandsText(e.target.value)} spellCheck={false} className={ta} />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <select value={index} onChange={(e) => setIndex(e.target.value)} className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200">
            {["NDVI", "NDWI", "NDBI", "SAVI", "EVI", "NBR"].map((i) => <option key={i} value={i}>{i}</option>)}
          </select>
          <button className={btn} onClick={() => run("index")} disabled={busy !== null}>Compute index</button>
          <button className={btn} onClick={() => run("zonal")} disabled={busy !== null}>Zonal stats (sample zones)</button>
          <button className={btn} onClick={() => run("change")} disabled={busy !== null}>Change before vs after (same grid)</button>
        </div>
        <p className="mt-1 text-[10px] text-zinc-500">Change reuses the same grid for both dates in this quick pass; paste different grids into the textarea first for a real two-date comparison.</p>
      </Panel>
      {indexResult ? (
        <Panel title={`${indexResult.index} result`}>
          <div className="flex flex-col gap-2 text-xs text-zinc-300">
            <p className="font-mono text-[11px] text-zinc-400">{indexResult.formula}</p>
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Mean" value={indexResult.stats.mean.toFixed(4)} />
              <Stat label="Min / Max" value={`${indexResult.stats.min.toFixed(3)} / ${indexResult.stats.max.toFixed(3)}`} />
              <Stat label="Valid / nodata" value={`${indexResult.stats.validCount}/${indexResult.stats.nodataCount}`} />
            </div>
            <div>Histogram over [-1, 1]: {indexResult.histogram.join(", ")}</div>
          </div>
        </Panel>
      ) : null}
      {zonal ? (
        <Panel title="Zonal statistics">
          <table className="w-full text-left text-[11px]">
            <thead><tr className="text-zinc-500"><th className="pr-2">zone</th><th className="pr-2">valid</th><th className="pr-2">mean</th><th className="pr-2">std</th><th>area m2</th></tr></thead>
            <tbody>
              {zonal.results.map((r) => (
                <tr key={r.polygonIndex}>
                  <td className="pr-2 text-zinc-200">{r.featureCountLabel}</td>
                  <td className="pr-2">{r.validCount}</td>
                  <td className="pr-2">{r.mean.toFixed(4)}</td>
                  <td className="pr-2">{r.std.toFixed(4)}</td>
                  <td>{r.areaM2.toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[10px] text-zinc-500">{zonal.note}</p>
        </Panel>
      ) : null}
      {change ? (
        <Panel title="Index change (after minus before)">
          <div className="flex flex-col gap-2 text-xs text-zinc-300">
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Mean delta" value={change.stats.mean.toFixed(4)} />
              <Stat label="Changed pixels" value={`${change.changedCount}/${change.stats.validCount}`} />
              <Stat label="Threshold" value={change.threshold} />
            </div>
            <div>Delta histogram: {change.histogram.join(", ")}</div>
            <p className="text-[10px] text-zinc-500">{change.note}</p>
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
