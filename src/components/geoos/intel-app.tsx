"use client";

// GEO OS Intel app: Geospatial Intelligence and Public Safety (dept W).
// Five capabilities over user-supplied data, all computed by the pure lib
// through POST /api/geoos/intel:
//   - Hotspot KDE: Gaussian kernel density on a local grid with Silverman,
//     Scott or fixed bandwidth, SVG heatmap with color legend, top hotspot
//     cells and a leave-one-out bandwidth comparison table (Silverman 1986).
//   - DBSCAN incident clusters (Ester et al 1996) with core/border/noise
//     labels, hull area and density-ranked cluster cards.
//   - Watchlist proximity monitor: static user-supplied subjects and sites,
//     inside/near/clear verdicts, exponential recency, priority bars with the
//     formula per row. No tracking feed; stated in the UI.
//   - Patrol route coverage: corridor area (segment-rectangle approximation,
//     honestly labeled), POI coverage, gaps and greedy insertion order.
//   - Shift response matrix: nearest-assignment travel times with p50/p90 and
//     over/under-loaded stations; honestly labeled as assignment math, not a
//     dispatch simulation.
// Every sample is deterministic, marked SAMPLE and local to Karachi; every
// API error is surfaced verbatim.

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Panel, fmtNumber } from "./shared-ui";

// ---------------------------------------------------------------- types

type LatLon = { lat: number; lon: number };

type KdeCell = { row: number; col: number; xM: number; yM: number; lat: number; lon: number; density: number };

type KdeResult = {
  n: number;
  projection: { origin: LatLon; maxAbsXM: number; maxAbsYM: number; validityNote: string };
  bandwidth: { requested: string; mode: string; usedHM: number; silvermanHM: number | null; scottHM: number | null; fixedHM: number | null; silvermanFormula: string | null; scottFormula: string | null; diagnostics: { pooledN: number; pooledSd: number; pooledIqr: number } };
  grid: { cols: number; rows: number; cellSizeM: number; xMinM: number; xMaxM: number; yMinM: number; yMaxM: number; cellAreaM2: number };
  cells: KdeCell[];
  densityUnits: string;
  maxDensity: number;
  totalMassApprox: number;
  topHotspots: { rank: number; row: number; col: number; lat: number; lon: number; density: number }[];
  loo: { computed: boolean; rows: { label: string; hM: number; looLogLik: number; meanLogLik: number }[]; bestLabel: string | null; note: string };
  notes: string[];
};

type DbscanCluster = {
  id: number;
  rank: number | null;
  count: number;
  coreCount: number;
  borderCount: number;
  centroidLat: number;
  centroidLon: number;
  hullAreaM2: number | null;
  density: number | null;
};

type DbscanResult = {
  n: number;
  epsM: number;
  minPts: number;
  metric: string;
  origin: LatLon | null;
  labels: number[];
  isCore: boolean[];
  clusters: DbscanCluster[];
  noiseIndices: number[];
  clusterCount: number;
  noiseCount: number;
  note: string;
};

type WatchRow = {
  subjectId: string;
  subjectLabel: string;
  siteId: string;
  siteLabel: string;
  distanceM: number;
  radiusM: number;
  ratio: number;
  verdict: "inside" | "near" | "clear";
  ageMinutes: number;
  recency: number;
  verdictFactor: number;
  priorityScore: number;
  formula: string;
};

type WatchlistResult = {
  nowIso: string;
  halfLifeMinutes: number;
  subjectCount: number;
  siteCount: number;
  pairCount: number;
  rows: WatchRow[];
  priority: WatchRow[];
  includeClear: boolean;
  note: string;
};

type PatrolPoiRow = {
  id: string;
  label: string;
  lat: number;
  lon: number;
  distToRouteM: number;
  nearestChainageM: number;
  covered: boolean;
  detourM: number;
  coveragePerKm: number | null;
  insertAtChainageM: number | null;
};

type PatrolResult = {
  routePositions: number;
  segments: number;
  routeLengthM: number;
  waypointSpacingM: number;
  corridor: { halfWidthM: number; areaM2: number; formula: string; approximationNote: string };
  pois: PatrolPoiRow[];
  coveredCount: number;
  totalCount: number;
  coveragePct: number;
  gaps: PatrolPoiRow[];
  insertionOrder: { rank: number; id: string; detourM: number; coveragePerKm: number | null; insertAtChainageM: number | null }[];
  notes: string[];
};

type ResponseResult = {
  incidentCount: number;
  stationCount: number;
  detourRatio: number;
  maxResponseMin: number;
  rows: { id: string; assignedStationId: string; assignedStationLabel: string; distanceM: number; travelTimeMin: number; verdict: "covered" | "marginal" | "uncovered"; stationTimes: { stationId: string; travelTimeMin: number }[] }[];
  stations: { id: string; label: string; speedKph: number; assignedIncidentIds: string[]; count: number; fairShare: number; delta: number; status: "over" | "under" | "balanced" }[];
  percentiles: { p50Min: number; p90Min: number; method: string };
  summary: { covered: number; marginal: number; uncovered: number };
  note: string;
};

type SampleIncidents = { synthetic: true; note: string; incidents: { id: string; lat: number; lon: number; type: string }[] };
type SampleWatchlist = { synthetic: true; note: string; referenceNow: string; halfLifeMinutes: number; subjects: unknown[]; sites: unknown[] };
type SamplePatrol = { synthetic: true; note: string; route: [number, number][]; corridorHalfWidthM: number; waypointSpacingM: number; pois: unknown[] };
type SampleResponse = { synthetic: true; note: string; stations: unknown[]; incidents: unknown[]; detourRatio: number; maxResponseMin: number };

// ------------------------------------------------------------ small ui

const TABS = [
  { id: "kde", label: "Hotspots (KDE)" },
  { id: "dbscan", label: "Clusters (DBSCAN)" },
  { id: "watchlist", label: "Watchlist" },
  { id: "patrol", label: "Patrol coverage" },
  { id: "response", label: "Response matrix" },
] as const;
type TabId = (typeof TABS)[number]["id"];

function StatCell({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-2" aria-label={`${label}: ${value}`}>
      <div className="text-[10px] uppercase tracking-wider text-zinc-500 leading-tight">{label}</div>
      <div className="mt-1 font-mono text-sm text-zinc-100 break-all">{value}</div>
    </div>
  );
}

function Caveat({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-2 rounded border border-amber-900/60 bg-amber-950/30 px-2.5 py-2 text-xs leading-relaxed text-amber-300/90">{children}</p>
  );
}

function HonestNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="mt-2 rounded border border-sky-900/60 bg-sky-950/30 px-2.5 py-2 text-xs leading-relaxed text-sky-300/90">{children}</p>
  );
}

