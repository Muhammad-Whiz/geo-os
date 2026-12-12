// GEO OS layout templates: paper sizes, region presets, title block model,
// legend derivation, layout JSON (de)serialization and the pure map math used
// by the print sheet and the standalone layout studio. This module is
// dependency-free (no React, no store, no network) so scripts and components
// share one source of truth for every measured number.

// ---------------------------------------------------------------------------
// Paper templates: px dims at 96 dpi and mm print CSS sizes
// ---------------------------------------------------------------------------

export type PaperTemplateId = "a4-portrait" | "a4-landscape" | "a3-landscape" | "letter-portrait";

export type PaperTemplate = {
  id: PaperTemplateId;
  name: string;
  /** CSS px width at 96 dpi, rounded from the exact mm conversion. */
  pxW: number;
  /** CSS px height at 96 dpi, rounded from the exact mm conversion. */
  pxH: number;
  /** Print CSS page width in millimeters. */
  mmW: number;
  /** Print CSS page height in millimeters. */
  mmH: number;
  orientation: "portrait" | "landscape";
};

export const PRINT_DPI = 96;
export const MM_PER_INCH = 25.4;

export const PAPER_TEMPLATES: PaperTemplate[] = [
  { id: "a4-portrait", name: "A4 portrait", pxW: 794, pxH: 1123, mmW: 210, mmH: 297, orientation: "portrait" },
  { id: "a4-landscape", name: "A4 landscape", pxW: 1123, pxH: 794, mmW: 297, mmH: 210, orientation: "landscape" },
  { id: "a3-landscape", name: "A3 landscape", pxW: 1587, pxH: 1123, mmW: 420, mmH: 297, orientation: "landscape" },
  { id: "letter-portrait", name: "Letter portrait", pxW: 816, pxH: 1056, mmW: 215.9, mmH: 279.4, orientation: "portrait" },
];

export function paperById(id: PaperTemplateId): PaperTemplate {
  const t = PAPER_TEMPLATES.find((p) => p.id === id);
  if (!t) throw new Error(`unknown paper template id: ${String(id)}`);
  return t;
}

/** mm to CSS px at 96 dpi. */
export function mmToPx(mm: number): number {
  return (mm * PRINT_DPI) / MM_PER_INCH;
}

// ---------------------------------------------------------------------------
// Layout presets: percent-based region boxes that exactly tile the page
// ---------------------------------------------------------------------------

export type RegionKey = "title" | "map" | "legend" | "notes" | "meta";

export type LayoutRegion = {
  key: RegionKey;
  /** left edge in percent of page width (0 to 100) */
  x: number;
  /** top edge in percent of page height (0 to 100) */
  y: number;
  /** width in percent of page width */
  w: number;
  /** height in percent of page height */
  h: number;
  label: string;
};

export type PresetId = "map-only" | "map-legend" | "map-notes" | "full-sheet";

export type LayoutPreset = {
  id: PresetId;
  name: string;
  description: string;
  regions: LayoutRegion[];
  /** rows of the notes table shown inside the page 1 notes region (0 when absent) */
  notesRowsOnPage: number;
};

export const LAYOUT_PRESETS: LayoutPreset[] = [
  {
    id: "map-only",
    name: "Map only",
    description: "One full-bleed map frame; north arrow, scale bar and center coordinates overlay the frame.",
    regions: [
      { key: "map", x: 0, y: 0, w: 100, h: 100, label: "map frame" },
    ],
    notesRowsOnPage: 0,
  },
  {
    id: "map-legend",
    name: "Map + legend",
    description: "Title strip across the top, map frame left, legend column right.",
    regions: [
      { key: "title", x: 0, y: 0, w: 100, h: 12, label: "title block" },
      { key: "map", x: 0, y: 12, w: 72, h: 88, label: "map frame" },
      { key: "legend", x: 72, y: 12, w: 28, h: 88, label: "legend" },
    ],
    notesRowsOnPage: 0,
  },
  {
    id: "map-notes",
    name: "Map + notes",
    description: "Map frame on top, location notes strip below; continuation rows flow to page 2.",
    regions: [
      { key: "map", x: 0, y: 0, w: 100, h: 78, label: "map frame" },
      { key: "notes", x: 0, y: 78, w: 100, h: 22, label: "notes" },
    ],
    notesRowsOnPage: 6,
  },
  {
    id: "full-sheet",
    name: "Full sheet",
    description: "Title block, map frame, legend, notes strip and a metadata grid at the foot of the sheet.",
    regions: [
      { key: "title", x: 0, y: 0, w: 100, h: 10, label: "title block" },
      { key: "map", x: 0, y: 10, w: 68, h: 62, label: "map frame" },
      { key: "legend", x: 68, y: 10, w: 32, h: 44, label: "legend" },
      { key: "notes", x: 68, y: 54, w: 32, h: 18, label: "notes" },
      { key: "meta", x: 0, y: 72, w: 100, h: 28, label: "metadata grid" },
    ],
    notesRowsOnPage: 3,
  },
];

