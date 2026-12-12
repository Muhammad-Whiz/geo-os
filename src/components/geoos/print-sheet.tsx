"use client";

// GEO OS print layout surface (catalogue features D-001, D-003, D-006, D-007,
// D-008, T-014): a template-driven two-page print sheet generated from live
// map state. Page 1 is composed from percent-based region boxes (title block,
// map frame, legend, notes, metadata grid) of the chosen paper template and
// layout preset; page 2 is the attribute and notes continuation table. The
// map snapshot is html2canvas-pro of the live map element; if the tile capture
// fails (blocked CORS, memory) the sheet prints without the map image and says
// so verbatim instead of printing a blank frame. Layout JSON copies the full
// template + entries for reuse via the optional initialLayout prop.
import { useCallback, useEffect, useRef, useState } from "react";
import html2canvas from "html2canvas-pro";
import { forward as mgrsForward } from "mgrs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useGeoOs } from "./store";
import { copyText, toDms } from "./shared-ui";
import {
  PAPER_TEMPLATES,
  LAYOUT_PRESETS,
  paperById,
  presetById,
  defaultTitleBlock,
  todayIso,
  legendFromLayerItems,
  metersPerPixel,
  niceScaleFromMpp,
  representativeFractionFromMpp,
  scaleTextFromRf,
  planNotePages,
  serializeLayout,
  parseLayout,
  type LayoutDoc,
  type LegendEntry,
  type PaperTemplateId,
  type PresetId,
  type TitleBlock,
} from "@/lib/geoos/layout-templates";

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
  /** optional seeded layout document; omitted by existing call sites, so fully backward compatible */
  initialLayout?: LayoutDoc;
};

const sheetInput =
  "h-6 w-full min-w-0 rounded-none border-0 border-b border-dashed border-zinc-300 bg-transparent px-1 text-zinc-900 outline-none focus:border-emerald-600";

function CompositionPreview({ paperId, presetId }: { paperId: PaperTemplateId; presetId: PresetId }) {
  const paper = paperById(paperId);
  const preset = presetById(presetId);
  return (
    <div
      className="relative border border-zinc-700 bg-white"
      style={{ width: paper.pxW >= paper.pxH ? 190 : 135, aspectRatio: `${paper.pxW} / ${paper.pxH}` }}
      aria-label={`layout composition preview: ${paper.name}, ${preset.name}`}
      role="img"
    >
      {preset.regions.map((r) => (
        <div
          key={r.key}
          className="absolute flex items-center justify-center overflow-hidden border border-emerald-700/60 bg-emerald-50/60"
          style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}
        >
          <span className="max-w-full truncate px-0.5 text-[8px] leading-tight text-emerald-900">{r.label}</span>
        </div>
      ))}
    </div>
  );
}

function TitleBlockEditor({ value, onChange }: { value: TitleBlock; onChange: (next: TitleBlock) => void }) {
  const set = (patch: Partial<TitleBlock>) => onChange({ ...value, ...patch });
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      <div className="grid gap-1">
        <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="tb-title">Title</label>
        <Input id="tb-title" value={value.title} onChange={(e) => set({ title: e.target.value })} aria-label="sheet title" className="h-8" />
      </div>
      <div className="grid gap-1">
        <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="tb-subtitle">Subtitle</label>
        <Input id="tb-subtitle" value={value.subtitle} onChange={(e) => set({ subtitle: e.target.value })} aria-label="sheet subtitle" className="h-8" />
      </div>
      <div className="grid gap-1">
        <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="tb-author">Author</label>
        <Input id="tb-author" value={value.author} onChange={(e) => set({ author: e.target.value })} aria-label="sheet author" className="h-8" />
      </div>
      <div className="grid gap-1">
        <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="tb-org">Organization</label>
        <Input id="tb-org" value={value.org} onChange={(e) => set({ org: e.target.value })} aria-label="sheet organization" className="h-8" />
      </div>
      <div className="grid gap-1">
        <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="tb-date">Date (auto-filled today)</label>
        <Input id="tb-date" value={value.date} onChange={(e) => set({ date: e.target.value })} aria-label="sheet date" className="h-8 font-mono" />
      </div>
      <div className="grid gap-1">
        <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="tb-crs">CRS</label>
        <Input id="tb-crs" value={value.crs} onChange={(e) => set({ crs: e.target.value })} aria-label="sheet coordinate reference system" className="h-8" />
      </div>
      <div className="grid gap-1 sm:col-span-2">
        <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="tb-scale">Scale text (computed from live map view)</label>
        <Input id="tb-scale" value={value.scaleText} onChange={(e) => set({ scaleText: e.target.value })} aria-label="sheet scale text" className="h-8 font-mono" />
      </div>
    </div>
  );
}

