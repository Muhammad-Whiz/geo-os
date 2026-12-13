"use client";

// GEO OS Survey app: department N hydrography and coastal workbench. Sounding
// QC, bathymetric grid and contours, DSAS transects, SLR inundation, NOAA
// CO-OPS tides with a reduced harmonic fit. Every result comes from
// POST /api/geoos/survey.

import { useState } from "react";
import { Panel, Stat } from "./shared-ui";

type Json = Record<string, unknown>;

type QcResult = {
  kept: unknown[];
  rejected: { index: number; reason: string }[];
  duplicateCount: number;
  medianDepthM: number;
  madDepthM: number;
  bounds: [number, number, number, number];
  note: string;
};

type ContourCount = { level: number; segments: number };

type TransectResult = { summary: { count: number; meanNsmM: number; maxNsmM: number; minNsmM: number }; note: string };

type InundationResult = { seaLevelRiseM: number; floodedCells: number; totalCells: number; floodedFraction: number; floodedAreaKm2: number; note: string };

type TideResult = {
  station: string;
  count: number;
  maxLevelM: number;
  minLevelM: number;
  meanLevelM: number;
  gapCount: number;
  harmonics: { name: string; amplitudeM: number; phaseRad: number; periodH: number }[];
  residualRmsM: number;
  note: string;
};

type PredictResult = { predictions: { time: string; levelM: number }[] };

const DEFAULT_SOUNDINGS = `[
  {"lat": 24.70, "lon": 67.00, "depthM": 5.0}, {"lat": 24.70, "lon": 67.01, "depthM": 11.0},
  {"lat": 24.70, "lon": 67.02, "depthM": 17.0}, {"lat": 24.71, "lon": 67.00, "depthM": 11.0},
  {"lat": 24.71, "lon": 67.01, "depthM": 17.0}, {"lat": 24.71, "lon": 67.02, "depthM": 23.0},
  {"lat": 24.72, "lon": 67.00, "depthM": 17.0}, {"lat": 24.72, "lon": 67.01, "depthM": 23.0},
  {"lat": 24.72, "lon": 67.02, "depthM": 29.0}, {"lat": 24.71, "lon": 67.005, "depthM": 500}
]`;

const DEFAULT_SHORELINES = `{
  "baseline": [[24.70, 67.005], [24.72, 67.005]],
  "older": [[24.70, 67.000], [24.72, 67.000]],
  "newer": [[24.70, 67.010], [24.72, 67.010]],
  "olderDate": "2000-01-01",
  "newerDate": "2020-01-01",
  "spacingM": 100
}`;

