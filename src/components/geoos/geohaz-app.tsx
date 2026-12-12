"use client";

// GEO OS Geohaz: geology and disaster-management tools. Strike and dip plane
// fitting, stereonet pole projection with density counting, spherical fault
// trace buffers with exposure counting, a slope-only landslide susceptibility
// prototype index, live USGS earthquake exposure and capacity-aware evacuation
// catchment partitioning all run on the server through /api/geoos/geohaz; the
// UI shows failures verbatim and starts from an honest empty state.
import { useState } from "react";
import { Panel, Stat } from "./shared-ui";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type ToolId = "strikeDip" | "stereonet" | "traceBuffer" | "landslide" | "earthquake" | "evacuation";

const TOOLS: { id: ToolId; label: string; hint: string }[] = [
  { id: "strikeDip", label: "Strike and dip from points", hint: "least squares plane fit through surveyed XYZ points (x east, y north, z up, meters); returns dip, dip direction, right-hand strike, quadrant attitude, unit normal and RMS residual; collinear or identical points are rejected" },
  { id: "stereonet", label: "Stereonet poles and density", hint: "lower-hemisphere pole projection (equal-area Schmidt or equal-angle Wulff) for dip direction / dip pairs, grid density counting on the projected net and Fisher mean, K and alpha95 statistics" },
  { id: "traceBuffer", label: "Fault trace buffer exposure", hint: "buffers a lat/lon trace polyline on the sphere and counts which assets fall inside; distances are great-circle point-to-polyline values and the outline GeoJSON is an exact-cover part union (strips plus vertex disks)" },
  { id: "landslide", label: "Landslide susceptibility (slope)", hint: "slope samples in degrees are ranked into five published-style classes; the mean index is a prototype screening rank only, not a calibrated susceptibility model" },
  { id: "earthquake", label: "Earthquake exposure (USGS live)", hint: "queries the live keyless USGS FDSN event API for events around a center within a radius and lookback window, classifies them by magnitude class and computes per-asset nearest-event exposure; upstream errors surface verbatim" },
  { id: "evacuation", label: "Evacuation catchment partition", hint: "assigns population points to shelters in ascending haversine distance respecting shelter capacity; a point may split across shelters and overflow or unassigned demand is reported honestly" },
];

type Pole = { sourceIndex: number; trendDeg: number; plungeDeg: number; x: number; y: number; r: number };
type Density = { cellsPerDiameter: number; counts: number[]; occupiedCells: number; maxCount: number; totalCount: number; rejectedPoles: number; rejectedIndices: number[]; note: string };
type Fisher = { n: number; meanTrendDeg: number; meanPlungeDeg: number; resultantR: number; rPercent: number; k: number | null; alpha95Deg: number | null; note: string };
type AssetExposure = { index: number; id: string | null; lat: number; lon: number; distanceM: number; insideBuffer: boolean; nearestSegmentIndex: number };
type OutlinePart = { type: "Feature"; properties: { part: "strip" | "disk"; segmentIndex?: number; vertexIndex?: number }; geometry: { type: "Polygon"; coordinates: [number, number][][] } };
type SusceptibilitySample = { index: number; id: string | null; lat: number | null; lon: number | null; slopeDeg: number; className: string; rank: number; susceptibilityIndex: number };
type UsgsEvent = { id: string; mag: number; place: string; timeMs: number; lat: number; lon: number; depthKm: number; magType: string; url: string };
type MagClass = { name: string; minMag: number; maxMag: number; count: number };
type AssetEventExposure = { index: number; id: string | null; lat: number; lon: number; nearestEventDistanceKm: number | null; nearestEventId: string | null; nearestEventMag: number | null; withinThresholdRadius: boolean };
type ShelterOutcome = { id: string; name: string | null; lat: number; lon: number; capacity: number; assignedPersons: number; remainingCapacity: number; utilization: number | null; assignedPoints: { pointId: string; persons: number; distanceM: number }[]; naiveNearestPersons: number };
type PerPointOutcome = { pointId: string; persons: number; assignments: { shelterId: string; persons: number; distanceM: number }[]; unassignedPersons: number; nearestShelterId: string; nearestShelterDistanceM: number };

type StrikeDipResult = { ok: true; tool: "strikeDip"; dipDeg: number; dipDirectionDeg: number | null; strikeRhrDeg: number | null; quadrantAttitude: string; dipQuadrant: string; planeCoefficients: { a: number; b: number; c: number }; normalVector: { east: number; north: number; up: number }; rmsResidualZ: number; pointCount: number; warnings: string[] };
type StereonetResult = { ok: true; tool: "stereonet"; mode: string; poles: Pole[]; density: Density; fisher: Fisher };
type TraceBufferResult = { ok: true; tool: "traceBuffer"; bufferM: number; traceVertexCount: number; traceLengthM: number; assetCount: number; insideCount: number; outsideCount: number; assets: AssetExposure[]; minDistanceM: number | null; maxDistanceM: number | null; outlineFc: { type: "FeatureCollection"; features: OutlinePart[] }; note: string };
type LandslideResult = { ok: true; tool: "landslide"; n: number; classCounts: number[]; classSharePct: number[]; meanIndex: number; minIndex: number; maxIndex: number; ranked: SusceptibilitySample[]; note: string };
type EarthquakeResult = {
  ok: true;
  tool: "earthquake";
  fetch: { source: string; queryUrl: string; fetchedAtIso: string; declaredCount: number | null; events: UsgsEvent[]; skippedNoMagnitude: number; truncated: boolean; warnings: string[] };
  exposure: {
    center: { lat: number; lon: number };
    radiusKm: number;
    totalEvents: number;
    classes: MagClass[];
    maxMagnitude: number | null;
    maxMagnitudeEventId: string | null;
    nearestEventId: string | null;
    nearestEventDistanceKm: number | null;
    nearestEventMag: number | null;
    depthKm: { min: number | null; mean: number | null; max: number | null };
    assetThresholdMag: number | null;
    assetRadiusKm: number | null;
    assets: AssetEventExposure[];
    assetsWithinThresholdRadius: number;
    distanceNote: string;
  };
};
type EvacuationResult = { ok: true; tool: "evacuation"; totalPersons: number; totalCapacity: number; assignedPersons: number; unassignedPersons: number; unassignedPointIds: string[]; shelters: ShelterOutcome[]; perPoint: PerPointOutcome[]; naiveNearestOverCapacityPersons: number; note: string };

