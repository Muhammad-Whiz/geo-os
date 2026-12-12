"use client";

// GEO OS Hydrology: D8 flow routing over an uploaded GeoTIFF DEM. Sink filling,
// flow directions, flow accumulation, stream extraction with Strahler order,
// watershed delineation and Horn slope/aspect run on the server through
// /api/geoos/hydro which computes every number from the real elevation pixels;
// the UI shows failures verbatim and starts from an honest empty state.
import { useRef, useState } from "react";
import { Panel, Stat } from "./shared-ui";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type OperationId = "fill" | "flow" | "accumulate" | "streams" | "watershed" | "slope" | "report";

const OPERATIONS: { id: OperationId; label: string; hint: string }[] = [
  { id: "fill", label: "Fill sinks", hint: "priority-flood depression filling with an epsilon staircase so flat filled pits still drain to their spill point" },
  { id: "flow", label: "Flow directions", hint: "D8 steepest descent on the filled surface; codes 1..8 = E, SE, S, SW, W, NW, N, NE; flats route to the lowest lower neighbor, true outlets get code 0" },
  { id: "accumulate", label: "Flow accumulation", hint: "upstream contributing cell count per cell, processed in descending filled elevation" },
  { id: "streams", label: "Stream network", hint: "cells with accumulation >= threshold, total length along flow, per-cell Strahler order; PNG preview with blue streams" },
  { id: "watershed", label: "Watershed", hint: "upstream contributing area of an outlet cell with a rectilinear GeoJSON boundary trace; needs integer outletCol and outletRow" },
  { id: "slope", label: "Slope and aspect", hint: "Horn 3x3 slope percent and compass aspect on the original surface; grid-edge and nodata-neighbor cells are excluded and counted honestly" },
  { id: "report", label: "Full report", hint: "the whole chain fill -> flow -> accumulate -> streams -> Strahler -> slope with every stage summary in one response" },
];

type GridInfo = {
  cols: number;
  rows: number;
  cellSizeM: number;
  cellSizeXM: number;
  cellSizeYM: number;
  cellSizeSource: "bbox" | "override";
  nodata: number | null;
  bbox: [number, number, number, number] | null;
  bandCount: number;
  crsNote: string;
  unitsNote: string;
  sourceWidth: number;
  sourceHeight: number;
};

type FillSummary = { validCells: number; filledCellCount: number; maxRaiseM: number; epsilonM: number; seedCount: number };
type FlowSummary = { terminalCellCount: number; directionHistogram: number[]; outletCells: [number, number][]; outletsTruncated: boolean };
type AccumulationSummary = { max: number; mean: number; maxCell: { col: number; row: number } | null };
type StreamsSummary = { threshold: number; count: number; cells: [number, number][]; cellsTruncated: boolean; totalLengthM: number; strahlerMaxOrder: number; strahlerPerOrderCounts: number[] };
type SlopeSummary = { computedCells: number; edgeCells: number; nodataNeighborCells: number; meanSlopePct: number; maxSlopePct: number; meanSlopeDeg: number; maxSlopeDeg: number; aspectHistogram: number[]; flatCells: number };
type StrahlerSummary = { maxOrder: number; perOrderCounts: number[] };
type ReportSummary = { fill: FillSummary; flow: FlowSummary; accumulation: AccumulationSummary; streams: StreamsSummary; strahler: StrahlerSummary; slope: SlopeSummary };
type WatershedSummary = { outletCol: number; outletRow: number; cells: number; areaM2: number; rings: number; ringsTruncated: boolean; boundaryNote: string; streamThreshold: number };

type HydroResponse = {
  ok: true;
  operation: OperationId;
  grid: GridInfo;
  summary: FillSummary | FlowSummary | AccumulationSummary | StreamsSummary | SlopeSummary | ReportSummary | WatershedSummary;
  previewDataUrl: string | null;
  boundaryFc?: {
    type: string;
    features: { type: string; properties: Record<string, number | string>; geometry: { type: string; coordinates: unknown } }[];
  } | null;
  warnings: string[];
};

