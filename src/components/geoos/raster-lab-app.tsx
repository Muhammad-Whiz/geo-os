"use client";

// GEO OS Raster Lab: NDVI, band math, contrast stretch, hillshade, histogram,
// truecolor composition over uploaded GeoTIFFs, plus two-file change detection
// (raw difference and NDVI change with gain/loss classification). All numbers
// come from the /api/geoos/raster/analysis route which computes them from real
// pixels; the UI shows failures verbatim and starts from an honest empty state.
import { useRef, useState } from "react";
import { Panel } from "./shared-ui";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

type StatsRow = {
  band?: number;
  min: number;
  max: number;
  mean: number;
  validCount: number;
  nodataCount: number;
};

type AnalysisResult = {
  operation: string;
  width: number;
  height: number;
  bandCount: number;
  nodata: number | null;
  bbox: [number, number, number, number] | null;
  crsNote: string;
  stats: StatsRow | StatsRow[];
  histogram?: { bins: number[]; min: number; max: number; validCount: number; nodataCount: number } | null;
  mapping?: Record<string, unknown> | null;
  previewDataUrl: string | null;
  warnings: string[];
};

type OperationId = "ndvi" | "bandmath" | "stretch" | "hillshade" | "histogram" | "truecolor";

const OPERATIONS: { id: OperationId; label: string; hint: string }[] = [
  { id: "ndvi", label: "NDVI (vegetation index)", hint: "needs 4 bands: red band 3, NIR band 4 by default" },
  { id: "bandmath", label: "Band math", hint: "expression with b1..bN, + - * /, parentheses, min max clamp" },
  { id: "stretch", label: "Contrast stretch", hint: "none, minmax, percentile (2% clip) or equalize on one band" },
  { id: "hillshade", label: "Hillshade", hint: "Lambertian shading with Horn 3x3 gradient" },
  { id: "histogram", label: "Histogram", hint: "bin counts of one band over valid pixels" },
  { id: "truecolor", label: "Truecolor / band combo", hint: "RGB composite from three band indices" },
];

type ChangeOpId = "change" | "ndvi-change";

const CHANGE_OPERATIONS: { id: ChangeOpId; label: string; hint: string }[] = [
  {
    id: "change",
    label: "Difference (after minus before)",
    hint: "raw band difference B - A on one band per file; thresholds are absolute band units; grids must share their bbox within 0.001 and the larger grid is nearest-sampled down if dims differ (warned, never warped)",
  },
  {
    id: "ndvi-change",
    label: "NDVI change",
    hint: "NDVI computed on both files with the same red/NIR bands, then differenced; red/NIR default to bands 3/4 on 4-band rasters and bands 1/2 on 2-band red+NIR pairs (warned); gain cells reached +t, loss cells -t, exact zero stays stable; a missing band errors verbatim naming the file",
  },
];

type ChangeLegendStop = { value: number; color: string; label: string };
type ChangeLegend = { min: number; max: number; stops: ChangeLegendStop[] };
type ChangeStats = { min: number; max: number; mean: number; stddev: number; validCount: number; nodataCount: number };
type ChangeCounts = { gain: number; loss: number; stable: number; nodata: number };

type ChangeResult = {
  operation: string;
  aligned: boolean;
  width: number;
  height: number;
  bbox: [number, number, number, number] | null;
  crsNote: string;
  fileA: { name: string; bytes: number };
  fileB: { name: string; bytes: number };
  stats: ChangeStats;
  classCounts: ChangeCounts;
  mapping?: Record<string, unknown> | null;
  previewDataUrl: string | null;
  classMapDataUrl?: string | null;
  legend: ChangeLegend | null;
  warnings: string[];
};

function statsRows(stats: StatsRow | StatsRow[]): StatsRow[] {
  return Array.isArray(stats) ? stats : [stats];
}

function fmt(v: number): string {
  if (!Number.isFinite(v)) return String(v);
  return Math.abs(v) >= 1000 ? v.toLocaleString("en-US", { maximumFractionDigits: 2 }) : String(Math.round(v * 1e6) / 1e6);
}

function mappingLine(v: unknown): string {
  if (v === null) return "null";
  if (typeof v === "number") return fmt(v);
  if (Array.isArray(v)) {
    if (v.length <= 8) return `[${v.map((x) => (typeof x === "number" ? fmt(x) : String(x))).join(", ")}]`;
    return `${v.length} entries (summary omitted here, full value in the JSON)`;
  }
  return String(v);
}