export function presetById(id: PresetId): LayoutPreset {
  const p = LAYOUT_PRESETS.find((x) => x.id === id);
  if (!p) throw new Error(`unknown layout preset id: ${String(id)}`);
  return p;
}

/** Region area expressed in percent of the page (page area is exactly 100). */
export function regionArea(r: LayoutRegion): number {
  return (r.w * r.h) / 100;
}

/** True when two region boxes overlap with strictly positive area. Shared edges are allowed. */
export function rectsIntersect(a: LayoutRegion, b: LayoutRegion): boolean {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return ox > 1e-9 && oy > 1e-9;
}

export type CoverageReport = {
  areaSum: number;
  overlaps: string[];
  ok: boolean;
};

/** Sums region areas and pairwise-overlap names for one preset. A preset composes cleanly when areaSum is 100 and there are no overlaps. */
export function presetCoverage(preset: LayoutPreset): CoverageReport {
  const areaSum = preset.regions.reduce((acc, r) => acc + regionArea(r), 0);
  const overlaps: string[] = [];
  for (let i = 0; i < preset.regions.length; i++) {
    for (let j = i + 1; j < preset.regions.length; j++) {
      if (rectsIntersect(preset.regions[i], preset.regions[j])) {
        overlaps.push(`${preset.regions[i].key}x${preset.regions[j].key}`);
      }
    }
  }
  return { areaSum, overlaps, ok: Math.abs(areaSum - 100) < 1e-9 && overlaps.length === 0 };
}

/** Union of region boxes must also cover the page: every preset above tiles the page exactly. */
export function regionsBounds(preset: LayoutPreset): { minX: number; minY: number; maxX: number; maxY: number } {
  const xs = preset.regions.flatMap((r) => [r.x, r.x + r.w]);
  const ys = preset.regions.flatMap((r) => [r.y, r.y + r.h]);
  return { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
}

// ---------------------------------------------------------------------------
// Title block model with defaults derived from live state
// ---------------------------------------------------------------------------

export type TitleBlock = {
  title: string;
  subtitle: string;
  author: string;
  org: string;
  /** ISO date, format YYYY-MM-DD, auto-filled with the real current date */
  date: string;
  crs: string;
  scaleText: string;
};

/** Real current UTC date as YYYY-MM-DD (used for the auto-filled date field). */
export function todayIso(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function isIsoDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s);
}

export function defaultTitleBlock(init?: Partial<TitleBlock>): TitleBlock {
  return {
    title: init?.title?.trim() || "Untitled map view",
    subtitle: init?.subtitle?.trim() || "GEO OS print layout",
    author: init?.author?.trim() || "GEO OS operator",
    org: init?.org?.trim() || "GEO OS",
    date: isIsoDate(init?.date ?? "") ? (init?.date as string) : todayIso(),
    crs: init?.crs?.trim() || "EPSG:3857 display / WGS84 coordinates",
    scaleText: init?.scaleText?.trim() || "scale unavailable",
  };
}

// ---------------------------------------------------------------------------
// Legend model: entries derived from real layers or dataset counts
// ---------------------------------------------------------------------------

export type LegendKind = "point" | "line" | "polygon" | "raster" | "sketch" | "result" | "route" | "dataset";

export type LegendEntry = {
  id: string;
  label: string;
  kind: LegendKind;
  /** swatch color, hex */
  color: string;
  /** real feature count behind the entry */
  count: number;
  /** toggled on/off in the legend builder */
  enabled: boolean;
};

export const LEGEND_KIND_COLORS: Record<LegendKind, string> = {
  point: "#dc2626",
  line: "#2563eb",
  polygon: "#16a34a",
  raster: "#7c3aed",
  sketch: "#f59e0b",
  result: "#0ea5e9",
  route: "#ec4899",
  dataset: "#52525b",
};

