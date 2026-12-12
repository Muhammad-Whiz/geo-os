"use client";

// GEO OS Network app: linear referencing and connectivity over imported line
// datasets. Pick a line dataset, run one of six real operations against the
// /api/geoos/network route (build, chainage, pointAt, snap, serviceArea,
// connectivity) and read the results. All math lives in
// src/lib/geoos/network.ts: haversine chainage, 6-decimal node merge
// tolerance, local-meter snap projection, edge-based service area
// approximation (labeled as such), brute force cut nodes with a 2000 node
// cap. No mock data: everything comes from the imported dataset.
import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Panel, Stat, fmtNumber } from "./shared-ui";
import { layerKey, useGeoOs } from "./store";
import type { Fc } from "./types";

type OpId = "build" | "chainage" | "pointAt" | "snap" | "serviceArea" | "connectivity";

type DatasetSummary = {
  id: string;
  name: string;
  format: string;
  featureCount: number;
  pointCount: number;
  lineCount: number;
  polygonCount: number;
  bboxMinLon: number | null;
  bboxMinLat: number | null;
  bboxMaxLon: number | null;
  bboxMaxLat: number | null;
  createdAt: string;
};

type LineRow = { lineIndex: number; featureIndex: number; partIndex: number; vertexCount: number; lengthM: number };

type BuildResult = {
  nodeCount: number;
  edgeCount: number;
  segments: number;
  totalLengthM: number;
  components: number;
  disconnectedComponents: number[];
  lines: LineRow[];
  nonLineFeatures: number;
  degenerateSegments: number;
  mergeNote: string;
};

type ChainageResult = {
  measureEveryM: number;
  totalLengthM: number;
  stationCount: number;
  lines: { lineIndex: number; totalM: number; stationCount: number }[];
  stations: { lineIndex: number; distanceM: number; lat: number; lon: number }[];
};

type PointAtResult = {
  lineIndex: number;
  distanceM: number;
  lat: number;
  lon: number;
  bearingDeg: number;
  lineLengthM: number;
  featureIndex: number;
  partIndex: number;
};

type SnapResult = {
  lat: number;
  lon: number;
  distanceM: number;
  lineIndex: number;
  segmentIndex: number;
  stationM: number;
  query: { lat: number; lon: number };
};

type ServiceAreaResult = {
  approximation: string;
  center: { lat: number; lon: number };
  radiusM: number;
  snapped: { nodeKey: string; lat: number; lon: number; distanceM: number };
  reachableNodeCount: number;
  reachableEdgeCount: number;
  unreachableEdgeCount: number;
  reachableNetworkLengthM: number;
  totalNetworkLengthM: number;
  reachableEdges: Fc;
};

type ConnectivityResult = {
  nodeCount: number;
  edgeCount: number;
  segments: number;
  totalLengthM: number;
  components: number;
  componentSizes: number[];
  cutNodes: { nodeKey: string; lat: number; lon: number; degree: number; componentsAfterRemoval: number }[];
  cutNodeScan: string;
  orphanSegments: { lineIndex: number; lengthM: number; note: string }[];
  isolatedNodeCount: number;
};

type OpRun = {
  loading: boolean;
  error: string | null;
  data: Record<string, unknown> | null;
  addedLayer: boolean;
};

const OP_CARDS: { id: OpId; title: string; desc: string }[] = [
  { id: "build", title: "Network build", desc: "Graph from line endpoints and shared vertices. Nodes merge coordinates rounded to 6 decimals (about 0.11 m)." },
  { id: "chainage", title: "Chainage stations", desc: "Cumulative haversine distance along every line with stations at a fixed interval plus the final partial station." },
  { id: "pointAt", title: "Point at chainage", desc: "Interpolated position and forward bearing at a distance along one line. Out of range distances are rejected verbatim." },
  { id: "snap", title: "Snap to network", desc: "Nearest point on any segment, projected in local meter space (110540 m per degree lat, 111320*cos(lat) per degree lon)." },
  { id: "serviceArea", title: "Service area (approx)", desc: "Edge-based reachable network: Dijkstra from the nearest network vertex up to a radius. Approximation, no mid-segment splitting." },
  { id: "connectivity", title: "Connectivity report", desc: "Components, brute force cut nodes (cap 2000 nodes) and orphan segments that share no node with any other line." },
];

