"use client";

// GEO OS Topo app: department C topographic workbench. Gridding, contours,
// spot queries, slope and aspect, hillshade, profiles, viewshed. Every result
// comes from POST /api/geoos/topo.

import { useState } from "react";
import { Panel, Stat } from "./shared-ui";

type Json = Record<string, unknown>;

type ContourCount = { level: number; segments: number };

const DEFAULT_POINTS = `[
  {"lat": 24.80, "lon": 67.000, "elevM": 0}, {"lat": 24.80, "lon": 67.005, "elevM": 24}, {"lat": 24.80, "lon": 67.010, "elevM": 42},
  {"lat": 24.8025, "lon": 67.000, "elevM": 24}, {"lat": 24.8025, "lon": 67.005, "elevM": 42}, {"lat": 24.8025, "lon": 67.010, "elevM": 24},
  {"lat": 24.805, "lon": 67.000, "elevM": 42}, {"lat": 24.805, "lon": 67.005, "elevM": 24}, {"lat": 24.805, "lon": 67.010, "elevM": 0},
  {"lat": 24.8025, "lon": 67.0125, "elevM": 18}
]`;

export function TopoApp() {
  const [pointsText, setPointsText] = useState(DEFAULT_POINTS);
  const [contours, setContours] = useState<ContourCount[] | null>(null);
  const [slope, setSlope] = useState<{ meanSlopeDeg: number; maxSlopeDeg: number; aspectHistogram: number[]; note: string } | null>(null);
  const [profileText, setProfileText] = useState(`{"start": [24.8, 67.0], "end": [24.805, 67.01], "samples": 40}`);
  const [profile, setProfile] = useState<{ samples: number; minM: number; maxM: number; gainM: number; lossM: number; note: string; distanceM: number[]; elevM: number[] } | null>(null);
  const [spotText, setSpotText] = useState(`{"query": [24.8025, 67.005]}`);
  const [spot, setSpot] = useState<{ elevM: number; inside: boolean } | null>(null);
  const [viewshed, setViewshed] = useState<{ visibleCells: number; totalCells: number; visibleFraction: number; note: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function call<T>(action: string, payload: Json): Promise<T> {
    const res = await fetch("/api/geoos/topo", {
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
      const points = JSON.parse(pointsText) as unknown;
      if (action === "contours") {
        const r = await call<{ counts: ContourCount[] }>("contours", { points, levels: [10, 30, 50] });
        setContours(r.counts);
      } else if (action === "slope") {
        setSlope(await call("slope", { points }));
      } else if (action === "profile") {
        const parsed = JSON.parse(profileText) as Json;
        setProfile(await call("profile", { points, ...parsed }));
      } else if (action === "spot") {
        const parsed = JSON.parse(spotText) as Json;
        setSpot(await call("spot", { points, ...parsed }));
      } else if (action === "viewshed") {
        const parsed = JSON.parse(spotText) as Json;
        const q = parsed.query as [number, number];
        setViewshed(await call("viewshed", { points, observer: { lat: q[0], lon: q[1], heightM: 10 }, radiusM: 600 }));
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
        <h2 className="text-sm font-semibold text-zinc-100">Topo</h2>
        <span className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">dept C</span>
        <span className="text-[11px] text-zinc-500">terrain products from scattered elevation points</span>
      </div>
      {error ? <div className="rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-300 break-words">{error}</div> : null}
      <div className="flex flex-wrap gap-6">
        <div className="flex min-w-[320px] flex-1 flex-col gap-3">
          <Panel title="Elevation points (lat, lon, elevM)">
            <textarea value={pointsText} onChange={(e) => setPointsText(e.target.value)} spellCheck={false} className={ta} />
            <div className="mt-2 flex flex-wrap gap-2">
              <button className={btn} onClick={() => run("contours")} disabled={busy !== null}>Contours at 10/30/50 m</button>
              <button className={btn} onClick={() => run("slope")} disabled={busy !== null}>Slope and aspect</button>
            </div>
            {contours ? (
              <div className="mt-2 flex flex-col gap-1 text-xs text-zinc-300">
                {contours.map((c) => (
                  <div key={c.level}>{c.level} m contour: {c.segments} segments</div>
                ))}
              </div>
            ) : null}
            {slope ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Mean slope" value={`${slope.meanSlopeDeg.toFixed(2)} deg`} />
                  <Stat label="Max slope" value={`${slope.maxSlopeDeg.toFixed(2)} deg`} />
                </div>
                <div>Aspect histogram N/NE/E/SE/S/SW/W/NW: {slope.aspectHistogram.join(", ")}</div>
                <p className="text-[10px] text-zinc-500">{slope.note}</p>
              </div>
            ) : null}
          </Panel>
          <Panel title="Terrain profile">
            <textarea value={profileText} onChange={(e) => setProfileText(e.target.value)} spellCheck={false} className={ta} />
            <div className="mt-2">
              <button className={btn} onClick={() => run("profile")} disabled={busy !== null}>Sample profile</button>
            </div>
            {profile ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Gain" value={`${profile.gainM.toFixed(1)} m`} />
                  <Stat label="Loss" value={`${profile.lossM.toFixed(1)} m`} />
                </div>
                <div>Range {profile.minM.toFixed(1)} to {profile.maxM.toFixed(1)} m over {profile.samples} samples</div>
                <ProfileChart distanceM={profile.distanceM} elevM={profile.elevM} />
                <p className="text-[10px] text-zinc-500">{profile.note}</p>
              </div>
            ) : null}
          </Panel>
        </div>
        <div className="flex min-w-[320px] flex-1 flex-col gap-3">
          <Panel title="Spot query and viewshed (observer)">
            <textarea value={spotText} onChange={(e) => setSpotText(e.target.value)} spellCheck={false} className={ta} />
            <div className="mt-2 flex flex-wrap gap-2">
              <button className={btn} onClick={() => run("spot")} disabled={busy !== null}>Spot elevation</button>
              <button className={btn} onClick={() => run("viewshed")} disabled={busy !== null}>Viewshed (10 m observer)</button>
            </div>
            {spot ? (
              <p className="mt-2 text-xs text-zinc-300">Spot elevation {spot.elevM.toFixed(2)} m ({spot.inside ? "inside grid, bilinear" : "outside grid, nearest cell"})</p>
            ) : null}
            {viewshed ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Visible samples" value={`${viewshed.visibleCells}/${viewshed.totalCells}`} />
                  <Stat label="Fraction" value={`${(viewshed.visibleFraction * 100).toFixed(1)}%`} />
                </div>
                <p className="text-[10px] text-zinc-500">{viewshed.note}</p>
              </div>
            ) : null}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function ProfileChart({ distanceM, elevM }: { distanceM: number[]; elevM: number[] }) {
  if (elevM.length < 2) return null;
  const minE = Math.min(...elevM);
  const maxE = Math.max(...elevM);
  const spanE = maxE - minE || 1;
  const maxD = distanceM[distanceM.length - 1] || 1;
  const pts = elevM.map((v, i) => `${((distanceM[i] / maxD) * 300 + 6).toFixed(1)},${(96 - ((v - minE) / spanE) * 84).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 312 102" className="w-full max-w-[360px] rounded-md border border-zinc-800 bg-zinc-950">
      <polyline points={pts} fill="none" stroke="#34d399" strokeWidth="2" />
    </svg>
  );
}
