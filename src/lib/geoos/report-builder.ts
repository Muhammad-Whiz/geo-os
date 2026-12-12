// GEO OS report builder (reporting wave, task 3-e):
// composes a typed report document from real database rows and renders it as a
// standalone self-contained HTML string. Composition recomputes dataset
// geometry counts from the stored GeoJSON content server-side and reports the
// stored counters next to the recomputed ones with a match flag, so a stale or
// tampered counter can never pass silently. Every failure is recorded verbatim
// per dataset; nothing is silently blanked.
import { db } from "@/lib/db";

export type ReportInputHeader = {
  title: string;
  subtitle?: string;
  author?: string;
  date?: string;
};

export type ReportInputSections = {
  project?: boolean;
  analysis?: boolean;
  notes?: boolean;
  mapSnapshot?: boolean;
};

export type ReportInput = {
  id?: string;
  header: ReportInputHeader;
  project?: { projectId?: string | null; datasetIds?: string[] | null };
  sections?: ReportInputSections;
  analysisBlocks?: { label: string; json: string }[];
  notes?: string;
  mapSnapshot?: string | null;
};

export type DatasetStats = {
  featureCount: number;
  pointCount: number;
  lineCount: number;
  polygonCount: number;
  bbox: [number, number, number, number] | null;
};

export type ReportDatasetRow = {
  id: string;
  name: string;
  format: string;
  sizeBytes: number;
  stored: DatasetStats | null;
  recomputed: DatasetStats | null;
  match: boolean | null;
  error: string | null;
};

export type ReportAnalysisBlock = {
  label: string;
  data: unknown;
  raw: string;
  parseError: string | null;
};

export type ReportProjectRow = {
  id: string;
  name: string;
  description: string | null;
  centerLat: number;
  centerLon: number;
  zoom: number;
  basemap: string;
  updatedAt: string;
};

export type ReportAggregate = DatasetStats & { datasetCount: number; sizeBytes: number };

export type ComposedReportDoc = {
  kind: "geoos-report";
  version: 1;
  id: string;
  createdAt: string;
  header: { title: string; subtitle: string; author: string; date: string };
  project: ReportProjectRow | null;
  datasetIds: string[];
  datasets: ReportDatasetRow[];
  analysis: {
    enabled: boolean;
    aggregate: ReportAggregate | null;
    blocks: ReportAnalysisBlock[];
  };
  notes: string;
  mapSnapshot: string | null;
  sections: { project: boolean; analysis: boolean; notes: boolean; mapSnapshot: boolean };
  warnings: string[];
};

export class ReportValidationError extends Error {}

const MAX_DATASETS_PER_REPORT = 25;
const MAX_ANALYSIS_BLOCK_CHARS = 50_000;
const MAX_SNAPSHOT_BYTES = 6_000_000; // data URL characters, generous A4 image budget

export function newReportId(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `r${Date.now()}${Math.floor(Math.random() * 1_000_000)}`;
}

export function isComposedReportDoc(value: unknown): value is ComposedReportDoc {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const doc = value as Partial<ComposedReportDoc>;
  return doc.kind === "geoos-report" && doc.version === 1 && typeof doc.id === "string" && Array.isArray(doc.datasets) && !!doc.header && typeof doc.header.title === "string";
}

// Walks coordinate pairs recursively and tracks the WGS84 bbox. Out of range
// values are tolerated here (the content is already stored; the report reports
// what is actually inside the stored content).
function walkBbox(coords: unknown, bbox: [number, number, number, number] | null): [number, number, number, number] | null {
  let b = bbox;
  const step = (c: unknown) => {
    if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") {
      const lon = c[0] as number;
      const lat = c[1] as number;
      if (!b) b = [lon, lat, lon, lat];
      else {
        b[0] = Math.min(b[0], lon);
        b[1] = Math.min(b[1], lat);
        b[2] = Math.max(b[2], lon);
        b[3] = Math.max(b[3], lat);
      }
    } else if (Array.isArray(c)) {
      for (const child of c) step(child);
    }
  };
  step(coords);
  return b;
}

