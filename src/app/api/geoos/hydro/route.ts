// GEO OS hydrology API: POST a GeoTIFF DEM (multipart, 8 MB cap, magic check)
// plus an operation (fill | flow | accumulate | streams | watershed | slope |
// report) and get back D8 pipeline summaries computed from the real elevation
// pixels: priority-flood sink filling, steepest-descent flow directions, flow
// accumulation, stream extraction with Strahler order, watershed delineation
// with a rectilinear GeoJSON boundary and Horn slope/aspect. Streams and
// watershed responses carry a PNG preview (gray DEM, blue streams, emerald
// watershed tint, red outlet). Failures come back as HTTP 400 with the
// verbatim failure line, never blanked.
import { jsonError, clientIp, rateLimit } from "@/lib/geoos/http";
import { parseTiffBuffer } from "@/lib/geoos/raster-analysis";
import {
  gridFromParsed,
  hydroReport,
  streamOverlayPng,
  watershed,
  DEFAULT_STREAM_THRESHOLD,
  STREAM_CELL_CAP,
  BOUNDARY_RING_CAP,
  OUTLET_CELL_CAP,
  type HydroGrid,
  type FillSummary,
  type FlowSummary,
  type AccumulationSummary,
  type StreamsSummary,
  type SlopeSummary,
  type HydroReportStages,
} from "@/lib/geoos/hydrology";

export const dynamic = "force-dynamic";

const MAX_FILE_BYTES = 8 * 1024 * 1024; // same 8 MB cap as dataset ingest
const OPERATIONS = ["fill", "flow", "accumulate", "streams", "watershed", "slope", "report"] as const;
type Operation = (typeof OPERATIONS)[number];

type WatershedSummaryPayload = {
  outletCol: number;
  outletRow: number;
  cells: number;
  areaM2: number;
  rings: number;
  ringsTruncated: boolean;
  boundaryNote: string;
  streamThreshold: number;
};

type SummaryPayload =
  | FillSummary
  | FlowSummary
  | AccumulationSummary
  | StreamsSummary
  | SlopeSummary
  | HydroReportStages
  | WatershedSummaryPayload;

function isOperation(v: string): v is Operation {
  return (OPERATIONS as readonly string[]).includes(v);
}

function strParam(form: FormData, key: string): string | null {
  const raw = form.get(key);
  if (raw === null) return null;
  if (typeof raw !== "string") return `${raw}`;
  const t = raw.trim();
  return t === "" ? null : t;
}

function intParam(form: FormData, key: string): number | null {
  const t = strParam(form, key);
  if (t === null) return null;
  const n = Number(t);
  if (!Number.isFinite(n)) throw new Error(`param "${key}" is not a number: got "${t}"`);
  const i = Math.trunc(n);
  if (i !== n) throw new Error(`param "${key}" must be an integer, got "${t}"`);
  return i;
}

function numParam(form: FormData, key: string): number | null {
  const t = strParam(form, key);
  if (t === null) return null;
  const n = Number(t);
  if (!Number.isFinite(n)) throw new Error(`param "${key}" is not a number: got "${t}"`);
  return n;
}

function gridInfo(grid: HydroGrid) {
  return {
    cols: grid.cols,
    rows: grid.rows,
    cellSizeM: grid.cellSizeM,
    cellSizeXM: grid.cellSizeXM,
    cellSizeYM: grid.cellSizeYM,
    cellSizeSource: grid.cellSizeSource,
    nodata: grid.nodata,
    bbox: grid.bbox,
    bandCount: grid.bandCount,
    crsNote: grid.crsNote,
    unitsNote: grid.unitsNote,
    sourceWidth: grid.sourceWidth,
    sourceHeight: grid.sourceHeight,
  };
}

