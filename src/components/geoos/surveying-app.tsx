"use client";

// GEO OS Surveying app: department B field survey workbench. Traverse
// adjustment, level runs, stakeout sheets, solar position, geodesic problems.
// All inputs are user-editable JSON; every result comes from
// POST /api/geoos/surveying.

import { useState } from "react";
import { Panel, Stat } from "./shared-ui";

type Json = Record<string, unknown>;

type TraverseRow = {
  legs: { from: string; to: string; bearingDeg: number; distM: number }[];
  rawEnd: { lat: number; lon: number };
  deflectionSumDeg: number;
  linearMisclosureM: number;
  closureRatio: string;
  perimeterM: number;
  areaM2: number;
  areaMethod: string;
  angularNote: string;
  adjustedCoords: { id: string; lat: number; lon: number }[];
};

type LevelRow = {
  setups: { i: number; hi: number; riseFall: number; correction: number; adjustedElevation: number }[];
  endElevationRaw: number;
  knownEndElevation?: number;
  closureErrorM: number;
  note: string;
};

type StakeoutRow = {
  station: { lat: number; lon: number };
  backsightAzimuthDeg: number;
  rows: { id: string; distanceM: number; azimuthDeg: number; turnDeg: number; turnLabel: string; elevationDeltaM?: number }[];
};

type SolarRow = {
  declinationDeg: number;
  equationOfTimeMin: number;
  azimuthDeg: number;
  elevationDeg: number;
  sunriseUtc: string | null;
  sunsetUtc: string | null;
  accuracyNote: string;
};

type GeodesicRow = {
  distanceM?: number;
  azimuth1Deg?: number;
  azimuth2Deg?: number;
  lat?: number;
  lon?: number;
  method: string;
  planarComparisonM?: number;
};

const DEFAULT_TRAVERSE = `{
  "legs": [
    {"from": "S1", "to": "S2", "bearingDeg": 90, "distM": 100},
    {"from": "S2", "to": "S3", "bearingDeg": 180, "distM": 100},
    {"from": "S3", "to": "S4", "bearingDeg": 270, "distM": 100},
    {"from": "S4", "to": "S1", "bearingDeg": 0, "distM": 100}
  ],
  "startLat": 24.86,
  "startLon": 67.0
}`;

const DEFAULT_LEVEL = `{
  "setups": [
    {"bs": 1.5, "fs": 0.5},
    {"bs": 2.0, "fs": 1.0},
    {"bs": 1.0, "fs": 2.5}
  ],
  "startElevation": 100,
  "knownEndElevation": 100.5
}`;

const DEFAULT_STAKEOUT = `{
  "stationLat": 24.86,
  "stationLon": 67.0,
  "backsightAzimuthDeg": 0,
  "points": [
    {"id": "D1", "lat": 24.860898, "lon": 67.0, "elevationM": 102.5},
    {"id": "D2", "lat": 24.86, "lon": 67.000898},
    {"id": "D3", "lat": 24.8605, "lon": 67.0005}
  ]
}`;