// Recompute geometry counts and bbox straight from the stored GeoJSON text.
// Never throws: returns the verbatim failure reason instead.
export function recomputeStatsFromContent(dataJson: string): { stats: DatasetStats | null; error: string | null; geometryless: number } {
  let doc: unknown;
  try {
    doc = JSON.parse(dataJson);
  } catch (e) {
    return { stats: null, error: `stored content is not valid JSON: ${(e as Error).message}`, geometryless: 0 };
  }
  const fc = doc as { type?: string; features?: unknown[] };
  if (fc.type !== "FeatureCollection" || !Array.isArray(fc.features)) {
    return { stats: null, error: `stored content type is ${String((doc as { type?: string }).type)}; expected FeatureCollection`, geometryless: 0 };
  }
  let point = 0;
  let line = 0;
  let polygon = 0;
  let geometryless = 0;
  let bbox: [number, number, number, number] | null = null;
  for (const f of fc.features) {
    const geom = (f as { geometry?: { type?: string; coordinates?: unknown } | null })?.geometry;
    if (!geom || typeof geom.type !== "string" || geom.coordinates === undefined) {
      geometryless++;
      continue;
    }
    if (geom.type === "Point" || geom.type === "MultiPoint") point++;
    else if (geom.type === "LineString" || geom.type === "MultiLineString") line++;
    else if (geom.type === "Polygon" || geom.type === "MultiPolygon") polygon++;
    bbox = walkBbox(geom.coordinates, bbox);
  }
  return { stats: { featureCount: fc.features.length, pointCount: point, lineCount: line, polygonCount: polygon, bbox }, error: null, geometryless };
}

function numEq(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a === b;
  return Math.abs(a - b) < 1e-9;
}

function bboxEq(a: [number, number, number, number] | null, b: [number, number, number, number] | null): boolean {
  if (!a || !b) return !a && !b;
  return numEq(a[0], b[0]) && numEq(a[1], b[1]) && numEq(a[2], b[2]) && numEq(a[3], b[3]);
}

function statsMatch(stored: DatasetStats, recomputed: DatasetStats): boolean {
  return (
    stored.featureCount === recomputed.featureCount &&
    stored.pointCount === recomputed.pointCount &&
    stored.lineCount === recomputed.lineCount &&
    stored.polygonCount === recomputed.polygonCount &&
    bboxEq(stored.bbox, recomputed.bbox)
  );
}

function statsFromColumns(row: {
  featureCount: number;
  pointCount: number;
  lineCount: number;
  polygonCount: number;
  bboxMinLon: number | null;
  bboxMinLat: number | null;
  bboxMaxLon: number | null;
  bboxMaxLat: number | null;
}): DatasetStats {
  const bbox: [number, number, number, number] | null =
    row.bboxMinLon !== null && row.bboxMinLat !== null && row.bboxMaxLon !== null && row.bboxMaxLat !== null
      ? [row.bboxMinLon, row.bboxMinLat, row.bboxMaxLon, row.bboxMaxLat]
      : null;
  return { featureCount: row.featureCount, pointCount: row.pointCount, lineCount: row.lineCount, polygonCount: row.polygonCount, bbox };
}

