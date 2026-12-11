"use client";

// GEO OS print layout surface (catalogue feature D-001, first working slice):
// an A4 portrait sheet generated from live map state with a title block, map
// snapshot, north arrow, computed scale bar, center coordinates (DD, DMS,
// MGRS), layer table, sketch table and notes table. Printed through the
// browser print pipeline; the capture is html2canvas of the live map element.
// If the tile capture fails (blocked CORS, memory) the sheet prints without
// the map image and says so verbatim instead of printing a blank frame.
import { useCallback, useEffect, useState } from "react";
import html2canvas from "html2canvas-pro";
import { forward as mgrsForward } from "mgrs";
import { Button } from "@/components/ui/button";
import { useGeoOs } from "./store";
import { toDms } from "./shared-ui";

function metersPerPixel(lat: number, zoom: number): number {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
}

function niceScaleBar(lat: number, zoom: number): { label: string; px: number; meters: number } {
  const mpp = metersPerPixel(lat, zoom);
  const raw = mpp * 140; // aim for a bar of about 140 px
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const nice = [1, 2, 5, 10].map((m) => m * pow).find((v) => v >= raw) ?? 10 * pow;
  const px = Math.round(nice / mpp);
  return { label: nice >= 1000 ? `${(nice / 1000).toLocaleString()} km` : `${nice.toLocaleString()} m`, px, meters: nice };
}

function formatMgrs(lat: number, lon: number): string {
  try {
    const raw = mgrsForward([lon, lat], 5);
    const m = raw.match(/^(\d{1,2}[A-Z])([A-Z]{2})(\d+)$/);
    if (!m) return raw;
    const d = m[3].length / 2;
    return `${m[1]} ${m[2]} ${m[3].slice(0, d)} ${m[3].slice(d)}`;
  } catch (e) {
    return `MGRS unavailable: ${(e as Error).message}`;
  }
}

type Props = {
  open: boolean;
  onClose: () => void;
  mapEl: HTMLDivElement | null;
};