function ErrorBox({ message }: { message: string }) {
  return (
    <div className="mt-3 rounded border border-red-900 bg-red-950/40 px-3 py-2" aria-label="error">
      <div className="text-[10px] font-semibold uppercase tracking-wider text-red-400">Error (verbatim)</div>
      <div className="mt-1 font-mono text-xs leading-relaxed text-red-200 break-words">{message}</div>
    </div>
  );
}

function VerdictBadge({ verdict }: { verdict: string }) {
  const styles: Record<string, string> = {
    inside: "bg-red-600/20 text-red-300 border-red-700 hover:bg-red-600/30",
    near: "bg-amber-600/20 text-amber-300 border-amber-700 hover:bg-amber-600/30",
    clear: "bg-emerald-600/20 text-emerald-300 border-emerald-700 hover:bg-emerald-600/30",
    covered: "bg-emerald-600/20 text-emerald-300 border-emerald-700 hover:bg-emerald-600/30",
    marginal: "bg-amber-600/20 text-amber-300 border-amber-700 hover:bg-amber-600/30",
    uncovered: "bg-red-600/20 text-red-300 border-red-700 hover:bg-red-600/30",
    over: "bg-red-600/20 text-red-300 border-red-700 hover:bg-red-600/30",
    under: "bg-amber-600/20 text-amber-300 border-amber-700 hover:bg-amber-600/30",
    balanced: "bg-emerald-600/20 text-emerald-300 border-emerald-700 hover:bg-emerald-600/30",
  };
  return (
    <Badge variant="outline" className={`px-1.5 py-0 text-[10px] ${styles[verdict] ?? "bg-zinc-700/40 text-zinc-300 border-zinc-600"}`}>
      {verdict}
    </Badge>
  );
}

// magma-like 8 stop color ramp for the heatmap
const RAMP: [number, number, number][] = [
  [0, 0, 4],
  [50, 10, 90],
  [120, 28, 109],
  [181, 54, 122],
  [227, 74, 111],
  [251, 136, 97],
  [254, 194, 135],
  [252, 253, 191],
];

function rampColor(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(scaled));
  const f = scaled - i;
  const a = RAMP[i];
  const b = RAMP[i + 1];
  const r = Math.round(a[0] + (b[0] - a[0]) * f);
  const g = Math.round(a[1] + (b[1] - a[1]) * f);
  const bl = Math.round(a[2] + (b[2] - a[2]) * f);
  return `rgb(${r},${g},${bl})`;
}

const EARTH_R = 6371008.8;
const RAD = Math.PI / 180;

function projectLocal(p: LatLon, origin: LatLon): { x: number; y: number } {
  return {
    x: EARTH_R * (p.lon - origin.lon) * RAD * Math.cos(origin.lat * RAD),
    y: EARTH_R * (p.lat - origin.lat) * RAD,
  };
}

const CLUSTER_COLORS = ["#38bdf8", "#f472b6", "#a3e635", "#fbbf24", "#c084fc", "#2dd4bf", "#fb923c", "#94a3b8"];

async function postIntel<T>(action: string, params: Record<string, unknown>): Promise<T> {
  const res = await fetch("/api/geoos/intel", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, params }),
  });
  const json = (await res.json()) as { action?: string; result?: T; synthetic?: boolean; error?: string };
  if (!res.ok) throw new Error(String(json.error ?? `HTTP ${res.status} from /api/geoos/intel`));
  return json.result as T;
}

async function loadSample<T>(kind: string): Promise<T> {
  return postIntel<T>("sample", { kind });
}

function parseJsonOrThrow(text: string, label: string): Record<string, unknown> {
  if (!text.trim()) throw new Error(`${label} is empty; paste JSON or load the SAMPLE data`);
  try {
    const parsed = JSON.parse(text) as unknown;
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(`${label} must be a JSON object`);
    }
    return parsed as Record<string, unknown>;
  } catch (e) {
    throw new Error(`${label} is not valid JSON: ${(e as Error).message}`);
  }
}

function parseArrayOrThrow(text: string, label: string): unknown[] {
  if (!text.trim()) throw new Error(`${label} is empty; paste JSON or load the SAMPLE data`);
  try {
    const parsed = JSON.parse(text) as unknown;
    if (!Array.isArray(parsed)) throw new Error(`${label} must be a JSON array`);
    return parsed;
  } catch (e) {
    throw new Error(`${label} is not valid JSON: ${(e as Error).message}`);
  }
}

function fmt(v: number | null | undefined, digits = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "n/a";
  return fmtNumber(v, digits);
}

function fmtSci(v: number | null | undefined, digits = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v) || v === 0) return "0";
  if (Math.abs(v) >= 0.01 || Math.abs(v) < 1e-300) return fmtNumber(v, digits);
  return v.toExponential(digits);
}

// ------------------------------------------------------------ component

