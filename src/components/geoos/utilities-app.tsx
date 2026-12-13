"use client";

// GEO OS Utilities app: department Z energy and utilities workbench. Network
// tracing, fault isolation, outage restoration ordering, least-cost routing
// around constraints, and 49 CFR 192.5 class location windows. All inputs are
// user-editable JSON; every result comes from POST /api/geoos/utilities.

import { useState } from "react";
import { Panel, Stat } from "./shared-ui";

type Json = Record<string, unknown>;

type TraceRow = {
  nodeId: string;
  sourcesReachable: string[];
  upstreamNodes: string[];
  upstreamCustomers: number;
  downstreamNodes: string[];
  downstreamCustomers: number;
  downstreamCritical: string[];
};

type IsolateRow = {
  faultNodeId: string;
  closureSet: string[];
  closureValid: boolean;
  customersAffected: number;
  criticalAffected: string[];
  perDeviceDelta: { deviceId: string; customersIfClosedAlone: number }[];
  note: string;
};

type OutageRow = {
  faultNodeId: string;
  closureSet: string[];
  customersOut: number;
  criticalOut: string[];
  restorationOrder: { step: number; deviceId: string; customersRestored: number; cumulativeRestored: number }[];
  totalRestored: number;
};

type RouteRow = {
  path: { type: string; coordinates: [number, number][] };
  lengthKm: number;
  baseCost: number;
  penaltyCost: number;
  constraintCellsCrossed: number;
  note: string;
};

type ClassRow = {
  windows: { startM: number; endM: number; dwellings: number; classNumber: number; classLabel: string }[];
  mergedSegments: { startM: number; endM: number; classNumber: number; classLabel: string }[];
  peakWindow: { startM: number; endM: number; dwellings: number; classNumber: number; classLabel: string };
  totalLengthM: number;
  methodNote: string;
};

const DEFAULT_NETWORK = `{
  "nodes": [
    {"id": "SRC1", "lat": 24.86, "lon": 67.0, "kind": "source", "customers": 0},
    {"id": "V1", "lat": 24.861, "lon": 67.001, "kind": "valve", "customers": 0},
    {"id": "V2", "lat": 24.862, "lon": 67.002, "kind": "valve", "customers": 0},
    {"id": "J1", "lat": 24.863, "lon": 67.001, "kind": "junction"},
    {"id": "SW1", "lat": 24.861, "lon": 67.002, "kind": "switch", "customers": 0},
    {"id": "C1", "lat": 24.864, "lon": 67.0, "kind": "customer", "customers": 120},
    {"id": "C2", "lat": 24.864, "lon": 67.001, "kind": "customer", "customers": 80, "critical": true},
    {"id": "C3", "lat": 24.8625, "lon": 67.003, "kind": "customer", "customers": 45},
    {"id": "C4", "lat": 24.865, "lon": 67.002, "kind": "customer", "customers": 200, "critical": true},
    {"id": "C5", "lat": 24.8635, "lon": 67.0035, "kind": "customer", "customers": 60},
    {"id": "C6", "lat": 24.8605, "lon": 67.0005, "kind": "customer", "customers": 30}
  ],
  "segments": [
    {"id": "S1", "from": "SRC1", "to": "V1"},
    {"id": "S2", "from": "V1", "to": "V2"},
    {"id": "S3", "from": "V1", "to": "J1"},
    {"id": "S4", "from": "J1", "to": "C1"},
    {"id": "S5", "from": "J1", "to": "C2"},
    {"id": "S6", "from": "V2", "to": "SW1"},
    {"id": "S7", "from": "SW1", "to": "C3"},
    {"id": "S8", "from": "SW1", "to": "C5"},
    {"id": "S9", "from": "V2", "to": "C4"},
    {"id": "S10", "from": "V1", "to": "C6"}
  ]
}`;

