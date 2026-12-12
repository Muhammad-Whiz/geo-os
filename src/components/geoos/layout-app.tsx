"use client";

// GEO OS layout studio (catalogue features D-001, D-003, D-006, D-007, D-008,
// T-001, T-006, T-014): a standalone layout composer that does not require the
// live map. It builds print sheets from real stored datasets: an inline SVG
// map preview projected with the same in-house Web Mercator approach as the
// SVG exporter, the paper template and preset region system shared with the
// print sheet, a legend derived from dataset geometry kinds and counts, a
// title block with a scale text computed from the real dataset extent and the
// physical paper width, notes with a page 2 continuation, real browser
// printing and layout JSON copy.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Panel, copyText } from "./shared-ui";
import {
  PAPER_TEMPLATES,
  LAYOUT_PRESETS,
  paperById,
  presetById,
  defaultTitleBlock,
  todayIso,
  legendFromDatasetSummary,
  niceScaleFromMpp,
  paperMetersPerPixel,
  representativeFraction,
  scaleTextFromRf,
  bboxGroundWidthMeters,
  planNotePages,
  projectFcToSvgShapes,
  serializeLayout,
  type LayoutDoc,
  type LegendEntry,
  type PaperTemplateId,
  type PresetId,
  type TitleBlock,
  type DatasetSummaryShape,
} from "@/lib/geoos/layout-templates";

type DatasetSummary = DatasetSummaryShape & {
  id: string;
  sizeBytes: number;
  bboxMinLon: number | null;
  bboxMinLat: number | null;
  bboxMaxLon: number | null;
  bboxMaxLat: number | null;
};

type DatasetDetail = DatasetSummary & { geojson: unknown };