export async function composeReportDoc(input: ReportInput): Promise<ComposedReportDoc> {
  const warnings: string[] = [];
  const title = (input?.header?.title ?? "").trim();
  if (!title) throw new ReportValidationError("report header.title is required and must not be blank");
  const id = input.id?.trim() || newReportId();
  const createdAt = new Date().toISOString();

  const sections = {
    project: input.sections?.project !== false,
    analysis: input.sections?.analysis !== false,
    notes: input.sections?.notes !== false,
    mapSnapshot: input.sections?.mapSnapshot === true,
  };

  // mapSnapshot: only real data URLs are embedded. Anything else is dropped
  // with a verbatim warning instead of being silently accepted.
  let mapSnapshot: string | null = null;
  if (input.mapSnapshot && input.mapSnapshot.trim()) {
    const snap = input.mapSnapshot.trim();
    if (!snap.startsWith("data:image/")) {
      warnings.push("mapSnapshot was dropped: it does not start with data:image/ so it is not an embeddable image data URL");
    } else if (snap.length > MAX_SNAPSHOT_BYTES) {
      warnings.push(`mapSnapshot was dropped: ${(snap.length / 1_048_576).toFixed(2)} MB data URL exceeds the ${(MAX_SNAPSHOT_BYTES / 1_048_576).toFixed(1)} MB embed budget`);
    } else {
      mapSnapshot = snap;
    }
  }

  // analysis blocks: pasted JSON parsed server-side, failures verbatim
  const blocks: ReportAnalysisBlock[] = [];
  for (const block of input.analysisBlocks ?? []) {
    const label = (block?.label ?? "").trim() || "analysis block";
    let raw = typeof block?.json === "string" ? block.json : "";
    if (raw.length > MAX_ANALYSIS_BLOCK_CHARS) {
      warnings.push(`analysis block "${label}" raw text was capped from ${raw.length} to ${MAX_ANALYSIS_BLOCK_CHARS} characters when stored`);
      raw = raw.slice(0, MAX_ANALYSIS_BLOCK_CHARS);
    }
    if (!raw.trim()) {
      blocks.push({ label, data: null, raw, parseError: "block is empty: paste a JSON object or array to include it" });
      continue;
    }
    try {
      blocks.push({ label, data: JSON.parse(raw), raw, parseError: null });
    } catch (e) {
      blocks.push({ label, data: null, raw, parseError: `JSON parse failed verbatim: ${(e as Error).message}` });
    }
  }

  // datasets: real rows fetched from the database, recomputed from content
  const datasetIds: string[] = [];
  for (const dsId of input.project?.datasetIds ?? []) {
    if (typeof dsId === "string" && dsId.trim() && !datasetIds.includes(dsId.trim())) datasetIds.push(dsId.trim());
  }
  if (datasetIds.length > MAX_DATASETS_PER_REPORT) {
    warnings.push(`dataset list was capped from ${datasetIds.length} to ${MAX_DATASETS_PER_REPORT} entries`);
    datasetIds.length = MAX_DATASETS_PER_REPORT;
  }
  const datasets: ReportDatasetRow[] = [];
  let aggregate: ReportAggregate | null = null;
  if (datasetIds.length) {
    const agg = { datasetCount: 0, featureCount: 0, pointCount: 0, lineCount: 0, polygonCount: 0, sizeBytes: 0 };
    let aggDirty = false;
    for (const dsId of datasetIds) {
      const row = await db.geoOsDataset.findUnique({
        where: { id: dsId },
        select: {
          id: true,
          name: true,
          format: true,
          featureCount: true,
          pointCount: true,
          lineCount: true,
          polygonCount: true,
          sizeBytes: true,
          bboxMinLon: true,
          bboxMinLat: true,
          bboxMaxLon: true,
          bboxMaxLat: true,
          dataJson: true,
        },
      });
      if (!row) {
        datasets.push({ id: dsId, name: "(dataset not found)", format: "unknown", sizeBytes: 0, stored: null, recomputed: null, match: null, error: `dataset ${dsId} not found in the database` });
        warnings.push(`dataset ${dsId} not found in the database; its row is reported verbatim in the inventory`);
        continue;
      }
      const stored = statsFromColumns(row);
      const re = recomputeStatsFromContent(row.dataJson);
      if (re.error) {
        datasets.push({ id: row.id, name: row.name, format: row.format, sizeBytes: row.sizeBytes, stored, recomputed: null, match: null, error: re.error });
        warnings.push(`dataset "${row.name}" (${row.id}) could not be recomputed: ${re.error}`);
      } else {
        const match = statsMatch(stored, re.stats as DatasetStats);
        datasets.push({ id: row.id, name: row.name, format: row.format, sizeBytes: row.sizeBytes, stored, recomputed: re.stats, match, error: null });
        if (re.geometryless > 0) {
          warnings.push(`dataset "${row.name}" (${row.id}) content holds ${re.geometryless} geometry-less feature(s); they count toward featureCount but contribute no geometry stats`);
        }
        agg.datasetCount += 1;
        agg.featureCount += re.stats?.featureCount ?? 0;
        agg.pointCount += re.stats?.pointCount ?? 0;
        agg.lineCount += re.stats?.lineCount ?? 0;
        agg.polygonCount += re.stats?.polygonCount ?? 0;
        agg.sizeBytes += row.sizeBytes;
        aggDirty = true;
      }
    }
    if (aggDirty) {
      // combined bbox across recomputed datasets
      let bbox: [number, number, number, number] | null = null;
      for (const d of datasets) {
        const b = d.recomputed?.bbox;
        if (!b) continue;
        if (!bbox) bbox = [...b];
        else {
          bbox[0] = Math.min(bbox[0], b[0]);
          bbox[1] = Math.min(bbox[1], b[1]);
          bbox[2] = Math.max(bbox[2], b[2]);
          bbox[3] = Math.max(bbox[3], b[3]);
        }
      }
      aggregate = { ...agg, bbox };
    }
  }

  // project: real row fetched from the database when a projectId is given
  let project: ReportProjectRow | null = null;
  const projectId = input.project?.projectId?.trim();
  if (projectId) {
    const p = await db.geoOsProject.findUnique({ where: { id: projectId } });
    if (p) {
      project = {
        id: p.id,
        name: p.name,
        description: p.description,
        centerLat: p.centerLat,
        centerLon: p.centerLon,
        zoom: p.zoom,
        basemap: p.basemap,
        updatedAt: p.updatedAt.toISOString(),
      };
    } else {
      warnings.push(`project ${projectId} not found in the database; the project block reports this verbatim`);
    }
  }

  return {
    kind: "geoos-report",
    version: 1,
    id,
    createdAt,
    header: {
      title: title.slice(0, 200),
      subtitle: (input.header.subtitle ?? "").trim().slice(0, 300),
      author: (input.header.author ?? "").trim().slice(0, 120),
      date: (input.header.date ?? "").trim().slice(0, 40) || createdAt.slice(0, 10),
    },
    project,
    datasetIds,
    datasets,
    analysis: {
      enabled: sections.analysis,
      aggregate,
      blocks,
    },
    notes: (input.notes ?? "").slice(0, 20_000),
    mapSnapshot,
    sections,
    warnings,
  };
}

