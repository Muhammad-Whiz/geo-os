// GEO OS Raster Lab analysis API: runs NDVI, band math, stretches, hillshade,
// histograms and truecolor composition over an uploaded GeoTIFF, plus two-file
// change detection (raw difference and NDVI change). Multipart POST with a
// "file" field plus operation parameters, or "fileA" + "fileB" for the change
// operations; failures come back as HTTP 400 with the verbatim failure line,
// never blanked.
import { jsonError, clientIp, rateLimit } from "@/lib/geoos/http";
import {
  parseTiffBuffer,
  ndvi,
  bandMath,
  stretch,
  hillshade,
  histogram,
  computeStats,
  maskFromNodata,
  decimate,
  grayToRgba,
  bandsToRgba,
  toPreviewPng,
  alignGrids,
  changeDetect,
  ndviChange,
  changeToPng,
  PREVIEW_LONG_EDGE,
  type RasterStats,
  type ParsedRaster,
  type ChangeStats,
  type ChangeClassCounts,
  type ChangeLegend,
} from "@/lib/geoos/raster-analysis";

type BandStats = RasterStats & { band: number };

export const dynamic = "force-dynamic";

const MAX_FILE_BYTES = 8 * 1024 * 1024; // same 8 MB cap as dataset ingest
const OPERATIONS = ["ndvi", "bandmath", "stretch", "hillshade", "histogram", "truecolor", "change", "ndvi-change"] as const;
// the six single-file operations keep their exact historical response shapes;
// "change" and "ndvi-change" are the two-file operations and are dispatched on
// fileA + fileB instead of file.
const SINGLE_FILE_OPERATIONS = ["ndvi", "bandmath", "stretch", "hillshade", "histogram", "truecolor"] as const;
type Operation = (typeof OPERATIONS)[number];

const STRETCH_MODES = ["none", "minmax", "percentile", "equalize"] as const;
type StretchMode = (typeof STRETCH_MODES)[number];

function isOperation(v: string): v is Operation {
  return (OPERATIONS as readonly string[]).includes(v);
}

function isSingleFileOperation(v: string): boolean {
  return (SINGLE_FILE_OPERATIONS as readonly string[]).includes(v);
}

function isTwoFileOperation(v: string): v is "change" | "ndvi-change" {
  return v === "change" || v === "ndvi-change";
}

function isStretchMode(v: string): v is StretchMode {
  return (STRETCH_MODES as readonly string[]).includes(v);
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

function requireBandIndex(form: FormData, parsed: ParsedRaster, defaultIndex: number): number {
  const idx = intParam(form, "bandIndex") ?? defaultIndex;
  if (idx < 1 || idx > parsed.bandCount) {
    throw new Error(`band ${idx} is out of range; this raster has ${parsed.bandCount} band${parsed.bandCount === 1 ? "" : "s"} (bands are 1..${parsed.bandCount})`);
  }
  return idx;
}

function stretchModeParam(form: FormData): StretchMode {
  const t = strParam(form, "mode") ?? "minmax";
  if (!isStretchMode(t)) {
    throw new Error(`stretch mode "${t}" is not one of: ${STRETCH_MODES.join(", ")}`);
  }
  return t;
}

function normalizeLoHi(lo: number, hi: number): { lo: number; hi: number } {
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) return { lo: 0, hi: 1 };
  return { lo, hi };
}

function resolveBand(form: FormData, parsed: ParsedRaster, defaultIndex: number): { band: Float32Array; index: number } {
  const idx = requireBandIndex(form, parsed, defaultIndex);
  return { band: parsed.bands[idx - 1], index: idx };
}

function sampleOf(data: Float32Array, count: number): Array<number | null> {
  const out: Array<number | null> = [];
  for (let i = 0; i < Math.min(count, data.length); i++) {
    const v = data[i];
    out.push(Number.isNaN(v) ? null : v);
  }
  return out;
}