export type DatasetSummaryShape = {
  name: string;
  format: string;
  featureCount: number;
  pointCount: number;
  lineCount: number;
  polygonCount: number;
};

/** Legend entries from a stored dataset summary; kinds and counts come from the database row. */
export function legendFromDatasetSummary(ds: DatasetSummaryShape): LegendEntry[] {
  const out: LegendEntry[] = [];
  const idBase = ds.name.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase() || "dataset";
  if (ds.pointCount > 0) {
    out.push({ id: `${idBase}-point`, label: `${ds.name} (points)`, kind: "point", color: LEGEND_KIND_COLORS.point, count: ds.pointCount, enabled: true });
  }
  if (ds.lineCount > 0) {
    out.push({ id: `${idBase}-line`, label: `${ds.name} (lines)`, kind: "line", color: LEGEND_KIND_COLORS.line, count: ds.lineCount, enabled: true });
  }
  if (ds.polygonCount > 0) {
    out.push({ id: `${idBase}-polygon`, label: `${ds.name} (polygons)`, kind: "polygon", color: LEGEND_KIND_COLORS.polygon, count: ds.polygonCount, enabled: true });
  }
  if (ds.format === "geotiff") {
    out.push({ id: `${idBase}-raster`, label: `${ds.name} (raster)`, kind: "raster", color: LEGEND_KIND_COLORS.raster, count: ds.featureCount, enabled: true });
  }
  return out;
}

export type LayerItemShape = {
  key: string;
  name: string;
  kind: "dataset" | "sketch" | "result" | "route";
  color: string;
  visible: boolean;
  fc?: { features: unknown[] };
  rasterPreview?: string;
};

/** Legend entries from the live layer list; disabled by default when the layer is hidden. */
export function legendFromLayerItems(layers: LayerItemShape[]): LegendEntry[] {
  return layers.map((l) => ({
    id: l.key,
    label: l.name,
    kind: l.kind as LegendKind,
    color: l.color,
    count: Array.isArray(l.fc?.features) ? l.fc.features.length : 0,
    enabled: l.visible,
  }));
}

// ---------------------------------------------------------------------------
// Scale math shared by the print sheet (lat/zoom path) and the layout studio (bbox path)
// ---------------------------------------------------------------------------

/** Web Mercator ground meters per screen pixel at a given latitude and zoom. */
export function metersPerPixel(lat: number, zoom: number): number {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / Math.pow(2, zoom);
}

/** Paper meters per CSS pixel at 96 dpi. */
export function paperMetersPerPixel(): number {
  return MM_PER_INCH / 1000 / PRINT_DPI;
}

/** Representative fraction (1:N denominator) from ground m/px over paper m/px. */
export function representativeFractionFromMpp(groundMpp: number): number {
  const rf = groundMpp / paperMetersPerPixel();
  return Math.round(rf);
}

/** Representative fraction from a real ground width in meters across a real paper width in mm. */
export function representativeFraction(groundWidthMeters: number, paperWidthMm: number): number {
  if (groundWidthMeters <= 0 || paperWidthMm <= 0) return 0;
  return Math.round(groundWidthMeters / (paperWidthMm / 1000));
}

export function scaleTextFromRf(rf: number): string {
  if (!Number.isFinite(rf) || rf <= 0) return "scale unavailable";
  return `1:${rf.toLocaleString("en-US")}`;
}

/** Ground distance in meters across one degree of longitude at a given latitude (spherical earth). */
export function metersPerDegreeLon(lat: number): number {
  return 111319.49079327358 * Math.cos((lat * Math.PI) / 180);
}

/** Ground width of a WGS84 bbox in meters, measured along its mid latitude. */
export function bboxGroundWidthMeters(bbox: [number, number, number, number]): number {
  const midLat = (bbox[1] + bbox[3]) / 2;
  return Math.abs(bbox[2] - bbox[0]) * metersPerDegreeLon(midLat);
}

/** Ground height of a WGS84 bbox in meters (meridian arc, spherical earth). */
export function bboxGroundHeightMeters(bbox: [number, number, number, number]): number {
  return Math.abs(bbox[3] - bbox[1]) * 111319.49079327358;
}