export async function GET() {
  return Response.json({
    capability: "hydro",
    description: "GeoTIFF DEM D8 hydrology: sink filling, flow directions, flow accumulation, stream network with Strahler order, watershed delineation and Horn slope/aspect",
    method: "POST multipart/form-data",
    fields: {
      file: "GeoTIFF elevation raster (.tif/.tiff/.cog); band 1 is used as elevation",
      operation: "fill | flow | accumulate | streams | watershed | slope | report",
      streamThreshold: "number >= 1, upstream cell count a cell needs to count as a stream; default 200; used by streams, watershed (preview streams) and report",
      outletCol: "integer column of the watershed outlet, required for watershed",
      outletRow: "integer row of the watershed outlet, required for watershed",
      cellSizeOverride: "explicit cell size in meters replacing the bbox-derived value on every operation",
    },
    operations: {
      fill: "priority-flood depression filling with an epsilon staircase; summary has filledCellCount, maxRaiseM, epsilonM, seedCount",
      flow: "D8 steepest descent on the filled surface; summary has terminalCellCount, directionHistogram (0 terminal/nodata, 1..8 = E,SE,S,SW,W,NW,N,NE) and the capped outlet cell list",
      accumulate: "descending-elevation flow accumulation; summary has max, mean and the max cell",
      streams: "cells with accumulation >= threshold plus per-cell Strahler order; summary has count, capped cell list, totalLengthM and Strahler max/per-order counts; carries a PNG preview",
      watershed: "upstream contributing area of outletCol/outletRow; summary has cells, areaM2 and ring counts, boundaryFc carries the rectilinear cell-edge trace GeoJSON; carries a PNG preview",
      slope: "Horn 3x3 slope percent and compass aspect on the original surface; summary has mean/max pct and degrees, the 8-bin aspect histogram and honest edge/nodata cell counts",
      report: "the full chain fill -> flow -> accumulate -> streams -> Strahler -> slope with every stage summary in one response; carries the streams PNG preview",
    },
    limits: {
      maxFileBytes: MAX_FILE_BYTES,
      parseLongEdge: 1024,
      previewLongEdge: 512,
      streamCellCap: STREAM_CELL_CAP,
      boundaryRingCap: BOUNDARY_RING_CAP,
      outletCellCap: OUTLET_CELL_CAP,
      defaultStreamThreshold: DEFAULT_STREAM_THRESHOLD,
    },
    cellModel: "flat-earth meters per degree: 111320*cos(latMid) per degree longitude and 110540 per degree latitude; an explicit cellSizeOverride replaces all three directional values",
    response: "{ ok, operation, grid, summary, previewDataUrl (streams/watershed/report), boundaryFc (watershed), warnings }",
    errors: "HTTP 400 with the verbatim failure message",
  });
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 120, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 120 calls per minute; retry after ${rl.retryAfterSec}s`, { retryAfterSec: rl.retryAfterSec });
  try {
    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return jsonError(400, `expected multipart/form-data with fields "file" (GeoTIFF DEM) and "operation" (fill|flow|accumulate|streams|watershed|slope|report); received content-type ${contentType || "(none)"}`);
    }
    let form: FormData;
    try {
      form = await req.formData();
    } catch (e) {
      return jsonError(400, `multipart body could not be parsed: ${(e as Error).message}`);
    }
    const file = form.get("file");
    if (!(file instanceof File)) {
      return jsonError(400, `field "file" is required and must be a GeoTIFF elevation raster (.tif/.tiff/.cog)`);
    }
    if (file.size === 0) {
      return jsonError(400, `uploaded file is empty (0 bytes); hydrology needs a real GeoTIFF DEM`);
    }
    if (file.size > MAX_FILE_BYTES) {
      return jsonError(400, `uploaded file is ${(file.size / 1048576).toFixed(2)} MB; the limit is 8.00 MB`);
    }
    const opRaw = strParam(form, "operation");
    if (opRaw === null || !isOperation(opRaw)) {
      return jsonError(400, `field "operation" must be one of: ${OPERATIONS.join(", ")}; received ${opRaw === null ? "nothing" : JSON.stringify(opRaw)}`);
    }
    const operation: Operation = opRaw;
    const cellSizeOverride = numParam(form, "cellSizeOverride") ?? undefined;
    const streamThresholdRaw = numParam(form, "streamThreshold");
    const streamThreshold = streamThresholdRaw === null ? DEFAULT_STREAM_THRESHOLD : streamThresholdRaw;

    const buf = Buffer.from(await file.arrayBuffer());
    const parsed = await parseTiffBuffer(buf); // throws verbatim magic/parse errors -> 400 below
    const grid = gridFromParsed(parsed, cellSizeOverride); // throws verbatim on missing bbox or bad override

    const warnings: string[] = [...parsed.warnings];
    if (parsed.bandCount > 1) {
      warnings.push(`raster has ${parsed.bandCount} bands; band 1 is used as elevation`);
    }

    // One chain for every operation: fill -> flow -> accumulate -> streams ->
    // Strahler -> slope. Cheap on the capped parse grid and guarantees that
    // all operations agree on the same conditioning.
    const rep = hydroReport(grid, streamThreshold);

    if (rep.streams.cellsTruncated) {
      warnings.push(`stream cell list truncated to the first ${STREAM_CELL_CAP} of ${rep.streams.count} cells (the count and length are exact)`);
    }
    if (rep.stages.flow.outletsTruncated) {
      warnings.push(`outlet cell list truncated to the first ${OUTLET_CELL_CAP} terminal cells (terminalCellCount is exact)`);
    }

    let summary: SummaryPayload;
    let previewDataUrl: string | null = null;
    let boundaryFc: unknown = null;

    if (operation === "fill") {
      summary = rep.stages.fill;
    } else if (operation === "flow") {
      summary = rep.stages.flow;
    } else if (operation === "accumulate") {
      summary = rep.stages.accumulation;
    } else if (operation === "slope") {
      summary = rep.stages.slope;
    } else if (operation === "streams") {
      summary = rep.stages.streams;
      previewDataUrl = streamOverlayPng(grid, rep.streams.mask, null, null).dataUrl;
    } else if (operation === "report") {
      summary = rep.stages;
      previewDataUrl = streamOverlayPng(grid, rep.streams.mask, null, null).dataUrl;
    } else {
      const outletCol = intParam(form, "outletCol");
      const outletRow = intParam(form, "outletRow");
      if (outletCol === null || outletRow === null) {
        return jsonError(400, `operation "watershed" needs integer outletCol and outletRow fields naming the outlet cell; received outletCol ${JSON.stringify(outletCol)}, outletRow ${JSON.stringify(outletRow)}`);
      }
      const ws = watershed(grid, rep.dirs, outletCol, outletRow); // throws verbatim range/nodata errors
      summary = {
        outletCol: ws.outletCol,
        outletRow: ws.outletRow,
        cells: ws.cells,
        areaM2: ws.areaM2,
        rings: ws.rings,
        ringsTruncated: ws.ringsTruncated,
        boundaryNote: ws.boundaryNote,
        streamThreshold,
      };
      boundaryFc = ws.boundaryFc;
      previewDataUrl = streamOverlayPng(grid, rep.streams.mask, ws.mask, { col: outletCol, row: outletRow }).dataUrl;
      if (ws.ringsTruncated) {
        warnings.push(`watershed boundary rings truncated to the first ${BOUNDARY_RING_CAP} rings (cells and area are still exact)`);
      }
    }

    return Response.json({
      ok: true,
      operation,
      grid: gridInfo(grid),
      summary,
      previewDataUrl,
      ...(boundaryFc !== null ? { boundaryFc } : {}),
      warnings,
    });
  } catch (e) {
    return jsonError(400, e instanceof Error ? e.message : String(e));
  }
}