function fcBbox(fc: Fc): [number, number, number, number] | null {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const f of fc.features) {
    const c = f.geometry?.coordinates;
    const walk = (v: unknown): void => {
      if (!Array.isArray(v)) return;
      if (v.length >= 2 && typeof v[0] === "number" && typeof v[1] === "number") {
        minLon = Math.min(minLon, v[0] as number);
        maxLon = Math.max(maxLon, v[0] as number);
        minLat = Math.min(minLat, v[1] as number);
        maxLat = Math.max(maxLat, v[1] as number);
        return;
      }
      for (const x of v) walk(x);
    };
    walk(c);
  }
  if (!Number.isFinite(minLon)) return null;
  return [minLon, minLat, maxLon, maxLat];
}

function fmtDeg(v: number): string {
  return `${fmtNumber(v, 6)} deg`;
}

function ResultError({ error }: { error: string }) {
  return (
    <p role="alert" className="rounded-md border border-red-800 bg-red-950/40 px-3 py-2 text-xs leading-relaxed text-red-300">
      {error}
    </p>
  );
}

export function NetworkApp() {
  const [datasets, setDatasets] = useState<DatasetSummary[] | null>(null);
  const [datasetsError, setDatasetsError] = useState<string | null>(null);
  const [datasetId, setDatasetId] = useState<string>("");
  const [runs, setRuns] = useState<Partial<Record<OpId, OpRun>>>({});
  const [chainageEvery, setChainageEvery] = useState("100");
  const [paLine, setPaLine] = useState("0");
  const [paDist, setPaDist] = useState("100");
  const [snapLat, setSnapLat] = useState("");
  const [snapLon, setSnapLon] = useState("");
  const [saLat, setSaLat] = useState("");
  const [saLon, setSaLon] = useState("");
  const [saRadius, setSaRadius] = useState("250");
  const addLayer = useGeoOs((s) => s.addLayer);
  const requestFit = useGeoOs((s) => s.requestFit);

  useEffect(() => {
    fetch("/api/geoos/datasets", { cache: "no-store" })
      .then(async (res) => {
        const body = (await res.json()) as { datasets?: DatasetSummary[]; error?: string };
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        setDatasets(body.datasets ?? []);
      })
      .catch((e) => setDatasetsError(e instanceof Error ? e.message : String(e)));
  }, []);

  const lineDatasets = useMemo(() => (datasets ?? []).filter((d) => d.lineCount > 0).slice(0, 200), [datasets]);
  const selected = useMemo(() => lineDatasets.find((d) => d.id === datasetId) ?? null, [lineDatasets, datasetId]);

  // prefill snap and service area coords from the selected dataset bbox center
  useEffect(() => {
    if (!selected?.bboxMinLat || !selected?.bboxMinLon || !selected?.bboxMaxLat || !selected?.bboxMaxLon) return;
    const lat = ((selected.bboxMinLat + selected.bboxMaxLat) / 2).toFixed(6);
    const lon = ((selected.bboxMinLon + selected.bboxMaxLon) / 2).toFixed(6);
    setSnapLat((v) => v || lat);
    setSnapLon((v) => v || lon);
    setSaLat((v) => v || lat);
    setSaLon((v) => v || lon);
  }, [selected]);

  const runOp = useCallback(
    async (op: OpId) => {
      if (!datasetId) return;
      const params: Record<string, unknown> = {};
      if (op === "chainage") params.measureEveryM = Number(chainageEvery);
      if (op === "pointAt") {
        params.lineIndex = Number(paLine);
        params.distanceM = Number(paDist);
      }
      if (op === "snap") {
        params.lat = Number(snapLat);
        params.lon = Number(snapLon);
      }
      if (op === "serviceArea") {
        params.lat = Number(saLat);
        params.lon = Number(saLon);
        params.radiusM = Number(saRadius);
      }
      setRuns((r) => ({ ...r, [op]: { loading: true, error: null, data: null, addedLayer: false } }));
      try {
        const res = await fetch("/api/geoos/network", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ datasetId, operation: op, params }),
        });
        const body = (await res.json()) as { result?: Record<string, unknown>; overlays?: Record<string, unknown>; error?: string };
        if (!res.ok || body.error) throw new Error(body.error ?? `HTTP ${res.status}`);
        setRuns((r) => ({ ...r, [op]: { loading: false, error: null, data: { ...body, operation: op }, addedLayer: false } }));
      } catch (e) {
        setRuns((r) => ({ ...r, [op]: { loading: false, error: e instanceof Error ? e.message : String(e), data: null, addedLayer: false } }));
      }
    },
    [datasetId, chainageEvery, paLine, paDist, snapLat, snapLon, saLat, saLon, saRadius],
  );

  function addServiceAreaLayer() {
    const run = runs.serviceArea;
    if (!run?.data) return;
    const result = run.data.result as ServiceAreaResult;
    const name = `Service area ${fmtNumber(result.radiusM, 0)} m (${selected?.name ?? "network"})`;
    addLayer({ key: layerKey(), name, kind: "result", color: "#34d399", visible: true, fc: result.reachableEdges });
    const bbox = fcBbox(result.reachableEdges);
    if (bbox) requestFit(bbox);
    setRuns((r) => (r.serviceArea ? { ...r, serviceArea: { ...r.serviceArea, addedLayer: true } } : r));
  }

  const buildRun = runs.build;
  const chainageRun = runs.chainage;
  const pointAtRun = runs.pointAt;
  const snapRun = runs.snap;
  const saRun = runs.serviceArea;
  const connRun = runs.connectivity;

  const cardState = (op: OpId): OpRun => runs[op] ?? { loading: false, error: null, data: null, addedLayer: false };

  return (
    <div className="space-y-4" aria-label="Network">
      {datasetsError ? (
        <p role="alert" className="rounded-lg border border-red-800 bg-red-950/40 px-3 py-2 text-sm text-red-300">
          dataset list failed to load: {datasetsError}
        </p>
      ) : null}

      <Panel
        title="Line dataset"
        actions={<span className="text-xs text-zinc-500">{datasets ? `${lineDatasets.length} line datasets available` : "loading datasets..."}</span>}
      >
        {datasets !== null && lineDatasets.length === 0 ? (
          <p className="text-sm text-zinc-400">
            no line datasets yet: import a GeoJSON with LineString or MultiLineString features in the Data app, then come back
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="network-dataset" className="text-xs text-zinc-300">
                Dataset (lines only) <span className="text-emerald-400">(required)</span>
              </Label>
              <Select value={datasetId} onValueChange={(v) => setDatasetId(v)}>
                <SelectTrigger id="network-dataset" className="w-full" aria-label="Pick a line dataset">
                  <SelectValue placeholder={lineDatasets.length ? "pick a dataset" : "no line datasets"} />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  {lineDatasets.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.name} ({d.lineCount} lines)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {selected ? (
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1 self-end text-xs sm:grid-cols-3">
                <div>
                  <dt className="text-zinc-500">features</dt>
                  <dd className="text-zinc-300">{selected.featureCount}</dd>
                </div>
                <div>
                  <dt className="text-zinc-500">lines</dt>
                  <dd className="text-zinc-300">{selected.lineCount}</dd>
                </div>
                <div>
                  <dt className="text-zinc-500">format</dt>
                  <dd className="text-zinc-300">{selected.format}</dd>
                </div>
              </dl>
            ) : null}
          </div>
        )}
      </Panel>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {OP_CARDS.map((card) => {
          const state = cardState(card.id);
          const disabled = !datasetId || state.loading;
          return (
            <Panel
              key={card.id}
              title={card.title}
              actions={
                <Button size="sm" disabled={disabled} onClick={() => void runOp(card.id)} aria-label={`Run ${card.title}`}>
                  {state.loading ? "Running..." : "Run"}
                </Button>
              }
            >
              <p className="text-xs leading-relaxed text-zinc-400">{card.desc}</p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {card.id === "chainage" ? (
                  <div className="space-y-1">
                    <Label htmlFor="net-chainage-every" className="text-xs text-zinc-300">
                      Measure interval (m)
                    </Label>
                    <Input
                      id="net-chainage-every"
                      type="number"
                      inputMode="decimal"
                      min="0.001"
                      value={chainageEvery}
                      onChange={(e) => setChainageEvery(e.target.value)}
                      aria-label="Chainage measure interval in meters"
                    />
                  </div>
                ) : null}
                {card.id === "pointAt" ? (
                  <>
                    <div className="space-y-1">
                      <Label htmlFor="net-pa-line" className="text-xs text-zinc-300">
                        Line index
                      </Label>
                      <Input
                        id="net-pa-line"
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={paLine}
                        onChange={(e) => setPaLine(e.target.value)}
                        aria-label="Line index for point at chainage"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="net-pa-dist" className="text-xs text-zinc-300">
                        Distance along line (m)
                      </Label>
                      <Input
                        id="net-pa-dist"
                        type="number"
                        inputMode="decimal"
                        min="0"
                        value={paDist}
                        onChange={(e) => setPaDist(e.target.value)}
                        aria-label="Distance along line in meters"
                      />
                    </div>
                  </>
                ) : null}
                {card.id === "snap" ? (
                  <>
                    <div className="space-y-1">
                      <Label htmlFor="net-snap-lat" className="text-xs text-zinc-300">
                        Query lat
                      </Label>
                      <Input
                        id="net-snap-lat"
                        type="number"
                        inputMode="decimal"
                        value={snapLat}
                        onChange={(e) => setSnapLat(e.target.value)}
                        aria-label="Snap query latitude"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="net-snap-lon" className="text-xs text-zinc-300">
                        Query lon
                      </Label>
                      <Input
                        id="net-snap-lon"
                        type="number"
                        inputMode="decimal"
                        value={snapLon}
                        onChange={(e) => setSnapLon(e.target.value)}
                        aria-label="Snap query longitude"
                      />
                    </div>
                  </>
                ) : null}
                {card.id === "serviceArea" ? (
                  <>
                    <div className="space-y-1">
                      <Label htmlFor="net-sa-lat" className="text-xs text-zinc-300">
                        Center lat
                      </Label>
                      <Input
                        id="net-sa-lat"
                        type="number"
                        inputMode="decimal"
                        value={saLat}
                        onChange={(e) => setSaLat(e.target.value)}
                        aria-label="Service area center latitude"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="net-sa-lon" className="text-xs text-zinc-300">
                        Center lon
                      </Label>
                      <Input
                        id="net-sa-lon"
                        type="number"
                        inputMode="decimal"
                        value={saLon}
                        onChange={(e) => setSaLon(e.target.value)}
                        aria-label="Service area center longitude"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="net-sa-radius" className="text-xs text-zinc-300">
                        Radius (m)
                      </Label>
                      <Input
                        id="net-sa-radius"
                        type="number"
                        inputMode="decimal"
                        min="1"
                        value={saRadius}
                        onChange={(e) => setSaRadius(e.target.value)}
                        aria-label="Service area radius in meters"
                      />
                    </div>
                  </>
                ) : null}
              </div>

              <div className="mt-3 space-y-3">
                {state.error ? <ResultError error={state.error} /> : null}

                {card.id === "build" && buildRun?.data ? (
                  <BuildView result={buildRun.data.result as BuildResult} />
                ) : null}
                {card.id === "chainage" && chainageRun?.data ? (
                  <ChainageView result={chainageRun.data.result as ChainageResult} />
                ) : null}
                {card.id === "pointAt" && pointAtRun?.data ? <PointAtView result={pointAtRun.data.result as PointAtResult} /> : null}
                {card.id === "snap" && snapRun?.data ? <SnapView result={snapRun.data.result as SnapResult} /> : null}
                {card.id === "serviceArea" && saRun?.data ? (
                  <ServiceAreaView result={saRun.data.result as ServiceAreaResult} added={saRun.addedLayer} onAdd={addServiceAreaLayer} />
                ) : null}
                {card.id === "connectivity" && connRun?.data ? <ConnectivityView result={connRun.data.result as ConnectivityResult} /> : null}
              </div>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}

function BuildView({ result }: { result: BuildResult }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        <Stat label="Nodes" value={fmtNumber(result.nodeCount, 0)} sub="merged at 6 decimals" />
        <Stat label="Edges" value={fmtNumber(result.edgeCount, 0)} sub="vertex to vertex" />
        <Stat label="Lines" value={fmtNumber(result.segments, 0)} sub="measured LineStrings" />
        <Stat label="Components" value={fmtNumber(result.components, 0)} sub="union-find" />
        <Stat label="Total length" value={`${fmtNumber(result.totalLengthM / 1000, 3)} km`} sub={`${fmtNumber(result.totalLengthM, 1)} m`} />
        <Stat
          label="Non-line feats"
          value={fmtNumber(result.nonLineFeatures, 0)}
          sub={result.degenerateSegments > 0 ? `${result.degenerateSegments} degenerate segs skipped` : "none skipped"}
        />
      </div>
      {result.components > 1 ? (
        <p className="text-xs text-amber-300">
          network is disconnected: component sizes {result.disconnectedComponents.join(", ")}
        </p>
      ) : null}
      {result.lines.length > 0 ? (
        <div className="max-h-56 overflow-auto rounded-md border border-zinc-800">
          <Table aria-label="Per line lengths">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-zinc-400">line</TableHead>
                <TableHead className="text-zinc-400">feature</TableHead>
                <TableHead className="text-zinc-400">vertices</TableHead>
                <TableHead className="text-zinc-400">length m</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.lines.slice(0, 50).map((l) => (
                <TableRow key={l.lineIndex}>
                  <TableCell className="text-zinc-300">{l.lineIndex}</TableCell>
                  <TableCell className="text-zinc-300">
                    {l.featureIndex}/{l.partIndex}
                  </TableCell>
                  <TableCell className="text-zinc-300">{l.vertexCount}</TableCell>
                  <TableCell className="text-zinc-300">{fmtNumber(l.lengthM, 2)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {result.lines.length > 50 ? <p className="text-xs text-zinc-500">showing first 50 of {result.lines.length} lines</p> : null}
      <p className="text-xs text-zinc-500">{result.mergeNote}</p>
    </div>
  );
}

function ChainageView({ result }: { result: ChainageResult }) {
  const shown = result.stations.slice(0, 50);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        <Stat label="Stations" value={fmtNumber(result.stationCount, 0)} sub={`every ${fmtNumber(result.measureEveryM, 0)} m + final partial`} />
        <Stat label="Total length" value={`${fmtNumber(result.totalLengthM / 1000, 3)} km`} sub="haversine cumulative" />
        <Stat label="Lines" value={fmtNumber(result.lines.length, 0)} sub="measured lines" />
      </div>
      <div className="max-h-72 overflow-auto rounded-md border border-zinc-800">
        <Table aria-label="Chainage stations">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="text-zinc-400">line</TableHead>
              <TableHead className="text-zinc-400">station m</TableHead>
              <TableHead className="text-zinc-400">lat</TableHead>
              <TableHead className="text-zinc-400">lon</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((s, i) => (
              <TableRow key={`${s.lineIndex}-${s.distanceM}-${i}`}>
                <TableCell className="text-zinc-300">{s.lineIndex}</TableCell>
                <TableCell className="text-zinc-300">{fmtNumber(s.distanceM, 2)}</TableCell>
                <TableCell className="text-zinc-300">{fmtNumber(s.lat, 6)}</TableCell>
                <TableCell className="text-zinc-300">{fmtNumber(s.lon, 6)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {result.stations.length > 50 ? (
        <p className="text-xs text-zinc-500">showing first 50 of {result.stations.length} stations; the full station list ships in the API response and as a map overlay</p>
      ) : null}
    </div>
  );
}

function PointAtView({ result }: { result: PointAtResult }) {
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
      <Stat label="Lat" value={fmtDeg(result.lat)} sub={`line ${result.lineIndex} at ${fmtNumber(result.distanceM, 1)} m`} />
      <Stat label="Lon" value={fmtDeg(result.lon)} sub={`feature ${result.featureIndex}/${result.partIndex}`} />
      <Stat label="Bearing" value={`${fmtNumber(result.bearingDeg, 2)} deg`} sub={`line total ${fmtNumber(result.lineLengthM, 1)} m`} />
    </div>
  );
}

function SnapView({ result }: { result: SnapResult }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        <Stat label="Snap distance" value={`${fmtNumber(result.distanceM, 3)} m`} sub="planar, local meter space" />
        <Stat label="Snapped lat" value={fmtDeg(result.lat)} sub={`query ${fmtNumber(result.query.lat, 6)}`} />
        <Stat label="Snapped lon" value={fmtDeg(result.lon)} sub={`query ${fmtNumber(result.query.lon, 6)}`} />
        <Stat label="Line" value={fmtNumber(result.lineIndex, 0)} sub={`segment ${result.segmentIndex}`} />
        <Stat label="Station" value={`${fmtNumber(result.stationM, 2)} m`} sub="chainage of the snapped point" />
      </div>
    </div>
  );
}

function ServiceAreaView({ result, added, onAdd }: { result: ServiceAreaResult; added: boolean; onAdd: () => void }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        <Stat label="Reachable nodes" value={fmtNumber(result.reachableNodeCount, 0)} sub={`of network within ${fmtNumber(result.radiusM, 0)} m`} />
        <Stat label="Reachable edges" value={fmtNumber(result.reachableEdgeCount, 0)} sub={`${result.unreachableEdgeCount} unreachable`} />
        <Stat
          label="Reachable length"
          value={`${fmtNumber(result.reachableNetworkLengthM / 1000, 3)} km`}
          sub={`of ${fmtNumber(result.totalNetworkLengthM / 1000, 3)} km total`}
        />
        <Stat label="Snap offset" value={`${fmtNumber(result.snapped.distanceM, 2)} m`} sub="center to nearest vertex" />
      </div>
      <p className="text-xs leading-relaxed text-amber-300">{result.approximation}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={onAdd} aria-label="Add service area as map layer">
          Add as layer
        </Button>
        {added ? <Badge variant="outline" className="bg-emerald-600/20 text-emerald-300 border-emerald-700">layer added to map</Badge> : null}
      </div>
    </div>
  );
}

function ConnectivityView({ result }: { result: ConnectivityResult }) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        <Stat label="Components" value={fmtNumber(result.components, 0)} sub={result.componentSizes.join(", ") || "empty network"} />
        <Stat label="Cut nodes" value={fmtNumber(result.cutNodes.length, 0)} sub="removal splits the network" />
        <Stat label="Orphan segments" value={fmtNumber(result.orphanSegments.length, 0)} sub="share no node" />
        <Stat label="Nodes" value={fmtNumber(result.nodeCount, 0)} sub={`${result.isolatedNodeCount} isolated`} />
      </div>
      <p className="text-xs leading-relaxed text-zinc-400">{result.cutNodeScan}</p>
      {result.cutNodes.length > 0 ? (
        <div className="max-h-48 overflow-auto rounded-md border border-zinc-800">
          <Table aria-label="Cut nodes">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-zinc-400">lat</TableHead>
                <TableHead className="text-zinc-400">lon</TableHead>
                <TableHead className="text-zinc-400">degree</TableHead>
                <TableHead className="text-zinc-400">components after removal</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {result.cutNodes.slice(0, 50).map((c) => (
                <TableRow key={c.nodeKey}>
                  <TableCell className="text-zinc-300">{fmtNumber(c.lat, 6)}</TableCell>
                  <TableCell className="text-zinc-300">{fmtNumber(c.lon, 6)}</TableCell>
                  <TableCell className="text-zinc-300">{c.degree}</TableCell>
                  <TableCell className="text-zinc-300">{c.componentsAfterRemoval}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {result.orphanSegments.length > 0 ? (
        <ul className="space-y-1 text-xs text-amber-300" aria-label="Orphan segments">
          {result.orphanSegments.map((o) => (
            <li key={o.lineIndex}>
              line {o.lineIndex} ({fmtNumber(o.lengthM, 1)} m): {o.note}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