type GeohazResult = StrikeDipResult | StereonetResult | TraceBufferResult | LandslideResult | EarthquakeResult | EvacuationResult;

const LANDSLIDE_CLASS_NAMES = ["very low (0 to 5 deg)", "low (5 to 15 deg)", "moderate (15 to 25 deg)", "high (25 to 35 deg)", "very high (> 35 deg)"];

function fmt(v: number | null | undefined, digits = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return String(v ?? "-");
  if (Math.abs(v) >= 100000) return v.toLocaleString("en-US", { maximumFractionDigits: 0 });
  return String(Math.round(v * 10 ** digits) / 10 ** digits);
}

function statGrid(children: React.ReactNode): React.ReactNode {
  return <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2 lg:grid-cols-3">{children}</div>;
}

function parseTokens(text: string, label: string): { tokens: string[]; line: number }[] {
  const rows = text
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l !== "" && !l.startsWith("#"));
  if (rows.length === 0) throw new Error(`${label}: no data lines found; enter one record per line, # starts a comment`);
  return rows.map((l, i) => ({ tokens: l.split(/[\s,]+/).filter((t) => t !== ""), line: i + 1 }));
}

function tokNum(tokens: string[], idx: number, name: string, line: number): number {
  const t = tokens[idx];
  const n = Number(t);
  if (t === undefined || !Number.isFinite(n)) {
    throw new Error(`${name} line ${line}: column ${idx + 1} must be a number, got "${t ?? ""}"`);
  }
  return n;
}

function tokStr(tokens: string[], idx: number, name: string, line: number): string {
  const t = tokens[idx];
  if (t === undefined) throw new Error(`${name} line ${line}: column ${idx + 1} is missing`);
  return t;
}

const EXAMPLE_POINTS = "0 0 100\n50 0 75\n0 40 111.547005384\n30 25 92.216878365";
const EXAMPLE_ORIENTATIONS = "120 30\n114 24\n111 27\n120 26\n120 30\n124 32\n129 35\n134 36\n113 34\n127 28\n118 38\n123 22\n310 60\n300 55\n310 55\n310 60\n315 63\n320 65\n302 66\n318 54";
const EXAMPLE_TRACE = "34.00 -118.00\n34.05 -118.00\n34.10 -118.00";
const EXAMPLE_ASSETS = "A1 34.05 -117.97\nA2 34.02 -118.03\nA3 34.07 -118.00\nA4 34.20 -118.00\nA5 34.05 -117.90";
const EXAMPLE_SLOPES = "# slope degrees per line, or 'lat lon slope'\n2.5\n10\n20\n30\n42\n8\n17\n27\n38\n12";
const EXAMPLE_EVAC_POINTS = "P1 34.052 -118.012 150\nP2 34.049 -118.008 150\nP3 34.051 -118.009 150\nP4 34.069 -118.009 100\nP5 34.071 -118.011 100\nP6 34.001 -117.951 180";
const EXAMPLE_EVAC_SHELTERS = "S1 34.05 -118.01 400 Valley Recreation Center\nS2 34.07 -118.01 300 Northside High School\nS3 34.00 -117.95 200 East Community College";
const EXAMPLE_QUAKE_ASSETS = "bridge 34.03 -118.20\nschool 34.10 -118.30\nhospital 34.00 -118.05";

function StereonetSvg({ poles, density }: { poles: Pole[]; density: Density }) {
  const n = density.cellsPerDiameter;
  const cell = 200 / n;
  const max = Math.max(1, density.maxCount);
  return (
    <svg viewBox="-110 -110 220 220" width={280} height={280} role="img" aria-label="lower hemisphere stereonet of plotted poles with density cells" className="max-w-full self-start rounded-md border border-zinc-800 bg-zinc-950">
      <defs>
        <clipPath id="geohaz-net-clip">
          <circle r={100} />
        </clipPath>
      </defs>
      <g clipPath="url(#geohaz-net-clip)">
        {density.counts.map((c, i) => {
          if (c <= 0) return null;
          const row = Math.floor(i / n);
          const col = i % n;
          return <rect key={i} x={-100 + col * cell} y={-100 + row * cell} width={cell} height={cell} fill="#f59e0b" opacity={0.1 + 0.6 * (c / max)} />;
        })}
        {poles.map((p) => (
          <circle key={p.sourceIndex} cx={p.x * 100} cy={-p.y * 100} r={2.2} fill="#fde68a" stroke="#78350f" strokeWidth={0.5} />
        ))}
      </g>
      <circle r={100} fill="none" stroke="#52525b" strokeWidth={1.5} />
      <line x1={-100} x2={100} y1={0} y2={0} stroke="#3f3f46" strokeWidth={1} />
      <line x1={0} x2={0} y1={-100} y2={100} stroke="#3f3f46" strokeWidth={1} />
      <text x={0} y={-104} textAnchor="middle" fontSize={10} fill="#a1a1aa">N</text>
      <text x={106} y={4} textAnchor="middle" fontSize={10} fill="#a1a1aa">E</text>
      <text x={0} y={110} textAnchor="middle" fontSize={10} fill="#a1a1aa">S</text>
      <text x={-106} y={4} textAnchor="middle" fontSize={10} fill="#a1a1aa">W</text>
    </svg>
  );
}