// ---------- standalone HTML rendering ----------

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function fmtNum(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1e6) / 1e6);
}

function fmtBbox(b: [number, number, number, number] | null): string {
  if (!b) return "not available";
  return `${fmtNum(b[0])}, ${fmtNum(b[1])} to ${fmtNum(b[2])}, ${fmtNum(b[3])}`;
}

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1_048_576) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1_048_576).toFixed(2)} MB`;
}

function matchCell(match: boolean | null): { label: string; cls: string } {
  if (match === true) return { label: "match", cls: "match-yes" };
  if (match === false) return { label: "MISMATCH", cls: "match-no" };
  return { label: "unverifiable", cls: "match-unknown" };
}

const REPORT_CSS = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #ffffff; color: #18181b; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 13px; line-height: 1.5; }
h1, h2, h3, th { font-family: Georgia, "Times New Roman", serif; color: #09090b; }
@page { size: A4; margin: 16mm 14mm; }
.sheet { max-width: 820px; margin: 0 auto; padding: 28px 32px; }
.report-header { border-bottom: 2px solid #18181b; padding-bottom: 12px; margin-bottom: 18px; }
.report-header h1 { font-size: 22px; margin: 0; }
.subtitle { margin: 6px 0 0; color: #3f3f46; font-size: 14px; font-style: italic; font-family: Georgia, "Times New Roman", serif; }
.meta-line { margin-top: 10px; font-size: 11px; color: #52525b; }
section { margin: 0 0 20px; }
section > h2 { font-size: 15px; border-bottom: 1px solid #a1a1aa; padding-bottom: 4px; margin: 0 0 10px; }
table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin: 0 0 8px; }
th, td { border: 1px solid #d4d4d8; padding: 4px 6px; text-align: left; vertical-align: top; }
th { background: #f4f4f5; }
td.num, th.num { text-align: right; font-variant-numeric: tabular-nums; }
.match-yes { color: #047857; font-weight: bold; }
.match-no { color: #b91c1c; font-weight: bold; }
.match-unknown { color: #92400e; }
.mono { font-family: "Courier New", monospace; font-size: 10.5px; }
.error-text { color: #b91c1c; }
pre { background: #f4f4f5; border: 1px solid #d4d4d8; padding: 8px; font-size: 11px; overflow-x: auto; white-space: pre-wrap; word-break: break-word; margin: 6px 0; }
p.note { margin: 0 0 8px; }
img.snapshot { width: 100%; height: auto; border: 1px solid #d4d4d8; }
.warn-list { margin: 0; padding-left: 18px; color: #92400e; font-size: 11.5px; }
.report-footer { border-top: 1px solid #a1a1aa; margin-top: 26px; padding-top: 10px; font-size: 11px; color: #52525b; text-align: center; }
.report-footer a { color: #047857; }
@media print {
  .sheet { max-width: none; padding: 0; }
  section { page-break-inside: avoid; }
}
`;

