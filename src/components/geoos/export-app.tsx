"use client";

// GEO OS Export app: convert a stored dataset or pasted GeoJSON into GeoJSON
// (RFC 7946), KML 2.2, KMZ, CSV, GPX 1.1, WKT, shapefile zip, or Web Mercator
// SVG through /api/geoos/export. Downloads report their byte size; failures
// surface verbatim in an alert banner.

import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Panel } from "./shared-ui";

type DatasetSummary = {
  id: string;
  name: string;
  format: string;
  featureCount: number;
  pointCount: number;
  lineCount: number;
  polygonCount: number;
  sizeBytes: number;
};

const FORMATS: { value: string; label: string; description: string }[] = [
  { value: "geojson", label: "GeoJSON (RFC 7946)", description: "Clean FeatureCollection: computed bbox, exterior rings counterclockwise with clockwise holes, closed rings, optional coordinate precision rounding (0 to 12 decimals). Antimeridian-spanning geometry passes through unsplit." },
  { value: "kml", label: "KML 2.2", description: "Document and Folder with one Placemark per feature, polygon holes as innerBoundaryIs, simple styles per geometry kind, properties as ExtendedData. 3D coordinates preserved." },
  { value: "kmz", label: "KMZ (zipped KML)", description: "KML 2.2 in doc.kml inside a standards-compliant STORE zip built in-house (local headers, central directory, EOCD, CRC-32). Uncompressed, so byte-exact." },
  { value: "csv", label: "CSV (RFC 4180)", description: "One row per feature: union of property keys plus a wkt column with the geometry as 2D WKT. Quotes, commas and newlines escaped per spec." },
  { value: "gpx", label: "GPX 1.1", description: "Points as wpt, lines as rte with rtept, polygon exterior rings as trk with trkseg, altitude kept when present. Holes and geometry collections are not representable in GPX." },
  { value: "wkt", label: "WKT (one per line)", description: "One WKT string per feature: POINT, MULTIPOINT, LINESTRING, MULTILINESTRING, POLYGON with holes, MULTIPOLYGON. 2D only; skipped features are counted in the X-GEOOS-Skipped header." },
  { value: "shapefile", label: "Shapefile (zip)", description: "In-house .shp/.shx/.dbf/.prj writer: Point, MultiPoint, PolyLine, Polygon shape types, multipolygons as multi-part records; DBF carries NAME, string properties and computed area and length (@turf). 2D only: Z and M coordinates are dropped; mixed input becomes one layer per kind inside the zip." },
  { value: "svg", label: "SVG (Web Mercator)", description: "Vector sketch projected with an in-house Web Mercator implementation, viewBox from the data bbox, styled stroke colors per geometry kind." },
];

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
}

type Downloaded = { filename: string; bytes: number; note: string };