const CLASS_CHIP: Record<string, string> = {
  gain: "bg-emerald-500",
  loss: "bg-red-500",
  stable: "bg-zinc-500",
  nodata: "bg-transparent border border-dashed border-zinc-500",
};

export function RasterLabApp() {
  const [mode, setMode] = useState<"single" | "change">("single");

  // single-raster state (unchanged behavior)
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [operation, setOperation] = useState<OperationId>("ndvi");
  const [redBand, setRedBand] = useState("3");
  const [nirBand, setNirBand] = useState("4");
  const [expression, setExpression] = useState("b1*2+b2");
  const [bandIndex, setBandIndex] = useState("1");
  const [mode2, setMode2] = useState<"none" | "minmax" | "percentile" | "equalize">("minmax");
  const [azimuth, setAzimuth] = useState("315");
  const [altitude, setAltitude] = useState("45");
  const [cellSize, setCellSize] = useState("1");
  const [bins, setBins] = useState("64");
  const [rgbBands, setRgbBands] = useState("1,2,3");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  // two-file change detection state
  const inputRefA = useRef<HTMLInputElement | null>(null);
  const inputRefB = useRef<HTMLInputElement | null>(null);
  const [fileA, setFileA] = useState<File | null>(null);
  const [fileB, setFileB] = useState<File | null>(null);
  const [dragA, setDragA] = useState(false);
  const [dragB, setDragB] = useState(false);
  const [changeOp, setChangeOp] = useState<ChangeOpId>("ndvi-change");
  const [bandA, setBandA] = useState("1");
  const [bandB, setBandB] = useState("1");
  const [changeRedBand, setChangeRedBand] = useState("");
  const [changeNirBand, setChangeNirBand] = useState("");
  const [gainThreshold, setGainThreshold] = useState("0.05");
  const [lossThreshold, setLossThreshold] = useState("0.05");
  const [changeRunning, setChangeRunning] = useState(false);
  const [changeResult, setChangeResult] = useState<ChangeResult | null>(null);
  const [changeError, setChangeError] = useState<string | null>(null);

  const activeOp = OPERATIONS.find((o) => o.id === operation) ?? OPERATIONS[0];
  const activeChangeOp = CHANGE_OPERATIONS.find((o) => o.id === changeOp) ?? CHANGE_OPERATIONS[0];

  function acceptFile(f: File | undefined | null) {
    if (!f) return;
    setFile(f);
    setError(null);
    setResult(null);
  }

  function acceptFileA(f: File | undefined | null) {
    if (!f) return;
    setFileA(f);
    setChangeError(null);
    setChangeResult(null);
  }

  function acceptFileB(f: File | undefined | null) {
    if (!f) return;
    setFileB(f);
    setChangeError(null);
    setChangeResult(null);
  }

  function switchChangeOp(op: ChangeOpId) {
    setChangeOp(op);
    // reset thresholds to the documented defaults for the picked operation
    const t = op === "ndvi-change" ? "0.05" : "0";
    setGainThreshold(t);
    setLossThreshold(t);
    setChangeError(null);
    setChangeResult(null);
  }

  async function run() {
    if (!file) {
      setError("no file selected: pick a GeoTIFF (.tif, .tiff or .cog) first, then run");
      return;
    }
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("operation", operation);
      if (operation === "ndvi") {
        if (redBand.trim()) fd.append("redBand", redBand.trim());
        if (nirBand.trim()) fd.append("nirBand", nirBand.trim());
      } else if (operation === "bandmath") {
        fd.append("expression", expression);
      } else if (operation === "stretch") {
        fd.append("bandIndex", bandIndex);
        fd.append("mode", mode2);
      } else if (operation === "hillshade") {
        fd.append("bandIndex", bandIndex);
        fd.append("azimuth", azimuth);
        fd.append("altitude", altitude);
        fd.append("cellSize", cellSize);
      } else if (operation === "histogram") {
        fd.append("bandIndex", bandIndex);
        fd.append("bins", bins);
      } else {
        fd.append("rgbBands", rgbBands);
      }
      const res = await fetch("/api/geoos/raster/analysis", { method: "POST", body: fd });
      const data: unknown = await res.json();
      if (!res.ok) {
        const msg = (data as { error?: unknown }).error;
        setError(typeof msg === "string" ? msg : `HTTP ${res.status} with an unreadable error body`);
        return;
      }
      setResult(data as AnalysisResult);
    } catch (e) {
      setError(`analysis request failed: ${(e as Error).message}`);
    } finally {
      setRunning(false);
    }
  }

  async function runChange() {
    if (!fileA || !fileB) {
      setChangeError("two files needed: pick a Before raster and an After raster first, then run");
      return;
    }
    setChangeRunning(true);
    setChangeError(null);
    setChangeResult(null);
    try {
      const fd = new FormData();
      fd.append("fileA", fileA);
      fd.append("fileB", fileB);
      fd.append("operation", changeOp);
      if (changeOp === "change") {
        if (bandA.trim()) fd.append("bandA", bandA.trim());
        if (bandB.trim()) fd.append("bandB", bandB.trim());
      } else {
        if (changeRedBand.trim()) fd.append("redBand", changeRedBand.trim());
        if (changeNirBand.trim()) fd.append("nirBand", changeNirBand.trim());
      }
      if (gainThreshold.trim()) fd.append("gainThreshold", gainThreshold.trim());
      if (lossThreshold.trim()) fd.append("lossThreshold", lossThreshold.trim());
      const res = await fetch("/api/geoos/raster/analysis", { method: "POST", body: fd });
      const data: unknown = await res.json();
      if (!res.ok) {
        const msg = (data as { error?: unknown }).error;
        setChangeError(typeof msg === "string" ? msg : `HTTP ${res.status} with an unreadable error body`);
        return;
      }
      setChangeResult(data as ChangeResult);
    } catch (e) {
      setChangeError(`change detection request failed: ${(e as Error).message}`);
    } finally {
      setChangeRunning(false);
    }
  }

  function downloadBlob(dataUrl: string | null, name: string, onFail: (m: string) => void) {
    if (!dataUrl) return;
    try {
      const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: "image/png" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) {
      onFail(`PNG download failed: ${(e as Error).message}`);
    }
  }

  function downloadPng() {
    downloadBlob(result?.previewDataUrl ?? null, `raster-lab-${result?.operation ?? "result"}.png`, setError);
  }

  function downloadChangePng() {
    downloadBlob(changeResult?.previewDataUrl ?? null, `raster-lab-${changeResult?.operation ?? "change"}.png`, setChangeError);
  }

  const rows = result ? statsRows(result.stats) : [];
  const hist = result?.histogram ?? null;
  const histMax = hist ? Math.max(1, ...hist.bins) : 1;

  const countRows: { key: keyof ChangeCounts; label: string }[] = [
    { key: "gain", label: "gain (after - before >= +t)" },
    { key: "loss", label: "loss (after - before <= -t)" },
    { key: "stable", label: "stable" },
    { key: "nodata", label: "nodata (masked on either side)" },
  ];
  const changeTotalCells = changeResult ? changeResult.width * changeResult.height : 0;

  return (
    <div className="flex flex-col gap-3" aria-label="Raster Lab">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Raster Lab mode">
        <button
          type="button"
          onClick={() => setMode("single")}
          aria-pressed={mode === "single"}
          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${mode === "single" ? "border-emerald-600 bg-emerald-950/50 text-emerald-300" : "border-zinc-700 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-300"}`}
        >
          Single raster
        </button>
        <button
          type="button"
          onClick={() => setMode("change")}
          aria-pressed={mode === "change"}
          className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${mode === "change" ? "border-emerald-600 bg-emerald-950/50 text-emerald-300" : "border-zinc-700 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-300"}`}
        >
          Change detection (two files)
        </button>
      </div>

      {mode === "single" ? (
        <>
          <Panel title="Raster input">
            <div className="flex flex-col gap-2">
              <input
                ref={inputRef}
                type="file"
                accept=".tif,.tiff,.cog,image/tiff"
                className="hidden"
                aria-label="GeoTIFF file input"
                onChange={(e) => acceptFile(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => { e.preventDefault(); setDragOver(false); acceptFile(e.dataTransfer.files?.[0]); }}
                aria-label="choose a GeoTIFF file or drop it here"
                className={`w-full rounded-lg border border-dashed px-3 py-5 text-center text-sm transition-colors ${dragOver ? "border-emerald-500 bg-emerald-950/40 text-emerald-200" : file ? "border-emerald-700 bg-emerald-950/20 text-emerald-300" : "border-zinc-700 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-300"}`}
              >
                {file
                  ? `${file.name} (${(file.size / 1024).toFixed(1)} KB), click or drop to replace`
                  : "Drop a GeoTIFF here or click to browse (.tif, .tiff, .cog, up to 8 MB)"}
              </button>
              <p className="text-xs text-zinc-500">
                Parsing caps the long edge at 1024 px with bilinear resampling and previews at 512 px; larger rasters say so in the warnings instead of pretending.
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
                  aria-label="analysis operation"
                >
                  {OPERATIONS.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-zinc-500">{activeOp.hint}</p>

              {operation === "ndvi" ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Red band (1-based)
                    <Input className="h-9 w-full" value={redBand} onChange={(e) => setRedBand(e.target.value)} aria-label="red band index" inputMode="numeric" />
                  </label>
                  <label className="grid gap-1 text-xs text-zinc-400">
                    NIR band (1-based)
                    <Input className="h-9 w-full" value={nirBand} onChange={(e) => setNirBand(e.target.value)} aria-label="near infrared band index" inputMode="numeric" />
                  </label>
                </div>
              ) : null}

              {operation === "bandmath" ? (
                <label className="grid gap-1 text-xs text-zinc-400">
                  Expression (e.g. (b4-b3)/(b4+b3))
                  <Input className="h-9 w-full font-mono" value={expression} onChange={(e) => setExpression(e.target.value)} aria-label="band math expression" placeholder="b1*2+b2" />
                </label>
              ) : null}

              {operation === "stretch" ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Band (1-based)
                    <Input className="h-9 w-full" value={bandIndex} onChange={(e) => setBandIndex(e.target.value)} aria-label="stretch band index" inputMode="numeric" />
                  </label>
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Stretch mode
                    <select
                      className="h-9 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100"
                      value={mode2}
                      onChange={(e) => setMode2(e.target.value as typeof mode2)}
                      aria-label="stretch mode"
                    >
                      <option value="none">none</option>
                      <option value="minmax">minmax</option>
                      <option value="percentile">percentile (2% clip)</option>
                      <option value="equalize">equalize (256-bin CDF)</option>
                    </select>
                  </label>
                </div>
              ) : null}

              {operation === "hillshade" ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Band (1-based)
                    <Input className="h-9 w-full" value={bandIndex} onChange={(e) => setBandIndex(e.target.value)} aria-label="hillshade band index" inputMode="numeric" />
                  </label>
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Cell size (world units)
                    <Input className="h-9 w-full" value={cellSize} onChange={(e) => setCellSize(e.target.value)} aria-label="hillshade cell size" inputMode="decimal" />
                  </label>
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Azimuth (degrees 0 to 360)
                    <Input className="h-9 w-full" value={azimuth} onChange={(e) => setAzimuth(e.target.value)} aria-label="hillshade azimuth degrees" inputMode="decimal" />
                  </label>
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Altitude (degrees 0 to 90)
                    <Input className="h-9 w-full" value={altitude} onChange={(e) => setAltitude(e.target.value)} aria-label="hillshade altitude degrees" inputMode="decimal" />
                  </label>
                </div>
              ) : null}

              {operation === "histogram" ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Band (1-based)
                    <Input className="h-9 w-full" value={bandIndex} onChange={(e) => setBandIndex(e.target.value)} aria-label="histogram band index" inputMode="numeric" />
                  </label>
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Bins (1 to 1024)
                    <Input className="h-9 w-full" value={bins} onChange={(e) => setBins(e.target.value)} aria-label="histogram bin count" inputMode="numeric" />
                  </label>
                </div>
              ) : null}

              {operation === "truecolor" ? (
                <label className="grid gap-1 text-xs text-zinc-400">
                  RGB bands (comma separated, e.g. 3,2,1)
                  <Input className="h-9 w-full font-mono" value={rgbBands} onChange={(e) => setRgbBands(e.target.value)} aria-label="rgb band indices" placeholder="1,2,3" />
                </label>
              ) : null}

              <Button
                className="w-full sm:w-auto"
                onClick={run}
                disabled={running || !file}
                aria-label="run raster analysis"
              >
                {running ? "Running..." : "Run analysis"}
              </Button>
            </div>
          </Panel>

          {error ? (
            <div role="alert" className="rounded-lg border border-amber-700 bg-amber-950/40 px-3 py-2.5 text-sm text-amber-200" aria-label="analysis error">
              <span className="font-semibold text-amber-300">Failed: </span>
              {error}
            </div>
          ) : null}

          {result ? (
            <Panel
              title={`Result: ${result.operation}`}
              actions={
                result.previewDataUrl ? (
                  <Button size="sm" variant="outline" onClick={downloadPng} aria-label="download result PNG">
                    Download PNG
                  </Button>
                ) : null
              }
            >
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400" aria-label="raster metadata">
                  <span>{result.width} x {result.height} px</span>
                  <span>{result.bandCount} band{result.bandCount === 1 ? "" : "s"}</span>
                  <span>nodata: {result.nodata === null ? "none declared" : result.nodata}</span>
                  <span>{result.crsNote}</span>
                  {result.bbox ? <span>bbox [{result.bbox.map((v) => fmt(v)).join(", ")}]</span> : null}
                </div>

                {result.previewDataUrl ? (
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2" aria-label="result preview">
                    <img
                      src={result.previewDataUrl}
                      alt={`${result.operation} preview of ${file?.name ?? "the uploaded raster"} (${result.width} by ${result.height} pixels, transparent where nodata)`}
                      className="max-h-[420px] w-auto max-w-full object-contain"
                    />
                  </div>
                ) : (
                  <p className="text-sm text-zinc-500">No preview for this result.</p>
                )}

                {result.mapping ? (
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-300" aria-label="mapping summary">
                    {Object.entries(result.mapping).map(([k, v]) => (
                      <div key={k} className="flex flex-wrap gap-x-2">
                        <span className="text-zinc-500">{k}</span>
                        <span className="font-mono">{mappingLine(v)}</span>
                      </div>
                    ))}
                  </div>
                ) : null}

                <div className="max-w-full overflow-x-auto">
                  <table className="w-full min-w-[320px] border-collapse text-xs" aria-label="statistics table">
                    <caption className="sr-only">Statistics computed from real pixels</caption>
                    <thead>
                      <tr className="border-b border-zinc-800 text-left text-zinc-500">
                        <th scope="col" className="py-1.5 pr-2 font-medium">band</th>
                        <th scope="col" className="py-1.5 pr-2 font-medium">min</th>
                        <th scope="col" className="py-1.5 pr-2 font-medium">max</th>
                        <th scope="col" className="py-1.5 pr-2 font-medium">mean</th>
                        <th scope="col" className="py-1.5 pr-2 font-medium">valid</th>
                        <th scope="col" className="py-1.5 font-medium">nodata</th>
                      </tr>
                    </thead>
                    <tbody className="text-zinc-200">
                      {rows.map((r, i) => (
                        <tr key={i} className="border-b border-zinc-900">
                          <td className="py-1.5 pr-2">{r.band ?? (result.operation === "bandmath" ? "expr" : result.operation === "ndvi" ? "ndvi" : "out")}</td>
                          <td className="py-1.5 pr-2 font-mono">{fmt(r.min)}</td>
                          <td className="py-1.5 pr-2 font-mono">{fmt(r.max)}</td>
                          <td className="py-1.5 pr-2 font-mono">{fmt(r.mean)}</td>
                          <td className="py-1.5 pr-2 font-mono">{r.validCount.toLocaleString("en-US")}</td>
                          <td className="py-1.5 font-mono">{r.nodataCount.toLocaleString("en-US")}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {hist ? (
                  <div aria-label={`histogram: ${hist.bins.length} bins from ${fmt(hist.min)} to ${fmt(hist.max)}, ${hist.validCount.toLocaleString("en-US")} valid pixels`}>
                    <div className="mb-1 text-xs text-zinc-500">
                      Histogram: {hist.bins.length} bins over [{fmt(hist.min)}, {fmt(hist.max)}], {hist.validCount.toLocaleString("en-US")} valid, {hist.nodataCount.toLocaleString("en-US")} nodata
                    </div>
                    <div className="flex h-24 items-end gap-px rounded-lg border border-zinc-800 bg-zinc-950 p-1" role="img">
                      {hist.bins.map((count, i) => (
                        <div
                          key={i}
                          className={`min-w-[2px] flex-1 ${count === histMax ? "bg-emerald-500" : "bg-emerald-800/80"}`}
                          style={{ height: `${(count / histMax) * 100}%` }}
                          title={`bin ${i + 1}: ${count.toLocaleString("en-US")} px`}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}

                {result.warnings.length ? (
                  <ul className="list-disc space-y-1 pl-5 text-xs text-amber-400" aria-label="warnings">
                    {result.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </Panel>
          ) : (
            <Panel title="Result">
              <div className="rounded-lg border border-dashed border-zinc-800 px-4 py-8 text-center text-sm text-zinc-500" aria-label="empty state">
                {running
                  ? "Computing from real pixels on the server..."
                  : "No run yet. Choose a GeoTIFF, pick an operation, set its parameters and press Run analysis. Every number shown here comes back from the server; nothing is estimated in the browser."}
              </div>
            </Panel>
          )}
        </>
      ) : (
        <>
          <Panel title="Change detection input">
            <div className="flex flex-col gap-2">
              <input
                ref={inputRefA}
                type="file"
                accept=".tif,.tiff,.cog,image/tiff"
                className="hidden"
                aria-label="before-date GeoTIFF file input"
                onChange={(e) => acceptFileA(e.target.files?.[0])}
              />
              <input
                ref={inputRefB}
                type="file"
                accept=".tif,.tiff,.cog,image/tiff"
                className="hidden"
                aria-label="after-date GeoTIFF file input"
                onChange={(e) => acceptFileB(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => inputRefA.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragA(true); }}
                onDragLeave={() => setDragA(false)}
                onDrop={(e) => { e.preventDefault(); setDragA(false); acceptFileA(e.dataTransfer.files?.[0]); }}
                aria-label="choose the before-date GeoTIFF or drop it here"
                className={`w-full rounded-lg border border-dashed px-3 py-4 text-center text-sm transition-colors ${dragA ? "border-emerald-500 bg-emerald-950/40 text-emerald-200" : fileA ? "border-emerald-700 bg-emerald-950/20 text-emerald-300" : "border-zinc-700 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-300"}`}
              >
                {fileA
                  ? `Before (file A): ${fileA.name} (${(fileA.size / 1024).toFixed(1)} KB), click or drop to replace`
                  : "Before (file A): drop the earlier-date GeoTIFF here or click to browse (up to 8 MB)"}
              </button>
              <button
                type="button"
                onClick={() => inputRefB.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragB(true); }}
                onDragLeave={() => setDragB(false)}
                onDrop={(e) => { e.preventDefault(); setDragB(false); acceptFileB(e.dataTransfer.files?.[0]); }}
                aria-label="choose the after-date GeoTIFF or drop it here"
                className={`w-full rounded-lg border border-dashed px-3 py-4 text-center text-sm transition-colors ${dragB ? "border-emerald-500 bg-emerald-950/40 text-emerald-200" : fileB ? "border-emerald-700 bg-emerald-950/20 text-emerald-300" : "border-zinc-700 bg-zinc-950 text-zinc-400 hover:border-zinc-600 hover:text-zinc-300"}`}
              >
                {fileB
                  ? `After (file B): ${fileB.name} (${(fileB.size / 1024).toFixed(1)} KB), click or drop to replace`
                  : "After (file B): drop the later-date GeoTIFF here or click to browse (up to 8 MB)"}
              </button>
              <p className="text-xs text-zinc-500">
                Both rasters must cover the same ground: bboxes must match within 0.001 degrees (misalignment fails with a verbatim error naming both bboxes, nothing is warped) and if grid sizes differ the larger grid is nearest-sampled down with a warning.
              </p>
            </div>
          </Panel>

          <Panel title="Change operation and thresholds">
            <div className="flex flex-col gap-3">
              <label className="grid gap-1 text-xs text-zinc-400">
                Operation
                <select
                  className="h-9 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 text-sm text-zinc-100"
                  value={changeOp}
                  onChange={(e) => switchChangeOp(e.target.value as ChangeOpId)}
                  aria-label="change detection operation"
                >
                  {CHANGE_OPERATIONS.map((o) => (
                    <option key={o.id} value={o.id}>{o.label}</option>
                  ))}
                </select>
              </label>
              <p className="text-xs text-zinc-500">{activeChangeOp.hint}</p>

              {changeOp === "change" ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Band in Before (1-based)
                    <Input className="h-9 w-full" value={bandA} onChange={(e) => setBandA(e.target.value)} aria-label="before raster band index" inputMode="numeric" />
                  </label>
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Band in After (1-based)
                    <Input className="h-9 w-full" value={bandB} onChange={(e) => setBandB(e.target.value)} aria-label="after raster band index" inputMode="numeric" />
                  </label>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <label className="grid gap-1 text-xs text-zinc-400">
                    Red band, both files (1-based)
                    <Input className="h-9 w-full" value={changeRedBand} onChange={(e) => setChangeRedBand(e.target.value)} aria-label="change detection red band index" inputMode="numeric" placeholder="auto" />
                  </label>
                  <label className="grid gap-1 text-xs text-zinc-400">
                    NIR band, both files (1-based)
                    <Input className="h-9 w-full" value={changeNirBand} onChange={(e) => setChangeNirBand(e.target.value)} aria-label="change detection near infrared band index" inputMode="numeric" placeholder="auto" />
                  </label>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1 text-xs text-zinc-400">
                  Gain threshold (+t, {changeOp === "ndvi-change" ? "NDVI units" : "absolute band units"})
                  <Input className="h-9 w-full" value={gainThreshold} onChange={(e) => setGainThreshold(e.target.value)} aria-label="gain threshold" inputMode="decimal" />
                </label>
                <label className="grid gap-1 text-xs text-zinc-400">
                  Loss threshold (-t, {changeOp === "ndvi-change" ? "NDVI units" : "absolute band units"})
                  <Input className="h-9 w-full" value={lossThreshold} onChange={(e) => setLossThreshold(e.target.value)} aria-label="loss threshold" inputMode="decimal" />
                </label>
              </div>

              <Button
                className="w-full sm:w-auto"
                onClick={runChange}
                disabled={changeRunning || !fileA || !fileB}
                aria-label="run change detection"
              >
                {changeRunning ? "Running..." : "Run change detection"}
              </Button>
            </div>
          </Panel>

          {changeError ? (
            <div role="alert" className="rounded-lg border border-amber-700 bg-amber-950/40 px-3 py-2.5 text-sm text-amber-200" aria-label="change detection error">
              <span className="font-semibold text-amber-300">Failed: </span>
              {changeError}
            </div>
          ) : null}

          {changeResult ? (
            <Panel
              title={`Result: ${changeResult.operation}`}
              actions={
                changeResult.previewDataUrl ? (
                  <Button size="sm" variant="outline" onClick={downloadChangePng} aria-label="download change result PNG">
                    Download PNG
                  </Button>
                ) : null
              }
            >
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400" aria-label="change metadata">
                  <span>aligned grid {changeResult.width} x {changeResult.height} px</span>
                  <span>{changeResult.aligned ? "grids aligned: yes" : "grids aligned: no"}</span>
                  {changeResult.bbox ? <span>bbox [{changeResult.bbox.map((v) => fmt(v)).join(", ")}]</span> : null}
                  <span>{changeResult.crsNote}</span>
                </div>

                {changeResult.previewDataUrl ? (
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2" aria-label="diverging difference preview">
                    <img
                      src={changeResult.previewDataUrl}
                      alt={`diverging difference preview, ${changeResult.fileA.name} versus ${changeResult.fileB.name}, ${changeResult.width} by ${changeResult.height} pixels, red where the after date lost, green where it gained, gray where stable, transparent where nodata`}
                      className="max-h-[420px] w-auto max-w-full object-contain"
                    />
                  </div>
                ) : null}

                {changeResult.legend ? (
                  <div
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400"
                    aria-label={`diverging scale legend from ${fmt(changeResult.legend.min)} to ${fmt(changeResult.legend.max)}`}
                  >
                    {changeResult.legend.stops.map((s, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5">
                        <span aria-hidden="true" className="h-3 w-5 rounded-sm border border-zinc-700" style={{ backgroundColor: s.color }} />
                        <span className="font-mono">{fmt(s.value)}</span>
                        <span className="text-zinc-500">{s.label}</span>
                      </span>
                    ))}
                  </div>
                ) : null}

                {changeResult.classMapDataUrl ? (
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-2" aria-label="classified change map preview">
                    <img
                      src={changeResult.classMapDataUrl}
                      alt={`classified change map, solid colors: green gain, red loss, gray stable, transparent nodata, ${changeResult.width} by ${changeResult.height} pixels`}
                      className="max-h-[280px] w-auto max-w-full object-contain"
                    />
                  </div>
                ) : null}

                <div className="max-w-full overflow-x-auto">
                  <table className="w-full min-w-[320px] border-collapse text-xs" aria-label="change class counts table">
                    <caption className="sr-only">Cells per change class from the classified map</caption>
                    <thead>
                      <tr className="border-b border-zinc-800 text-left text-zinc-500">
                        <th scope="col" className="py-1.5 pr-2 font-medium">class</th>
                        <th scope="col" className="py-1.5 pr-2 font-medium">cells</th>
                        <th scope="col" className="py-1.5 font-medium">share</th>
                      </tr>
                    </thead>
                    <tbody className="text-zinc-200">
                      {countRows.map((r) => {
                        const count = changeResult.classCounts[r.key];
                        const share = changeTotalCells > 0 ? (count / changeTotalCells) * 100 : 0;
                        return (
                          <tr key={r.key} className="border-b border-zinc-900">
                            <td className="py-1.5 pr-2">
                              <span className="inline-flex items-center gap-2">
                                <span aria-hidden="true" className={`inline-block h-3 w-3 rounded-full ${CLASS_CHIP[r.key]}`} />
                                {r.label}
                              </span>
                            </td>
                            <td className="py-1.5 pr-2 font-mono">{count.toLocaleString("en-US")}</td>
                            <td className="py-1.5 font-mono">{share.toFixed(1)}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="max-w-full overflow-x-auto">
                  <table className="w-full min-w-[320px] border-collapse text-xs" aria-label="change difference statistics table">
                    <caption className="sr-only">Statistics of the after-minus-before difference over valid cells</caption>
                    <thead>
                      <tr className="border-b border-zinc-800 text-left text-zinc-500">
                        <th scope="col" className="py-1.5 pr-2 font-medium">diff</th>
                        <th scope="col" className="py-1.5 pr-2 font-medium">min</th>
                        <th scope="col" className="py-1.5 pr-2 font-medium">max</th>
                        <th scope="col" className="py-1.5 pr-2 font-medium">mean</th>
                        <th scope="col" className="py-1.5 pr-2 font-medium">stddev</th>
                        <th scope="col" className="py-1.5 pr-2 font-medium">valid</th>
                        <th scope="col" className="py-1.5 font-medium">nodata</th>
                      </tr>
                    </thead>
                    <tbody className="text-zinc-200">
                      <tr>
                        <td className="py-1.5 pr-2">after - before</td>
                        <td className="py-1.5 pr-2 font-mono">{fmt(changeResult.stats.min)}</td>
                        <td className="py-1.5 pr-2 font-mono">{fmt(changeResult.stats.max)}</td>
                        <td className="py-1.5 pr-2 font-mono">{fmt(changeResult.stats.mean)}</td>
                        <td className="py-1.5 pr-2 font-mono">{fmt(changeResult.stats.stddev)}</td>
                        <td className="py-1.5 pr-2 font-mono">{changeResult.stats.validCount.toLocaleString("en-US")}</td>
                        <td className="py-1.5 font-mono">{changeResult.stats.nodataCount.toLocaleString("en-US")}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {changeResult.mapping ? (
                  <div className="rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-300" aria-label="change mapping summary">
                    {Object.entries(changeResult.mapping).map(([k, v]) => (
                      <div key={k} className="flex flex-wrap gap-x-2">
                        <span className="text-zinc-500">{k}</span>
                        <span className="font-mono">{mappingLine(v)}</span>
                      </div>
                    ))}
                  </div>
                ) : null}

                {changeResult.warnings.length ? (
                  <ul className="list-disc space-y-1 pl-5 text-xs text-amber-400" aria-label="change warnings">
                    {changeResult.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </Panel>
          ) : (
            <Panel title="Result">
              <div className="rounded-lg border border-dashed border-zinc-800 px-4 py-8 text-center text-sm text-zinc-500" aria-label="change empty state">
                {changeRunning
                  ? "Comparing the two rasters cell by cell on the server..."
                  : "No change run yet. Pick a Before and an After GeoTIFF covering the same ground, choose difference or NDVI change, set the thresholds and press Run change detection. Gain, loss and stable counts come back from the server; nothing is estimated in the browser."}
              </div>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