/** The nice scale bar pick (1, 2, 5, 10 x 10^k) for a given ground m/px aiming at about 140 px. */
export function niceScaleFromMpp(groundMpp: number): { label: string; px: number; meters: number } {
  const raw = groundMpp * 140;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const nice = [1, 2, 5, 10].map((m) => m * pow).find((v) => v >= raw) ?? 10 * pow;
  const px = Math.round(nice / groundMpp);
  return { label: nice >= 1000 ? `${(nice / 1000).toLocaleString()} km` : `${nice.toLocaleString()} m`, px, meters: nice };
}

// ---------------------------------------------------------------------------
// Notes pagination for the page 2 continuation table
// ---------------------------------------------------------------------------

export type NotePagePlan<T> = {
  page1: T[];
  page2: T[];
  /** rows beyond page 2 capacity, reported honestly rather than dropped silently */
  overflow: number;
};

/**
 * Splits rows for a two-page sheet: page 1 shows up to firstPageLimit rows in
 * its notes region, page 2 continues with up to secondPageLimit rows.
 */
export function planNotePages<T>(rows: T[], firstPageLimit: number, secondPageLimit: number): NotePagePlan<T> {
  const p1 = rows.slice(0, Math.max(0, firstPageLimit));
  const p2 = rows.slice(p1.length, p1.length + Math.max(0, secondPageLimit));
  const overflow = rows.length - p1.length - p2.length;
  return { page1: p1, page2: p2, overflow };
}

// ---------------------------------------------------------------------------
// Layout JSON: serialize the current template + entries, parse it back
// ---------------------------------------------------------------------------

export type LayoutDoc = {
  kind: "geoos-layout";
  version: 1;
  paper: PaperTemplateId;
  preset: PresetId;
  titleBlock: TitleBlock;
  legend: LegendEntry[];
  /** free-form notes text carried by the layout studio */
  notes: string;
  generatedAt: string;
};

export function serializeLayout(doc: LayoutDoc): string {
  return JSON.stringify(doc);
}

/** Parses a layout JSON string; throws a verbatim error instead of guessing. */
export function parseLayout(json: string): LayoutDoc {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (e) {
    throw new Error(`layout JSON parse failed verbatim: ${(e as Error).message}`);
  }
  const d = raw as Partial<LayoutDoc>;
  if (d.kind !== "geoos-layout") throw new Error("layout JSON is not a geoos-layout document (missing kind)");
  if (d.version !== 1) throw new Error(`unsupported layout JSON version: ${String(d.version)}`);
  const paper = PAPER_TEMPLATES.find((p) => p.id === d.paper);
  if (!paper) throw new Error(`layout JSON references unknown paper: ${String(d.paper)}`);
  const preset = LAYOUT_PRESETS.find((p) => p.id === d.preset);
  if (!preset) throw new Error(`layout JSON references unknown preset: ${String(d.preset)}`);
  if (!d.titleBlock || typeof d.titleBlock !== "object") throw new Error("layout JSON is missing the titleBlock object");
  if (!Array.isArray(d.legend)) throw new Error("layout JSON is missing the legend array");
  return {
    kind: "geoos-layout",
    version: 1,
    paper: paper.id,
    preset: preset.id,
    titleBlock: defaultTitleBlock(d.titleBlock),
    legend: d.legend.map((e, i) => {
      const entry = e as Partial<LegendEntry>;
      const kind = (Object.keys(LEGEND_KIND_COLORS) as LegendKind[]).find((k) => k === entry.kind);
      return {
        id: typeof entry.id === "string" && entry.id ? entry.id : `entry-${i}`,
        label: typeof entry.label === "string" ? entry.label : "entry",
        kind: kind ?? "dataset",
        color: typeof entry.color === "string" ? entry.color : LEGEND_KIND_COLORS[kind ?? "dataset"],
        count: typeof entry.count === "number" && Number.isFinite(entry.count) ? entry.count : 0,
        enabled: entry.enabled === true,
      };
    }),
    notes: typeof d.notes === "string" ? d.notes : "",
    generatedAt: typeof d.generatedAt === "string" ? d.generatedAt : "",
  };
}

export function layoutDocsEqual(a: LayoutDoc, b: LayoutDoc): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// ---------------------------------------------------------------------------
// Inline SVG preview projection (same in-house Web Mercator approach as the
// SVG exporter in src/lib/geoos/exporters.ts)
// ---------------------------------------------------------------------------