function BarRow({ label, count, max, right }: { label: string; count: number; max: number; right: string }) {
  return (
    <div className="flex items-center gap-2 text-xs min-w-0">
      <span className="w-44 shrink-0 truncate text-zinc-400" title={label}>{label}</span>
      <div className="h-2 min-w-0 flex-1 rounded-sm bg-zinc-800">
        <div className="h-2 rounded-sm bg-amber-500" style={{ width: `${max > 0 ? (count / max) * 100 : 0}%` }} />
      </div>
      <span className="w-20 shrink-0 text-right text-zinc-300">{right}</span>
      <span className="w-12 shrink-0 text-right text-zinc-500">{fmt(count, 0)}</span>
    </div>
  );
}

function Warnings({ items, label }: { items: string[]; label: string }) {
  if (items.length === 0) return null;
  return (
    <div className="rounded-lg border border-amber-800/60 bg-amber-950/20 px-3 py-2.5 min-w-0" aria-label={`${label} warnings`}>
      <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">Warnings</div>
      <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-amber-200/90">
        {items.map((w, i) => (
          <li key={i} className="break-words">{w}</li>
        ))}
      </ul>
    </div>
  );
}

function Note({ text, label }: { text: string; label: string }) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-3 py-2.5 text-xs text-zinc-400 break-words" aria-label={label}>
      {text}
    </div>
  );
}