export function IntelApp() {
  const [tab, setTab] = useState<TabId>("kde");

  // shared incident data (kde + dbscan tabs)
  const [incidentsText, setIncidentsText] = useState("");
  const [incidentsLabel, setIncidentsLabel] = useState("no data loaded");

  // kde inputs
  const [bandwidth, setBandwidth] = useState<"silverman" | "scott" | "fixed">("silverman");
  const [bandwidthHM, setBandwidthHM] = useState("250");
  const [cellSizeM, setCellSizeM] = useState("100");
  const [looCandidates, setLooCandidates] = useState("");
  const [kdeResult, setKdeResult] = useState<KdeResult | null>(null);

  // dbscan inputs
  const [epsM, setEpsM] = useState("150");
  const [minPts, setMinPts] = useState("4");
  const [metric, setMetric] = useState<"projected" | "haversine">("projected");
  const [dbscanResult, setDbscanResult] = useState<DbscanResult | null>(null);

  // watchlist inputs
  const [subjectsText, setSubjectsText] = useState("");
  const [sitesText, setSitesText] = useState("");
  const [halfLifeMinutes, setHalfLifeMinutes] = useState("60");
  const [nowIso, setNowIso] = useState("");
  const [includeClear, setIncludeClear] = useState(false);
  const [watchResult, setWatchResult] = useState<WatchlistResult | null>(null);

  // patrol inputs
  const [routeText, setRouteText] = useState("");
  const [poisText, setPoisText] = useState("");
  const [corridorHalfWidthM, setCorridorHalfWidthM] = useState("150");
  const [waypointSpacingM, setWaypointSpacingM] = useState("250");
  const [patrolResult, setPatrolResult] = useState<PatrolResult | null>(null);

  // response inputs
  const [respIncidentsText, setRespIncidentsText] = useState("");
  const [stationsText, setStationsText] = useState("");
  const [detourRatio, setDetourRatio] = useState("1.3");
  const [maxResponseMin, setMaxResponseMin] = useState("10");
  const [responseResult, setResponseResult] = useState<ResponseResult | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  function reset() {
    setError(null);
    setInfo(null);
  }

  async function run<T>(action: string, params: Record<string, unknown>, apply: (r: T) => void) {
    reset();
    setBusy(true);
    try {
      apply(await postIntel<T>(action, params));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  function incidentsPoints(): { lat: number; lon: number }[] {
    const raw = parseJsonOrThrow(incidentsText, "incident data");
    if (raw.type === "FeatureCollection" && Array.isArray(raw.features)) {
      const pts: { lat: number; lon: number }[] = [];
      for (let i = 0; i < (raw.features as Record<string, unknown>[]).length; i++) {
        const f = raw.features[i] as { geometry?: { type?: string; coordinates?: unknown } | null };
        if (f.geometry?.type !== "Point" || !Array.isArray(f.geometry.coordinates) || f.geometry.coordinates.length < 2) {
          throw new Error(`incident data feature ${i} is not a Point geometry`);
        }
        pts.push({ lat: f.geometry.coordinates[1] as number, lon: f.geometry.coordinates[0] as number });
      }
      if (pts.length === 0) throw new Error("incident data FeatureCollection has no Point features");
      return pts;
    }
    if (!Array.isArray(raw.points)) throw new Error('incident data must be {"points": [{lat, lon}, ...]} or a GeoJSON FeatureCollection of Points');
    return raw.points as { lat: number; lon: number }[];
  }

  async function loadIncidentSample() {
    reset();
    setBusy(true);
    try {
      const s = await loadSample<SampleIncidents>("incidents");
      setIncidentsText(JSON.stringify({ points: s.incidents }, null, 1));
      setIncidentsLabel("SAMPLE: 40 synthetic incidents, Karachi-local (not real data)");
      setInfo(s.note);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function runKde() {
    const points = incidentsPoints();
    const params: Record<string, unknown> = {
      points,
      bandwidth,
      grid: { cellSizeM: Number(cellSizeM) },
    };
    if (bandwidth === "fixed") params.bandwidthHM = Number(bandwidthHM);
    if (looCandidates.trim()) {
      const cands = looCandidates
        .split(",")
        .map((t) => Number(t.trim()))
        .filter((t) => Number.isFinite(t) && t > 0);
      if (cands.length > 0) params.looCandidates = cands;
    }
    await run<KdeResult>("kde", params, setKdeResult);
  }

  async function runDbscan() {
    const points = incidentsPoints();
    await run<DbscanResult>("dbscan", { points, epsM: Number(epsM), minPts: Number(minPts), metric }, setDbscanResult);
  }

  async function loadWatchlistSample() {
    reset();
    setBusy(true);
    try {
      const s = await loadSample<SampleWatchlist>("watchlist");
      setSubjectsText(JSON.stringify(s.subjects, null, 1));
      setSitesText(JSON.stringify(s.sites, null, 1));
      setNowIso(s.referenceNow);
      setHalfLifeMinutes(String(s.halfLifeMinutes));
      setInfo(s.note);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function runWatchlist() {
    const params: Record<string, unknown> = {
      subjects: parseArrayOrThrow(subjectsText, "subjects"),
      sites: parseArrayOrThrow(sitesText, "protected sites"),
      halfLifeMinutes: Number(halfLifeMinutes),
    };
    if (nowIso.trim()) params.nowIso = nowIso.trim();
    params.includeClear = includeClear;
    await run<WatchlistResult>("watchlist", params, setWatchResult);
  }

  async function loadPatrolSample() {
    reset();
    setBusy(true);
    try {
      const s = await loadSample<SamplePatrol>("patrol");
      setRouteText(JSON.stringify(s.route));
      setPoisText(JSON.stringify(s.pois, null, 1));
      setCorridorHalfWidthM(String(s.corridorHalfWidthM));
      setWaypointSpacingM(String(s.waypointSpacingM));
      setInfo(s.note);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function runPatrol() {
    await run<PatrolResult>(
      "patrol",
      {
        route: parseArrayOrThrow(routeText, "patrol route"),
        pois: poisText.trim() ? parseArrayOrThrow(poisText, "protected POIs") : [],
        corridorHalfWidthM: Number(corridorHalfWidthM),
        waypointSpacingM: Number(waypointSpacingM),
      },
      setPatrolResult
    );
  }

  async function loadResponseSample() {
    reset();
    setBusy(true);
    try {
      const s = await loadSample<SampleResponse>("response");
      setRespIncidentsText(JSON.stringify(s.incidents, null, 1));
      setStationsText(JSON.stringify(s.stations, null, 1));
      setDetourRatio(String(s.detourRatio));
      setMaxResponseMin(String(s.maxResponseMin));
      setInfo(s.note);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function runResponse() {
    const incidentsRaw = parseArrayOrThrow(respIncidentsText, "incidents");
    const asFc = {
      type: "FeatureCollection",
      features: (incidentsRaw as Record<string, unknown>[]).map((inc) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [inc.lon, inc.lat] },
        properties: { id: inc.id },
      })),
    };
    await run<ResponseResult>(
      "response",
      {
        incidentsGeojson: asFc,
        stations: parseArrayOrThrow(stationsText, "stations"),
        detourRatio: Number(detourRatio),
        maxResponseMin: Number(maxResponseMin),
      },
      setResponseResult
    );
  }

  // ------------------------------------------------------------ renderers

  function renderKde() {
    const r = kdeResult;
    return (
      <div className="space-y-3">
        <Panel title="Incident points (user data)">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={loadIncidentSample} disabled={busy}>
              Load SAMPLE incidents
            </Button>
            <span className="text-xs text-zinc-500">{incidentsLabel}</span>
          </div>
          <Textarea
            className="mt-2 min-h-28 font-mono text-xs"
            placeholder='{"points": [{"lat": 24.86, "lon": 67.0}, ...]} or a GeoJSON FeatureCollection of Points'
            value={incidentsText}
            onChange={(e) => setIncidentsText(e.target.value)}
          />
        </Panel>
        <Panel title="Kernel density estimation (Silverman 1986)">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <label className="text-xs text-zinc-400">
              bandwidth
              <select
                className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm text-zinc-100"
                value={bandwidth}
                onChange={(e) => setBandwidth(e.target.value as typeof bandwidth)}
              >
                <option value="silverman">silverman</option>
                <option value="scott">scott</option>
                <option value="fixed">fixed</option>
              </select>
            </label>
            <label className="text-xs text-zinc-400">
              fixed h (m)
              <Input className="mt-1" value={bandwidthHM} onChange={(e) => setBandwidthHM(e.target.value)} disabled={bandwidth !== "fixed"} />
            </label>
            <label className="text-xs text-zinc-400">
              cell size (m)
              <Input className="mt-1" value={cellSizeM} onChange={(e) => setCellSizeM(e.target.value)} />
            </label>
            <label className="text-xs text-zinc-400 sm:col-span-2">
              LOO candidates (m, comma separated)
              <Input className="mt-1" value={looCandidates} onChange={(e) => setLooCandidates(e.target.value)} placeholder="e.g. 100, 250, 500" />
            </label>
          </div>
          <Button className="mt-3" size="sm" onClick={runKde} disabled={busy}>
            {busy ? "Computing..." : "Compute KDE"}
          </Button>
          {r ? (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <StatCell label="points" value={String(r.n)} />
                <StatCell label="bandwidth used" value={`${fmt(r.bandwidth.usedHM, 1)} m (${r.bandwidth.mode})`} />
                <StatCell label="grid" value={`${r.grid.cols} x ${r.grid.rows} @ ${fmt(r.grid.cellSizeM, 0)} m`} />
                <StatCell label="grid mass integral" value={fmt(r.totalMassApprox, 4)} />
              </div>
              <KdeHeatmap result={r} incidents={incidentsText} />
              <div className="text-xs text-zinc-500">
                color scale: {fmtSci(0)} to {fmtSci(r.maxDensity)} expected points per m2 (sqrt normalized); top hotspots outlined in amber
              </div>
              <div className="overflow-x-auto rounded border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-900 text-zinc-400">
                    <tr>
                      <th className="px-2 py-1.5">rank</th>
                      <th className="px-2 py-1.5">cell</th>
                      <th className="px-2 py-1.5">lat</th>
                      <th className="px-2 py-1.5">lon</th>
                      <th className="px-2 py-1.5">density (pts/m2)</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {r.topHotspots.map((h) => (
                      <tr key={`${h.row}-${h.col}`} className="border-t border-zinc-800 text-zinc-300">
                        <td className="px-2 py-1">{h.rank}</td>
                        <td className="px-2 py-1">{`r${h.row} c${h.col}`}</td>
                        <td className="px-2 py-1">{fmt(h.lat, 5)}</td>
                        <td className="px-2 py-1">{fmt(h.lon, 5)}</td>
                        <td className="px-2 py-1">{fmtSci(h.density)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h3 className="pt-1 text-xs font-semibold uppercase tracking-wider text-zinc-400">Bandwidth comparison: leave-one-out likelihood (Silverman 1986, sec 3.4.2)</h3>
              {r.loo.computed ? (
                <div className="overflow-x-auto rounded border border-zinc-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-zinc-900 text-zinc-400">
                      <tr>
                        <th className="px-2 py-1.5">candidate</th>
                        <th className="px-2 py-1.5">h (m)</th>
                        <th className="px-2 py-1.5">LOO log-likelihood</th>
                        <th className="px-2 py-1.5">mean per point</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono">
                      {r.loo.rows.map((row) => (
                        <tr key={row.label} className={`border-t border-zinc-800 ${row.label === r.loo.bestLabel ? "bg-emerald-950/40 text-emerald-300" : "text-zinc-300"}`}>
                          <td className="px-2 py-1">
                            {row.label}
                            {row.label === r.loo.bestLabel ? " (best)" : ""}
                          </td>
                          <td className="px-2 py-1">{fmt(row.hM, 1)}</td>
                          <td className="px-2 py-1">{fmt(row.looLogLik, 2)}</td>
                          <td className="px-2 py-1">{fmt(row.meanLogLik, 4)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="text-xs text-zinc-500">{r.loo.note}</p>
              )}
              <div className="text-[11px] leading-relaxed text-zinc-500">{r.bandwidth.silvermanFormula}</div>
              <div className="text-[11px] leading-relaxed text-zinc-500">{r.bandwidth.scottFormula}</div>
              <Caveat>{r.projection.validityNote}</Caveat>
            </div>
          ) : null}
        </Panel>
      </div>
    );
  }

  function renderDbscan() {
    const r = dbscanResult;
    return (
      <div className="space-y-3">
        <Panel title="Incident points (user data)">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={loadIncidentSample} disabled={busy}>
              Load SAMPLE incidents
            </Button>
            <span className="text-xs text-zinc-500">{incidentsLabel}</span>
          </div>
          <Textarea
            className="mt-2 min-h-28 font-mono text-xs"
            placeholder='{"points": [{"lat": 24.86, "lon": 67.0}, ...]} or a GeoJSON FeatureCollection of Points'
            value={incidentsText}
            onChange={(e) => setIncidentsText(e.target.value)}
          />
        </Panel>
        <Panel title="DBSCAN incident clustering (Ester et al 1996)">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="text-xs text-zinc-400">
              eps (m)
              <Input className="mt-1" value={epsM} onChange={(e) => setEpsM(e.target.value)} />
            </label>
            <label className="text-xs text-zinc-400">
              minPts (includes the point itself)
              <Input className="mt-1" value={minPts} onChange={(e) => setMinPts(e.target.value)} />
            </label>
            <label className="text-xs text-zinc-400">
              metric
              <select
                className="mt-1 w-full rounded border border-zinc-700 bg-zinc-900 px-2 py-1.5 text-sm text-zinc-100"
                value={metric}
                onChange={(e) => setMetric(e.target.value as typeof metric)}
              >
                <option value="projected">projected (local meters)</option>
                <option value="haversine">haversine (great circle)</option>
              </select>
            </label>
          </div>
          <Button className="mt-3" size="sm" onClick={runDbscan} disabled={busy}>
            {busy ? "Computing..." : "Run DBSCAN"}
          </Button>
          {r ? (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <StatCell label="points" value={String(r.n)} />
                <StatCell label="clusters" value={String(r.clusterCount)} />
                <StatCell label="noise points" value={String(r.noiseCount)} />
                <StatCell label="eps / minPts" value={`${fmt(r.epsM, 0)} m / ${r.minPts}`} />
              </div>
              <DbscanScatter result={r} incidents={incidentsText} />
              <div className="grid gap-2 sm:grid-cols-2">
                {r.clusters.map((c) => (
                  <div key={c.id} className="rounded border border-zinc-800 bg-zinc-900/60 p-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: CLUSTER_COLORS[(c.id - 1) % CLUSTER_COLORS.length] }} />
                        <span className="text-sm font-semibold text-zinc-200">{`Cluster ${c.id}`}</span>
                      </div>
                      <Badge variant="outline" className="bg-zinc-800/60 text-zinc-300 border-zinc-600 px-1.5 py-0 text-[10px]">{`density rank ${c.rank}`}</Badge>
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-zinc-400">
                      <span>incidents: <span className="font-mono text-zinc-200">{c.count}</span></span>
                      <span>core: <span className="font-mono text-zinc-200">{c.coreCount}</span></span>
                      <span>border: <span className="font-mono text-zinc-200">{c.borderCount}</span></span>
                      <span>noise: <span className="font-mono text-zinc-200">{r.noiseCount}</span></span>
                      <span>centroid: <span className="font-mono text-zinc-200">{fmt(c.centroidLat, 5)}, {fmt(c.centroidLon, 5)}</span></span>
                      <span>hull area: <span className="font-mono text-zinc-200">{c.hullAreaM2 === null ? "degenerate" : `${fmt(c.hullAreaM2, 0)} m2`}</span></span>
                      <span className="col-span-2">density: <span className="font-mono text-zinc-200">{c.density === null ? "n/a" : `${fmtSci(c.density)} pts/m2`}</span></span>
                    </div>
                  </div>
                ))}
              </div>
              <HonestNote>{r.note}</HonestNote>
            </div>
          ) : null}
        </Panel>
      </div>
    );
  }

  function renderWatchlist() {
    const r = watchResult;
    return (
      <div className="space-y-3">
        <Panel title="Watch subjects and protected sites (static user data)">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={loadWatchlistSample} disabled={busy}>
              Load SAMPLE watchlist
            </Button>
            <span className="text-xs text-zinc-500">SAMPLE: synthetic subjects and sites local to Karachi, fixed last-seen times</span>
          </div>
          <div className="mt-2 grid gap-2 md:grid-cols-2">
            <label className="text-xs text-zinc-400">
              subjects JSON
              <Textarea className="mt-1 min-h-36 font-mono text-xs" value={subjectsText} onChange={(e) => setSubjectsText(e.target.value)} placeholder='[{"id": "S-1", "lat": .., "lon": .., "lastSeenIso": "2025-06-01T11:45:00.000Z"}]' />
            </label>
            <label className="text-xs text-zinc-400">
              protected sites JSON
              <Textarea className="mt-1 min-h-36 font-mono text-xs" value={sitesText} onChange={(e) => setSitesText(e.target.value)} placeholder='[{"id": "SITE-A", "lat": .., "lon": .., "alertRadiusM": 500}]' />
            </label>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="text-xs text-zinc-400">
              half-life (min)
              <Input className="mt-1" value={halfLifeMinutes} onChange={(e) => setHalfLifeMinutes(e.target.value)} />
            </label>
            <label className="text-xs text-zinc-400">
              now ISO (blank = server time)
              <Input className="mt-1" value={nowIso} onChange={(e) => setNowIso(e.target.value)} placeholder="2025-06-01T12:00:00.000Z" />
            </label>
            <label className="flex items-end gap-2 text-xs text-zinc-400">
              <input type="checkbox" className="h-4 w-4 accent-sky-500" checked={includeClear} onChange={(e) => setIncludeClear(e.target.checked)} />
              include clear rows in priority list
            </label>
          </div>
          <Button className="mt-3" size="sm" onClick={runWatchlist} disabled={busy}>
            {busy ? "Evaluating..." : "Evaluate proximity"}
          </Button>
          {r ? (
            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <StatCell label="subjects x sites" value={`${r.subjectCount} x ${r.siteCount}`} />
                <StatCell label="pairs" value={String(r.pairCount)} />
                <StatCell label="reference now" value={r.nowIso} />
                <StatCell label="half-life" value={`${fmt(r.halfLifeMinutes, 0)} min`} />
              </div>
              <HonestNote>
                {r.note}
              </HonestNote>
              <h3 className="pt-1 text-xs font-semibold uppercase tracking-wider text-zinc-400">Alert priority (score = verdictFactor x 0.5^(age / halfLife))</h3>
              <div className="space-y-1.5">
                {r.priority.map((row) => (
                  <div key={`${row.subjectId}-${row.siteId}`} className="rounded border border-zinc-800 bg-zinc-900/60 px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-300">
                        <span className="font-semibold text-zinc-100">{row.subjectId}</span>
                        <span className="text-zinc-500">at</span>
                        <span className="font-semibold text-zinc-100">{row.siteId}</span>
                        <VerdictBadge verdict={row.verdict} />
                        <span className="font-mono text-zinc-400">{`${fmt(row.distanceM, 0)} m (radius ${fmt(row.radiusM, 0)} m, ratio ${fmt(row.ratio, 2)})`}</span>
                      </div>
                      <span className="font-mono text-xs text-zinc-300">{`score ${fmtSci(row.priorityScore, 4)}`}</span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded bg-zinc-800" aria-label={`priority ${fmtSci(row.priorityScore, 4)}`}>
                      <div
                        className={`h-full ${row.verdict === "inside" ? "bg-red-500" : row.verdict === "near" ? "bg-amber-500" : "bg-emerald-600"}`}
                        style={{ width: `${Math.max(row.priorityScore * 100, row.priorityScore > 0 ? 1.5 : 0)}%` }}
                      />
                    </div>
                    <div className="mt-1 font-mono text-[10px] text-zinc-500">{row.formula}</div>
                  </div>
                ))}
                {r.priority.length === 0 ? <p className="text-xs text-zinc-500">No inside or near rows; every subject is clear of every protected site.</p> : null}
              </div>
              <h3 className="pt-1 text-xs font-semibold uppercase tracking-wider text-zinc-400">All pairs</h3>
              <div className="overflow-x-auto rounded border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-900 text-zinc-400">
                    <tr>
                      <th className="px-2 py-1.5">subject</th>
                      <th className="px-2 py-1.5">site</th>
                      <th className="px-2 py-1.5">distance</th>
                      <th className="px-2 py-1.5">verdict</th>
                      <th className="px-2 py-1.5">age (min)</th>
                      <th className="px-2 py-1.5">recency</th>
                      <th className="px-2 py-1.5">score</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {r.rows.map((row) => (
                      <tr key={`${row.subjectId}-${row.siteId}`} className="border-t border-zinc-800 text-zinc-300">
                        <td className="px-2 py-1">{row.subjectId}</td>
                        <td className="px-2 py-1">{row.siteId}</td>
                        <td className="px-2 py-1">{`${fmt(row.distanceM, 1)} m`}</td>
                        <td className="px-2 py-1"><VerdictBadge verdict={row.verdict} /></td>
                        <td className="px-2 py-1">{fmt(row.ageMinutes, 1)}</td>
                        <td className="px-2 py-1">{fmtSci(row.recency, 4)}</td>
                        <td className="px-2 py-1">{fmtSci(row.priorityScore, 4)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </Panel>
      </div>
    );
  }

  function renderPatrol() {
    const r = patrolResult;
    return (
      <div className="space-y-3">
        <Panel title="Patrol route and protected POIs (user data)">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={loadPatrolSample} disabled={busy}>
              Load SAMPLE patrol plan
            </Button>
            <span className="text-xs text-zinc-500">SAMPLE: synthetic route and POIs local to Karachi</span>
          </div>
          <div className="mt-2 grid gap-2 md:grid-cols-2">
            <label className="text-xs text-zinc-400">
              route JSON: [[lon, lat], ...] (GeoJSON order)
              <Textarea className="mt-1 min-h-28 font-mono text-xs" value={routeText} onChange={(e) => setRouteText(e.target.value)} placeholder="[[67.0011, 24.8607], [67.0011, 24.8876]]" />
            </label>
            <label className="text-xs text-zinc-400">
              POIs JSON: array of objects with id, lat, lon
              <Textarea className="mt-1 min-h-28 font-mono text-xs" value={poisText} onChange={(e) => setPoisText(e.target.value)} placeholder='[{"id": "POI-1", "lat": 24.86, "lon": 67.0}]' />
            </label>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-2">
            <label className="text-xs text-zinc-400">
              corridor half width (m)
              <Input className="mt-1" value={corridorHalfWidthM} onChange={(e) => setCorridorHalfWidthM(e.target.value)} />
            </label>
            <label className="text-xs text-zinc-400">
              waypoint spacing (m)
              <Input className="mt-1" value={waypointSpacingM} onChange={(e) => setWaypointSpacingM(e.target.value)} />
            </label>
          </div>
          <Button className="mt-3" size="sm" onClick={runPatrol} disabled={busy}>
            {busy ? "Computing..." : "Compute coverage"}
          </Button>
          {r ? (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <StatCell label="route length" value={`${fmt(r.routeLengthM, 0)} m`} />
                <StatCell label="corridor area" value={`${fmt(r.corridor.areaM2, 0)} m2`} />
                <StatCell label="POI coverage" value={`${r.coveredCount}/${r.totalCount} (${fmt(r.coveragePct, 1)}%)`} />
                <StatCell label="gaps" value={String(r.gaps.length)} />
              </div>
              <PatrolMap result={r} routeText={routeText} />
              <div className="text-[11px] leading-relaxed text-zinc-500">{r.corridor.formula}</div>
              <Caveat>{r.corridor.approximationNote}</Caveat>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Gaps (POIs outside the corridor, sorted by distance)</h3>
              <div className="overflow-x-auto rounded border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-900 text-zinc-400">
                    <tr>
                      <th className="px-2 py-1.5">POI</th>
                      <th className="px-2 py-1.5">distance to route</th>
                      <th className="px-2 py-1.5">nearest chainage</th>
                      <th className="px-2 py-1.5">detour (out and back)</th>
                      <th className="px-2 py-1.5">insert at chainage</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {r.gaps.map((g) => (
                      <tr key={g.id} className="border-t border-zinc-800 text-zinc-300">
                        <td className="px-2 py-1">{g.id}</td>
                        <td className="px-2 py-1">{`${fmt(g.distToRouteM, 0)} m`}</td>
                        <td className="px-2 py-1">{`${fmt(g.nearestChainageM, 0)} m`}</td>
                        <td className="px-2 py-1">{`${fmt(g.detourM, 0)} m`}</td>
                        <td className="px-2 py-1">{g.insertAtChainageM === null ? "n/a" : `${fmt(g.insertAtChainageM, 0)} m`}</td>
                      </tr>
                    ))}
                    {r.gaps.length === 0 ? (
                      <tr className="border-t border-zinc-800 text-zinc-500">
                        <td className="px-2 py-1" colSpan={5}>no gaps: every POI is inside the corridor</td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Suggested insertion order (greedy: most coverage per added km first)</h3>
              <div className="overflow-x-auto rounded border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-900 text-zinc-400">
                    <tr>
                      <th className="px-2 py-1.5">rank</th>
                      <th className="px-2 py-1.5">POI</th>
                      <th className="px-2 py-1.5">detour</th>
                      <th className="px-2 py-1.5">coverage per km</th>
                      <th className="px-2 py-1.5">insert at</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {r.insertionOrder.map((row) => (
                      <tr key={row.id} className="border-t border-zinc-800 text-zinc-300">
                        <td className="px-2 py-1">{row.rank}</td>
                        <td className="px-2 py-1">{row.id}</td>
                        <td className="px-2 py-1">{`${fmt(row.detourM, 0)} m`}</td>
                        <td className="px-2 py-1">{row.coveragePerKm === null ? "n/a" : `${fmt(row.coveragePerKm, 3)} POI/km`}</td>
                        <td className="px-2 py-1">{row.insertAtChainageM === null ? "n/a" : `${fmt(row.insertAtChainageM, 0)} m`}</td>
                      </tr>
                    ))}
                    {r.insertionOrder.length === 0 ? (
                      <tr className="border-t border-zinc-800 text-zinc-500">
                        <td className="px-2 py-1" colSpan={5}>nothing to insert: no uncovered POIs</td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
              <ul className="list-disc space-y-1 pl-5 text-[11px] leading-relaxed text-zinc-500">
                {r.notes.map((n) => (
                  <li key={n.slice(0, 40)}>{n}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </Panel>
      </div>
    );
  }

  function renderResponse() {
    const r = responseResult;
    return (
      <div className="space-y-3">
        <Panel title="Incidents and stations (user data)">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={loadResponseSample} disabled={busy}>
              Load SAMPLE response data
            </Button>
            <span className="text-xs text-zinc-500">SAMPLE: synthetic stations and incidents local to Karachi</span>
          </div>
          <div className="mt-2 grid gap-2 md:grid-cols-2">
            <label className="text-xs text-zinc-400">
              incidents JSON: array of objects with id, lat, lon
              <Textarea className="mt-1 min-h-36 font-mono text-xs" value={respIncidentsText} onChange={(e) => setRespIncidentsText(e.target.value)} placeholder='[{"id": "INC-01", "lat": 24.86, "lon": 67.0}]' />
            </label>
            <label className="text-xs text-zinc-400">
              stations JSON: array of objects with id, lat, lon, speedKph
              <Textarea className="mt-1 min-h-36 font-mono text-xs" value={stationsText} onChange={(e) => setStationsText(e.target.value)} placeholder='[{"id": "ST-1", "lat": 24.86, "lon": 67.0, "speedKph": 30}]' />
            </label>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-xs text-zinc-400">
              detour ratio (1..5)
              <Input className="mt-1" value={detourRatio} onChange={(e) => setDetourRatio(e.target.value)} />
            </label>
            <label className="text-xs text-zinc-400">
              max response time (min)
              <Input className="mt-1" value={maxResponseMin} onChange={(e) => setMaxResponseMin(e.target.value)} />
            </label>
          </div>
          <Button className="mt-3" size="sm" onClick={runResponse} disabled={busy}>
            {busy ? "Computing..." : "Build response matrix"}
          </Button>
          {r ? (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <StatCell label="incidents" value={String(r.incidentCount)} />
                <StatCell label="stations" value={String(r.stationCount)} />
                <StatCell label="p50 travel time" value={`${fmt(r.percentiles.p50Min, 2)} min`} />
                <StatCell label="p90 travel time" value={`${fmt(r.percentiles.p90Min, 2)} min`} />
                <StatCell label="covered / marginal / uncovered" value={`${r.summary.covered} / ${r.summary.marginal} / ${r.summary.uncovered}`} />
              </div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Station load matrix (fair share n/k = {fmt(r.incidentCount / r.stationCount, 2)})</h3>
              <div className="overflow-x-auto rounded border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-900 text-zinc-400">
                    <tr>
                      <th className="px-2 py-1.5">station</th>
                      <th className="px-2 py-1.5">speed</th>
                      <th className="px-2 py-1.5">assigned</th>
                      <th className="px-2 py-1.5">fair share</th>
                      <th className="px-2 py-1.5">delta</th>
                      <th className="px-2 py-1.5">status</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {r.stations.map((st) => (
                      <tr key={st.id} className="border-t border-zinc-800 text-zinc-300">
                        <td className="px-2 py-1">{`${st.id} (${st.label})`}</td>
                        <td className="px-2 py-1">{`${fmt(st.speedKph, 0)} km/h`}</td>
                        <td className="px-2 py-1">{`${st.count} [${st.assignedIncidentIds.join(", ")}]`}</td>
                        <td className="px-2 py-1">{fmt(st.fairShare, 2)}</td>
                        <td className="px-2 py-1">{fmt(st.delta, 2)}</td>
                        <td className="px-2 py-1"><VerdictBadge verdict={st.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Per-incident nearest assignment</h3>
              <div className="overflow-x-auto rounded border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-900 text-zinc-400">
                    <tr>
                      <th className="px-2 py-1.5">incident</th>
                      <th className="px-2 py-1.5">assigned station</th>
                      <th className="px-2 py-1.5">distance</th>
                      <th className="px-2 py-1.5">travel time</th>
                      <th className="px-2 py-1.5">verdict</th>
                      <th className="px-2 py-1.5">all station times (min)</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {r.rows.map((row) => (
                      <tr key={row.id} className="border-t border-zinc-800 text-zinc-300">
                        <td className="px-2 py-1">{row.id}</td>
                        <td className="px-2 py-1">{row.assignedStationId}</td>
                        <td className="px-2 py-1">{`${fmt(row.distanceM, 0)} m`}</td>
                        <td className="px-2 py-1">{`${fmt(row.travelTimeMin, 2)} min`}</td>
                        <td className="px-2 py-1"><VerdictBadge verdict={row.verdict} /></td>
                        <td className="px-2 py-1">{row.stationTimes.map((t) => `${t.stationId} ${fmt(t.travelTimeMin, 1)}`).join(" | ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="text-[11px] text-zinc-500">{r.percentiles.method}</div>
              <Caveat>{r.note}</Caveat>
            </div>
          ) : null}
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-3 text-zinc-200">
      <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3">
        <h2 className="text-sm font-semibold tracking-wide text-zinc-100">Geospatial Intelligence and Public Safety</h2>
        <p className="mt-1 text-xs leading-relaxed text-zinc-500">
          Hotspot density, incident clustering, watchlist proximity, patrol coverage and shift response math over your own data. There are no live
          incident, tracking or traffic feeds in this app: every position, timestamp and speed is what you paste or load from the labeled SAMPLE
          sets. Errors from the API are shown verbatim.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTab(t.id);
                reset();
              }}
              className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors ${tab === t.id ? "bg-sky-600/30 text-sky-200 border border-sky-700" : "bg-zinc-800/60 text-zinc-400 border border-zinc-700 hover:text-zinc-200"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {info ? <HonestNote>{info}</HonestNote> : null}
      {error ? <ErrorBox message={error} /> : null}
      {tab === "kde" ? renderKde() : null}
      {tab === "dbscan" ? renderDbscan() : null}
      {tab === "watchlist" ? renderWatchlist() : null}
      {tab === "patrol" ? renderPatrol() : null}
      {tab === "response" ? renderResponse() : null}
    </div>
  );
}

// --------------------------------------------------------- svg renderers

function KdeHeatmap({ result, incidents }: { result: KdeResult; incidents: string }) {
  const { grid, cells } = result;
  const size = 480;
  const wPx = size;
  const hPx = Math.max(120, Math.round((size * grid.rows) / Math.max(1, grid.cols)));
  const toX = (xM: number) => ((xM - grid.xMinM) / (grid.xMaxM - grid.xMinM)) * wPx;
  const toY = (yM: number) => hPx - ((yM - grid.yMinM) / (grid.yMaxM - grid.yMinM)) * hPx;
  const maxD = result.maxDensity;
  const hotspotKeys = new Set(result.topHotspots.map((h) => `${h.row}-${h.col}`));

  let incidentPts: { x: number; y: number }[] = [];
  try {
    const raw = incidents.trim() ? (JSON.parse(incidents) as Record<string, unknown>) : null;
    if (raw && Array.isArray(raw.points)) {
      incidentPts = (raw.points as LatLon[]).map((p) => {
        const l = projectLocal(p, result.projection.origin);
        return { x: toX(l.x), y: toY(l.y) };
      });
    }
  } catch {
    incidentPts = [];
  }

  const cellW = wPx / grid.cols;
  const cellH = hPx / grid.rows;
  return (
    <div className="rounded border border-zinc-800 bg-zinc-950 p-2">
      <svg viewBox={`0 0 ${wPx} ${hPx}`} className="h-auto w-full" role="img" aria-label="kernel density heatmap">
        {cells.map((c) => {
          const t = Math.sqrt(Math.max(0, c.density) / Math.max(maxD, 1e-300));
          return (
            <rect
              key={`${c.row}-${c.col}`}
              x={toX(c.xM) - cellW / 2}
              y={toY(c.yM) - cellH / 2}
              width={cellW + 0.5}
              height={cellH + 0.5}
              fill={rampColor(t)}
            />
          );
        })}
        {[...hotspotKeys].map((k) => {
          const c = cells.find((cell) => `${cell.row}-${cell.col}` === k);
          if (!c) return null;
          return (
            <rect
              key={`hs-${k}`}
              x={toX(c.xM) - cellW / 2}
              y={toY(c.yM) - cellH / 2}
              width={cellW}
              height={cellH}
              fill="none"
              stroke="#fbbf24"
              strokeWidth={1.2}
            />
          );
        })}
        {incidentPts.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={2.2} fill="#fafafa" stroke="#111" strokeWidth={0.6} opacity={0.9} />
        ))}
      </svg>
      <div className="mt-2 flex items-center gap-2">
        <svg viewBox="0 0 160 10" className="h-2.5 w-40" aria-hidden="true">
          {[...Array(160).keys()].map((i) => (
            <rect key={i} x={i} y={0} width={1} height={10} fill={rampColor(i / 159)} />
          ))}
        </svg>
        <span className="font-mono text-[10px] text-zinc-500">{`0 to ${fmtSci(maxD)} pts/m2 (sqrt scale)`}</span>
      </div>
    </div>
  );
}

function DbscanScatter({ result, incidents }: { result: DbscanResult; incidents: string }) {
  const origin = result.origin;
  if (!origin) return null;
  const size = 420;
  let pts: { x: number; y: number; label: number; core: boolean }[] = [];
  try {
    const raw = incidents.trim() ? (JSON.parse(incidents) as Record<string, unknown>) : null;
    if (raw && Array.isArray(raw.points)) {
      pts = (raw.points as LatLon[]).map((p, i) => {
        const l = projectLocal(p, origin);
        return { x: l.x, y: l.y, label: result.labels[i] ?? -1, core: result.isCore[i] ?? false };
      });
    }
  } catch {
    pts = [];
  }
  if (pts.length === 0) return <p className="text-xs text-zinc-500">Incident points unavailable for the scatter plot.</p>;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const pad = (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1) * 0.08 + 1;
  const xMin = Math.min(...xs) - pad;
  const xMax = Math.max(...xs) + pad;
  const yMin = Math.min(...ys) - pad;
  const yMax = Math.max(...ys) + pad;
  const toX = (x: number) => ((x - xMin) / (xMax - xMin)) * size;
  const toY = (y: number) => size - ((y - yMin) / (yMax - yMin)) * size;
  return (
    <div className="rounded border border-zinc-800 bg-zinc-950 p-2">
      <svg viewBox={`0 0 ${size} ${size}`} className="h-auto w-full" role="img" aria-label="DBSCAN cluster scatter">
        {pts.map((p, i) => {
          if (p.label === -1) {
            return <rect key={i} x={toX(p.x) - 2.5} y={toY(p.y) - 2.5} width={5} height={5} fill="#71717a" aria-label={`noise point ${i}`} />;
          }
          const color = CLUSTER_COLORS[(p.label - 1) % CLUSTER_COLORS.length];
          return p.core ? (
            <circle key={i} cx={toX(p.x)} cy={toY(p.y)} r={4.5} fill={color} stroke="#09090b" strokeWidth={0.8} />
          ) : (
            <circle key={i} cx={toX(p.x)} cy={toY(p.y)} r={4.5} fill="none" stroke={color} strokeWidth={2} />
          );
        })}
      </svg>
      <div className="mt-1 flex flex-wrap gap-3 text-[10px] text-zinc-500">
        <span>filled circle = core</span>
        <span>ring = border (reachable, not core)</span>
        <span>square = noise</span>
      </div>
    </div>
  );
}

function PatrolMap({ result, routeText }: { result: PatrolResult; routeText: string }) {
  let route: [number, number][] = [];
  try {
    route = routeText.trim() ? (JSON.parse(routeText) as [number, number][]) : [];
  } catch {
    route = [];
  }
  if (route.length < 2) return null;
  const origin = {
    lat: route.reduce((a, p) => a + p[1], 0) / route.length,
    lon: route.reduce((a, p) => a + p[0], 0) / route.length,
  };
  const routeLocal = route.map(([lon, lat]) => projectLocal({ lat, lon }, origin));
  const poiLocal = result.pois.map((p) => ({ ...projectLocal({ lat: p.lat, lon: p.lon }, origin), covered: p.covered, id: p.id }));
  const all = [...routeLocal, ...poiLocal.map((p) => ({ x: p.x, y: p.y }))];
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1;
  const pad = span * 0.12 + 1;
  const xMin = Math.min(...xs) - pad;
  const xMax = Math.max(...xs) + pad;
  const yMin = Math.min(...ys) - pad;
  const yMax = Math.max(...ys) + pad;
  const size = 480;
  const scale = size / Math.max(xMax - xMin, yMax - yMin);
  const wPx = (xMax - xMin) * scale;
  const hPx = (yMax - yMin) * scale;
  const toX = (x: number) => (x - xMin) * scale;
  const toY = (y: number) => hPx - (y - yMin) * scale;
  const points = routeLocal.map((p) => `${toX(p.x)},${toY(p.y)}`).join(" ");
  return (
    <div className="rounded border border-zinc-800 bg-zinc-950 p-2">
      <svg viewBox={`0 0 ${wPx} ${hPx}`} className="h-auto w-full" role="img" aria-label="patrol corridor map">
        <polyline
          points={points}
          fill="none"
          stroke="#38bdf8"
          strokeOpacity={0.25}
          strokeWidth={result.corridor.halfWidthM * 2 * scale}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <polyline points={points} fill="none" stroke="#38bdf8" strokeWidth={2} strokeLinecap="round" />
        {poiLocal.map((p) => (
          <g key={p.id}>
            <circle cx={toX(p.x)} cy={toY(p.y)} r={4} fill={p.covered ? "#34d399" : "#f87171"} stroke="#09090b" strokeWidth={0.8} />
            <text x={toX(p.x) + 6} y={toY(p.y) + 3} fontSize={9} fill={p.covered ? "#a7f3d0" : "#fecaca"}>
              {p.id}
            </text>
          </g>
        ))}
      </svg>
      <div className="mt-1 flex flex-wrap gap-3 text-[10px] text-zinc-500">
        <span>translucent band = {result.corridor.halfWidthM} m corridor (round ends, approximate at bends)</span>
        <span>green marker = POI inside corridor</span>
        <span>red marker = gap</span>
      </div>
    </div>
  );
}