export type SvgShape = {
  kind: "point" | "line" | "polygon";
  points: number[][];
  closed: boolean;
};

export type SvgProjection = {
  shapes: SvgShape[];
  /** normalized Web Mercator viewBox after 5 percent padding, or null when nothing projects */
  viewBox: [number, number, number, number] | null;
  width: number;
  height: number;
};

export function mercatorNormX(lon: number): number {
  return (lon + 180) / 360;
}

export function mercatorNormY(lat: number): number {
  const clamped = Math.max(-85.051129, Math.min(85.051129, lat));
  const rad = (clamped * Math.PI) / 180;
  return (1 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / Math.PI) / 2;
}

function walkCoords(coords: unknown, visit: (p: number[]) => void): void {
  if (!Array.isArray(coords)) return;
  if (coords.length >= 2 && typeof coords[0] === "number" && typeof coords[1] === "number") {
    visit(coords as number[]);
    return;
  }
  for (const c of coords) walkCoords(c, visit);
}

type RawGeometry = { type?: string; coordinates?: unknown; geometries?: RawGeometry[] };

/** Projects a GeoJSON FeatureCollection to normalized Web Mercator shapes with a padded viewBox. */
export function projectFcToSvgShapes(input: unknown, widthPx = 800): SvgProjection {
  const fc = input as { type?: string; features?: { geometry?: RawGeometry | null }[] };
  const shapes: SvgShape[] = [];
  const features = fc?.type === "FeatureCollection" && Array.isArray(fc.features) ? fc.features : [];
  const push = (kind: SvgShape["kind"], coords: unknown, closed: boolean) => {
    const pts: number[][] = [];
    walkCoords(coords, (p) => pts.push([mercatorNormX(p[0]), mercatorNormY(p[1])]));
    shapes.push({ kind, points: pts, closed });
  };
  for (const f of features) {
    const g = f?.geometry;
    if (!g || typeof g.type !== "string") continue;
    if (g.type === "Point") push("point", g.coordinates, false);
    else if (g.type === "MultiPoint") (g.coordinates as unknown[] | undefined)?.forEach((c) => push("point", c, false));
    else if (g.type === "LineString") push("line", g.coordinates, false);
    else if (g.type === "MultiLineString") (g.coordinates as unknown[] | undefined)?.forEach((c) => push("line", c, false));
    else if (g.type === "Polygon") (g.coordinates as unknown[] | undefined)?.forEach((r) => push("polygon", r, true));
    else if (g.type === "MultiPolygon") ((g.coordinates as unknown[] | undefined) ?? []).forEach((poly) => ((poly as unknown[]) ?? []).forEach((r) => push("polygon", r, true)));
    else if (g.type === "GeometryCollection") {
      for (const child of g.geometries ?? []) {
        if (!child || typeof child.type !== "string") continue;
        if (child.type === "Point") push("point", child.coordinates, false);
        else if (child.type === "LineString") push("line", child.coordinates, false);
        else if (child.type === "Polygon") (child.coordinates as unknown[] | undefined)?.forEach((r) => push("polygon", r, true));
      }
    }
  }
  const usable = shapes.filter((s) => (s.closed ? s.points.length >= 3 : s.points.length >= (s.kind === "point" ? 1 : 2)));
  if (!usable.length) {
    return { shapes: [], viewBox: null, width: Math.round(widthPx), height: Math.round(widthPx * 0.6) };
  }
  const xs = usable.flatMap((s) => s.points.map((p) => p[0]));
  const ys = usable.flatMap((s) => s.points.map((p) => p[1]));
  const padX = Math.max((Math.max(...xs) - Math.min(...xs)) * 0.05, 0.005);
  const padY = Math.max((Math.max(...ys) - Math.min(...ys)) * 0.05, 0.005);
  const minX = Math.min(...xs) - padX;
  const minY = Math.min(...ys) - padY;
  const vw = Math.max(Math.max(...xs) + padX - minX, 1e-6);
  const vh = Math.max(Math.max(...ys) + padY - minY, 1e-6);
  const width = Math.max(100, Math.min(4000, Math.round(widthPx)));
  const height = Math.max(120, Math.round((width * vh) / vw));
  return { shapes: usable, viewBox: [minX, minY, vw, vh], width, height };
}