function blockHtml(block: ReportAnalysisBlock): string {
  const parts: string[] = [`<h3>${esc(block.label)}</h3>`];
  if (block.parseError) {
    parts.push(`<p class="error-text">${esc(block.parseError)}</p>`);
    const shown = block.raw.length > 8000 ? block.raw.slice(0, 8000) : block.raw;
    parts.push(`<pre>${esc(shown)}${block.raw.length > 8000 ? `\n(display truncated at 8000 of ${block.raw.length} characters)` : ""}</pre>`);
    return parts.join("\n");
  }
  const data = block.data as unknown;
  const plain =
    data !== null && typeof data === "object" && !Array.isArray(data)
      ? Object.values(data as Record<string, unknown>).every((v) => v === null || ["string", "number", "boolean"].includes(typeof v))
      : false;
  if (plain) {
    const rows = Object.entries(data as Record<string, unknown>)
      .map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${v === null ? "null" : esc(String(v))}</td></tr>`)
      .join("\n");
    parts.push(`<table><tbody>${rows}</tbody></table>`);
  } else {
    const json = JSON.stringify(data, null, 2) ?? "null";
    const shown = json.length > 8000 ? json.slice(0, 8000) : json;
    parts.push(`<pre>${esc(shown)}${json.length > 8000 ? `\n(display truncated at 8000 of ${json.length} characters)` : ""}</pre>`);
  }
  return parts.join("\n");
}

export function renderReportHtml(doc: ComposedReportDoc): string {
  const metaBits = [doc.header.author ? `author: ${esc(doc.header.author)}` : "", `date: ${esc(doc.header.date)}`, `report id: ${esc(doc.id)}`].filter(Boolean).join(" | ");
  const out: string[] = [];

  out.push("<!DOCTYPE html>");
  out.push('<html lang="en">');
  out.push("<head>");
  out.push('<meta charset="utf-8">');
  out.push('<meta name="viewport" content="width=device-width, initial-scale=1">');
  out.push(`<title>${esc(doc.header.title)}</title>`);
  out.push(`<style>${REPORT_CSS}</style>`);
  out.push("</head>");
  out.push("<body>");
  out.push('<main class="sheet">');

  // header block (always rendered)
  out.push('<header class="report-header">');
  out.push(`<h1>${esc(doc.header.title)}</h1>`);
  if (doc.header.subtitle) out.push(`<p class="subtitle">${esc(doc.header.subtitle)}</p>`);
  out.push(`<div class="meta-line">${esc(metaBits)}</div>`);
  out.push("</header>");

  // project + dataset inventory (gated by sections.project)
  if (doc.sections.project) {
    out.push('<section aria-label="project and dataset inventory">');
    out.push("<h2>Project and dataset inventory</h2>");
    if (doc.project) {
      out.push('<table><tbody>');
      out.push(`<tr><th scope="row">Project</th><td>${esc(doc.project.name)}</td></tr>`);
      if (doc.project.description) out.push(`<tr><th scope="row">Description</th><td>${esc(doc.project.description)}</td></tr>`);
      out.push(`<tr><th scope="row">Project id</th><td class="mono">${esc(doc.project.id)}</td></tr>`);
      out.push(`<tr><th scope="row">Saved view</th><td>center ${fmtNum(doc.project.centerLat)}, ${fmtNum(doc.project.centerLon)} at zoom ${fmtNum(doc.project.zoom)} | basemap ${esc(doc.project.basemap)}</td></tr>`);
      out.push(`<tr><th scope="row">Project updated</th><td>${esc(doc.project.updatedAt)}</td></tr>`);
      out.push("</tbody></table>");
    } else {
      out.push('<p class="note">No project attached to this report.</p>');
    }
    if (doc.datasets.length) {
      out.push('<table aria-label="dataset inventory"><thead><tr>');
      out.push("<th>Dataset</th><th>Format</th><th class=\"num\">Features</th><th class=\"num\">Points</th><th class=\"num\">Lines</th><th class=\"num\">Polygons</th><th class=\"num\">Recomputed (f/p/l/p)</th><th>Stored vs recomputed</th><th class=\"num\">Size</th><th>Bbox (WGS84)</th>");
      out.push("</tr></thead><tbody>");
      for (const d of doc.datasets) {
        const m = matchCell(d.match);
        const stored = d.stored;
        const re = d.recomputed;
        const recomputedCell = re ? `${re.featureCount} / ${re.pointCount} / ${re.lineCount} / ${re.polygonCount}` : "not recomputed";
        out.push("<tr>");
        out.push(`<td>${esc(d.name)}<br><span class="mono">${esc(d.id)}</span></td>`);
        out.push(`<td>${esc(d.format)}</td>`);
        out.push(`<td class="num">${stored ? fmtNum(stored.featureCount) : "-"}</td>`);
        out.push(`<td class="num">${stored ? fmtNum(stored.pointCount) : "-"}</td>`);
        out.push(`<td class="num">${stored ? fmtNum(stored.lineCount) : "-"}</td>`);
        out.push(`<td class="num">${stored ? fmtNum(stored.polygonCount) : "-"}</td>`);
        out.push(`<td class="num">${esc(recomputedCell)}</td>`);
        out.push(`<td class="${m.cls}">${m.label}${d.error ? `<br><span class="error-text">${esc(d.error)}</span>` : ""}</td>`);
        out.push(`<td class="num">${fmtBytes(d.sizeBytes)}</td>`);
        out.push(`<td class="mono">${esc(fmtBbox(stored?.bbox ?? null))}</td>`);
        out.push("</tr>");
      }
      out.push("</tbody></table>");
      if (doc.datasets.some((d) => d.recomputed)) {
        out.push('<p class="note">Recomputed (f/p/l/p) is recomputed server-side from the stored GeoJSON content at composition time; the plain columns are the counters stored at import time.</p>');
      }
    } else {
      out.push('<p class="note">No datasets attached to this report.</p>');
    }
    out.push("</section>");
  }

  // analysis (gated by sections.analysis)
  if (doc.sections.analysis) {
    out.push('<section aria-label="analysis">');
    out.push("<h2>Analysis</h2>");
    if (doc.analysis.aggregate) {
      const a = doc.analysis.aggregate;
      out.push('<table aria-label="dataset aggregate"><tbody>');
      out.push(`<tr><th scope="row">Datasets recomputed</th><td class="num">${fmtNum(a.datasetCount)}</td></tr>`);
      out.push(`<tr><th scope="row">Total features</th><td class="num">${fmtNum(a.featureCount)}</td></tr>`);
      out.push(`<tr><th scope="row">Total points</th><td class="num">${fmtNum(a.pointCount)}</td></tr>`);
      out.push(`<tr><th scope="row">Total lines</th><td class="num">${fmtNum(a.lineCount)}</td></tr>`);
      out.push(`<tr><th scope="row">Total polygons</th><td class="num">${fmtNum(a.polygonCount)}</td></tr>`);
      out.push(`<tr><th scope="row">Total stored size</th><td class="num">${fmtBytes(a.sizeBytes)}</td></tr>`);
      out.push(`<tr><th scope="row">Combined bbox (WGS84)</th><td class="mono">${esc(fmtBbox(a.bbox))}</td></tr>`);
      out.push("</tbody></table>");
    }
    if (doc.analysis.blocks.length) {
      out.push(doc.analysis.blocks.map(blockHtml).join("\n"));
    }
    if (!doc.analysis.aggregate && !doc.analysis.blocks.length) {
      out.push('<p class="note">No analysis content: attach datasets or paste JSON analysis blocks.</p>');
    }
    out.push("</section>");
  }

  // notes (gated by sections.notes)
  if (doc.sections.notes) {
    out.push('<section aria-label="notes">');
    out.push("<h2>Notes</h2>");
    const paras = doc.notes.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    if (paras.length) {
      for (const p of paras) out.push(`<p class="note">${esc(p).replace(/\n/g, "<br>")}</p>`);
    } else {
      out.push('<p class="note">No notes recorded.</p>');
    }
    out.push("</section>");
  }

  // map snapshot (gated by sections.mapSnapshot)
  if (doc.sections.mapSnapshot) {
    out.push('<section aria-label="map snapshot">');
    out.push("<h2>Map snapshot</h2>");
    if (doc.mapSnapshot) {
      out.push(`<img class="snapshot" src="${esc(doc.mapSnapshot)}" alt="Map snapshot embedded in the report">`);
    } else {
      out.push('<p class="note">No map snapshot was embedded in this report.</p>');
    }
    out.push("</section>");
  }

  // warnings: composition problems, verbatim
  if (doc.warnings.length) {
    out.push('<section aria-label="composition warnings">');
    out.push("<h2>Composition warnings</h2>");
    out.push(`<ul class="warn-list">${doc.warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>`);
    out.push("</section>");
  }

  out.push('<footer class="report-footer">');
  out.push(`<p>Generated by GEO OS | ${esc(doc.header.date)}</p>`);
  out.push('<p>Built by <a href="https://muhammadwhiz.vercel.app">MuhammadWhiz</a></p>');
  out.push("</footer>");

  out.push("</main>");
  out.push("</body>");
  out.push("</html>");
  return out.join("\n");
}
