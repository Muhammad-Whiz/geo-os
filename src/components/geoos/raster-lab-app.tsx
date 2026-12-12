"use client";

// GEO OS Raster Lab: NDVI, band math, contrast stretch, hillshade, histogram
// and truecolor composition over uploaded GeoTIFFs. All numbers come from the
// /api/geoos/raster/analysis route which computes them from real pixels; the
// UI shows failures verbatim and starts from an honest empty state.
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

export function RasterLabApp() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [operation, setOperation] = useState<OperationId>("ndvi");
  const [redBand, setRedBand] = useState("3");
  const [nirBand, setNirBand] = useState("4");
  const [expression, setExpression] = useState("b1*2+b2");
  const [bandIndex, setBandIndex] = useState("1");
  const [mode, setMode] = useState<"none" | "minmax" | "percentile" | "equalize">("minmax");
  const [azimuth, setAzimuth] = useState("315");
  const [altitude, setAltitude] = useState("45");
  const [cellSize, setCellSize] = useState("1");
  const [bins, setBins] = useState("64");
  const [rgbBands, setRgbBands] = useState("1,2,3");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeOp = OPERATIONS.find((o) => o.id === operation) ?? OPERATIONS[0];

  function acceptFile(f: File | undefined | null) {
    if (!f) return;
    setFile(f);
    setError(null);
    setResult(null);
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
        fd.append("mode", mode);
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

  function downloadPng() {
    const url = result?.previewDataUrl;
    if (!url) return;
    try {
      const b64 = url.slice(url.indexOf(",") + 1);
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: "image/png" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `raster-lab-${result?.operation ?? "result"}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) {
      setError(`PNG download failed: ${(e as Error).message}`);
    }
  }

  const rows = result ? statsRows(result.stats) : [];
  const hist = result?.histogram ?? null;
  const histMax = hist ? Math.max(1, ...hist.bins) : 1;

  return (
    <div className="flex flex-col gap-3" aria-label="Raster Lab">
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
                  value={mode}
                  onChange={(e) => setMode(e.target.value as typeof mode)}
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
    </div>
  );
}