export function PrintSheet({ open, onClose, mapEl, initialLayout }: Props) {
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
  const [paperId, setPaperId] = useState<PaperTemplateId>("a4-portrait");
  const [presetId, setPresetId] = useState<PresetId>("full-sheet");
  const [titleBlock, setTitleBlock] = useState<TitleBlock>(() => defaultTitleBlock());
  const [legend, setLegend] = useState<LegendEntry[]>([]);
  const [jsonStatus, setJsonStatus] = useState<string | null>(null);
  const [seedError, setSeedError] = useState<string | null>(null);

  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = useState(1);
  const [innerH, setInnerH] = useState(0);

  const paper = paperById(paperId);
  const preset = presetById(presetId);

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
      setJsonStatus(null);
      setSeedError(null);
      void capture();
      const s = useGeoOs.getState();
      const center = s.mapView ?? { lat: 0, lon: 0, zoom: 2 };
      const rf = representativeFractionFromMpp(metersPerPixel(center.lat, center.zoom));
      const defaults = defaultTitleBlock({
        title: s.project?.name,
        date: todayIso(),
        scaleText: scaleTextFromRf(rf),
      });
      setLegend(legendFromLayerItems(s.layers));
      if (initialLayout) {
        try {
          const doc = parseLayout(serializeLayout(initialLayout));
          setPaperId(doc.paper);
          setPresetId(doc.preset);
          setTitleBlock(doc.titleBlock);
          setLegend(doc.legend);
        } catch (e) {
          setSeedError(`initialLayout rejected verbatim: ${(e as Error).message}. Defaults kept.`);
          setPaperId("a4-portrait");
          setPresetId("full-sheet");
          setTitleBlock(defaults);
        }
      } else {
        setTitleBlock(defaults);
      }
    } else {
      setSnapshot(null);
      setCaptureError(null);
    }
    // capture depends on mapEl which is stable while open; mapEl is a ref value
    // read at open time on purpose, so the effect intentionally tracks only open
    void mapEl;
    void initialLayout;
  }, [open, mapEl, capture, initialLayout]);

  useEffect(() => {
    if (!open) return;
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const ro = new ResizeObserver(() => {
      const w = outer.clientWidth;
      if (w > 0) setFit(Math.min(1, w / paper.pxW));
      setInnerH(inner.offsetHeight);
    });
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [open, paper.pxW]);

  const copyJson = useCallback(async () => {
    const doc: LayoutDoc = {
      kind: "geoos-layout",
      version: 1,
      paper: paperId,
      preset: presetId,
      titleBlock,
      legend,
      notes: "",
      generatedAt: new Date().toISOString(),
    };
    const ok = await copyText(serializeLayout(doc));
    setJsonStatus(ok ? "layout JSON copied to clipboard" : "clipboard write failed; layout JSON not copied");
  }, [paperId, presetId, titleBlock, legend]);

  if (!open) return null;

  const center = mapView ?? { lat: 0, lon: 0, zoom: 2 };
  const bar = niceScaleFromMpp(metersPerPixel(center.lat, center.zoom));
  const visibleLayers = layers.filter((l) => l.visible);
  const basemapName = basemap === "osm" ? "OpenStreetMap raster" : basemap === "satellite" ? "Esri World Imagery" : "Esri World Topo";
  const notePlan = planNotePages(notes, preset.notesRowsOnPage, 40);
  const enabledLegend = legend.filter((e) => e.enabled);
  const hasTitleRegion = preset.regions.some((r) => r.key === "title");
  const footerText = `Generated from live map state by GEO OS print layout | measurement units: ${measureUnits}`;

  const renderLegendSwatch = (e: LegendEntry) => (
    <span
      className="inline-block h-3 w-3 shrink-0 border border-zinc-500"
      style={{ background: e.color }}
      aria-label={`legend swatch ${e.kind} ${e.color}`}
    />
  );

  const renderNotesRows = (rows: typeof notes) =>
    rows.map((n) => (
      <tr key={n.id} className="border-t border-zinc-200">
        <td className="py-1 font-mono">{n.lat.toFixed(5)}, {n.lon.toFixed(5)}</td>
        <td className="py-1">{n.comment}</td>
        <td className="py-1">{n.status}</td>
      </tr>
    ));

  return (
    <div className="print-sheet fixed inset-0 z-[1200] overflow-auto bg-zinc-950/80 p-3 sm:p-4" role="dialog" aria-label="print layout sheet">
      <style>{`
        @page { size: ${paper.mmW}mm ${paper.mmH}mm; margin: 0; }
        @media print {
          body * { visibility: hidden !important; }
          .print-sheet, .print-sheet * { visibility: visible !important; }
          .print-sheet { position: absolute !important; inset: 0 !important; background: white !important; padding: 0 !important; overflow: visible !important; }
          .print-no { display: none !important; }
          .print-scale { transform: none !important; }
          .scale-outer { height: auto !important; overflow: visible !important; }
          .print-page { box-shadow: none !important; border: none !important; margin: 0 !important; }
          .print-page-1 { page-break-after: always; break-after: page; }
        }
      `}</style>

      {/* toolbar (never printed) */}
      <div className="print-no mx-auto mb-3 flex max-w-[1000px] flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={() => window.print()}>Print this sheet</Button>
          <Button size="sm" variant="outline" onClick={capture} disabled={capturing}>{capturing ? "Capturing map..." : "Re-capture map"}</Button>
          <Button size="sm" variant="outline" onClick={copyJson} aria-label="copy layout json">Copy layout JSON</Button>
          <Button size="sm" variant="ghost" onClick={onClose}>Close</Button>
          {capturing ? <span className="text-xs text-zinc-400" role="status">capturing the live map canvas</span> : null}
          {jsonStatus ? <span className="text-xs text-emerald-300" role="status">{jsonStatus}</span> : null}
          {seedError ? <span className="text-xs text-rose-300" role="alert">{seedError}</span> : null}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="grid w-full gap-1 sm:w-48">
            <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="paper-select">Paper template</label>
            <Select value={paperId} onValueChange={(v) => setPaperId(v as PaperTemplateId)}>
              <SelectTrigger id="paper-select" className="w-full" aria-label="paper template">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAPER_TEMPLATES.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name} ({p.mmW} x {p.mmH} mm)</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid w-full gap-1 sm:w-56">
            <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="preset-select">Layout preset</label>
            <Select value={presetId} onValueChange={(v) => setPresetId(v as PresetId)}>
              <SelectTrigger id="preset-select" className="w-full" aria-label="layout preset">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LAYOUT_PRESETS.map((p) => (
                  <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <p className="min-w-0 flex-1 text-xs text-zinc-400" role="note">{preset.description} {paper.pxW} x {paper.pxH} px at 96 dpi.</p>
          <CompositionPreview paperId={paperId} presetId={presetId} />
        </div>

        {/* legend builder */}
        <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3" aria-label="legend builder">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-zinc-200">Legend builder ({enabledLegend.length} of {legend.length} entries printed)</h2>
            <Button size="sm" variant="outline" onClick={() => setLegend(legendFromLayerItems(useGeoOs.getState().layers))} aria-label="rebuild legend from layers">
              Rebuild from layers
            </Button>
          </div>
          {legend.length ? (
            <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {legend.map((e) => (
                <label key={e.id} className="flex min-w-0 items-center gap-2 rounded border border-zinc-800 bg-zinc-950/60 px-2 py-1.5 text-xs text-zinc-200">
                  <Checkbox
                    checked={e.enabled}
                    onCheckedChange={(v) => setLegend((prev) => prev.map((x) => (x.id === e.id ? { ...x, enabled: v === true } : x)))}
                    aria-label={`toggle legend entry ${e.label}`}
                  />
                  <span
                    className="inline-block h-3 w-3 shrink-0 border border-zinc-600"
                    style={{ background: e.color }}
                    aria-label={`legend swatch ${e.kind} ${e.color}`}
                  />
                  <span className="min-w-0 flex-1 truncate">{e.label}</span>
                  <span className="shrink-0 text-zinc-500">{e.kind} | {e.count}</span>
                </label>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-500">No layers on the map yet, so the legend is empty.</p>
          )}
        </div>

        {/* title block editor shown here only when the preset has no title region on the sheet */}
        {!hasTitleRegion ? (
          <div className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-3" aria-label="title block editor (not printed with this preset)">
            <p className="mb-2 text-xs text-zinc-500" role="note">
              The {preset.name} preset has no title region, so this editor is not printed. Switch preset to print the title block.
            </p>
            <TitleBlockEditor value={titleBlock} onChange={setTitleBlock} />
          </div>
        ) : null}
      </div>

      {/* scaled two-page preview; print resets the transform */}
      <div ref={outerRef} className="scale-outer mx-auto max-w-[1000px] overflow-hidden" style={{ height: innerH ? innerH * fit : undefined }}>
        <div ref={innerRef} className="print-scale mx-auto" style={{ width: paper.pxW, transform: `scale(${fit})`, transformOrigin: "top left" }}>

          {/* page 1: composed sheet */}
          <div
            className="print-page print-page-1 relative overflow-hidden bg-white text-zinc-900"
            style={{ width: paper.pxW, height: paper.pxH }}
            aria-label={`print sheet page 1 of 2: ${paper.name}, ${preset.name}`}
          >
            {preset.regions.map((r) => {
              if (r.key === "title") {
                return (
                  <div key={r.key} className="absolute border-b-2 border-zinc-800 px-3 pt-1" style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}>
                    <div className="flex h-full items-stretch justify-between gap-3">
                      <div className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
                        <input
                          className="w-full min-w-0 border-0 border-b border-dashed border-zinc-300 bg-transparent text-lg font-bold leading-tight tracking-tight text-zinc-900 outline-none focus:border-emerald-600"
                          value={titleBlock.title}
                          onChange={(e) => setTitleBlock({ ...titleBlock, title: e.target.value })}
                          aria-label="sheet title"
                        />
                        <input
                          className="w-full min-w-0 border-0 border-b border-dashed border-transparent bg-transparent text-xs text-zinc-600 outline-none focus:border-emerald-600"
                          value={titleBlock.subtitle}
                          onChange={(e) => setTitleBlock({ ...titleBlock, subtitle: e.target.value })}
                          aria-label="sheet subtitle"
                        />
                        <input
                          className="w-full min-w-0 border-0 border-b border-dashed border-transparent bg-transparent text-[10px] uppercase tracking-wide text-zinc-500 outline-none focus:border-emerald-600"
                          value={titleBlock.org}
                          onChange={(e) => setTitleBlock({ ...titleBlock, org: e.target.value })}
                          aria-label="sheet organization"
                        />
                      </div>
                      <div className="grid shrink-0 grid-cols-[auto_1fr] items-center gap-x-1.5 text-[10px] leading-4 text-zinc-700">
                        <span className="text-zinc-500">date</span>
                        <input className={sheetInput} value={titleBlock.date} onChange={(e) => setTitleBlock({ ...titleBlock, date: e.target.value })} aria-label="sheet date" />
                        <span className="text-zinc-500">CRS</span>
                        <input className={sheetInput} value={titleBlock.crs} onChange={(e) => setTitleBlock({ ...titleBlock, crs: e.target.value })} aria-label="sheet coordinate reference system" />
                        <span className="text-zinc-500">scale</span>
                        <input className={sheetInput} value={titleBlock.scaleText} onChange={(e) => setTitleBlock({ ...titleBlock, scaleText: e.target.value })} aria-label="sheet scale text" />
                        <span className="text-zinc-500">author</span>
                        <input className={sheetInput} value={titleBlock.author} onChange={(e) => setTitleBlock({ ...titleBlock, author: e.target.value })} aria-label="sheet author" />
                      </div>
                    </div>
                  </div>
                );
              }
              if (r.key === "map") {
                return (
                  <div key={r.key} className="absolute overflow-hidden border border-zinc-800" style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}>
                    <div className="h-full w-full bg-white">
                      {snapshot ? (
                        <img src={snapshot} alt="Map snapshot at print time" className="block h-full w-full object-contain" />
                      ) : capturing ? (
                        <div className="grid h-full place-items-center text-sm text-zinc-500">capturing the live map canvas...</div>
                      ) : (
                        <div className="grid h-full place-items-center px-6 text-center text-sm text-zinc-500">{captureError ?? "no map image captured"}</div>
                      )}
                    </div>
                    {/* north arrow, computed scale bar, center coordinates overlay */}
                    <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 border-t border-zinc-400 bg-white/95 px-2 py-1">
                      <div className="flex items-center gap-1">
                        <svg width="22" height="32" viewBox="0 0 22 32" aria-label="north arrow">
                          <polygon points="11,2 16,23 11,19 6,23" fill="#18181b" stroke="#18181b" />
                          <text x="11" y="30" textAnchor="middle" fontSize="9" fill="#18181b">N</text>
                        </svg>
                        <div>
                          <div className="flex items-end">
                            <div className="border-2 border-x-0 border-b-0 border-zinc-800" style={{ width: `${Math.min(bar.px, 180)}px`, height: "7px" }} />
                            <div className="h-[7px] w-[2px] bg-zinc-800" />
                          </div>
                          <div className="mt-0.5 text-[9px] text-zinc-600">{bar.label} | zoom {center.zoom}</div>
                        </div>
                      </div>
                      <div className="text-right text-[9px] leading-3.5 text-zinc-700">
                        <div>{titleBlock.crs} | {titleBlock.scaleText}</div>
                        <div>DD {center.lat.toFixed(5)}, {center.lon.toFixed(5)} | DMS {toDms(center.lat, true)}, {toDms(center.lon, false)}</div>
                        <div className="font-mono">MGRS {formatMgrs(center.lat, center.lon)}</div>
                      </div>
                    </div>
                  </div>
                );
              }
              if (r.key === "legend") {
                return (
                  <div key={r.key} className="absolute overflow-hidden px-2 py-1" style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}>
                    <h2 className="border-b border-zinc-400 pb-0.5 text-xs font-bold">Legend ({enabledLegend.length})</h2>
                    {enabledLegend.length ? (
                      <ul className="mt-1 space-y-1">
                        {enabledLegend.map((e) => (
                          <li key={e.id} className="flex items-center gap-1.5 text-[10px] leading-4 text-zinc-800">
                            {renderLegendSwatch(e)}
                            <span className="min-w-0 flex-1 truncate">{e.label}</span>
                            <span className="shrink-0 text-zinc-500">{e.count}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-1 text-[10px] text-zinc-500">Legend is empty: toggle entries in the legend builder.</p>
                    )}
                  </div>
                );
              }
              if (r.key === "notes") {
                return (
                  <div key={r.key} className="absolute overflow-hidden px-2 py-1" style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}>
                    <h2 className="border-b border-zinc-400 pb-0.5 text-xs font-bold">Location notes ({notePlan.page1.length} of {notes.length} shown; continuation on page 2)</h2>
                    {notePlan.page1.length ? (
                      <table className="mt-1 w-full text-[10px]" aria-label="page 1 notes table">
                        <thead className="text-zinc-500">
                          <tr><th className="py-0.5 text-left">Coordinates</th><th className="py-0.5 text-left">Comment</th><th className="py-0.5 text-left">Status</th></tr>
                        </thead>
                        <tbody>{renderNotesRows(notePlan.page1)}</tbody>
                      </table>
                    ) : (
                      <p className="mt-1 text-[10px] text-zinc-500">No location notes on this map.</p>
                    )}
                  </div>
                );
              }
              // meta region
              return (
                <div key={r.key} className="absolute overflow-hidden px-3 py-1" style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}>
                  <h2 className="border-b border-zinc-400 pb-0.5 text-xs font-bold">Sheet metadata</h2>
                  <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[10px] leading-4 text-zinc-700 sm:grid-cols-4">
                    <div><span className="text-zinc-500">Project</span><div className="truncate">{project?.name ?? "Untitled map view"}</div></div>
                    <div><span className="text-zinc-500">Basemap</span><div className="truncate">{basemapName}</div></div>
                    <div><span className="text-zinc-500">Zoom</span><div>{center.zoom}</div></div>
                    <div><span className="text-zinc-500">Units</span><div>{measureUnits}</div></div>
                    <div><span className="text-zinc-500">Layers visible</span><div>{visibleLayers.length} of {layers.length}</div></div>
                    <div><span className="text-zinc-500">Sketch features</span><div>{sketch.features.length}</div></div>
                    <div><span className="text-zinc-500">Notes</span><div>{notes.length}</div></div>
                    <div><span className="text-zinc-500">Generated</span><div className="truncate">{generatedAt}</div></div>
                    <div><span className="text-zinc-500">Center DD</span><div className="font-mono">{center.lat.toFixed(5)}, {center.lon.toFixed(5)}</div></div>
                    <div><span className="text-zinc-500">Center DMS</span><div>{toDms(center.lat, true)}, {toDms(center.lon, false)}</div></div>
                    <div className="col-span-2"><span className="text-zinc-500">Center MGRS</span><div className="truncate font-mono">{formatMgrs(center.lat, center.lon)}</div></div>
                    <div className="col-span-2 sm:col-span-4"><span className="text-zinc-500">Capture</span><div className="truncate">{snapshot ? "live map snapshot embedded" : (captureError ?? "no map image captured")}</div></div>
                  </div>
                </div>
              );
            })}
            {/* page 1 footer, shared edge overlay */}
            <div className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-between border-t border-zinc-300 bg-white/95 px-3 py-1 text-[9px] text-zinc-500">
              <span>{footerText}</span>
              <span>Page 1 of 2 | Built by MuhammadWhiz</span>
            </div>
          </div>

          {/* page 2: attribute and notes continuation */}
          <div
            className="print-page relative bg-white text-zinc-900"
            style={{ width: paper.pxW, minHeight: paper.pxH, marginTop: 16, padding: 24 }}
            aria-label="print sheet page 2 of 2: continuation"
          >
            <div className="flex items-start justify-between border-b-2 border-zinc-800 pb-2">
              <div>
                <h1 className="text-lg font-bold tracking-tight">{titleBlock.title} | continuation</h1>
                <p className="mt-0.5 text-xs text-zinc-600">{titleBlock.subtitle} | {titleBlock.date} | {titleBlock.org}</p>
              </div>
              <div className="text-right text-xs text-zinc-600">
                <div>{titleBlock.crs}</div>
                <div>{titleBlock.scaleText}</div>
              </div>
            </div>

            <h2 className="mt-4 border-b border-zinc-400 pb-1 text-sm font-bold">Location notes continuation ({notePlan.page2.length} rows; page 1 showed {notePlan.page1.length} of {notes.length})</h2>
            {notePlan.page2.length ? (
              <div className="overflow-x-auto"><table className="mt-2 w-full text-xs" aria-label="page 2 notes continuation table">
                <thead className="text-zinc-500">
                  <tr><th className="py-1 text-left">Coordinates</th><th className="py-1 text-left">Comment</th><th className="py-1 text-left">Status</th></tr>
                </thead>
                <tbody>{renderNotesRows(notePlan.page2)}</tbody>
              </table></div>
            ) : (
              <p className="mt-1 text-xs text-zinc-500">All {notes.length} location notes fit on page 1; nothing to continue.</p>
            )}
            {notePlan.overflow > 0 ? (
              <p className="mt-1 text-xs text-zinc-500" role="note">{notePlan.overflow} more notes exceed the page 2 capacity of 40 rows and are not printed.</p>
            ) : null}

            <h2 className="mt-4 border-b border-zinc-400 pb-1 text-sm font-bold">Session sketch ({sketch.features.length} features)</h2>
            {sketch.features.length ? (
              <div className="overflow-x-auto"><table className="mt-2 w-full text-xs" aria-label="page 2 sketch table">
                <thead className="text-zinc-500">
                  <tr><th className="py-1 text-left">#</th><th className="py-1 text-left">Geometry</th><th className="py-1 text-left">First coordinates (lon, lat)</th><th className="py-1 text-left">Attributes</th></tr>
                </thead>
                <tbody>
                  {sketch.features.slice(0, 40).map((f, i) => {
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
            {sketch.features.length > 40 ? <p className="mt-1 text-xs text-zinc-500">{sketch.features.length - 40} more sketch features not listed.</p> : null}

            <h2 className="mt-4 border-b border-zinc-400 pb-1 text-sm font-bold">Layer table ({visibleLayers.length} visible of {layers.length})</h2>
            {layers.length ? (
              <div className="overflow-x-auto"><table className="mt-2 w-full text-xs" aria-label="page 2 layer table">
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

            <h2 className="mt-4 border-b border-zinc-400 pb-1 text-sm font-bold">Legend entries ({legend.length})</h2>
            {legend.length ? (
              <div className="overflow-x-auto"><table className="mt-2 w-full text-xs" aria-label="page 2 legend entries table">
                <thead className="text-zinc-500">
                  <tr><th className="py-1 text-left">Swatch</th><th className="py-1 text-left">Entry</th><th className="py-1 text-left">Kind</th><th className="py-1 text-left">Features</th><th className="py-1 text-left">Printed</th></tr>
                </thead>
                <tbody>
                  {legend.map((e) => (
                    <tr key={e.id} className="border-t border-zinc-200">
                      <td className="py-1">{renderLegendSwatch(e)}</td>
                      <td className="py-1">{e.label}</td>
                      <td className="py-1">{e.kind}</td>
                      <td className="py-1">{e.count}</td>
                      <td className="py-1">{e.enabled ? "yes" : "no"}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            ) : (
              <p className="mt-1 text-xs text-zinc-500">No legend entries derived from the layer list.</p>
            )}

            <div className="mt-6 border-t border-zinc-300 pt-2 text-center text-[10px] text-zinc-500">
              {footerText} | Page 2 of 2 | Built by MuhammadWhiz
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