const D8_LABELS = ["terminal/nodata", "E", "SE", "S", "SW", "W", "NW", "N", "NE"];
const ASPECT_LABELS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

function fmt(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return String(v);
  return Math.abs(v) >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: digits }) : String(Math.round(v * 1e6) / 1e6);
}

function statGrid(children: React.ReactNode): React.ReactNode {
  return <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2 lg:grid-cols-3">{children}</div>;
}

export function HydroApp() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [operation, setOperation] = useState<OperationId>("report");
  const [threshold, setThreshold] = useState("200");
  const [outletCol, setOutletCol] = useState("");
  const [outletRow, setOutletRow] = useState("");
  const [cellSizeOverride, setCellSizeOverride] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<HydroResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeOp = OPERATIONS.find((o) => o.id === operation) ?? OPERATIONS[0];
  const needsThreshold = operation === "streams" || operation === "watershed" || operation === "report";
  const needsOutlet = operation === "watershed";

  function acceptFile(f: File | undefined | null) {
    if (!f) return;
    setFile(f);
    setError(null);
    setResult(null);
  }

  async function run() {
    if (!file) {
      setError("no file selected: pick a GeoTIFF DEM (.tif, .tiff or .cog) first, then run");
      return;
    }
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("operation", operation);
      if (threshold.trim()) fd.append("streamThreshold", threshold.trim());
      if (needsOutlet) {
        if (outletCol.trim()) fd.append("outletCol", outletCol.trim());
        if (outletRow.trim()) fd.append("outletRow", outletRow.trim());
      }
      if (cellSizeOverride.trim()) fd.append("cellSizeOverride", cellSizeOverride.trim());
      const res = await fetch("/api/geoos/hydro", { method: "POST", body: fd });
      const data: unknown = await res.json();
      if (!res.ok) {
        const msg = (data as { error?: unknown }).error;
        setError(typeof msg === "string" ? msg : `HTTP ${res.status} with an unreadable error body`);
        return;
      }
      setResult(data as HydroResponse);
    } catch (e) {
      setError(`hydrology request failed: ${(e as Error).message}`);
    } finally {
      setRunning(false);
    }
  }

  function downloadPng() {
    const dataUrl = result?.previewDataUrl;
    if (!dataUrl) return;
    try {
      const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: "image/png" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `hydro-${result?.operation ?? "result"}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) {
      setError(`PNG download failed: ${(e as Error).message}`);
    }
  }

  function summaryCards(): React.ReactNode {
    const s = result?.summary;
    if (!s) return null;
    if ("fill" in s) {
      const perOrder = s.strahler.perOrderCounts.map((c, i) => `order ${i + 1}: ${c}`).join(", ");
      return statGrid(
        <>
          <Stat label="Stream cells" value={fmt(s.streams.count)} sub={`threshold ${fmt(s.streams.threshold, 0)} upstream cells`} />
          <Stat label="Stream length" value={`${fmt(s.streams.totalLengthM / 1000, 3)} km`} sub="along D8 flow edges" />
          <Stat label="Strahler max order" value={fmt(s.strahler.maxOrder, 0)} sub={perOrder || "no stream cells"} />
          <Stat label="Filled cells" value={fmt(s.fill.filledCellCount)} sub={`max raise ${fmt(s.fill.maxRaiseM, 4)} m`} />
          <Stat label="Max accumulation" value={fmt(s.accumulation.max, 0)} sub={s.accumulation.maxCell ? `at col ${s.accumulation.maxCell.col}, row ${s.accumulation.maxCell.row}` : "none"} />
          <Stat label="Slope" value={`${fmt(s.slope.meanSlopePct, 3)}% mean`} sub={`max ${fmt(s.slope.maxSlopePct, 3)}% over ${fmt(s.slope.computedCells, 0)} cells`} />
        </>,
      );
    }
    if ("filledCellCount" in s) {
      return statGrid(
        <>
          <Stat label="Filled cells" value={fmt(s.filledCellCount)} sub="raised above their original elevation" />
          <Stat label="Max raise" value={`${fmt(s.maxRaiseM, 4)} m`} sub={`epsilon staircase ${fmt(s.epsilonM, 12)} m`} />
          <Stat label="Valid cells" value={fmt(s.validCells)} sub={`of ${fmt((result?.grid.cols ?? 0) * (result?.grid.rows ?? 0))} grid cells`} />
          <Stat label="Flood seeds" value={fmt(s.seedCount)} sub="edge or nodata-adjacent cells that start the flood" />
        </>,
      );
    }
    if ("terminalCellCount" in s) {
      const hist = s.directionHistogram;
      const histMax = Math.max(1, ...hist);
      return (
        <div className="flex flex-col gap-2">
          {statGrid(
            <>
              <Stat label="Terminal cells" value={fmt(s.terminalCellCount)} sub="code 0: outlets plus nodata" />
              <Stat label="Outlet cells" value={fmt(s.outletCells.length)} sub={s.outletsTruncated ? "list truncated (count is exact)" : s.outletCells.length ? `first at col ${s.outletCells[0][0]}, row ${s.outletCells[0][1]}` : "none"} />
            </>,
          )}
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3" aria-label="flow direction histogram">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Direction histogram</div>
            <div className="mt-2 grid gap-1 min-w-0">
              {hist.map((count, code) => (
                <div key={code} className="flex items-center gap-2 text-xs min-w-0">
                  <span className="w-24 shrink-0 text-zinc-400">{D8_LABELS[code]}</span>
                  <div className="h-2 min-w-0 flex-1 rounded-sm bg-zinc-800">
                    <div className={code === 0 ? "h-2 rounded-sm bg-zinc-500" : "h-2 rounded-sm bg-emerald-500"} style={{ width: `${(count / histMax) * 100}%` }} />
                  </div>
                  <span className="w-16 shrink-0 text-right text-zinc-300">{fmt(count, 0)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }
    if ("maxCell" in s) {
      return statGrid(
        <>
          <Stat label="Max accumulation" value={fmt(s.max, 0)} sub={s.maxCell ? `at col ${s.maxCell.col}, row ${s.maxCell.row}` : "none"} />
          <Stat label="Mean accumulation" value={fmt(s.mean, 3)} sub="over valid cells" />
        </>,
      );
    }
    if ("count" in s && "totalLengthM" in s && !("validCells" in s)) {
      const perOrder = s.strahlerPerOrderCounts.map((c, i) => `order ${i + 1}: ${c}`).join(", ");
      return statGrid(
        <>
          <Stat label="Stream cells" value={fmt(s.count)} sub={`threshold ${fmt(s.threshold, 0)} upstream cells`} />
          <Stat label="Stream length" value={`${fmt(s.totalLengthM / 1000, 3)} km`} sub="sum of D8 edges between stream cells" />
          <Stat label="Strahler max order" value={fmt(s.strahlerMaxOrder, 0)} sub={perOrder || "no stream cells"} />
        </>,
      );
    }
    if ("areaM2" in s) {
      return statGrid(
        <>
          <Stat label="Watershed area" value={`${fmt(s.areaM2 / 1e6, 4)} km2`} sub={`${fmt(s.areaM2)} m2`} />
          <Stat label="Cells" value={fmt(s.cells)} sub={`outlet col ${s.outletCol}, row ${s.outletRow}`} />
          <Stat label="Boundary rings" value={fmt(s.rings)} sub={s.ringsTruncated ? "ring list truncated (cells and area exact)" : s.boundaryNote} />
        </>,
      );
    }
    if ("meanSlopePct" in s) {
      const hist = s.aspectHistogram;
      const histMax = Math.max(1, ...hist);
      return (
        <div className="flex flex-col gap-2">
          {statGrid(
            <>
              <Stat label="Mean slope" value={`${fmt(s.meanSlopePct, 3)}%`} sub={`${fmt(s.meanSlopeDeg, 3)} degrees`} />
              <Stat label="Max slope" value={`${fmt(s.maxSlopePct, 3)}%`} sub={`${fmt(s.maxSlopeDeg, 3)} degrees`} />
              <Stat label="Computed cells" value={fmt(s.computedCells)} sub={`${fmt(s.edgeCells)} edge cells skipped, ${fmt(s.nodataNeighborCells)} nodata-neighbor cells skipped`} />
              <Stat label="Flat cells" value={fmt(s.flatCells)} sub="slope at or below 1e-12, aspect undefined" />
            </>,
          )}
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3" aria-label="aspect histogram">
            <div className="text-xs uppercase tracking-wider text-zinc-500">Aspect histogram (45 degree bins, downslope bearing)</div>
            <div className="mt-2 grid gap-1 min-w-0">
              {hist.map((count, bin) => (
                <div key={bin} className="flex items-center gap-2 text-xs min-w-0">
                  <span className="w-10 shrink-0 text-zinc-400">{ASPECT_LABELS[bin]}</span>
                  <div className="h-2 min-w-0 flex-1 rounded-sm bg-zinc-800">
                    <div className="h-2 rounded-sm bg-emerald-500" style={{ width: `${(count / histMax) * 100}%` }} />
                  </div>
                  <span className="w-16 shrink-0 text-right text-zinc-300">{fmt(count, 0)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    }
    return null;
  }

  const boundary = result?.boundaryFc?.features?.[0] ?? null;

  return (
    <div className="flex flex-col gap-3 min-w-0" aria-label="Hydrology">
      <Panel title="DEM input">
        <div className="flex flex-col gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".tif,.tiff,.cog,image/tiff"
            className="hidden"
            aria-label="DEM GeoTIFF file input"
            onChange={(e) => acceptFile(e.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => { e.preventDefault(); setDragOver(false); acceptFile(e.dataTransfer.files?.[0]); }}
            aria-label="choose a DEM GeoTIFF file or drop it here"
            className={`w-full rounded-lg border border-dashed px-3 py-5 text-center text-sm transition-colors ${dragOver ? "border-emerald-500 bg-emerald-950/40 text-emerald-200" : file ? "border-emerald-700 bg-emerald-950/20 text-emerald-300" : "border-zinc-700 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-300"}`}
          >
            {file
              ? `${file.name} (${(file.size / 1024).toFixed(1)} KB), click or drop to replace`
              : "Drop a DEM GeoTIFF here or click to browse (.tif, .tiff, .cog, up to 8 MB)"}
          </button>
          <p className="text-xs text-zinc-500">
            Parsing caps the long edge at 1024 px with bilinear resampling; band 1 is elevation; flow routing runs on the documented flat-earth cell size unless you override it.
          </p>
        </div>
      </Panel>

      <Panel title="Operation and parameters">
        <div className="flex flex-col gap-3">
          <label className="grid gap-1 text-xs text-zinc-400">
            Operation
            <select
              className="h-9 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100"
              value={operation}
              onChange={(e) => setOperation(e.target.value as OperationId)}
              aria-label="hydrology operation"
            >
              {OPERATIONS.map((o) => (
                <option key={o.id} value={o.id}>{o.label}</option>
              ))}
            </select>
          </label>
          <p className="text-xs text-zinc-500">{activeOp.hint}</p>

          <div className="grid grid-cols-1 gap-2 min-[480px]:grid-cols-2">
            {needsThreshold ? (
              <label className="grid gap-1 text-xs text-zinc-400">
                Stream threshold (upstream cells)
                <Input className="h-9 w-full" value={threshold} onChange={(e) => setThreshold(e.target.value)} aria-label="stream threshold in upstream cells" inputMode="numeric" />
              </label>
            ) : null}
            {needsOutlet ? (
              <>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Outlet column
                  <Input className="h-9 w-full" value={outletCol} onChange={(e) => setOutletCol(e.target.value)} aria-label="watershed outlet column" inputMode="numeric" placeholder="0" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Outlet row
                  <Input className="h-9 w-full" value={outletRow} onChange={(e) => setOutletRow(e.target.value)} aria-label="watershed outlet row" inputMode="numeric" placeholder="0" />
                </label>
              </>
            ) : null}
            <label className="grid gap-1 text-xs text-zinc-400">
              Cell size override (meters, optional)
              <Input className="h-9 w-full" value={cellSizeOverride} onChange={(e) => setCellSizeOverride(e.target.value)} aria-label="cell size override in meters" inputMode="decimal" placeholder="bbox-derived" />
            </label>
          </div>

          <Button
            className="w-full sm:w-auto"
            onClick={run}
            disabled={running || !file}
            aria-label="run hydrology operation"
          >
            {running ? "Running..." : "Run hydrology"}
          </Button>
        </div>
      </Panel>

      {error ? (
        <div role="alert" className="rounded-lg border border-amber-700 bg-amber-950/40 px-3 py-2.5 text-sm text-amber-200" aria-label="hydrology error">
          <span className="font-semibold text-amber-300">Failed: </span>
          {error}
        </div>
      ) : null}

      {result ? (
        <>
          <Panel title={`Grid: ${result.grid.cols} x ${result.grid.rows}`}>
            <div className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs text-zinc-400 min-[480px]:grid-cols-2">
              <span>cell size {fmt(result.grid.cellSizeM, 3)} m ({fmt(result.grid.cellSizeXM, 3)} x {fmt(result.grid.cellSizeYM, 3)}, {result.grid.cellSizeSource})</span>
              <span>nodata {result.grid.nodata === null ? "none" : result.grid.nodata}, bands {result.grid.bandCount}</span>
              <span className="min-[480px]:col-span-2 break-words">bbox {result.grid.bbox ? result.grid.bbox.map((v) => fmt(v, 6)).join(", ") : "none"}</span>
              <span className="min-[480px]:col-span-2 break-words text-zinc-500">{result.grid.unitsNote}</span>
            </div>
          </Panel>

          <Panel
            title={`Result: ${result.operation}`}
            actions={
              result.previewDataUrl ? (
                <Button size="sm" variant="outline" onClick={downloadPng} aria-label="download hydrology preview PNG">
                  Download PNG
                </Button>
              ) : null
            }
          >
            <div className="flex flex-col gap-3 min-w-0">
              {summaryCards()}

              {result.previewDataUrl ? (
                <div className="flex flex-col gap-1">
                  <img
                    src={result.previewDataUrl}
                    alt={`hydrology ${result.operation} preview: gray DEM with blue stream cells${result.operation === "watershed" ? ", emerald watershed tint and red outlet" : ""}`}
                    className="max-w-full self-start rounded-md border border-zinc-800"
                    width={512}
                  />
                  <span className="text-xs text-zinc-500">gray DEM, blue stream cells{result.operation === "watershed" ? ", emerald watershed, red outlet pixel" : ""}</span>
                </div>
              ) : null}

              {boundary ? (
                <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 px-4 py-3 text-xs text-zinc-400 min-w-0" aria-label="watershed boundary GeoJSON">
                  <div className="text-xs uppercase tracking-wider text-zinc-500">Watershed boundary GeoJSON</div>
                  <div className="mt-1 break-words">
                    {boundary.geometry.type} with {fmt(Number(boundary.properties.ringCount), 0)} ring(s), {fmt(Number(boundary.properties.cellCount))} cells, {fmt(Number(boundary.properties.areaM2))} m2; {String(boundary.properties.trace)}
                  </div>
                </div>
              ) : null}

              {result.warnings.length > 0 ? (
                <div className="rounded-lg border border-amber-800/60 bg-amber-950/20 px-3 py-2.5 min-w-0" aria-label="hydrology warnings">
                  <div className="text-xs font-semibold uppercase tracking-wider text-amber-300">Warnings</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-amber-200/90">
                    {result.warnings.map((w, i) => (
                      <li key={i} className="break-words">{w}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          </Panel>
        </>
      ) : null}
    </div>
  );
}