export function PrintSheet({ open, onClose, mapEl }: Props) {
  const layers = useGeoOs((s) => s.layers);
  const sketch = useGeoOs((s) => s.sketch);
  const notes = useGeoOs((s) => s.notes);
  const mapView = useGeoOs((s) => s.mapView);
  const basemap = useGeoOs((s) => s.basemap);
  const project = useGeoOs((s) => s.project);
  const measureUnits = useGeoOs((s) => s.measureUnits);
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [generatedAt, setGeneratedAt] = useState<string>("");

  const capture = useCallback(async () => {
    if (!mapEl) {
      setCaptureError("the map canvas is not mounted, so no map image could be captured");
      return;
    }
    setCapturing(true);
    setCaptureError(null);
    try {
      const canvas = await html2canvas(mapEl, { useCORS: true, logging: false, imageTimeout: 15000 });
      setSnapshot(canvas.toDataURL("image/png"));
    } catch (e) {
      setSnapshot(null);
      setCaptureError(`map capture failed verbatim: ${(e as Error).message}. The sheet prints without the map image.`);
    } finally {
      setCapturing(false);
    }
  }, [mapEl]);

  useEffect(() => {
    if (open) {
      setGeneratedAt(new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC");
      void capture();
    } else {
      setSnapshot(null);
      setCaptureError(null);
    }
    // capture depends on mapEl which is stable while open; mapEl is a ref value
    // read at open time on purpose, so the effect intentionally tracks only open
    void mapEl;
  }, [open, mapEl, capture]);

  if (!open) return null;

  const center = mapView ?? { lat: 0, lon: 0, zoom: 2 };
  const scale = niceScaleBar(center.lat, center.zoom);
  const visibleLayers = layers.filter((l) => l.visible);
  const basemapName = basemap === "osm" ? "OpenStreetMap raster" : basemap === "satellite" ? "Esri World Imagery" : "Esri World Topo";

  return (
    <div className="print-sheet fixed inset-0 z-[1200] overflow-auto bg-zinc-950/80 p-4" role="dialog" aria-label="print layout sheet">
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .print-sheet, .print-sheet * { visibility: visible !important; }
          .print-sheet { position: absolute !important; inset: 0 !important; background: white !important; padding: 0 !important; overflow: visible !important; }
          .print-no { display: none !important; }
          .print-page { box-shadow: none !important; border: none !important; margin: 0 !important; max-height: none !important; width: 100% !important; }
        }
      `}</style>

      <div className="print-no mx-auto mb-3 flex max-w-[794px] flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => window.print()}>Print this sheet</Button>
        <Button size="sm" variant="outline" onClick={capture} disabled={capturing}>{capturing ? "Capturing map..." : "Re-capture map"}</Button>
        <Button size="sm" variant="ghost" onClick={onClose}>Close</Button>
        {capturing ? <span className="text-xs text-zinc-400" role="status">capturing the live map canvas</span> : null}
      </div>

      <div className="print-page mx-auto max-w-[794px] bg-white p-8 text-zinc-900 shadow-xl" aria-label="A4 print sheet">
        {/* title block */}
        <div className="flex items-start justify-between border-b-2 border-zinc-800 pb-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight">{project?.name ?? "Untitled map view"}</h1>
            <p className="mt-1 text-xs text-zinc-600">GEO OS print layout | {generatedAt} | basemap: {basemapName}</p>
          </div>
          <div className="text-right text-xs text-zinc-600">
            <div>CRS: EPSG:3857 display / WGS84 coordinates</div>
            <div>Zoom level: {center.zoom}</div>
            <div>Scale bar: {scale.label}</div>
          </div>
        </div>

        {/* map snapshot */}
        <div className="mt-4 border border-zinc-800">
          {snapshot ? (
            <img src={snapshot} alt="Map snapshot at print time" className="block h-auto w-full" />
          ) : capturing ? (
            <div className="grid h-64 place-items-center text-sm text-zinc-500">capturing the live map canvas...</div>
          ) : (
            <div className="grid h-64 place-items-center px-6 text-center text-sm text-zinc-500">{captureError ?? "no map image captured"}</div>
          )}
        </div>

        {/* north arrow + scale bar + center coordinates */}
        <div className="mt-3 grid grid-cols-3 items-end gap-3">
          <div className="flex items-center gap-2">
            <svg width="30" height="44" viewBox="0 0 30 44" aria-label="north arrow">
              <polygon points="15,2 22,32 15,26 8,32" fill="#18181b" stroke="#18181b" />
              <text x="15" y="42" textAnchor="middle" fontSize="11" fill="#18181b">N</text>
            </svg>
            <span className="text-xs text-zinc-600">north up (web mercator display)</span>
          </div>
          <div>
            <div className="flex items-end">
              <div className="border-2 border-x-0 border-b-0 border-zinc-800" style={{ width: `${scale.px}px`, height: "8px" }} />
              <div className="h-[8px] w-[2px] bg-zinc-800" />
            </div>
            <div className="mt-1 text-xs text-zinc-600">{scale.label} at map center latitude (computed from zoom {center.zoom}, web mercator)</div>
          </div>
          <div className="text-right text-xs leading-5 text-zinc-700">
            <div>Center DD: {center.lat.toFixed(5)}, {center.lon.toFixed(5)}</div>
            <div>Center DMS: {toDms(center.lat, true)}, {toDms(center.lon, false)}</div>
            <div className="font-mono">Center MGRS: {formatMgrs(center.lat, center.lon)}</div>
          </div>
        </div>

        {/* layer table */}
        <h2 className="mt-5 border-b border-zinc-400 pb-1 text-sm font-bold">Layers ({visibleLayers.length} visible of {layers.length})</h2>
        {layers.length ? (
          <div className="overflow-x-auto"><table className="mt-2 w-full min-w-[520px] text-xs" aria-label="layer table">
            <thead className="text-zinc-500">
              <tr><th className="py-1 text-left">Layer</th><th className="py-1 text-left">Kind</th><th className="py-1 text-left">Visible</th><th className="py-1 text-left">Features</th></tr>
            </thead>
            <tbody>
              {layers.map((l) => (
                <tr key={l.key} className="border-t border-zinc-200">
                  <td className="py-1">{l.name}</td>
                  <td className="py-1">{l.kind}</td>
                  <td className="py-1">{l.visible ? "yes" : "no"}</td>
                  <td className="py-1">{l.fc?.features.length ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : (
          <p className="mt-1 text-xs text-zinc-500">No layers on the map.</p>
        )}

        {/* sketch table */}
        <h2 className="mt-5 border-b border-zinc-400 pb-1 text-sm font-bold">Session sketch ({sketch.features.length} features)</h2>
        {sketch.features.length ? (
          <div className="overflow-x-auto"><table className="mt-2 w-full min-w-[520px] text-xs" aria-label="sketch table">
            <thead className="text-zinc-500">
              <tr><th className="py-1 text-left">#</th><th className="py-1 text-left">Geometry</th><th className="py-1 text-left">First coordinates (lon, lat)</th><th className="py-1 text-left">Attributes</th></tr>
            </thead>
            <tbody>
              {sketch.features.slice(0, 20).map((f, i) => {
                const g = f.geometry as { type: string; coordinates: unknown } | null;
                const first = (() => {
                  try {
                    let c = g?.coordinates;
                    while (Array.isArray(c) && Array.isArray(c[0])) c = c[0];
                    const pt = c as number[];
                    return Array.isArray(pt) && typeof pt[0] === "number" ? `${pt[0].toFixed(5)}, ${pt[1].toFixed(5)}` : "-";
                  } catch {
                    return "-";
                  }
                })();
                return (
                  <tr key={i} className="border-t border-zinc-200">
                    <td className="py-1">{i + 1}</td>
                    <td className="py-1">{g?.type ?? "-"}</td>
                    <td className="py-1 font-mono">{first}</td>
                    <td className="py-1">{Object.entries(f.properties ?? {}).filter(([, v]) => v !== undefined).slice(0, 3).map(([k, v]) => `${k}: ${String(v).slice(0, 18)}`).join(" | ") || "-"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        ) : (
          <p className="mt-1 text-xs text-zinc-500">No sketch features captured in this session.</p>
        )}
        {sketch.features.length > 20 ? <p className="mt-1 text-xs text-zinc-500">{sketch.features.length - 20} more sketch features not listed.</p> : null}

        {/* notes table */}
        <h2 className="mt-5 border-b border-zinc-400 pb-1 text-sm font-bold">Location notes ({notes.length})</h2>
        {notes.length ? (
          <div className="overflow-x-auto"><table className="mt-2 w-full min-w-[520px] text-xs" aria-label="notes table">
            <thead className="text-zinc-500">
              <tr><th className="py-1 text-left">Coordinates</th><th className="py-1 text-left">Comment</th><th className="py-1 text-left">Status</th></tr>
            </thead>
            <tbody>
              {notes.map((n) => (
                <tr key={n.id} className="border-t border-zinc-200">
                  <td className="py-1 font-mono">{n.lat.toFixed(5)}, {n.lon.toFixed(5)}</td>
                  <td className="py-1">{n.comment}</td>
                  <td className="py-1">{n.status}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : (
          <p className="mt-1 text-xs text-zinc-500">No location notes on this map.</p>
        )}

        <div className="mt-6 border-t border-zinc-300 pt-2 text-center text-[10px] text-zinc-500">
          Generated from live map state by GEO OS print layout | measurement units: {measureUnits} | Built by MuhammadWhiz
        </div>
      </div>
    </div>
  );
}
