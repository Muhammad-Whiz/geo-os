"use client";

// GEO OS Data app: GeoJSON/CSV/KML/KMZ/Shapefile/GeoPackage/GML/DXF/GeoTIFF/COG ingest via drag-drop or picker, dataset list,
// attribute table (sortable, searchable, summary stats, map sync), exports.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Papa from "papaparse";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useGeoOs, layerKey } from "./store";
import { downloadText, fmtNumber, Panel } from "./shared-ui";
import type { Fc } from "./types";

type DatasetSummary = {
  id: string;
  name: string;
  format: string;
  featureCount: number;
  pointCount: number;
  lineCount: number;
  polygonCount: number;
  sizeBytes: number;
  bboxMinLon: number | null;
  bboxMinLat: number | null;
  bboxMaxLon: number | null;
  bboxMaxLat: number | null;
  metaJson: string | null;
  createdAt: string;
}

const VECTOR_FORMATS = ["geojson", "csv", "kml", "kmz", "shapefile", "gpkg", "gml", "dxf"] as const;
type UploadFormat = (typeof VECTOR_FORMATS)[number] | "geotiff";

export function DataApp() {
  const { toast } = useToast();
  const [datasets, setDatasets] = useState<DatasetSummary[] | null>(null);
  const [listErr, setListErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [tableFor, setTableFor] = useState<{ dataset: DatasetSummary; fc: Fc } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const dbOk = useGeoOs((s) => s.dbOk);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/geoos/datasets");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setDatasets(body.datasets);
      setListErr(null);
    } catch (e) {
      setListErr(e instanceof Error ? e.message : String(e));
      setDatasets([]);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const upload = useCallback(
    async (name: string, format: UploadFormat, content: string) => {
      setBusy(true);
      try {
        const res = await fetch("/api/geoos/datasets", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, format, content }),
        });
        const body = await res.json();
        if (!res.ok) {
          toast({ title: `Import failed (HTTP ${res.status})`, description: body.error, variant: "destructive" });
          return;
        }
        const d = body.dataset as DatasetSummary & { previewDataUrl?: string | null };
        const raster = format === "geotiff";
        toast({
          title: raster ? "Imported raster" : `Imported ${d.featureCount} features`,
          description: raster ? `${d.name} | pixels georeferenced, preview ready` : `${d.name} | ${d.pointCount} points, ${d.lineCount} lines, ${d.polygonCount} polygons`,
        });
        refresh();
        if (d.bboxMinLon !== null) {
          useGeoOs.getState().requestFit([d.bboxMinLon, d.bboxMinLat as number, d.bboxMaxLon as number, d.bboxMaxLat as number]);
        }
      } catch (e) {
        toast({ title: "Import request failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      } finally {
        setBusy(false);
      }
    },
    [refresh, toast]
  );

  const onFiles = useCallback(
    (files: FileList | null) => {
      if (!files?.length) return;
      for (const file of Array.from(files).slice(0, 5)) {
        const lower = file.name.toLowerCase();
        const format = lower.endsWith(".csv") ? "csv"
          : lower.endsWith(".json") || lower.endsWith(".geojson") ? "geojson"
          : lower.endsWith(".kml") ? "kml"
          : lower.endsWith(".kmz") ? "kmz"
          : lower.endsWith(".zip") ? "shapefile"
          : lower.endsWith(".gpkg") ? "gpkg"
          : lower.endsWith(".gml") || lower.endsWith(".gml.xml") || (lower.endsWith(".xml") && !lower.endsWith(".kmz")) ? "gml"
          : lower.endsWith(".dxf") ? "dxf"
          : lower.endsWith(".tif") || lower.endsWith(".tiff") || lower.endsWith(".cog") ? "geotiff"
          : null;
        if (!format) {
          toast({ title: `Skipped ${file.name}`, description: "supported: .geojson, .json, .csv, .kml, .kmz, .gpkg, .gml, .dxf, .tif/.tiff/.cog, and .zip containing a shapefile (.shp/.dbf/.shx/.prj)", variant: "destructive" });
          continue;
        }
        if (file.size > 8 * 1024 * 1024) {
          toast({ title: `Skipped ${file.name}`, description: `${(file.size / 1048576).toFixed(2)} MB exceeds the 8 MB limit`, variant: "destructive" });
          continue;
        }
        if (format === "kmz" || format === "shapefile" || format === "gpkg" || format === "geotiff") {
          // binary formats: read as base64, decoded size is capped server side
          const reader = new FileReader();
          reader.onload = () => {
            const result = String(reader.result ?? "");
            const b64 = result.slice(result.indexOf(",") + 1);
            upload(file.name, format, b64);
          };
          reader.onerror = () => toast({ title: `Could not read ${file.name}`, description: String(reader.error ?? "file read failed"), variant: "destructive" });
          reader.readAsDataURL(file);
        } else {
          file.text().then((content) => upload(file.name, format, content));
        }
      }
    },
    [toast, upload]
  );

  const addToMap = useCallback(
    async (d: DatasetSummary) => {
      try {
        const res = await fetch(`/api/geoos/datasets/${d.id}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        const fc = body.dataset.geojson as Fc;
        const detail = body.dataset as { previewDataUrl?: string | null };
        const isRaster = d.format === "geotiff";
        let rasterBounds: [[number, number], [number, number]] | undefined;
        if (isRaster && d.bboxMinLon !== null && d.bboxMinLat !== null && d.bboxMaxLon !== null && d.bboxMaxLat !== null) {
          rasterBounds = [
            [d.bboxMinLat as number, d.bboxMinLon as number],
            [d.bboxMaxLat as number, d.bboxMaxLon as number],
          ];
        }
        useGeoOs.getState().addLayer({
          key: layerKey(),
          name: d.name,
          kind: "dataset",
          color: "#10b981",
          visible: true,
          datasetId: d.id,
          fc: isRaster && !fc.features.length ? undefined : fc,
          rasterPreview: isRaster ? (detail.previewDataUrl ?? undefined) : undefined,
          rasterBounds,
        });
        if (d.bboxMinLon !== null) {
          useGeoOs.getState().requestFit([d.bboxMinLon, d.bboxMinLat as number, d.bboxMaxLon as number, d.bboxMaxLat as number]);
        }
        useGeoOs.getState().setApp("map");
        toast({ title: "Layer added to map", description: isRaster ? `${d.name}: raster pixels + footprint` : `${d.name}: ${d.featureCount} features` });
      } catch (e) {
        toast({ title: "Could not load dataset", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      }
    },
    [toast]
  );

  const openTable = useCallback(
    async (d: DatasetSummary) => {
      try {
        const res = await fetch(`/api/geoos/datasets/${d.id}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        setTableFor({ dataset: d, fc: body.dataset.geojson as Fc });
      } catch (e) {
        toast({ title: "Could not load dataset", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      }
    },
    [toast]
  );

  const deleteDataset = useCallback(
    async (d: DatasetSummary) => {
      try {
        const res = await fetch(`/api/geoos/datasets/${d.id}`, { method: "DELETE" });
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        toast({ title: "Dataset deleted", description: d.name });
        refresh();
      } catch (e) {
        toast({ title: "Delete failed", description: e instanceof Error ? e.message : String(e), variant: "destructive" });
      }
    },
    [refresh, toast]
  );

  return (
    <div className="grid gap-4">
      <Panel title="Import data (GeoJSON, CSV/WKT, KML, KMZ, shapefile zip, GeoPackage, GML, DXF, GeoTIFF/COG)">
        <div
          role="button"
          tabIndex={0}
          aria-label="drop files to import"
          className={`grid place-items-center rounded-lg border-2 border-dashed p-6 text-center transition-colors ${dragOver ? "border-emerald-500 bg-emerald-950/30" : "border-zinc-700 hover:border-zinc-500"}`}
          onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => { e.preventDefault(); setDragOver(false); onFiles(e.dataTransfer.files); }}
          onClick={() => fileRef.current?.click()}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") fileRef.current?.click(); }}
        >
          <p className="text-sm text-zinc-300">Drop .geojson / .json / .csv / .kml / .kmz / .gpkg / .gml / .dxf / .tif / .tiff / .cog / .zip (shapefile) files here, or click to pick files</p>
          <p className="mt-1 text-xs text-zinc-500">CSV needs lat/lon columns (lat, lon, latitude, longitude, x, y) or a WKT geometry column. Shapefile zips need .shp plus .dbf/.shx, and a .prj for non-WGS84 data. GeoTIFF/COG files need GeoTIFF tags for georeferencing; a WGS84 file renders its pixels plus footprint on the map, other CRS is stored honestly without reprojection. Limits: 8 MB and 50,000 features per file. Failures surface verbatim.</p>
          <input ref={fileRef} type="file" accept=".geojson,.json,.csv,.kml,.kmz,.zip,.gpkg,.gml,.dxf,.tif,.tiff,.cog" multiple className="hidden" onChange={(e) => onFiles(e.target.files)} />
        </div>
        {busy ? <p className="mt-2 animate-pulse text-sm text-zinc-400" role="status">Importing...</p> : null}
        {dbOk === false ? (
          <p className="mt-2 text-xs text-amber-400" role="alert">
            Server database is not configured: imports will fail with the verbatim error. Set DATABASE_URL to enable persistence.
          </p>
        ) : null}
      </Panel>

      <Panel
        title="Datasets"
        actions={<Button size="sm" variant="outline" onClick={refresh}>Refresh</Button>}
      >
        {listErr ? <p className="text-sm text-rose-300" role="alert">Dataset list error: {listErr}</p> : null}
        {datasets === null && !listErr ? <p className="animate-pulse text-sm text-zinc-500">Loading datasets...</p> : null}
        {datasets?.length === 0 ? <p className="text-sm text-zinc-500">No datasets yet. Import a file above.</p> : null}
        {datasets && datasets.length > 0 ? (
          <ul className="grid max-h-80 gap-2 overflow-y-auto pr-1 scrollbar-thin">
            {datasets.map((d) => (
              <li key={d.id} className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium text-zinc-200">{d.name}</span>
                  <span className="rounded border border-zinc-700 px-1.5 py-0.5 text-[10px] uppercase text-zinc-400">{d.format}</span>
                  <span className="text-zinc-500">
                    {d.format === "geotiff" ? rasterLabel(d.metaJson) : `${d.featureCount.toLocaleString()} features (${d.pointCount} pt, ${d.lineCount} line, ${d.polygonCount} poly)`}, {(d.sizeBytes / 1024).toFixed(1)} KB
                  </span>
                </div>
                <div className="mt-1 text-xs text-zinc-500">
                  bbox {d.bboxMinLon !== null ? `${d.bboxMinLon.toFixed(3)}, ${d.bboxMinLat?.toFixed(3)} to ${d.bboxMaxLon?.toFixed(3)}, ${d.bboxMaxLat?.toFixed(3)}` : "n/a"} | imported {new Date(d.createdAt).toLocaleString()}
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => addToMap(d)}>{d.format === "geotiff" ? "Add raster to map" : "Add to map"}</Button>
                  <Button size="sm" variant="outline" onClick={() => openTable(d)}>Attribute table</Button>
                  <Button size="sm" variant="ghost" onClick={async () => {
                    const res = await fetch(`/api/geoos/datasets/${d.id}`);
                    const body = await res.json();
                    if (!res.ok) { toast({ title: "Load failed", description: body.error, variant: "destructive" }); return; }
                    downloadText(`${d.name.replace(/[^\w.-]+/g, "_")}.geojson`, JSON.stringify(body.dataset.geojson));
                    toast({ title: "GeoJSON exported", description: `${d.featureCount} features, RFC 7946 WGS84` });
                  }}>Export GeoJSON</Button>
                  <Button size="sm" variant="ghost" onClick={async () => {
                    const res = await fetch(`/api/geoos/datasets/${d.id}`);
                    const body = await res.json();
                    if (!res.ok) { toast({ title: "Load failed", description: body.error, variant: "destructive" }); return; }
                    const fc = body.dataset.geojson as Fc;
                    const cols = new Set<string>();
                    for (const f of fc.features) for (const k of Object.keys((f.properties ?? {}) as object)) cols.add(k);
                    const rows = fc.features.map((f) => (f.properties ?? {}) as Record<string, unknown>);
                    const csv = Papa.unparse({ fields: [...cols], data: rows.map((r) => [...cols].map((c) => (r[c] ?? "") as string)) });
                    downloadText(`${d.name.replace(/[^\w.-]+/g, "_")}.csv`, csv, "text/csv");
                    toast({ title: "CSV exported", description: `${rows.length} rows x ${cols.size} columns (plain CSV; CSVW/Excel formats are roadmap gaps)` });
                  }}>Export CSV</Button>
                  <Button size="sm" variant="ghost" className="text-rose-400" onClick={() => deleteDataset(d)}>Delete</Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </Panel>

      {tableFor ? <AttributeTableDialog data={tableFor} onClose={() => setTableFor(null)} /> : null}
    </div>
  );
}

function AttributeTableDialog({ data, onClose }: { data: { dataset: DatasetSummary; fc: Fc }; onClose: () => void }) {
  const { toast } = useToast();
  const [q, setQ] = useState("");
  const [sortCol, setSortCol] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [statCol, setStatCol] = useState<string | null>(null);
  const cols = useMemo(() => {
    const s = new Set<string>();
    for (const f of data.fc.features) for (const k of Object.keys((f.properties ?? {}) as object)) s.add(k);
    return [...s].slice(0, 12);
  }, [data.fc]);
  const extraCols = useMemo(() => {
    const s = new Set<string>();
    for (const f of data.fc.features) for (const k of Object.keys((f.properties ?? {}) as object)) s.add(k);
    return Math.max(0, s.size - 12);
  }, [data.fc]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = data.fc.features.map((f, i) => ({ props: (f.properties ?? {}) as Record<string, unknown>, idx: i, feature: f }));
    if (needle) {
      out = out.filter((r) => Object.values(r.props).some((v) => String(v ?? "").toLowerCase().includes(needle)));
    }
    if (sortCol) {
      out = [...out].sort((a, b) => {
        const av = a.props[sortCol], bv = b.props[sortCol];
        const an = parseFloat(String(av)), bn = parseFloat(String(bv));
        if (!Number.isNaN(an) && !Number.isNaN(bn)) return sortDir === "asc" ? an - bn : bn - an;
        return sortDir === "asc" ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
      });
    }
    return out;
  }, [data.fc, q, sortCol, sortDir]);

  const stats = useMemo(() => {
    if (!statCol) return null;
    const nums: number[] = [];
    for (const f of data.fc.features) {
      const v = parseFloat(String((f.properties as Record<string, unknown>)?.[statCol]));
      if (!Number.isNaN(v)) nums.push(v);
    }
    if (!nums.length) return null;
    const sum = nums.reduce((a, b) => a + b, 0);
    return { count: nums.length, sum, mean: sum / nums.length, min: Math.min(...nums), max: Math.max(...nums) };
  }, [data.fc, statCol]);

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent aria-describedby={undefined} className="max-h-[85vh] max-w-4xl overflow-y-auto border-zinc-700 bg-zinc-950">
        <DialogHeader>
          <DialogTitle>Attribute table: {data.dataset.name} ({data.fc.features.length.toLocaleString()} features)</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Input className="h-8 w-64" placeholder="search attributes" value={q} onChange={(e) => setQ(e.target.value)} aria-label="attribute search" />
            <Select value={statCol ?? "none"} onValueChange={(v) => setStatCol(v === "none" ? null : v)}>
              <SelectTrigger className="h-8 w-[190px]" aria-label="summary column"><SelectValue placeholder="summary stats column" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">no stats column</SelectItem>
                {cols.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
            {extraCols > 0 ? <span className="text-xs text-zinc-500">+{extraCols} more columns not shown</span> : null}
          </div>
          {stats ? (
            <div className="rounded border border-zinc-800 bg-zinc-900 p-2 text-xs text-zinc-300" role="status">
              stats for {statCol}: count {stats.count} | sum {fmtNumber(stats.sum, 3)} | mean {fmtNumber(stats.mean, 3)} | min {fmtNumber(stats.min, 3)} | max {fmtNumber(stats.max, 3)}
            </div>
          ) : null}
          <div className="max-h-80 overflow-auto rounded border border-zinc-800 scrollbar-thin">
            <table className="w-full text-xs" aria-label={`attributes of ${data.dataset.name}`}>
              <thead className="sticky top-0 bg-zinc-900">
                <tr>
                  <th className="px-2 py-1.5 text-left text-zinc-500">row</th>
                  {cols.map((c) => (
                    <th key={c} className="px-2 py-1.5 text-left">
                      <button
                        type="button"
                        className="text-zinc-300 hover:text-emerald-300"
                        onClick={() => { if (sortCol === c) setSortDir((d) => (d === "asc" ? "desc" : "asc")); else { setSortCol(c); setSortDir("asc"); } }}
                      >
                        {c} {sortCol === c ? (sortDir === "asc" ? "asc" : "desc") : ""}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60">
                {rows.slice(0, 300).map((r) => (
                  <tr key={r.idx} className="cursor-pointer hover:bg-zinc-900" onClick={() => {
                    const lon = firstCoord(r.feature, "lon");
                    const lat = firstCoord(r.feature, "lat");
                    if (lat !== null && lon !== null) {
                      useGeoOs.getState().requestJump(lat, lon, 14);
                      useGeoOs.getState().setApp("map");
                      toast({ title: "Jumped to feature on map" });
                    } else {
                      toast({ title: "Feature has no single point to jump to", description: "line and polygon rows render on the map via Add to map" });
                    }
                  }}>
                    <td className="px-2 py-1 text-zinc-600">{r.idx + 1}</td>
                    {cols.map((c) => (
                      <td key={c} className="max-w-[220px] truncate px-2 py-1 text-zinc-300">{String(r.props[c] ?? "")}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length > 300 ? <div className="p-2 text-center text-xs text-zinc-500">showing first 300 of {rows.length.toLocaleString()} rows</div> : null}
          </div>
          <p className="text-xs text-zinc-500">Click a row to jump the map to that feature. Sorting, search and summary stats are live; conditional formatting is a documented gap (A-020).</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function rasterLabel(metaJson: string | null): string {
  try {
    const meta = metaJson ? (JSON.parse(metaJson) as Record<string, unknown>) : {};
    const w = typeof meta.width === "number" ? meta.width : null;
    const h = typeof meta.height === "number" ? meta.height : null;
    const sps = typeof meta.samplesPerPixel === "number" ? meta.samplesPerPixel : null;
    const cog = meta.cogDetected === true;
    const epsg = (meta.crs as Record<string, unknown> | undefined)?.epsg;
    if (w && h) {
      const bits = sps ? `, ${sps} band${sps === 1 ? "" : "s"}` : "";
      const crsTag = epsg && epsg !== 4326 ? `, EPSG ${String(epsg)} (no reprojection)` : "";
      return `raster ${w}x${h}${bits}${cog ? ", COG" : ""}${crsTag}`;
    }
    return "raster";
  } catch {
    return "raster";
  }
}

function firstCoord(feature: Fc["features"][number], which: "lat" | "lon"): number | null {
  const c = feature.geometry?.coordinates;
  if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") {
    const [lon, lat] = c as [number, number];
    return which === "lat" ? lat : lon;
  }
  if (Array.isArray(c) && Array.isArray(c[0]) && typeof (c[0] as unknown[])[0] === "number") {
    const first = c[0] as number[];
    return which === "lat" ? first[1] : first[0];
  }
  return null;
}