export function SurveyApp() {
  const [soundingsText, setSoundingsText] = useState(DEFAULT_SOUNDINGS);
  const [qc, setQc] = useState<QcResult | null>(null);
  const [contours, setContours] = useState<ContourCount[] | null>(null);
  const [shorelinesText, setShorelinesText] = useState(DEFAULT_SHORELINES);
  const [transects, setTransects] = useState<TransectResult | null>(null);
  const [slr, setSlr] = useState("1.0");
  const [inundation, setInundation] = useState<InundationResult | null>(null);
  const [station, setStation] = useState("8410140");
  const [beginDate, setBeginDate] = useState("20261201");
  const [endDate, setEndDate] = useState("20261214");
  const [tides, setTides] = useState<TideResult | null>(null);
  const [predict, setPredict] = useState<PredictResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  async function call<T>(action: string, payload: Json): Promise<T> {
    const res = await fetch("/api/geoos/survey", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = (await res.json()) as Json;
    if (!res.ok) throw new Error(String(data.error ?? `HTTP ${res.status}`));
    return data as T;
  }

  async function run(action: string) {
    setBusy(action);
    setError(null);
    setStatus(null);
    try {
      const soundings = JSON.parse(soundingsText) as unknown;
      if (action === "sounding-qc") setQc(await call<QcResult>("sounding-qc", { soundings }));
      else if (action === "contours") {
        const r = await call<{ counts: ContourCount[] }>("contours", { soundings, levels: [10, 20] });
        setContours(r.counts);
      } else if (action === "transects") {
        const parsed = JSON.parse(shorelinesText) as Json;
        setTransects(await call<TransectResult>("transects", parsed));
      } else if (action === "inundation") {
        const r = await call<InundationResult>("inundation", { soundings, seaLevelRiseM: Number(slr) });
        setInundation(r);
      } else if (action === "tides") {
        const r = await call<TideResult>("tides", { station, beginDate, endDate });
        setTides(r);
        setPredict(null);
      } else if (action === "predict") {
        if (!tides) {
          setError("fetch tides first to get the harmonic fit");
          return;
        }
        const start = new Date();
        start.setUTCDate(start.getUTCDate() + 1);
        const r = await call<PredictResult>("predict", { fit: tides, startTime: start.toISOString(), hours: 24 });
        setPredict(r);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const btn = "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-50";
  const inp = "rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200";
  const ta = "h-32 w-full rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300";

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold text-zinc-100">Survey</h2>
        <span className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">dept N</span>
        <span className="text-[11px] text-zinc-500">soundings, gridding, contours, transects, inundation, NOAA tides</span>
      </div>
      {error ? <div className="rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-300 break-words">{error}</div> : null}
      {status ? <div className="rounded-md border border-emerald-900 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-300 break-words">{status}</div> : null}
      <div className="flex flex-wrap gap-6">
        <div className="flex min-w-[320px] flex-1 flex-col gap-3">
          <Panel title="Soundings (lat, lon, depthM)">
            <textarea value={soundingsText} onChange={(e) => setSoundingsText(e.target.value)} spellCheck={false} className={ta} />
            <div className="mt-2 flex flex-wrap gap-2">
              <button className={btn} onClick={() => run("sounding-qc")} disabled={busy !== null}>QC soundings</button>
              <button className={btn} onClick={() => run("contours")} disabled={busy !== null}>Contours at 10 and 20 m</button>
            </div>
            {qc ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Kept" value={qc.kept.length} />
                  <Stat label="Rejected" value={qc.rejected.length} />
                  <Stat label="Duplicates" value={qc.duplicateCount} />
                </div>
                <div>Median depth {qc.medianDepthM} m, MAD {qc.madDepthM.toFixed(3)} m</div>
                {qc.rejected.slice(0, 5).map((r) => (
                  <p key={r.index} className="text-[10px] text-red-400">#{r.index}: {r.reason}</p>
                ))}
                <p className="text-[10px] text-zinc-500">{qc.note}</p>
              </div>
            ) : null}
            {contours ? (
              <div className="mt-2 text-xs text-zinc-300">
                {contours.map((c) => (
                  <div key={c.level}>{c.level} m contour: {c.segments} segments</div>
                ))}
              </div>
            ) : null}
          </Panel>
          <Panel title="DSAS-style transects">
            <textarea value={shorelinesText} onChange={(e) => setShorelinesText(e.target.value)} spellCheck={false} className={ta} />
            <div className="mt-2">
              <button className={btn} onClick={() => run("transects")} disabled={busy !== null}>Compute transects</button>
            </div>
            {transects ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Transects" value={transects.summary.count} />
                  <Stat label="Mean NSM" value={`${transects.summary.meanNsmM.toFixed(1)} m`} />
                </div>
                <div>NSM range {transects.summary.minNsmM.toFixed(1)} to {transects.summary.maxNsmM.toFixed(1)} m</div>
                <p className="text-[10px] text-zinc-500">{transects.note}</p>
              </div>
            ) : null}
          </Panel>
        </div>
        <div className="flex min-w-[320px] flex-1 flex-col gap-3">
          <Panel title="Sea level rise inundation (connectivity enforced)">
            <div className="flex flex-wrap items-center gap-2">
              <input value={slr} onChange={(e) => setSlr(e.target.value)} className={`${inp} w-24`} />
              <span className="text-xs text-zinc-400">meters of rise</span>
              <button className={btn} onClick={() => run("inundation")} disabled={busy !== null}>Run inundation</button>
            </div>
            {inundation ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Flooded cells" value={`${inundation.floodedCells}/${inundation.totalCells}`} />
                  <Stat label="Fraction" value={`${(inundation.floodedFraction * 100).toFixed(1)}%`} />
                  <Stat label="Area" value={`${inundation.floodedAreaKm2.toFixed(4)} km2`} />
                </div>
                <p className="text-[10px] text-zinc-500">{inundation.note}</p>
              </div>
            ) : null}
          </Panel>
          <Panel title="NOAA CO-OPS tides (real observations)">
            <div className="flex flex-wrap items-center gap-2">
              <input value={station} onChange={(e) => setStation(e.target.value)} className={`${inp} w-28`} placeholder="station" />
              <input value={beginDate} onChange={(e) => setBeginDate(e.target.value)} className={`${inp} w-28`} placeholder="YYYYMMDD" />
              <input value={endDate} onChange={(e) => setEndDate(e.target.value)} className={`${inp} w-28`} placeholder="YYYYMMDD" />
              <button className={btn} onClick={() => run("tides")} disabled={busy !== null}>Fetch and fit</button>
              <button className={btn} onClick={() => run("predict")} disabled={busy !== null}>Predict next 24 h</button>
            </div>
            {tides ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-3 gap-2">
                  <Stat label="Max level" value={`${tides.maxLevelM.toFixed(3)} m`} />
                  <Stat label="Min level" value={`${tides.minLevelM.toFixed(3)} m`} />
                  <Stat label="Mean" value={`${tides.meanLevelM.toFixed(3)} m`} />
                </div>
                <div>{tides.count} real observations from station {tides.station}, {tides.gapCount} gaps over 90 min</div>
                <table className="w-full text-left text-[11px]">
                  <thead><tr className="text-zinc-500"><th className="pr-2">constituent</th><th className="pr-2">amplitude m</th><th>period h</th></tr></thead>
                  <tbody>
                    {tides.harmonics.map((h) => (
                      <tr key={h.name}><td className="pr-2 text-zinc-200">{h.name}</td><td className="pr-2">{h.amplitudeM.toFixed(4)}</td><td>{h.periodH}</td></tr>
                    ))}
                  </tbody>
                </table>
                <div>Residual RMS {tides.residualRmsM.toFixed(4)} m</div>
                <p className="text-[10px] text-zinc-500">{tides.note}</p>
              </div>
            ) : null}
            {predict ? (
              <div className="mt-2 text-xs text-zinc-300">
                Next 24 h: {predict.predictions.length} points, first {predict.predictions[0]?.levelM} m, last {predict.predictions[predict.predictions.length - 1]?.levelM} m
              </div>
            ) : null}
          </Panel>
        </div>
      </div>
    </div>
  );
}