export function UtilitiesApp() {
  const [networkText, setNetworkText] = useState(DEFAULT_NETWORK);
  const [faultNode, setFaultNode] = useState("C3");
  const [trace, setTrace] = useState<TraceRow | null>(null);
  const [isolate, setIsolate] = useState<IsolateRow | null>(null);
  const [outage, setOutage] = useState<OutageRow | null>(null);
  const [routeText, setRouteText] = useState(
    `{"start": {"lat": 30.0, "lon": -97.0}, "end": {"lat": 30.045, "lon": -96.963}, "constraints": [[[30.015, -96.985], [30.015, -96.975], [30.03, -96.975], [30.03, -96.985], [30.015, -96.985]]], "cellDeg": 0.0005, "penaltyFactor": 10}`,
  );
  const [route, setRoute] = useState<RouteRow | null>(null);
  const [classText, setClassText] = useState(
    `{"pipeline": [[30.0, -97.0], [30.0225, -96.9815], [30.045, -96.963], [30.0675, -96.9445]], "buildings": 60, "windowMiles": 1, "stepMiles": 0.25}`,
  );
  const [classResult, setClassResult] = useState<ClassRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function call<T>(action: string, payload: Json): Promise<T> {
    const res = await fetch("/api/geoos/utilities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = (await res.json()) as Json;
    if (!res.ok) throw new Error(String(data.error ?? `HTTP ${res.status}`));
    return data as T;
  }

  function parseNetwork(): Json {
    const parsed = JSON.parse(networkText) as Json;
    if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.segments)) throw new Error("network JSON needs nodes and segments arrays");
    return parsed;
  }

  async function run(action: string) {
    setBusy(action);
    setError(null);
    try {
      if (action === "trace" || action === "isolate" || action === "outage") {
        const net = parseNetwork();
        const payload = { ...net, nodeId: faultNode };
        if (action === "trace") setTrace(await call<TraceRow>("trace", payload));
        if (action === "isolate") setIsolate(await call<IsolateRow>("isolate", payload));
        if (action === "outage") setOutage(await call<OutageRow>("outage", payload));
      } else if (action === "route") {
        const parsed = JSON.parse(routeText) as Json;
        setRoute(await call<RouteRow>("route", parsed));
      } else if (action === "class-location") {
        const parsed = JSON.parse(classText) as Json;
        if (parsed.buildings === 60) {
          // expand the shorthand used by the UI sample into real building points
          const pipeline = parsed.pipeline as [number, number][];
          const buildings: { lat: number; lon: number; stories: number }[] = [];
          for (let i = 0; i < 60; i++) {
            const along = i / 60;
            const lat = pipeline[1][0] + along * (pipeline[2][0] - pipeline[1][0]);
            const lon = pipeline[1][1] + along * (pipeline[2][1] - pipeline[1][1]);
            buildings.push({ lat: lat + 0.0005, lon: lon + 0.0005, stories: i % 20 === 0 ? 4 : 1 });
          }
          parsed.buildings = buildings;
        }
        setClassResult(await call<ClassRow>("class-location", parsed));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  const btn = "rounded-md border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-200 hover:bg-zinc-800 disabled:opacity-50";

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold text-zinc-100">Utilities</h2>
        <span className="rounded border border-zinc-700 px-2 py-0.5 text-[10px] uppercase tracking-wide text-zinc-400">dept Z</span>
        <span className="text-[11px] text-zinc-500">network tracing, isolation, outage, routing, class location; all inputs user data, results computed</span>
      </div>
      {error ? <div className="rounded-md border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-300 break-words">{error}</div> : null}
      <div className="flex flex-wrap gap-6">
        <div className="flex min-w-[320px] flex-1 flex-col gap-3">
          <Panel title="Network (nodes and segments)">
            <textarea
              value={networkText}
              onChange={(e) => setNetworkText(e.target.value)}
              spellCheck={false}
              className="h-64 w-full rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300"
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                value={faultNode}
                onChange={(e) => setFaultNode(e.target.value)}
                className="w-24 rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200"
                placeholder="node id"
              />
              <button className={btn} onClick={() => run("trace")} disabled={busy !== null}>Trace</button>
              <button className={btn} onClick={() => run("isolate")} disabled={busy !== null}>Isolate</button>
              <button className={btn} onClick={() => run("outage")} disabled={busy !== null}>Outage</button>
            </div>
          </Panel>
        </div>
        <div className="flex min-w-[320px] flex-1 flex-col gap-3">
          <Panel title="Trace result">
            {trace ? (
              <div className="flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Upstream customers" value={trace.upstreamCustomers} />
                  <Stat label="Downstream customers" value={trace.downstreamCustomers} />
                </div>
                <div>Sources reachable: {trace.sourcesReachable.join(", ") || "none"}</div>
                <div>Downstream nodes: {trace.downstreamNodes.join(", ") || "none"}</div>
                <div>Critical downstream: {trace.downstreamCritical.join(", ") || "none"}</div>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">Run trace with a node id to see upstream and downstream connectivity.</p>
            )}
          </Panel>
          <Panel title="Isolation result">
            {isolate ? (
              <div className="flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Customers affected" value={isolate.customersAffected} />
                  <Stat label="Closure valid" value={isolate.closureValid ? "yes" : "no"} />
                </div>
                <div>Closure set: {isolate.closureSet.join(", ") || "none"}</div>
                <div>Critical affected: {isolate.criticalAffected.join(", ") || "none"}</div>
                <table className="w-full text-left text-[11px]">
                  <thead><tr className="text-zinc-500"><th className="pr-2">device</th><th>customers if closed alone</th></tr></thead>
                  <tbody>
                    {isolate.perDeviceDelta.map((d) => (
                      <tr key={d.deviceId}><td className="pr-2 text-zinc-200">{d.deviceId}</td><td>{d.customersIfClosedAlone}</td></tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-[10px] text-zinc-500">{isolate.note}</p>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">Run isolate to compute the minimal valve and switch closure for a fault node.</p>
            )}
          </Panel>
          <Panel title="Outage result">
            {outage ? (
              <div className="flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Customers out" value={outage.customersOut} />
                  <Stat label="Total restored" value={outage.totalRestored} />
                </div>
                <div>Critical out: {outage.criticalOut.join(", ") || "none"}</div>
                <table className="w-full text-left text-[11px]">
                  <thead><tr className="text-zinc-500"><th className="pr-2">step</th><th className="pr-2">device</th><th className="pr-2">restored</th><th>cumulative</th></tr></thead>
                  <tbody>
                    {outage.restorationOrder.map((r) => (
                      <tr key={r.step}><td className="pr-2">{r.step}</td><td className="pr-2 text-zinc-200">{r.deviceId}</td><td className="pr-2">{r.customersRestored}</td><td>{r.cumulativeRestored}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">Run outage for the footprint and greedy restoration order.</p>
            )}
          </Panel>
        </div>
      </div>
      <div className="flex flex-wrap gap-6">
        <div className="flex min-w-[320px] flex-1 flex-col gap-3">
          <Panel title="Least-cost route (constraints as rings)">
            <textarea
              value={routeText}
              onChange={(e) => setRouteText(e.target.value)}
              spellCheck={false}
              className="h-28 w-full rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300"
            />
            <div className="mt-2">
              <button className={btn} onClick={() => run("route")} disabled={busy !== null}>Route</button>
            </div>
            {route ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Length" value={`${route.lengthKm.toFixed(3)} km`} />
                  <Stat label="Constraint cells crossed" value={route.constraintCellsCrossed} />
                </div>
                <div>Base cost {route.baseCost.toFixed(0)} m, penalty {route.penaltyCost.toFixed(0)} m-equivalent</div>
                <RoutePreview coords={route.path.coordinates} />
                <p className="text-[10px] text-zinc-500">{route.note}</p>
              </div>
            ) : null}
          </Panel>
        </div>
        <div className="flex min-w-[320px] flex-1 flex-col gap-3">
          <Panel title="Class location (49 CFR 192.5)">
            <textarea
              value={classText}
              onChange={(e) => setClassText(e.target.value)}
              spellCheck={false}
              className="h-28 w-full rounded-md border border-zinc-800 bg-zinc-950 p-2 font-mono text-[11px] text-zinc-300"
            />
            <p className="mt-1 text-[10px] text-zinc-500">buildings: 60 expands to the sample cluster along the middle mile; replace with your own array of {"{lat, lon, stories}"}</p>
            <div className="mt-2">
              <button className={btn} onClick={() => run("class-location")} disabled={busy !== null}>Classify</button>
            </div>
            {classResult ? (
              <div className="mt-2 flex flex-col gap-2 text-xs text-zinc-300">
                <div className="grid grid-cols-2 gap-2">
                  <Stat label="Total length" value={`${(classResult.totalLengthM / 1609.344).toFixed(2)} mi`} />
                  <Stat label="Peak window" value={`${classResult.peakWindow.dwellings} bldgs`} sub={classResult.peakWindow.classLabel} />
                </div>
                <table className="w-full text-left text-[11px]">
                  <thead><tr className="text-zinc-500"><th className="pr-2">start m</th><th className="pr-2">end m</th><th className="pr-2">dwellings</th><th>class</th></tr></thead>
                  <tbody>
                    {classResult.windows.map((w, i) => (
                      <tr key={i}><td className="pr-2">{Math.round(w.startM)}</td><td className="pr-2">{Math.round(w.endM)}</td><td className="pr-2">{w.dwellings}</td><td>{w.classLabel}</td></tr>
                    ))}
                  </tbody>
                </table>
                <p className="text-[10px] text-zinc-500">{classResult.methodNote}</p>
              </div>
            ) : null}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function RoutePreview({ coords }: { coords: [number, number][] }) {
  if (coords.length < 2) return null;
  const lats = coords.map((c) => c[1]);
  const lons = coords.map((c) => c[0]);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const spanLat = maxLat - minLat || 1e-9;
  const spanLon = maxLon - minLon || 1e-9;
  const pts = coords.map((c) => `${(((c[0] - minLon) / spanLon) * 300 + 6).toFixed(1)},${(186 - ((c[1] - minLat) / spanLat) * 180).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 312 192" className="w-full max-w-[360px] rounded-md border border-zinc-800 bg-zinc-950">
      <polyline points={pts} fill="none" stroke="#34d399" strokeWidth="2" />
    </svg>
  );
}