export function SurveyingApp() {
  const [traverseText, setTraverseText] = useState(DEFAULT_TRAVERSE);
  const [traverse, setTraverse] = useState<TraverseRow | null>(null);
  const [levelText, setLevelText] = useState(DEFAULT_LEVEL);
  const [level, setLevel] = useState<LevelRow | null>(null);
  const [stakeoutText, setStakeoutText] = useState(DEFAULT_STAKEOUT);
  const [stakeout, setStakeout] = useState<StakeoutRow | null>(null);
  const [solarText, setSolarText] = useState(`{"lat": 30.0, "lon": 69.0, "dateUtc": "2026-06-21T09:00:00Z"}`);
  const [solar, setSolar] = useState<SolarRow | null>(null);
  const [geoText, setGeoText] = useState(`{"mode": "inverse", "lat1": 24.86, "lon1": 67.01, "lat2": 31.5497, "lon2": 74.3436}`);
  const [geo, setGeo] = useState<GeodesicRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function call<T>(action: string, payload: Json): Promise<T> {
    const res = await fetch("/api/geoos/surveying", {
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
    try {
      if (action === "traverse") setTraverse(await call<TraverseRow>("traverse", JSON.parse(traverseText) as Json));
      else if (action === "level-run") setLevel(await call<LevelRow>("level-run", JSON.parse(levelText) as Json));
      else if (action === "stakeout") setStakeout(await call<StakeoutRow>("stakeout", JSON.parse(stakeoutText) as Json));
      else if (action === "solar") setSolar(await call<SolarRow>("solar", JSON.parse(solarText) as Json));
      else if (action === "geodesic") setGeo(await call<GeodesicRow>("geodesic", JSON.parse(geoText) as Json));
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
        <h2 className="text-sm font-semibold text-zinc-100">Surveying</h2>
        <span className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">dept B</span>
        <span className="text-[11px] text-zinc-500">traverse, levels, stakeout, solar, geodesic; computed on your inputs</span>
      </div>
      {error ? <div className="rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-300 break-words">{error}</div> : null}
      <div className="flex flex-wrap gap-6">
        <div className="flex min-w-[320px] flex-1 flex-col gap-3">
          <Panel title="Closed traverse (compass rule)">
            <textarea value={traverseText} onChange={(e) => setTraverseText(e.target.value)} spellCheck={false} className={ta} />
            <div className="mt-2">
              <button className={btn} onClick={() => run("traverse")} disabled={busy !== null}>Adjust traverse</button>
            </div>
            {traverse ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Linear misclosure" value={`${traverse.linearMisclosureM.toExponential(3)} m`} />
                  <Stat label="Closure ratio" value={traverse.closureRatio} />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Perimeter" value={`${traverse.perimeterM.toFixed(1)} m`} />
                  <Stat label="Area" value={`${traverse.areaM2.toFixed(2)} m2`} />
                </div>
                <div>Raw end: {traverse.rawEnd.lat.toFixed(8)}, {traverse.rawEnd.lon.toFixed(8)} (closes back to start after adjustment)</div>
                <div>Deflection sum: {traverse.deflectionSumDeg.toFixed(4)} deg</div>
                <p className="text-[10px] text-zinc-500">{traverse.angularNote}</p>
                <table className="w-full text-left text-[11px]">
                  <thead><tr className="text-zinc-500"><th className="pr-2">station</th><th className="pr-2">lat</th><th>lon</th></tr></thead>
                  <tbody>
                    {traverse.adjustedCoords.map((c) => (
                      <tr key={c.id}><td className="pr-2 text-zinc-200">{c.id}</td><td className="pr-2">{c.lat.toFixed(8)}</td><td>{c.lon.toFixed(8)}</td></tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-[10px] text-zinc-500">{traverse.areaMethod}</p>
              </div>
            ) : (
              <p className="mt-2 text-xs text-zinc-500">Run the adjustment to see the misclosure, closure ratio, adjusted coordinates and area.</p>
            )}
          </Panel>
          <Panel title="Differential level run">
            <textarea value={levelText} onChange={(e) => setLevelText(e.target.value)} spellCheck={false} className={ta} />
            <div className="mt-2">
              <button className={btn} onClick={() => run("level-run")} disabled={busy !== null}>Adjust levels</button>
            </div>
            {level ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Closure error" value={`${level.closureErrorM.toFixed(6)} m`} />
                  <Stat label="Raw end elevation" value={`${level.endElevationRaw.toFixed(4)} m`} />
                </div>
                <table className="w-full text-left text-[11px]">
                  <thead><tr className="text-zinc-500"><th className="pr-2">setup</th><th className="pr-2">HI</th><th className="pr-2">rise/fall</th><th className="pr-2">correction</th><th>adjusted</th></tr></thead>
                  <tbody>
                    {level.setups.map((s) => (
                      <tr key={s.i}><td className="pr-2">{s.i + 1}</td><td className="pr-2">{s.hi.toFixed(3)}</td><td className="pr-2">{s.riseFall.toFixed(3)}</td><td className="pr-2">{s.correction.toFixed(4)}</td><td>{s.adjustedElevation.toFixed(4)}</td></tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-[10px] text-zinc-500">{level.note}</p>
              </div>
            ) : null}
          </Panel>
        </div>
        <div className="flex min-w-[320px] flex-1 flex-col gap-3">
          <Panel title="Stakeout sheet">
            <textarea value={stakeoutText} onChange={(e) => setStakeoutText(e.target.value)} spellCheck={false} className={ta} />
            <div className="mt-2">
              <button className={btn} onClick={() => run("stakeout")} disabled={busy !== null}>Compute stakeout</button>
            </div>
            {stakeout ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <table className="w-full text-left text-[11px]">
                  <thead><tr className="text-zinc-500"><th className="pr-2">id</th><th className="pr-2">distance m</th><th className="pr-2">azimuth</th><th className="pr-2">turn</th><th>elev delta</th></tr></thead>
                  <tbody>
                    {stakeout.rows.map((r) => (
                      <tr key={r.id}><td className="pr-2 text-zinc-200">{r.id}</td><td className="pr-2">{r.distanceM.toFixed(3)}</td><td className="pr-2">{r.azimuthDeg.toFixed(4)}</td><td className="pr-2">{r.turnLabel}</td><td>{r.elevationDeltaM === undefined ? "n/a" : r.elevationDeltaM}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </Panel>
          <Panel title="Solar position (NOAA equations)">
            <textarea value={solarText} onChange={(e) => setSolarText(e.target.value)} spellCheck={false} className="h-20 w-full rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300" />
            <div className="mt-2">
              <button className={btn} onClick={() => run("solar")} disabled={busy !== null}>Compute solar</button>
            </div>
            {solar ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Azimuth" value={`${solar.azimuthDeg.toFixed(2)} deg`} />
                  <Stat label="Elevation" value={`${solar.elevationDeg.toFixed(2)} deg`} />
                </div>
                <div>Declination {solar.declinationDeg.toFixed(3)} deg, equation of time {solar.equationOfTimeMin.toFixed(2)} min</div>
                <div>Sunrise {solar.sunriseUtc ?? "none"} UTC, sunset {solar.sunsetUtc ?? "none"} UTC</div>
                <p className="text-[10px] text-zinc-500">{solar.accuracyNote}</p>
              </div>
            ) : null}
          </Panel>
          <Panel title="Geodesic (Vincenty, WGS84)">
            <textarea value={geoText} onChange={(e) => setGeoText(e.target.value)} spellCheck={false} className="h-20 w-full rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300" />
            <div className="mt-2">
              <button className={btn} onClick={() => run("geodesic")} disabled={busy !== null}>Solve</button>
            </div>
            {geo ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                {geo.distanceM !== undefined ? (
                  <>
                    <Stat label="Distance" value={`${(geo.distanceM / 1000).toFixed(4)} km`} />
                    <div>Azimuth 1 {geo.azimuth1Deg?.toFixed(4)} deg, azimuth 2 {geo.azimuth2Deg?.toFixed(4)} deg</div>
                    <div>Planar haversine comparison: {((geo.planarComparisonM ?? 0) / 1000).toFixed(4)} km</div>
                  </>
                ) : (
                  <>
                    <div>Direct result: {geo.lat?.toFixed(8)}, {geo.lon?.toFixed(8)}</div>
                    <div>Final azimuth: {geo.azimuth2Deg?.toFixed(4)} deg</div>
                  </>
                )}
                <p className="text-[10px] text-zinc-500">{geo.method}</p>
              </div>
            ) : null}
          </Panel>
        </div>
      </div>
    </div>
  );
}