export async function GET() {
  return Response.json({
    app: "raster-lab",
    endpoint: "/api/geoos/raster/analysis",
    method: "POST multipart/form-data with fields: file (GeoTIFF bytes) + operation + params, or fileA + fileB for change operations",
    operations: [
      { id: "ndvi", params: { redBand: "1-based, default 3", nirBand: "1-based, default 4" }, description: "normalized difference vegetation index (nir-red)/(nir+red); requires 4 bands unless redBand/nirBand overrides are given" },
      { id: "bandmath", params: { expression: "e.g. (b4-b3)/(b4+b3); supports + - * / ( ) numbers b1..bN min max clamp" }, description: "per-cell band arithmetic evaluated by a tokenizer and recursive descent parser, no eval; division by zero yields NaN" },
      { id: "stretch", params: { bandIndex: "1-based, default 1", mode: "none | minmax | percentile (2 percent clip) | equalize (256-bin CDF)" }, description: "contrast stretch to 0..255 with the mapping summary returned" },
      { id: "hillshade", params: { bandIndex: "1-based, default 1", azimuth: "0..360 degrees, default 315", altitude: "0..90 degrees, default 45", cellSize: "positive number, default 1" }, description: "Lambertian hillshade with Horn 3x3 gradient, output 0..255" },
      { id: "histogram", params: { bandIndex: "1-based, default 1", bins: "1..1024, default 64" }, description: "bin counts over valid pixels with the value range" },
      { id: "truecolor", params: { rgbBands: "comma list of three 1-based band indices, default 1,2,3" }, description: "RGB composite with per-band minmax normalization; nodata cells transparent" },
    ],
    twoFileOperations: [
      {
        id: "change",
        params: { fileA: "before-date GeoTIFF bytes", fileB: "after-date GeoTIFF bytes", bandA: "1-based band in fileA, default 1", bandB: "1-based band in fileB, default 1", gainThreshold: "absolute, >= 0, default 0", lossThreshold: "absolute, >= 0, default 0" },
        description: "bi-temporal difference (after minus before) on one band per file; nodata from either side is masked (union); cells classify gain/loss/stable at the thresholds; grids must align (equal dims, or the larger grid is nearest-sampled down with a warning; bboxes must match within 0.001, no warping)",
      },
      {
        id: "ndvi-change",
        params: { fileA: "before-date GeoTIFF bytes", fileB: "after-date GeoTIFF bytes", redBand: "1-based, default 3, applies to both files", nirBand: "1-based, default 4, applies to both files", gainThreshold: "default 0.05", lossThreshold: "default 0.05" },
        description: "NDVI change: NDVI is computed on both files with the same band overrides, the grids are aligned, the NDVI difference (after minus before) is classified gain/loss/stable; a verbatim error names the file if either raster lacks the band",
      },
    ],
    limits: {
      maxFileBytes: MAX_FILE_BYTES,
      maxParseLongEdge: 1024,
      maxPreviewLongEdge: PREVIEW_LONG_EDGE,
    },
    errors: "HTTP 400 carries the verbatim failure message; nothing is silently blanked",
  });
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const rl = rateLimit(ip, 120, 60_000);
  if (!rl.ok) return jsonError(429, `rate limit: 120 analysis runs per minute; retry after ${rl.retryAfterSec}s`);
  let form: FormData;
  try {
    form = await req.formData();
  } catch (e) {
    return jsonError(400, `multipart form parse failed: ${(e as Error).message}`);
  }
  try {
    const opRaw = strParam(form, "operation");

    // Two-file change detection ("change", "ndvi-change"): dispatched on
    // fileA + fileB and returned early with its own response shape. Every
    // single-file operation below keeps its exact historical order of checks
    // (file field first, then operation) and response shape.
    if (opRaw !== null && isTwoFileOperation(opRaw)) {
      const fileA = form.get("fileA");
      if (!(fileA instanceof File)) {
        return jsonError(400, `two-file change operations need two rasters: multipart field "fileA" (the before date) is required and must be the GeoTIFF bytes; got ${fileA === null ? "nothing" : "a non-file field"}`);
      }
      const fileB = form.get("fileB");
      if (!(fileB instanceof File)) {
        return jsonError(400, `two-file change operations need two rasters: multipart field "fileB" (the after date) is required and must be the GeoTIFF bytes; got ${fileB === null ? "nothing" : "a non-file field"}`);
      }
      const bufA = Buffer.from(await fileA.arrayBuffer());
      const bufB = Buffer.from(await fileB.arrayBuffer());
      if (bufA.length > MAX_FILE_BYTES) {
        return jsonError(413, `fileA is ${(bufA.length / 1048576).toFixed(2)} MB; the limit is 8.00 MB`);
      }
      if (bufB.length > MAX_FILE_BYTES) {
        return jsonError(413, `fileB is ${(bufB.length / 1048576).toFixed(2)} MB; the limit is 8.00 MB`);
      }
      if (bufA.length === 0) return jsonError(400, "uploaded fileA is empty (0 bytes); geotiff analysis needs real pixels");
      if (bufB.length === 0) return jsonError(400, "uploaded fileB is empty (0 bytes); geotiff analysis needs real pixels");
      const parsedA = await parseTiffBuffer(bufA);
      const parsedB = await parseTiffBuffer(bufB);
      const warnings: string[] = [...parsedA.warnings, ...parsedB.warnings];
      const gainThreshold = numParam(form, "gainThreshold") ?? (opRaw === "ndvi-change" ? 0.05 : 0);
      const lossThreshold = numParam(form, "lossThreshold") ?? (opRaw === "ndvi-change" ? 0.05 : 0);

      let difference: Float32Array;
      let classMap: Uint8Array;
      let stats: ChangeStats;
      let classCounts: ChangeClassCounts;
      let mapping: Record<string, unknown>;
      let width: number;
      let height: number;
      let bbox: [number, number, number, number] | null;
      let aligned: boolean;

      if (opRaw === "change") {
        const bandAIdx = intParam(form, "bandA") ?? 1;
        if (bandAIdx < 1 || bandAIdx > parsedA.bandCount) {
          throw new Error(`file A (before): band ${bandAIdx} is out of range; this raster has ${parsedA.bandCount} band${parsedA.bandCount === 1 ? "" : "s"} (bands are 1..${parsedA.bandCount})`);
        }
        const bandBIdx = intParam(form, "bandB") ?? 1;
        if (bandBIdx < 1 || bandBIdx > parsedB.bandCount) {
          throw new Error(`file B (after): band ${bandBIdx} is out of range; this raster has ${parsedB.bandCount} band${parsedB.bandCount === 1 ? "" : "s"} (bands are 1..${parsedB.bandCount})`);
        }
        const alignResult = alignGrids(
          { data: parsedA.bands[bandAIdx - 1], width: parsedA.width, height: parsedA.height, bbox: parsedA.bbox, label: "file A (before)" },
          { data: parsedB.bands[bandBIdx - 1], width: parsedB.width, height: parsedB.height, bbox: parsedB.bbox, label: "file B (after)" },
        );
        const det = changeDetect(alignResult.a.data, alignResult.b.data, {
          nodataA: parsedA.nodata,
          nodataB: parsedB.nodata,
          gainThreshold,
          lossThreshold,
        });
        difference = det.difference;
        classMap = det.classMap;
        stats = det.stats;
        classCounts = det.classCounts;
        mapping = {
          formula: "difference = after - before (file B minus file A)",
          bandA: bandAIdx,
          bandB: bandBIdx,
          gainThreshold: det.gainThreshold,
          lossThreshold: det.lossThreshold,
          nodataA: parsedA.nodata,
          nodataB: parsedB.nodata,
          fileA: fileA.name,
          fileB: fileB.name,
        };
        width = alignResult.width;
        height = alignResult.height;
        bbox = alignResult.a.bbox ?? alignResult.b.bbox;
        aligned = alignResult.aligned;
        warnings.push(...alignResult.warnings);
      } else {
        // ndvi-change
        const redBand = intParam(form, "redBand") ?? undefined;
        const nirBand = intParam(form, "nirBand") ?? undefined;
        const result = ndviChange(parsedA, parsedB, { redBand, nirBand, gainThreshold, lossThreshold });
        difference = result.difference;
        classMap = result.classMap;
        stats = result.stats;
        classCounts = result.classCounts;
        mapping = {
          formula: "NDVI = (nir - red) / (nir + red) per file; difference = after NDVI - before NDVI",
          redBand: result.redBandA,
          nirBand: result.nirBandA,
          redBandB: result.redBandB,
          nirBandB: result.nirBandB,
          gainThreshold: result.gainThreshold,
          lossThreshold: result.lossThreshold,
          fileA: fileA.name,
          fileB: fileB.name,
        };
        width = result.width;
        height = result.height;
        bbox = result.bbox;
        aligned = result.aligned;
        warnings.push(...result.warnings);
      }

      const diffPng = changeToPng({ kind: "difference", difference, classMap, width, height });
      const classPng = changeToPng({ kind: "classes", classMap, width, height });
      return Response.json({
        operation: opRaw,
        aligned,
        width,
        height,
        bbox,
        crsNote: `${parsedA.crsNote} | ${parsedB.crsNote}`,
        fileA: { name: fileA.name, bytes: bufA.length },
        fileB: { name: fileB.name, bytes: bufB.length },
        stats,
        classCounts,
        mapping,
        previewDataUrl: diffPng.dataUrl,
        classMapDataUrl: classPng.dataUrl,
        legend: diffPng.legend,
        warnings,
      });
    }

    const file = form.get("file");
    if (!(file instanceof File)) {
      return jsonError(400, `multipart field "file" is required and must be the GeoTIFF bytes; got ${file === null ? "nothing" : "a non-file field"}`);
    }
    if (opRaw === null) return jsonError(400, "operation is required; one of ndvi, bandmath, stretch, hillshade, histogram, truecolor, change, ndvi-change (change operations need fileA and fileB)");
    if (!isOperation(opRaw) || !isSingleFileOperation(opRaw)) {
      return jsonError(400, `operation "${opRaw}" is not one of: ${OPERATIONS.join(", ")}`);
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.length > MAX_FILE_BYTES) {
      return jsonError(413, `file is ${(bytes.length / 1048576).toFixed(2)} MB; the limit is 8.00 MB`);
    }
    if (bytes.length === 0) return jsonError(400, "uploaded file is empty (0 bytes); geotiff analysis needs real pixels");

    const parsed = await parseTiffBuffer(bytes);
    const warnings: string[] = [...parsed.warnings];
    let stats: RasterStats | BandStats[];
    let histogramOut: { bins: number[]; min: number; max: number; validCount: number; nodataCount: number } | null = null;
    let mapping: Record<string, unknown> | null = null;
    let sample: { first: number; values: Array<number | null>; note: string } | null = null;
    let previewRgba: Uint8Array | null = null;
    let previewW = parsed.width;
    let previewH = parsed.height;

    if (opRaw === "ndvi") {
      const redBand = intParam(form, "redBand") ?? undefined;
      const nirBand = intParam(form, "nirBand") ?? undefined;
      const result = ndvi(parsed.bands, { redBand, nirBand, nodata: parsed.nodata });
      stats = result.stats;
      mapping = { redBand: result.redBand, nirBand: result.nirBand, formula: "(nir - red) / (nir + red)" };
      sample = { first: 0, values: sampleOf(result.data, 20), note: "first 20 cells of the result Float32Array in row-major order; null marks a NaN cell" };
      const dec = decimate(result.data, maskFromNodata(result.data, null), parsed.width, parsed.height, PREVIEW_LONG_EDGE);
      previewRgba = grayToRgba(dec.data, dec.mask, dec.width, dec.height);
      previewW = dec.width;
      previewH = dec.height;
    } else if (opRaw === "bandmath") {
      const expression = strParam(form, "expression");
      if (expression === null) {
        return jsonError(400, "bandmath needs an expression param, e.g. expression=(b4-b3)/(b4+b3)");
      }
      const result = bandMath(parsed.bands, expression, parsed.nodata);
      stats = result.stats;
      mapping = { expression: result.expression, bandCount: parsed.bandCount };
      sample = { first: 0, values: sampleOf(result.data, 20), note: "first 20 cells of the result Float32Array in row-major order; null marks a NaN cell" };
      const dec = decimate(result.data, maskFromNodata(result.data, null), parsed.width, parsed.height, PREVIEW_LONG_EDGE);
      previewRgba = grayToRgba(dec.data, dec.mask, dec.width, dec.height);
      previewW = dec.width;
      previewH = dec.height;
    } else if (opRaw === "stretch") {
      const { band, index } = resolveBand(form, parsed, 1);
      const mode = stretchModeParam(form);
      const result = stretch(band, mode, parsed.nodata);
      stats = result.stats;
      mapping = { bandIndex: index, ...result.summary };
      warnings.push(...result.warnings);
      const dec = decimate(result.data, result.mask, parsed.width, parsed.height, PREVIEW_LONG_EDGE);
      previewRgba = grayToRgba(dec.data, dec.mask, dec.width, dec.height);
      previewW = dec.width;
      previewH = dec.height;
    } else if (opRaw === "hillshade") {
      const { band, index } = resolveBand(form, parsed, 1);
      const azimuth = numParam(form, "azimuth") ?? 315;
      const altitude = numParam(form, "altitude") ?? 45;
      const cellSize = numParam(form, "cellSize") ?? 1;
      const result = hillshade(band, parsed.width, parsed.height, cellSize, azimuth, altitude, parsed.nodata);
      stats = result.stats;
      mapping = { bandIndex: index, ...result.summary };
      warnings.push(...result.warnings);
      const dec = decimate(result.data, result.mask, parsed.width, parsed.height, PREVIEW_LONG_EDGE);
      previewRgba = grayToRgba(dec.data, dec.mask, dec.width, dec.height);
      previewW = dec.width;
      previewH = dec.height;
    } else if (opRaw === "histogram") {
      const { band, index } = resolveBand(form, parsed, 1);
      const bins = intParam(form, "bins") ?? 64;
      histogramOut = histogram(band, parsed.nodata, bins);
      stats = computeStats(band, parsed.nodata);
      mapping = { bandIndex: index, bins: histogramOut.bins.length };
      const mask = maskFromNodata(band, parsed.nodata);
      const dec = decimate(band, mask, parsed.width, parsed.height, PREVIEW_LONG_EDGE);
      previewRgba = grayToRgba(dec.data, dec.mask, dec.width, dec.height);
      previewW = dec.width;
      previewH = dec.height;
    } else {
      // truecolor
      const rgbRaw = strParam(form, "rgbBands") ?? "1,2,3";
      const parts = rgbRaw.split(",").map((s) => s.trim()).filter((s) => s !== "");
      if (parts.length !== 3) {
        return jsonError(400, `rgbBands must be exactly three comma separated 1-based band indices, got "${rgbRaw}"`);
      }
      const idxs = parts.map((s) => {
        const n = Number(s);
        if (!Number.isInteger(n)) throw new Error(`rgbBands entries must be integers, got "${s}" in "${rgbRaw}"`);
        return n;
      });
      for (const n of idxs) {
        if (n < 1 || n > parsed.bandCount) {
          throw new Error(`rgbBands index ${n} is out of range; this raster has ${parsed.bandCount} band${parsed.bandCount === 1 ? "" : "s"} (bands are 1..${parsed.bandCount})`);
        }
      }
      const channels: { data: Float32Array | Uint8Array; lo: number; hi: number }[] = [];
      const perBand: BandStats[] = [];
      const mask = new Uint8Array(parsed.width * parsed.height).fill(1);
      for (const n of idxs) {
        const band = parsed.bands[n - 1];
        const st = computeStats(band, parsed.nodata);
        perBand.push({ band: n, ...st });
        const { lo, hi } = normalizeLoHi(st.min, st.max);
        channels.push({ data: band, lo, hi });
        const bm = maskFromNodata(band, parsed.nodata);
        for (let i = 0; i < mask.length; i++) if (bm[i] === 0) mask[i] = 0;
      }
      stats = perBand;
      mapping = { rgbBands: idxs, normalization: "per band minmax over valid pixels" };
      const decChannels = channels.map((ch) => {
        const dec = decimate(ch.data, null, parsed.width, parsed.height, PREVIEW_LONG_EDGE);
        return { data: dec.data, lo: ch.lo, hi: ch.hi };
      });
      const decMask = decimate(mask, null, parsed.width, parsed.height, PREVIEW_LONG_EDGE);
      previewRgba = bandsToRgba(decChannels, decMask.mask, decMask.width, decMask.height);
      previewW = decMask.width;
      previewH = decMask.height;
    }

    const previewDataUrl = previewRgba ? toPreviewPng(previewRgba, previewW, previewH) : null;
    const payload: Record<string, unknown> = {
      operation: opRaw,
      width: parsed.width,
      height: parsed.height,
      bandCount: parsed.bandCount,
      nodata: parsed.nodata,
      bbox: parsed.bbox,
      crsNote: parsed.crsNote,
      stats,
      mapping,
      previewDataUrl,
      warnings,
    };
    if (histogramOut) payload.histogram = histogramOut;
    if (sample) payload.sample = sample;
    return Response.json(payload);
  } catch (e) {
    // validation, parse and operation failures are user errors: 400 verbatim
    return jsonError(400, e instanceof Error ? e.message : String(e));
  }
}