const SVG_STROKE: Record<"point" | "line" | "polygon", string> = {
  point: "#dc2626",
  line: "#2563eb",
  polygon: "#16a34a",
};

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1048576).toFixed(2)} MB`;
}

function firstCoords(coordinates: unknown): string {
  try {
    let c = coordinates;
    while (Array.isArray(c) && Array.isArray(c[0])) c = c[0];
    const pt = c as number[];
    return Array.isArray(pt) && typeof pt[0] === "number" ? `${pt[0].toFixed(5)}, ${pt[1].toFixed(5)}` : "-";
  } catch {
    return "-";
  }
}

/** Scale text computed from the real dataset extent across the physical map region width of the chosen paper. */
function scaleTextFor(ds: DatasetSummary | null, paperId: PaperTemplateId, presetId: PresetId): string {
  if (!ds || ds.bboxMinLon === null || ds.bboxMinLat === null || ds.bboxMaxLon === null || ds.bboxMaxLat === null) {
    return "scale unavailable: dataset has no extent";
  }
  const paper = paperById(paperId);
  const mapRegion = presetById(presetId).regions.find((r) => r.key === "map");
  const mapWidthMm = (paper.mmW * (mapRegion?.w ?? 100)) / 100;
  const ground = bboxGroundWidthMeters([ds.bboxMinLon, ds.bboxMinLat, ds.bboxMaxLon, ds.bboxMaxLat]);
  return scaleTextFromRf(representativeFraction(ground, mapWidthMm));
}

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

export function LayoutApp() {
  const [datasets, setDatasets] = useState<DatasetSummary[] | null>(null);
  const [listErr, setListErr] = useState<string | null>(null);
  const [dsId, setDsId] = useState<string>("none");
  const [detail, setDetail] = useState<DatasetDetail | null>(null);
  const [detailErr, setDetailErr] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [paperId, setPaperId] = useState<PaperTemplateId>("a4-portrait");
  const [presetId, setPresetId] = useState<PresetId>("full-sheet");
  const [titleBlock, setTitleBlock] = useState<TitleBlock>(() =>
    defaultTitleBlock({ subtitle: "GEO OS layout studio", crs: "EPSG:4326 (WGS84) source data" }),
  );
  const [legend, setLegend] = useState<LegendEntry[]>([]);
  const [notesText, setNotesText] = useState<string>("");
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const [generatedAt, setGeneratedAt] = useState<string>("");

  const outerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const [fit, setFit] = useState(1);
  const [innerH, setInnerH] = useState(0);

  const paper = paperById(paperId);
  const preset = presetById(presetId);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/geoos/datasets");
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setDatasets(body.datasets as DatasetSummary[]);
      setListErr(null);
    } catch (e) {
      setListErr(e instanceof Error ? e.message : String(e));
      setDatasets([]);
    }
  }, []);

  useEffect(() => {
    setGeneratedAt(new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC");
    void refresh();
  }, [refresh]);

  // load the full dataset (with geometry) when the selection changes; the
  // scale text is kept in sync by the dedicated effect below
  useEffect(() => {
    if (dsId === "none") {
      setDetail(null);
      setDetailErr(null);
      setLegend([]);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    setDetailErr(null);
    fetch(`/api/geoos/datasets/${encodeURIComponent(dsId)}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        const ds = body.dataset as DatasetDetail;
        if (cancelled) return;
        setDetail(ds);
        setLegend(legendFromDatasetSummary(ds));
        setTitleBlock((tb) => ({
          ...tb,
          title: ds.name,
          subtitle: `GEO OS layout studio | ${ds.format}`,
          date: todayIso(),
          crs: "EPSG:4326 (WGS84) source data",
        }));
      })
      .catch((e) => {
        if (cancelled) return;
        setDetail(null);
        setDetailErr(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dsId]);

  // keep the computed scale text in sync with paper and preset changes
  useEffect(() => {
    setTitleBlock((tb) => ({ ...tb, scaleText: scaleTextFor(detail, paperId, presetId) }));
  }, [detail, paperId, presetId]);

  // fit the paper preview into the available width (390 px safe)
  useEffect(() => {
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
  }, [paper.pxW]);

  const noteLines = notesText.split("\n").filter((l) => l.trim().length > 0);
  const notePlan = planNotePages(noteLines, preset.notesRowsOnPage, 40);
  const enabledLegend = legend.filter((e) => e.enabled);

  const projection = detail ? projectFcToSvgShapes(detail.geojson, 800) : null;
  const bbox: [number, number, number, number] | null =
    detail && detail.bboxMinLon !== null && detail.bboxMinLat !== null && detail.bboxMaxLon !== null && detail.bboxMaxLat !== null
      ? [detail.bboxMinLon, detail.bboxMinLat, detail.bboxMaxLon, detail.bboxMaxLat]
      : null;
  const bboxText = bbox ? `${bbox[0].toFixed(5)}, ${bbox[1].toFixed(5)} to ${bbox[2].toFixed(5)}, ${bbox[3].toFixed(5)}` : "no extent stored";
  const centerLon = bbox ? (bbox[0] + bbox[2]) / 2 : null;
  const centerLat = bbox ? (bbox[1] + bbox[3]) / 2 : null;

  // scale bar for the sheet overlay: ground meters per paper pixel from the representative fraction
  const rfValue = bbox
    ? representativeFraction(
        bboxGroundWidthMeters(bbox),
        (paper.mmW * (preset.regions.find((r) => r.key === "map")?.w ?? 100)) / 100,
      )
    : 0;
  const bar = rfValue > 0 ? niceScaleFromMpp(rfValue * paperMetersPerPixel()) : null;

  const copyJson = useCallback(async () => {
    const doc: LayoutDoc = {
      kind: "geoos-layout",
      version: 1,
      paper: paperId,
      preset: presetId,
      titleBlock,
      legend,
      notes: notesText,
      generatedAt: new Date().toISOString(),
    };
    const ok = await copyText(serializeLayout(doc));
    setCopyStatus(ok ? "layout JSON copied to clipboard" : "clipboard write failed; layout JSON not copied");
  }, [paperId, presetId, titleBlock, legend, notesText]);

  const attrFeatures = (() => {
    const fc = detail?.geojson as { type?: string; features?: { geometry?: { type?: string; coordinates?: unknown } | null; properties?: Record<string, unknown> | null }[] } | null;
    return fc?.type === "FeatureCollection" && Array.isArray(fc.features) ? fc.features : [];
  })();

  return (
    <div className="grid gap-4">
      <style>{`
        @page { size: ${paper.mmW}mm ${paper.mmH}mm; margin: 0; }
        @media print {
          body * { visibility: hidden !important; }
          .layout-print-app, .layout-print-app * { visibility: visible !important; }
          .layout-print-app { position: absolute !important; inset: 0 !important; background: white !important; padding: 0 !important; overflow: visible !important; }
          .print-no { display: none !important; }
          .print-scale { transform: none !important; }
          .scale-outer { height: auto !important; overflow: visible !important; }
          .print-page { box-shadow: none !important; border: none !important; margin: 0 !important; }
          .print-page-1 { page-break-after: always; break-after: page; }
        }
      `}</style>

      <Panel
        title="Layout studio: dataset source"
        actions={
          <Button size="sm" variant="outline" onClick={refresh} aria-label="refresh dataset list">
            Refresh datasets
          </Button>
        }
      >
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="layout-dataset">
              Dataset (stored GeoJSON-compatible imports)
            </label>
            <Select value={dsId} onValueChange={setDsId}>
              <SelectTrigger id="layout-dataset" className="w-full" aria-label="layout source dataset">
                <SelectValue placeholder="choose a stored dataset" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No dataset selected</SelectItem>
                {(datasets ?? []).map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {d.name} ({d.format}, {d.featureCount.toLocaleString()} features)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {detail ? (
              <p className="text-xs text-zinc-500" role="status">
                {detail.name}: {detail.featureCount.toLocaleString()} features ({detail.pointCount} point, {detail.lineCount} line, {detail.polygonCount} polygon), {fmtBytes(detail.sizeBytes)} | bbox {bboxText}
              </p>
            ) : null}
            {detailLoading ? <p className="text-xs text-zinc-400" role="status">loading dataset geometry...</p> : null}
            {detailErr ? (
              <p className="text-sm text-rose-300" role="alert">Dataset load error: {detailErr}</p>
            ) : null}
            {listErr ? (
              <p className="text-sm text-rose-300" role="alert">Dataset list error: {listErr}</p>
            ) : null}
            {datasets !== null && datasets.length === 0 && !listErr ? (
              <p className="text-xs text-zinc-500">No datasets stored yet; import data in the Data app first, then come back here.</p>
            ) : null}
          </div>
        </div>
      </Panel>

      <Panel title="Inline SVG map preview (in-house Web Mercator projection)">
        {projection && projection.viewBox ? (
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width={projection.width}
            height={projection.height}
            viewBox={`${projection.viewBox[0]} ${projection.viewBox[1]} ${projection.viewBox[2]} ${projection.viewBox[3]}`}
            className="h-auto w-full border border-zinc-800 bg-zinc-950/60"
            role="img"
            aria-label={`inline svg map preview of ${detail?.name ?? "dataset"}`}
          >
            {(() => {
              const unit = projection.viewBox[3] / projection.height;
              const strokeWidth = (1.6 * unit).toFixed(4);
              const radius = (3.5 * unit).toFixed(4);
              const toList = (pts: number[][]) => pts.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" ");
              const toPath = (pts: number[][]) => `M ${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)} L ${pts.slice(1).map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" ")} Z`;
              const out: ReactNode[] = [];
              for (const kind of ["polygon", "line", "point"] as const) {
                for (const s of projection.shapes.filter((x) => x.kind === kind)) {
                  const color = SVG_STROKE[kind];
                  if (kind === "point") {
                    out.push(<circle key={`p${out.length}`} cx={s.points[0][0]} cy={s.points[0][1]} r={radius} fill={color} stroke="#1f2937" strokeWidth={strokeWidth} />);
                  } else if (kind === "line") {
                    out.push(<polyline key={`l${out.length}`} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" strokeLinecap="round" points={toList(s.points)} />);
                  } else {
                    out.push(<path key={`g${out.length}`} fill={color} fillOpacity="0.14" stroke={color} strokeWidth={strokeWidth} fillRule="evenodd" d={toPath(s.points)} />);
                  }
                }
              }
              return out;
            })()}
          </svg>
        ) : (
          <div className="grid min-h-40 place-items-center border border-dashed border-zinc-800 bg-zinc-950/60 px-6 text-center text-sm text-zinc-500" role="note">
            {detail
              ? "no geometry preview: this dataset carries no vector geometry (empty collection or raster format such as geotiff)"
              : "no dataset selected: pick a stored dataset above to project its geometry here"}
          </div>
        )}
        <p className="mt-2 text-xs text-zinc-500" role="note">
          Projection math: longitude normalized over 360 degrees, latitude clamped to the Web Mercator range of plus minus 85.051129 degrees, viewBox padded 5 percent around the data bbox. Same approach as the server SVG exporter.
        </p>
      </Panel>

      <Panel title="Template and layout preset">
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid w-full gap-1 sm:w-48">
            <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="layout-paper">Paper template</label>
            <Select value={paperId} onValueChange={(v) => setPaperId(v as PaperTemplateId)}>
              <SelectTrigger id="layout-paper" className="w-full" aria-label="paper template">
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
            <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="layout-preset">Layout preset</label>
            <Select value={presetId} onValueChange={(v) => setPresetId(v as PresetId)}>
              <SelectTrigger id="layout-preset" className="w-full" aria-label="layout preset">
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
      </Panel>

      <Panel title="Title block and legend builder">
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="grid gap-1">
              <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="la-title">Title</label>
              <Input id="la-title" value={titleBlock.title} onChange={(e) => setTitleBlock({ ...titleBlock, title: e.target.value })} aria-label="sheet title" className="h-8" />
            </div>
            <div className="grid gap-1">
              <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="la-subtitle">Subtitle</label>
              <Input id="la-subtitle" value={titleBlock.subtitle} onChange={(e) => setTitleBlock({ ...titleBlock, subtitle: e.target.value })} aria-label="sheet subtitle" className="h-8" />
            </div>
            <div className="grid gap-1">
              <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="la-author">Author</label>
              <Input id="la-author" value={titleBlock.author} onChange={(e) => setTitleBlock({ ...titleBlock, author: e.target.value })} aria-label="sheet author" className="h-8" />
            </div>
            <div className="grid gap-1">
              <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="la-org">Organization</label>
              <Input id="la-org" value={titleBlock.org} onChange={(e) => setTitleBlock({ ...titleBlock, org: e.target.value })} aria-label="sheet organization" className="h-8" />
            </div>
            <div className="grid gap-1">
              <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="la-date">Date (auto-filled today)</label>
              <Input id="la-date" value={titleBlock.date} onChange={(e) => setTitleBlock({ ...titleBlock, date: e.target.value })} aria-label="sheet date" className="h-8 font-mono" />
            </div>
            <div className="grid gap-1">
              <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="la-crs">CRS</label>
              <Input id="la-crs" value={titleBlock.crs} onChange={(e) => setTitleBlock({ ...titleBlock, crs: e.target.value })} aria-label="sheet coordinate reference system" className="h-8" />
            </div>
            <div className="grid gap-1 sm:col-span-2">
              <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="la-scale">Scale text (computed from the dataset extent and the physical map region width)</label>
              <Input id="la-scale" value={titleBlock.scaleText} onChange={(e) => setTitleBlock({ ...titleBlock, scaleText: e.target.value })} aria-label="sheet scale text" className="h-8 font-mono" />
            </div>
          </div>
          <div className="grid content-start gap-1.5" aria-label="legend builder">
            <div className="text-xs uppercase tracking-wide text-zinc-500">Legend ({enabledLegend.length} of {legend.length} entries printed)</div>
            {legend.length ? (
              legend.map((e) => (
                <label key={e.id} className="flex min-w-0 items-center gap-2 rounded border border-zinc-800 bg-zinc-950/60 px-2 py-1.5 text-xs text-zinc-200">
                  <Checkbox
                    checked={e.enabled}
                    onCheckedChange={(v) => setLegend((prev) => prev.map((x) => (x.id === e.id ? { ...x, enabled: v === true } : x)))}
                    aria-label={`toggle legend entry ${e.label}`}
                  />
                  <span className="inline-block h-3 w-3 shrink-0 border border-zinc-600" style={{ background: e.color }} aria-label={`legend swatch ${e.kind} ${e.color}`} />
                  <span className="min-w-0 flex-1 truncate">{e.label}</span>
                  <span className="shrink-0 text-zinc-500">{e.kind} | {e.count}</span>
                </label>
              ))
            ) : (
              <p className="text-xs text-zinc-500">No legend entries: the selected dataset has no counted geometry kinds yet.</p>
            )}
          </div>
        </div>
        <div className="mt-3 grid gap-1.5">
          <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="la-notes">Notes (one row per line; overflow continues on page 2)</label>
          <textarea
            id="la-notes"
            value={notesText}
            onChange={(e) => setNotesText(e.target.value)}
            rows={4}
            aria-label="layout notes"
            className="w-full rounded-md border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-600"
            placeholder="one note per line"
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button onClick={() => window.print()} aria-label="print layout sheet">Print sheet</Button>
          <Button variant="outline" onClick={copyJson} aria-label="copy layout json">Copy layout JSON</Button>
          {copyStatus ? <span className="text-xs text-emerald-300" role="status">{copyStatus}</span> : null}
        </div>
      </Panel>

      {/* print-scoped sheet: only this subtree is visible on window.print */}
      <div className="layout-print-app" aria-label="layout print scope">
        <div ref={outerRef} className="scale-outer mx-auto w-full overflow-hidden" style={{ height: innerH ? innerH * fit : undefined }}>
          <div ref={innerRef} className="print-scale" style={{ width: paper.pxW, transform: `scale(${fit})`, transformOrigin: "top left" }}>

            {/* page 1: composed sheet */}
            <div
              className="print-page print-page-1 relative overflow-hidden bg-white text-zinc-900"
              style={{ width: paper.pxW, height: paper.pxH }}
              aria-label={`layout studio sheet page 1 of 2: ${paper.name}, ${preset.name}`}
            >
              {preset.regions.map((r) => {
                if (r.key === "title") {
                  return (
                    <div key={r.key} className="absolute border-b-2 border-zinc-800 px-3 pt-1" style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}>
                      <div className="flex h-full items-stretch justify-between gap-3">
                        <div className="flex min-w-0 flex-1 flex-col justify-center">
                          <div className="truncate text-lg font-bold leading-tight tracking-tight">{titleBlock.title}</div>
                          <div className="truncate text-xs text-zinc-600">{titleBlock.subtitle}</div>
                          <div className="truncate text-[10px] uppercase tracking-wide text-zinc-500">{titleBlock.org}</div>
                        </div>
                        <div className="shrink-0 text-right text-[10px] leading-4 text-zinc-700">
                          <div>date: {titleBlock.date}</div>
                          <div>CRS: {titleBlock.crs}</div>
                          <div>scale: {titleBlock.scaleText}</div>
                          <div>author: {titleBlock.author}</div>
                        </div>
                      </div>
                    </div>
                  );
                }
                if (r.key === "map") {
                  return (
                    <div key={r.key} className="absolute overflow-hidden border border-zinc-800" style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}>
                      {projection && projection.viewBox ? (
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          width="100%"
                          height="100%"
                          viewBox={`${projection.viewBox[0]} ${projection.viewBox[1]} ${projection.viewBox[2]} ${projection.viewBox[3]}`}
                          preserveAspectRatio="xMidYMid meet"
                          role="img"
                          aria-label={`map frame projection of ${detail?.name ?? "dataset"}`}
                        >
                          {(() => {
                            const unit = projection.viewBox[3] / projection.height;
                            const strokeWidth = (1.6 * unit).toFixed(4);
                            const radius = (3.5 * unit).toFixed(4);
                            const toList = (pts: number[][]) => pts.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" ");
                            const toPath = (pts: number[][]) => `M ${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)} L ${pts.slice(1).map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" ")} Z`;
                            const out: ReactNode[] = [];
                            for (const kind of ["polygon", "line", "point"] as const) {
                              for (const s of projection.shapes.filter((x) => x.kind === kind)) {
                                const color = SVG_STROKE[kind];
                                if (kind === "point") {
                                  out.push(<circle key={`p${out.length}`} cx={s.points[0][0]} cy={s.points[0][1]} r={radius} fill={color} stroke="#1f2937" strokeWidth={strokeWidth} />);
                                } else if (kind === "line") {
                                  out.push(<polyline key={`l${out.length}`} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinejoin="round" strokeLinecap="round" points={toList(s.points)} />);
                                } else {
                                  out.push(<path key={`g${out.length}`} fill={color} fillOpacity="0.14" stroke={color} strokeWidth={strokeWidth} fillRule="evenodd" d={toPath(s.points)} />);
                                }
                              }
                            }
                            return out;
                          })()}
                        </svg>
                      ) : (
                        <div className="grid h-full place-items-center px-6 text-center text-sm text-zinc-500" role="note">
                          {detail ? "no geometry preview: this dataset carries no vector geometry" : "no dataset selected"}
                        </div>
                      )}
                      <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 border-t border-zinc-400 bg-white/95 px-2 py-1">
                        <div className="flex items-center gap-1">
                          <svg width="22" height="32" viewBox="0 0 22 32" aria-label="north arrow">
                            <polygon points="11,2 16,23 11,19 6,23" fill="#18181b" stroke="#18181b" />
                            <text x="11" y="30" textAnchor="middle" fontSize="9" fill="#18181b">N</text>
                          </svg>
                          <div>
                            <div className="flex items-end">
                              <div className="border-2 border-x-0 border-b-0 border-zinc-800" style={{ width: bar ? `${Math.min(bar.px, 180)}px` : undefined, height: "7px", minWidth: bar ? undefined : "40px" }} />
                              <div className="h-[7px] w-[2px] bg-zinc-800" />
                            </div>
                            <div className="mt-0.5 text-[9px] text-zinc-600">{bar ? `${bar.label} | 1 px = ${(rfValue * paperMetersPerPixel() * 1000).toFixed(1)} mm on paper` : "scale bar unavailable: dataset has no extent"}</div>
                          </div>
                        </div>
                        <div className="text-right text-[9px] leading-3.5 text-zinc-700">
                          <div>{titleBlock.crs} | {titleBlock.scaleText}</div>
                          <div>extent center: {centerLat !== null && centerLon !== null ? `${centerLat.toFixed(5)}, ${centerLon.toFixed(5)}` : "unavailable"}</div>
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
                              <span className="inline-block h-3 w-3 shrink-0 border border-zinc-500" style={{ background: e.color }} aria-label={`legend swatch ${e.kind} ${e.color}`} />
                              <span className="min-w-0 flex-1 truncate">{e.label}</span>
                              <span className="shrink-0 text-zinc-500">{e.count}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-[10px] text-zinc-500">Legend is empty: the dataset has no counted geometry kinds.</p>
                      )}
                    </div>
                  );
                }
                if (r.key === "notes") {
                  return (
                    <div key={r.key} className="absolute overflow-hidden px-2 py-1" style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}>
                      <h2 className="border-b border-zinc-400 pb-0.5 text-xs font-bold">Notes ({notePlan.page1.length} of {noteLines.length} shown; continuation on page 2)</h2>
                      {notePlan.page1.length ? (
                        <table className="mt-1 w-full text-[10px]" aria-label="page 1 notes table">
                          <thead className="text-zinc-500">
                            <tr><th className="py-0.5 text-left">#</th><th className="py-0.5 text-left">Note</th></tr>
                          </thead>
                          <tbody>
                            {notePlan.page1.map((line, i) => (
                              <tr key={i} className="border-t border-zinc-200">
                                <td className="py-0.5 pr-1">{i + 1}</td>
                                <td className="py-0.5">{line}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      ) : (
                        <p className="mt-1 text-[10px] text-zinc-500">No notes entered.</p>
                      )}
                    </div>
                  );
                }
                // meta region
                return (
                  <div key={r.key} className="absolute overflow-hidden px-3 py-1" style={{ left: `${r.x}%`, top: `${r.y}%`, width: `${r.w}%`, height: `${r.h}%` }}>
                    <h2 className="border-b border-zinc-400 pb-0.5 text-xs font-bold">Sheet metadata</h2>
                    <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-0.5 text-[10px] leading-4 text-zinc-700 sm:grid-cols-4">
                      <div><span className="text-zinc-500">Dataset</span><div className="truncate">{detail?.name ?? "no dataset selected"}</div></div>
                      <div><span className="text-zinc-500">Format</span><div>{detail?.format ?? "-"}</div></div>
                      <div><span className="text-zinc-500">Features</span><div>{detail?.featureCount ?? 0}</div></div>
                      <div><span className="text-zinc-500">Size</span><div>{detail ? fmtBytes(detail.sizeBytes) : "-"}</div></div>
                      <div><span className="text-zinc-500">Points</span><div>{detail?.pointCount ?? 0}</div></div>
                      <div><span className="text-zinc-500">Lines</span><div>{detail?.lineCount ?? 0}</div></div>
                      <div><span className="text-zinc-500">Polygons</span><div>{detail?.polygonCount ?? 0}</div></div>
                      <div><span className="text-zinc-500">Generated</span><div className="truncate">{generatedAt}</div></div>
                      <div className="col-span-2"><span className="text-zinc-500">Extent bbox</span><div className="truncate font-mono">{bboxText}</div></div>
                      <div className="col-span-2"><span className="text-zinc-500">Legend entries</span><div>{enabledLegend.length} printed of {legend.length}</div></div>
                    </div>
                  </div>
                );
              })}
              <div className="absolute inset-x-0 bottom-0 z-10 flex items-center justify-between border-t border-zinc-300 bg-white/95 px-3 py-1 text-[9px] text-zinc-500">
                <span>Composed from stored dataset geometry by GEO OS layout studio</span>
                <span>Page 1 of 2 | Built by MuhammadWhiz</span>
              </div>
            </div>

            {/* page 2: attribute and notes continuation */}
            <div
              className="print-page relative bg-white text-zinc-900"
              style={{ width: paper.pxW, minHeight: paper.pxH, marginTop: 16, padding: 24 }}
              aria-label="layout studio sheet page 2 of 2: continuation"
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

              <h2 className="mt-4 border-b border-zinc-400 pb-1 text-sm font-bold">Notes continuation ({notePlan.page2.length} rows; page 1 showed {notePlan.page1.length} of {noteLines.length})</h2>
              {notePlan.page2.length ? (
                <table className="mt-2 w-full text-xs" aria-label="page 2 notes continuation table">
                  <thead className="text-zinc-500">
                    <tr><th className="py-1 text-left">#</th><th className="py-1 text-left">Note</th></tr>
                  </thead>
                  <tbody>
                    {notePlan.page2.map((line, i) => (
                      <tr key={i} className="border-t border-zinc-200">
                        <td className="py-1 pr-1">{notePlan.page1.length + i + 1}</td>
                        <td className="py-1">{line}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mt-1 text-xs text-zinc-500">All {noteLines.length} notes fit on page 1; nothing to continue.</p>
              )}
              {notePlan.overflow > 0 ? (
                <p className="mt-1 text-xs text-zinc-500" role="note">{notePlan.overflow} more notes exceed the page 2 capacity of 40 rows and are not printed.</p>
              ) : null}

              <h2 className="mt-4 border-b border-zinc-400 pb-1 text-sm font-bold">Attribute continuation ({Math.min(attrFeatures.length, 40)} of {attrFeatures.length} features)</h2>
              {attrFeatures.length ? (
                <table className="mt-2 w-full text-xs" aria-label="page 2 attribute continuation table">
                  <thead className="text-zinc-500">
                    <tr><th className="py-1 text-left">#</th><th className="py-1 text-left">Geometry</th><th className="py-1 text-left">First coordinates (lon, lat)</th><th className="py-1 text-left">Attributes</th></tr>
                  </thead>
                  <tbody>
                    {attrFeatures.slice(0, 40).map((f, i) => (
                      <tr key={i} className="border-t border-zinc-200">
                        <td className="py-1">{i + 1}</td>
                        <td className="py-1">{f.geometry?.type ?? "-"}</td>
                        <td className="py-1 font-mono">{f.geometry ? firstCoords(f.geometry.coordinates) : "-"}</td>
                        <td className="py-1">{Object.entries(f.properties ?? {}).filter(([, v]) => v !== undefined).slice(0, 3).map(([k, v]) => `${k}: ${String(v).slice(0, 18)}`).join(" | ") || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mt-1 text-xs text-zinc-500">The selected dataset carries no features to list.</p>
              )}
              {attrFeatures.length > 40 ? (
                <p className="mt-1 text-xs text-zinc-500">{attrFeatures.length - 40} more features not listed.</p>
              ) : null}

              <h2 className="mt-4 border-b border-zinc-400 pb-1 text-sm font-bold">Legend entries ({legend.length})</h2>
              {legend.length ? (
                <table className="mt-2 w-full text-xs" aria-label="page 2 legend entries table">
                  <thead className="text-zinc-500">
                    <tr><th className="py-1 text-left">Swatch</th><th className="py-1 text-left">Entry</th><th className="py-1 text-left">Kind</th><th className="py-1 text-left">Features</th><th className="py-1 text-left">Printed</th></tr>
                  </thead>
                  <tbody>
                    {legend.map((e) => (
                      <tr key={e.id} className="border-t border-zinc-200">
                        <td className="py-1"><span className="inline-block h-3 w-3 border border-zinc-500" style={{ background: e.color }} aria-label={`legend swatch ${e.kind} ${e.color}`} /></td>
                        <td className="py-1">{e.label}</td>
                        <td className="py-1">{e.kind}</td>
                        <td className="py-1">{e.count}</td>
                        <td className="py-1">{e.enabled ? "yes" : "no"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="mt-1 text-xs text-zinc-500">No legend entries derived from the dataset.</p>
              )}

              <div className="mt-6 border-t border-zinc-300 pt-2 text-center text-[10px] text-zinc-500">
                Composed from stored dataset geometry by GEO OS layout studio | Page 2 of 2 | Built by MuhammadWhiz
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  );
}