export function ExportApp() {
  const [datasets, setDatasets] = useState<DatasetSummary[] | null>(null);
  const [listErr, setListErr] = useState<string | null>(null);
  const [source, setSource] = useState<string>("paste");
  const [format, setFormat] = useState<string>("geojson");
  const [name, setName] = useState<string>("");
  const [pasted, setPasted] = useState<string>("");
  const [precision, setPrecision] = useState<string>("none");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloaded, setDownloaded] = useState<Downloaded | null>(null);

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

  const selected = useMemo(() => datasets?.find((d) => d.id === source) ?? null, [datasets, source]);
  const formatInfo = useMemo(() => FORMATS.find((f) => f.value === format) ?? FORMATS[0], [format]);

  const exportNow = useCallback(async () => {
    setError(null);
    setDownloaded(null);
    const payload: Record<string, unknown> = { format };
    if (precision !== "none") payload.precision = Number(precision);
    if (name.trim()) payload.name = name.trim();
    if (selected) {
      payload.datasetId = selected.id;
    } else {
      const text = pasted.trim();
      if (!text) {
        setError("Nothing to export: pick a dataset or paste a GeoJSON FeatureCollection, Feature, or geometry");
        return;
      }
      let doc: unknown;
      try {
        doc = JSON.parse(text);
      } catch (e) {
        setError(`Pasted content is not valid JSON: ${(e as Error).message}`);
        return;
      }
      const d = doc as { type?: string; features?: unknown; geometry?: unknown; coordinates?: unknown };
      if (d.type === "FeatureCollection" && Array.isArray(d.features)) {
        payload.features = d.features;
      } else if (d.type === "Feature" && d.geometry) {
        payload.features = [doc];
      } else if (d.type && d.coordinates !== undefined) {
        payload.features = [{ type: "Feature", properties: {}, geometry: doc }];
      } else {
        setError("Pasted content is not a GeoJSON FeatureCollection, Feature, or geometry (missing type/features)");
        return;
      }
    }
    setBusy(true);
    try {
      const res = await fetch("/api/geoos/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({ error: `HTTP ${res.status} ${res.statusText}` }));
        setError(body.error ?? `HTTP ${res.status} ${res.statusText}`);
        return;
      }
      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const match = disposition.match(/filename="?([^";]+)"?/i);
      const ext = FORMATS.find((f) => f.value === format)?.value ?? "txt";
      const filename = match?.[1] ?? `export.${ext === "shapefile" ? "zip" : ext}`;
      const skipped = res.headers.get("X-GEOOS-Skipped");
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      setDownloaded({ filename, bytes: blob.size, note: skipped ? `${skipped} feature(s) skipped` : "" });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }, [format, name, pasted, precision, selected]);

  return (
    <div className="grid gap-4">
      <Panel
        title="Export"
        actions={
          <Button size="sm" variant="outline" onClick={refresh}>
            Refresh datasets
          </Button>
        }
      >
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="export-source">
              Source
            </label>
            <Select value={selected ? source : "paste"} onValueChange={setSource}>
              <SelectTrigger id="export-source" className="w-full" aria-label="export source dataset">
                <SelectValue placeholder="choose a dataset or pasted GeoJSON" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="paste">Pasted GeoJSON (below)</SelectItem>
                {(datasets ?? []).map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name} ({d.format}, {d.featureCount.toLocaleString()} features)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selected ? (
              <p className="text-xs text-zinc-500" role="status">
                {selected.name}: {selected.featureCount.toLocaleString()} features ({selected.pointCount} point, {selected.lineCount} line, {selected.polygonCount} polygon), {fmtBytes(selected.sizeBytes)}
              </p>
            ) : null}
            {listErr ? (
              <p className="text-sm text-rose-300" role="alert">
                Dataset list error: {listErr}
              </p>
            ) : null}
            {datasets !== null && datasets.length === 0 && !listErr ? (
              <p className="text-xs text-zinc-500">No datasets stored yet; paste GeoJSON below or import data in the Data app first.</p>
            ) : null}
          </div>

          <div className="grid gap-1.5">
            <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="export-format">
              Format
            </label>
            <Select value={format} onValueChange={setFormat}>
              <SelectTrigger id="export-format" className="w-full" aria-label="export format">
                <SelectValue placeholder="choose a format" />
              </SelectTrigger>
              <SelectContent>
                {FORMATS.map((f) => (
                  <SelectItem key={f.value} value={f.value}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-zinc-500" role="note">
              {formatInfo.description}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="export-name">
                File name (optional)
              </label>
              <Input id="export-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="defaults to the dataset name" className="w-full" aria-label="export file name" />
            </div>
            <div className="grid gap-1.5">
              <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="export-precision">
                GeoJSON coordinate precision
              </label>
              <Select value={precision} onValueChange={setPrecision}>
                <SelectTrigger id="export-precision" className="w-full" aria-label="GeoJSON coordinate precision">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">full precision (no rounding)</SelectItem>
                  {[0, 1, 2, 3, 4, 5, 6, 7].map((p) => (
                    <SelectItem key={p} value={String(p)}>
                      {p} decimal{p === 1 ? "" : "s"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-1.5">
            <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="export-pasted">
              Pasted GeoJSON (used when source is Pasted GeoJSON)
            </label>
            <Textarea
              id="export-pasted"
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              placeholder='{"type": "FeatureCollection", "features": [...]}'
              className="min-h-28 w-full font-mono text-xs"
              aria-label="pasted GeoJSON content"
              spellCheck={false}
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button className="w-full sm:w-auto" onClick={exportNow} disabled={busy} aria-label="run export">
              {busy ? "Exporting..." : "Export"}
            </Button>
            {downloaded ? (
              <p className="text-sm text-emerald-300" role="status">
                Downloaded {downloaded.filename} ({fmtBytes(downloaded.bytes)})
                {downloaded.note ? ` | ${downloaded.note}` : ""}
              </p>
            ) : null}
          </div>

          {error ? (
            <div className="rounded-md border border-rose-800 bg-rose-950/40 px-3 py-2" role="alert">
              <p className="break-words text-sm text-rose-200">{error}</p>
            </div>
          ) : null}
        </div>
      </Panel>

      <Panel title="Format capability notes">
        <ul className="grid list-inside list-disc gap-1 text-xs text-zinc-500">
          <li>All exports are server-side conversions of one GeoJSON FeatureCollection; nothing is reprojected except the SVG (Web Mercator).</li>
          <li>Shapefile and KMZ artifacts are written in-house: STORE zip with CRC-32, ESRI shape types 1, 8, 3, 5, dBASE III attributes.</li>
          <li>Z and M coordinates are preserved by KML, KMZ and GPX; they are dropped by CSV, WKT, shapefile and SVG (2D formats).</li>
          <li>GeometryCollection input: GeoJSON passes it through, KML/KMZ wrap it as MultiGeometry, SVG projects its children; CSV, WKT, GPX and shapefile skip it honestly and say so.</li>
          <li>Failures come back verbatim from the server, including dataset lookup misses and malformed geometry; nothing is silently blanked.</li>
        </ul>
      </Panel>
    </div>
  );
}