export function GeohazApp() {
  const [tool, setTool] = useState<ToolId>("strikeDip");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<GeohazResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [f, setF] = useState<Record<string, string>>({
    points: "",
    orientations: "",
    mode: "equal-area",
    cells: "24",
    trace: "",
    assets: "",
    bufferM: "3000",
    samples: "",
    quakeLat: "34.05",
    quakeLon: "-118.24",
    quakeRadiusKm: "150",
    quakeDays: "30",
    quakeMinMag: "2",
    quakeLimit: "2000",
    quakeAssets: "",
    quakeThreshold: "4.5",
    evacPoints: "",
    evacShelters: "",
  });

  function set(key: string, v: string) {
    setF((prev) => ({ ...prev, [key]: v }));
  }

  function fillExample() {
    setError(null);
    setResult(null);
    if (tool === "strikeDip") set("points", EXAMPLE_POINTS);
    else if (tool === "stereonet") set("orientations", EXAMPLE_ORIENTATIONS);
    else if (tool === "traceBuffer") {
      set("trace", EXAMPLE_TRACE);
      set("assets", EXAMPLE_ASSETS);
    } else if (tool === "landslide") set("samples", EXAMPLE_SLOPES);
    else if (tool === "evacuation") {
      set("evacPoints", EXAMPLE_EVAC_POINTS);
      set("evacShelters", EXAMPLE_EVAC_SHELTERS);
    }
  }

  async function run() {
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      let params: Record<string, unknown>;
      if (tool === "strikeDip") {
        params = { points: parseTokens(f.points, "points").map(({ tokens, line }) => {
          if (tokens.length !== 3) throw new Error(`points line ${line}: expected "x y z" (3 columns), got ${tokens.length}`);
          return { x: tokNum(tokens, 0, "points", line), y: tokNum(tokens, 1, "points", line), z: tokNum(tokens, 2, "points", line) };
        }) };
      } else if (tool === "stereonet") {
        const mode = f.mode === "equal-angle" ? "equal-angle" : "equal-area";
        params = {
          orientations: parseTokens(f.orientations, "orientations").map(({ tokens, line }) => {
            if (tokens.length !== 2) throw new Error(`orientations line ${line}: expected "dipDir dip" (2 columns), got ${tokens.length}`);
            return { dipDirDeg: tokNum(tokens, 0, "orientations", line), dipDeg: tokNum(tokens, 1, "orientations", line) };
          }),
          mode,
          cellsPerDiameter: Number(f.cells),
        };
      } else if (tool === "traceBuffer") {
        params = {
          trace: parseTokens(f.trace, "trace").map(({ tokens, line }) => {
            if (tokens.length !== 2) throw new Error(`trace line ${line}: expected "lat lon" (2 columns), got ${tokens.length}`);
            return { lat: tokNum(tokens, 0, "trace", line), lon: tokNum(tokens, 1, "trace", line) };
          }),
          assets: parseTokens(f.assets, "assets").map(({ tokens, line }) => {
            if (tokens.length === 2) return { lat: tokNum(tokens, 0, "assets", line), lon: tokNum(tokens, 1, "assets", line) };
            if (tokens.length === 3) return { id: tokStr(tokens, 0, "assets", line), lat: tokNum(tokens, 1, "assets", line), lon: tokNum(tokens, 2, "assets", line) };
            throw new Error(`assets line ${line}: expected "lat lon" or "id lat lon", got ${tokens.length} columns`);
          }),
          bufferM: Number(f.bufferM),
        };
      } else if (tool === "landslide") {
        params = { samples: parseTokens(f.samples, "samples").map(({ tokens, line }) => {
          if (tokens.length === 1) return { slopeDeg: tokNum(tokens, 0, "samples", line) };
          if (tokens.length === 3) return { lat: tokNum(tokens, 0, "samples", line), lon: tokNum(tokens, 1, "samples", line), slopeDeg: tokNum(tokens, 2, "samples", line) };
          throw new Error(`samples line ${line}: expected "slope" or "lat lon slope", got ${tokens.length} columns`);
        }) };
      } else if (tool === "earthquake") {
        params = {
          lat: Number(f.quakeLat),
          lon: Number(f.quakeLon),
          radiusKm: Number(f.quakeRadiusKm),
          days: Number(f.quakeDays),
          minMagnitude: Number(f.quakeMinMag),
          limit: Number(f.quakeLimit),
          assetThresholdMag: Number(f.quakeThreshold),
          assets: f.quakeAssets.trim() === ""
            ? []
            : parseTokens(f.quakeAssets, "quake assets").map(({ tokens, line }) => {
                if (tokens.length === 2) return { lat: tokNum(tokens, 0, "quake assets", line), lon: tokNum(tokens, 1, "quake assets", line) };
                if (tokens.length === 3) return { id: tokStr(tokens, 0, "quake assets", line), lat: tokNum(tokens, 1, "quake assets", line), lon: tokNum(tokens, 2, "quake assets", line) };
                throw new Error(`quake assets line ${line}: expected "lat lon" or "id lat lon", got ${tokens.length} columns`);
              }),
        };
      } else {
        params = {
          points: parseTokens(f.evacPoints, "population points").map(({ tokens, line }) => {
            if (tokens.length < 4) throw new Error(`population points line ${line}: expected "id lat lon persons", got ${tokens.length} columns`);
            return { id: tokStr(tokens, 0, "population points", line), lat: tokNum(tokens, 1, "population points", line), lon: tokNum(tokens, 2, "population points", line), persons: tokNum(tokens, 3, "population points", line) };
          }),
          shelters: parseTokens(f.evacShelters, "shelters").map(({ tokens, line }) => {
            if (tokens.length < 4) throw new Error(`shelters line ${line}: expected "id lat lon capacity [name]", got ${tokens.length} columns`);
            return { id: tokStr(tokens, 0, "shelters", line), lat: tokNum(tokens, 1, "shelters", line), lon: tokNum(tokens, 2, "shelters", line), capacity: tokNum(tokens, 3, "shelters", line), name: tokens.slice(4).join(" ") };
          }),
        };
      }
      const res = await fetch("/api/geoos/geohaz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool, params }),
      });
      const data: unknown = await res.json();
      if (!res.ok) {
        const msg = (data as { error?: unknown }).error;
        setError(typeof msg === "string" ? msg : `HTTP ${res.status} with an unreadable error body`);
        return;
      }
      setResult(data as GeohazResult);
    } catch (e) {
      setError(`${tool} run failed: ${(e as Error).message}`);
    } finally {
      setRunning(false);
    }
  }

  const activeTool = TOOLS.find((t) => t.id === tool) ?? TOOLS[0];
  const showExample = tool !== "earthquake";

  function resultCards(): React.ReactNode {
    if (!result) return null;
    if (result.tool === "strikeDip") {
      return statGrid(
        <>
          <Stat label="Dip" value={`${fmt(result.dipDeg, 3)} deg`} sub={`quadrant ${result.dipQuadrant}`} />
          <Stat label="Dip direction" value={result.dipDirectionDeg === null ? "undefined" : `${fmt(result.dipDirectionDeg, 3)} deg`} sub="azimuth of steepest descent" />
          <Stat label="Strike (right hand)" value={result.strikeRhrDeg === null ? "undefined" : `${fmt(result.strikeRhrDeg, 3)} deg`} sub="dip direction minus 90" />
          <Stat label="Quadrant attitude" value={result.quadrantAttitude} sub="strike quadrant, dip and dip quadrant" />
          <Stat label="RMS residual" value={`${fmt(result.rmsResidualZ, 6)} m`} sub={`z fit over ${result.pointCount} points`} />
          <Stat label="Unit normal (E N U)" value={`${fmt(result.normalVector.east, 4)}, ${fmt(result.normalVector.north, 4)}, ${fmt(result.normalVector.up, 4)}`} sub="up positive" />
        </>,
      );
    }
    if (result.tool === "stereonet") {
      return (
        <div className="flex flex-col gap-3">
          {statGrid(
            <>
              <Stat label="Poles plotted" value={fmt(result.poles.length, 0)} sub={`${result.mode} lower hemisphere`} />
              <Stat label="Max cell count" value={fmt(result.density.maxCount, 0)} sub={`${result.density.cellsPerDiameter} cells per diameter`} />
              <Stat label="Occupied cells" value={fmt(result.density.occupiedCells, 0)} sub={`${fmt(result.density.totalCount, 0)} poles counted`} />
              <Stat label="Fisher mean" value={`${fmt(result.fisher.meanTrendDeg, 2)} / ${fmt(result.fisher.meanPlungeDeg, 2)} deg`} sub="trend / plunge of the mean vector" />
              <Stat label="Resultant R" value={`${fmt(result.fisher.resultantR, 4)} (${fmt(result.fisher.rPercent * 100, 1)}%)`} sub={`K ${result.fisher.k === null ? "not estimable (identical directions)" : fmt(result.fisher.k, 3)}`} />
              <Stat label="Alpha 95" value={result.fisher.alpha95Deg === null ? "not estimable" : `${fmt(result.fisher.alpha95Deg, 3)} deg`} sub="Fisher 95 percent confidence cone" />
            </>,
          )}
          <div className="flex flex-col gap-1">
            <StereonetSvg poles={result.poles} density={result.density} />
            <span className="text-xs text-zinc-500">amber cells: grid density (opacity by count), dots: pole positions, N up E right</span>
          </div>
          <Note text={result.density.note} label="density counting note" />
          <Note text={result.fisher.note} label="Fisher statistics note" />
          {result.density.rejectedPoles > 0 ? <Warnings items={[`${result.density.rejectedPoles} poles fell outside the net and were rejected: indices ${result.density.rejectedIndices.join(", ")}`]} label="stereonet" /> : null}
        </div>
      );
    }
    if (result.tool === "traceBuffer") {
      return (
        <div className="flex flex-col gap-3">
          {statGrid(
            <>
              <Stat label="Assets inside buffer" value={fmt(result.insideCount, 0)} sub={`of ${fmt(result.assetCount, 0)} assets within ${fmt(result.bufferM, 0)} m`} />
              <Stat label="Assets outside" value={fmt(result.outsideCount, 0)} sub="great-circle point-to-polyline distance" />
              <Stat label="Trace length" value={`${fmt(result.traceLengthM / 1000, 3)} km`} sub={`${result.traceVertexCount} vertices`} />
              <Stat label="Nearest distance" value={result.minDistanceM === null ? "-" : `${fmt(result.minDistanceM, 1)} m`} sub="closest asset to the trace" />
              <Stat label="Farthest distance" value={result.maxDistanceM === null ? "-" : `${fmt(result.maxDistanceM, 1)} m`} sub="farthest asset from the trace" />
              <Stat label="Outline parts" value={fmt(result.outlineFc.features.length, 0)} sub={`${result.traceVertexCount - 1} strips + ${result.traceVertexCount} disks`} />
            </>,
          )}
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="asset exposure table">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Asset distances</div>
            <table className="mt-2 w-full text-xs text-zinc-300">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-2 font-medium">Asset</th>
                  <th className="py-1 pr-2 font-medium">Lat, lon</th>
                  <th className="py-1 pr-2 font-medium">Distance (m)</th>
                  <th className="py-1 pr-2 font-medium">Segment</th>
                  <th className="py-1 font-medium">Buffer</th>
                </tr>
              </thead>
              <tbody>
                {result.assets.map((a) => (
                  <tr key={a.index} className="border-t border-zinc-800">
                    <td className="py-1 pr-2">{a.id ?? `#${a.index}`}</td>
                    <td className="py-1 pr-2">{fmt(a.lat, 5)}, {fmt(a.lon, 5)}</td>
                    <td className="py-1 pr-2">{fmt(a.distanceM, 1)}</td>
                    <td className="py-1 pr-2">{a.nearestSegmentIndex}</td>
                    <td className={`py-1 ${a.insideBuffer ? "text-emerald-400" : "text-zinc-500"}`}>{a.insideBuffer ? "inside" : "outside"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Note text={result.note} label="buffer note" />
        </div>
      );
    }
    if (result.tool === "landslide") {
      const maxClass = Math.max(1, ...result.classCounts);
      return (
        <div className="flex flex-col gap-3">
          {statGrid(
            <>
              <Stat label="Samples ranked" value={fmt(result.n, 0)} sub="slope-only prototype index" />
              <Stat label="Mean index" value={fmt(result.meanIndex, 4)} sub="0 (lowest) to 1 (highest)" />
              <Stat label="Index range" value={`${fmt(result.minIndex, 2)} to ${fmt(result.maxIndex, 2)}`} sub="per-sample class rank / 5" />
            </>,
          )}
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3" aria-label="slope class histogram">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Slope class histogram</div>
            <div className="mt-2 grid gap-1 min-w-0">
              {result.classCounts.map((c, i) => (
                <BarRow key={i} label={LANDSLIDE_CLASS_NAMES[i]} count={c} max={maxClass} right={`${fmt(result.classSharePct[i], 1)}%`} />
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="top ranked samples">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Top ranked samples (index descending, stable by input order)</div>
            <table className="mt-2 w-full text-xs text-zinc-300">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 pr-2 font-medium">Sample</th>
                  <th className="py-1 pr-2 font-medium">Slope (deg)</th>
                  <th className="py-1 pr-2 font-medium">Class</th>
                  <th className="py-1 font-medium">Index</th>
                </tr>
              </thead>
              <tbody>
                {result.ranked.map((s) => (
                  <tr key={s.index} className="border-t border-zinc-800">
                    <td className="py-1 pr-2">{s.id ?? `#${s.index}`}</td>
                    <td className="py-1 pr-2">{fmt(s.slopeDeg, 2)}</td>
                    <td className="py-1 pr-2">{s.className}</td>
                    <td className="py-1">{fmt(s.susceptibilityIndex, 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="rounded-lg border border-amber-800/60 bg-amber-950/20 px-3 py-2.5 text-xs text-amber-200/90 break-words" aria-label="prototype index disclaimer">
            <span className="font-semibold text-amber-300">Prototype index: </span>
            {result.note}
          </div>
        </div>
      );
    }
    if (result.tool === "earthquake") {
      const fx = result.fetch;
      const ex = result.exposure;
      const maxClass = Math.max(1, ...ex.classes.map((c) => c.count));
      return (
        <div className="flex flex-col gap-3">
          {statGrid(
            <>
              <Stat label="Events returned" value={fmt(ex.totalEvents, 0)} sub={fx.declaredCount === null ? "declared count unavailable" : `USGS declares ${fmt(fx.declaredCount, 0)} matched`} />
              <Stat label="Max magnitude" value={ex.maxMagnitude === null ? "-" : `M ${fmt(ex.maxMagnitude, 2)}`} sub={ex.maxMagnitudeEventId ?? ""} />
              <Stat label="Nearest event" value={ex.nearestEventDistanceKm === null ? "-" : `${fmt(ex.nearestEventDistanceKm, 2)} km`} sub={ex.nearestEventId ? `${ex.nearestEventId} (M ${fmt(ex.nearestEventMag ?? 0, 2)})` : ""} />
              <Stat label="Depth range" value={ex.depthKm.min === null ? "-" : `${fmt(ex.depthKm.min, 1)} to ${fmt(ex.depthKm.max, 1)} km`} sub={ex.depthKm.mean === null ? "" : `mean ${fmt(ex.depthKm.mean, 1)} km`} />
              <Stat label="Assets assessed" value={fmt(ex.assets.length, 0)} sub={ex.assets.length ? `threshold M >= ${fmt(ex.assetThresholdMag ?? 0, 2)}, radius ${fmt(ex.assetRadiusKm ?? 0, 1)} km` : "none provided"} />
              <Stat label="Assets within radius" value={fmt(ex.assetsWithinThresholdRadius, 0)} sub="of any event at or above the threshold magnitude" />
            </>,
          )}
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3" aria-label="magnitude class histogram">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Magnitude classes (USGS standard)</div>
            <div className="mt-2 grid gap-1 min-w-0">
              {ex.classes.map((c) => (
                <BarRow key={c.name} label={c.name} count={c.count} max={maxClass} right={`${fmt((c.count / Math.max(1, ex.totalEvents)) * 100, 1)}%`} />
              ))}
            </div>
          </div>
          {ex.assets.length > 0 ? (
            <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="asset earthquake exposure table">
              <div className="text-xs uppercase tracking-wider text-zinc-500">Asset exposure to events M {fmt(ex.assetThresholdMag ?? 0, 2)} and above</div>
              <table className="mt-2 w-full text-xs text-zinc-300">
                <thead>
                  <tr className="text-left text-zinc-500">
                    <th className="py-1 pr-2 font-medium">Asset</th>
                    <th className="py-1 pr-2 font-medium">Lat, lon</th>
                    <th className="py-1 pr-2 font-medium">Nearest event</th>
                    <th className="py-1 pr-2 font-medium">Distance (km)</th>
                    <th className="py-1 font-medium">Within radius</th>
                  </tr>
                </thead>
                <tbody>
                  {ex.assets.map((a) => (
                    <tr key={a.index} className="border-t border-zinc-800">
                      <td className="py-1 pr-2">{a.id ?? `#${a.index}`}</td>
                      <td className="py-1 pr-2">{fmt(a.lat, 5)}, {fmt(a.lon, 5)}</td>
                      <td className="py-1 pr-2">{a.nearestEventId ?? "none"}</td>
                      <td className="py-1 pr-2">{a.nearestEventDistanceKm === null ? "-" : fmt(a.nearestEventDistanceKm, 2)}</td>
                      <td className={`py-1 ${a.withinThresholdRadius ? "text-emerald-400" : "text-zinc-500"}`}>{a.withinThresholdRadius ? "yes" : "no"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="strongest events list">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Strongest events (top 10 by magnitude)</div>
            <ul className="mt-2 space-y-1 text-xs text-zinc-300">
              {[...fx.events]
                .sort((a, b) => b.mag - a.mag)
                .slice(0, 10)
                .map((ev) => (
                  <li key={ev.id} className="break-words">
                    M {fmt(ev.mag, 2)} ({ev.magType || "unspecified scale"}), depth {fmt(ev.depthKm, 1)} km, {Number.isFinite(ev.timeMs) ? new Date(ev.timeMs).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "time unavailable"}: {ev.place}
                  </li>
                ))}
              {fx.events.length === 0 ? <li className="text-zinc-500">no events matched the query window</li> : null}
            </ul>
          </div>
          <Note text={`${fx.source}, fetched ${fx.fetchedAtIso}`} label="earthquake source note" />
          <Note text={ex.distanceNote} label="distance model note" />
          <Warnings items={[...(fx.truncated ? [`USGS matched more events than the limit returned; increase limit or narrow the window`] : []), ...fx.warnings]} label="earthquake" />
        </div>
      );
    }
    // evacuation
    return (
      <div className="flex flex-col gap-3">
        {statGrid(
          <>
            <Stat label="Population assigned" value={fmt(result.assignedPersons, 0)} sub={`of ${fmt(result.totalPersons, 0)} persons`} />
            <Stat label="Unassigned" value={fmt(result.unassignedPersons, 0)} sub={result.unassignedPointIds.length ? `points: ${result.unassignedPointIds.join(", ")}` : "every point fully placed"} />
            <Stat label="Total capacity" value={fmt(result.totalCapacity, 0)} sub={`${result.shelters.length} shelters`} />
            <Stat label="Capacity used" value={`${fmt((result.assignedPersons / Math.max(1, result.totalCapacity)) * 100, 1)}%`} sub={`${fmt(result.totalCapacity - result.assignedPersons, 0)} persons of spare capacity`} />
            <Stat label="Naive nearest stranded" value={fmt(result.naiveNearestOverCapacityPersons, 0)} sub="persons pure nearest-shelter assignment would overplace" />
            <Stat label="Split points" value={fmt(result.perPoint.filter((p) => p.assignments.length > 1).length, 0)} sub="points served by more than one shelter" />
          </>,
        )}
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3" aria-label="shelter utilization">
          <div className="text-xs uppercase tracking-wider text-zinc-500">Shelter utilization</div>
          <div className="mt-2 grid gap-2 min-w-0">
            {result.shelters.map((s) => (
              <div key={s.id} className="flex items-center gap-2 text-xs min-w-0">
                <span className="w-36 shrink-0 truncate text-zinc-400" title={s.name ?? s.id}>{s.id}{s.name ? ` (${s.name})` : ""}</span>
                <div className="h-2 min-w-0 flex-1 rounded-sm bg-zinc-800">
                  <div className={`h-2 rounded-sm ${s.utilization !== null && s.utilization >= 1 ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${s.utilization !== null ? Math.min(100, s.utilization * 100) : 0}%` }} />
                </div>
                <span className="w-40 shrink-0 text-right text-zinc-300">
                  {fmt(s.assignedPersons, 0)} / {fmt(s.capacity, 0)} persons{s.utilization === null ? ", zero capacity" : `, ${fmt(s.utilization * 100, 1)}%`}
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 min-w-0" aria-label="per point assignment table">
          <div className="text-xs uppercase tracking-wider text-zinc-500">Per point assignment</div>
          <table className="mt-2 w-full text-xs text-zinc-300">
            <thead>
              <tr className="text-left text-zinc-500">
                <th className="py-1 pr-2 font-medium">Point</th>
                <th className="py-1 pr-2 font-medium">Persons</th>
                <th className="py-1 pr-2 font-medium">Assignments</th>
                <th className="py-1 pr-2 font-medium">Nearest shelter</th>
                <th className="py-1 font-medium">Unassigned</th>
              </tr>
            </thead>
            <tbody>
              {result.perPoint.map((p) => (
                <tr key={p.pointId} className="border-t border-zinc-800">
                  <td className="py-1 pr-2">{p.pointId}</td>
                  <td className="py-1 pr-2">{fmt(p.persons, 0)}</td>
                  <td className="py-1 pr-2">{p.assignments.map((a) => `${a.shelterId}: ${fmt(a.persons, 0)} @ ${fmt(a.distanceM, 0)} m`).join("; ") || "none"}</td>
                  <td className="py-1 pr-2">{p.nearestShelterId} ({fmt(p.nearestShelterDistanceM, 0)} m)</td>
                  <td className={`py-1 ${p.unassignedPersons > 0 ? "text-amber-400" : "text-zinc-500"}`}>{fmt(p.unassignedPersons, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Note text={result.note} label="evacuation note" />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 min-w-0" aria-label="Geohaz">
      <Panel title="Tool">
        <div className="flex flex-col gap-3">
          <label className="grid gap-1 text-xs text-zinc-400">
            Tool
            <select
              className="h-9 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100"
              value={tool}
              onChange={(e) => { setTool(e.target.value as ToolId); setError(null); setResult(null); }}
              aria-label="geohaz tool"
            >
              {TOOLS.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
          </label>
          <p className="text-xs text-zinc-500">{activeTool.hint}</p>
          {showExample ? (
            <Button size="sm" variant="outline" className="w-fit" onClick={fillExample} aria-label="load example input">
              Load example input
            </Button>
          ) : null}
        </div>
      </Panel>

      <Panel title="Inputs">
        <div className="flex flex-col gap-3">
          {tool === "strikeDip" ? (
            <label className="grid gap-1 text-xs text-zinc-400">
              Surveyed points (one "x y z" per line, meters; x east, y north, z up)
              <textarea
                className="min-h-24 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-zinc-100"
                value={f.points}
                onChange={(e) => set("points", e.target.value)}
                aria-label="XYZ points, one x y z triple per line"
                spellCheck={false}
              />
            </label>
          ) : null}
          {tool === "stereonet" ? (
            <>
              <label className="grid gap-1 text-xs text-zinc-400">
                Orientations (one "dipDir dip" per line, degrees)
                <textarea
                  className="min-h-32 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-zinc-100"
                  value={f.orientations}
                  onChange={(e) => set("orientations", e.target.value)}
                  aria-label="orientations, one dip direction and dip pair per line"
                  spellCheck={false}
                />
              </label>
              <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
                <label className="grid gap-1 text-xs text-zinc-400">
                  Projection
                  <select
                    className="h-9 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100"
                    value={f.mode}
                    onChange={(e) => set("mode", e.target.value)}
                    aria-label="stereonet projection mode"
                  >
                    <option value="equal-area">equal-area (Schmidt)</option>
                    <option value="equal-angle">equal-angle (Wulff)</option>
                  </select>
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Density cells per diameter
                  <Input className="h-9 w-full" value={f.cells} onChange={(e) => set("cells", e.target.value)} aria-label="density grid cells per diameter" inputMode="numeric" />
                </label>
              </div>
            </>
          ) : null}
          {tool === "traceBuffer" ? (
            <>
              <label className="grid gap-1 text-xs text-zinc-400">
                Trace vertices (one "lat lon" per line, degrees)
                <textarea
                  className="min-h-20 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-zinc-100"
                  value={f.trace}
                  onChange={(e) => set("trace", e.target.value)}
                  aria-label="trace vertices, one lat lon pair per line"
                  spellCheck={false}
                />
              </label>
              <label className="grid gap-1 text-xs text-zinc-400">
                Assets (one "lat lon" or "id lat lon" per line)
                <textarea
                  className="min-h-20 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-zinc-100"
                  value={f.assets}
                  onChange={(e) => set("assets", e.target.value)}
                  aria-label="assets, one lat lon pair or id lat lon per line"
                  spellCheck={false}
                />
              </label>
              <label className="grid gap-1 text-xs text-zinc-400">
                Buffer radius (meters)
                <Input className="h-9 w-full" value={f.bufferM} onChange={(e) => set("bufferM", e.target.value)} aria-label="buffer radius in meters" inputMode="decimal" />
              </label>
            </>
          ) : null}
          {tool === "landslide" ? (
            <label className="grid gap-1 text-xs text-zinc-400">
              Slope samples (one slope in degrees per line, or "lat lon slope")
              <textarea
                className="min-h-32 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-zinc-100"
                value={f.samples}
                onChange={(e) => set("samples", e.target.value)}
                aria-label="slope samples, one slope per line or lat lon slope per line"
                spellCheck={false}
              />
            </label>
          ) : null}
          {tool === "earthquake" ? (
            <>
              <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
                <label className="grid gap-1 text-xs text-zinc-400">
                  Center latitude (degrees)
                  <Input className="h-9 w-full" value={f.quakeLat} onChange={(e) => set("quakeLat", e.target.value)} aria-label="earthquake center latitude" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Center longitude (degrees)
                  <Input className="h-9 w-full" value={f.quakeLon} onChange={(e) => set("quakeLon", e.target.value)} aria-label="earthquake center longitude" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Radius (km)
                  <Input className="h-9 w-full" value={f.quakeRadiusKm} onChange={(e) => set("quakeRadiusKm", e.target.value)} aria-label="search radius in kilometers" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Lookback (days)
                  <Input className="h-9 w-full" value={f.quakeDays} onChange={(e) => set("quakeDays", e.target.value)} aria-label="lookback window in days" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Minimum magnitude
                  <Input className="h-9 w-full" value={f.quakeMinMag} onChange={(e) => set("quakeMinMag", e.target.value)} aria-label="minimum magnitude" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Event limit
                  <Input className="h-9 w-full" value={f.quakeLimit} onChange={(e) => set("quakeLimit", e.target.value)} aria-label="maximum number of events to return" inputMode="numeric" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Asset magnitude threshold
                  <Input className="h-9 w-full" value={f.quakeThreshold} onChange={(e) => set("quakeThreshold", e.target.value)} aria-label="asset exposure magnitude threshold" inputMode="decimal" />
                </label>
              </div>
              <label className="grid gap-1 text-xs text-zinc-400">
                Assets for exposure (one "lat lon" or "id lat lon" per line, optional)
                <textarea
                  className="min-h-16 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-zinc-100"
                  value={f.quakeAssets}
                  onChange={(e) => set("quakeAssets", e.target.value)}
                  aria-label="assets for earthquake exposure, one lat lon or id lat lon per line"
                  spellCheck={false}
                />
              </label>
            </>
          ) : null}
          {tool === "evacuation" ? (
            <>
              <label className="grid gap-1 text-xs text-zinc-400">
                Population points (one "id lat lon persons" per line)
                <textarea
                  className="min-h-24 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-zinc-100"
                  value={f.evacPoints}
                  onChange={(e) => set("evacPoints", e.target.value)}
                  aria-label="population points, one id lat lon persons per line"
                  spellCheck={false}
                />
              </label>
              <label className="grid gap-1 text-xs text-zinc-400">
                Shelters (one "id lat lon capacity [name]" per line)
                <textarea
                  className="min-h-24 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono text-xs text-zinc-100"
                  value={f.evacShelters}
                  onChange={(e) => set("evacShelters", e.target.value)}
                  aria-label="shelters, one id lat lon capacity and optional name per line"
                  spellCheck={false}
                />
              </label>
            </>
          ) : null}
          <Button className="w-full sm:w-auto" onClick={run} disabled={running} aria-label="run geohaz tool">
            {running ? "Running..." : "Run tool"}
          </Button>
        </div>
      </Panel>

      {error ? (
        <div role="alert" className="rounded-lg border border-amber-700 bg-amber-950/40 px-3 py-2.5 text-sm text-amber-200" aria-label="geohaz error">
          <span className="font-semibold text-amber-300">Failed: </span>
          {error}
        </div>
      ) : null}

      {result ? (
        <Panel title={`Result: ${TOOLS.find((t) => t.id === result.tool)?.label ?? result.tool}`}>
          <div className="flex flex-col gap-3 min-w-0">{resultCards()}</div>
        </Panel>
      ) : null}
    </div>
  );
}
