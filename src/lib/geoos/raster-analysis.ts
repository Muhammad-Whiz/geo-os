// GEO OS raster analysis: pure functions over parsed GeoTIFF pixels.
// NDVI, safe band math (no eval), contrast stretches, Lambertian hillshade,
// histograms and PNG preview encoding. Every failure is thrown with a
// verbatim message that the API surfaces unchanged; nothing is silently
// blanked. Self-contained on purpose: it must not import raster-drivers.
import { fromArrayBuffer } from "geotiff";
import { PNG } from "pngjs";

export const MAX_PARSE_LONG_EDGE = 1024;
export const PREVIEW_LONG_EDGE = 512;

export type RasterStats = {
  min: number;
  max: number;
  mean: number;
  validCount: number;
  nodataCount: number;
};

export type ParsedRaster = {
  width: number;
  height: number;
  bandCount: number;
  bands: Float32Array[];
  nodata: number | null;
  bbox: [number, number, number, number] | null;
  crsNote: string;
  warnings: string[];
};

export type NdviResult = { data: Float32Array; stats: RasterStats; redBand: number; nirBand: number };

export type BandMathResult = { data: Float32Array; stats: RasterStats; expression: string };

export type StretchSummary = {
  mode: "none" | "minmax" | "percentile" | "equalize";
  lo: number;
  hi: number;
  cdfBins?: number[];
  clipPercent?: number;
};

export type StretchResult = {
  data: Uint8Array;
  mask: Uint8Array; // 1 = valid source pixel, 0 = nodata or NaN
  summary: StretchSummary;
  stats: RasterStats;
  warnings: string[];
};

export type HillshadeResult = {
  data: Uint8Array;
  mask: Uint8Array;
  summary: { azimuthDeg: number; altitudeDeg: number; cellSize: number; algorithm: string };
  stats: RasterStats;
  warnings: string[];
};

export type HistogramResult = { bins: number[]; min: number; max: number; validCount: number; nodataCount: number };

// ---------------------------------------------------------------- parsing

function tiffMagic(buf: Buffer): boolean {
  if (buf.length < 8) return false;
  const little = buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00;
  const big = buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a;
  return little || big;
}

export function tiffMagicError(buf: Buffer): string {
  const head = Array.from(buf.subarray(0, Math.min(4, buf.length)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join(" ");
  return `not a TIFF: the first 4 bytes ${head} are not II*\\0 or MM\\0*; geotiff analysis needs a real GeoTIFF`;
}

function toFloat32(src: ArrayLike<number>): Float32Array {
  return Float32Array.from(src);
}

export async function parseTiffBuffer(buf: Buffer): Promise<ParsedRaster> {
  if (!tiffMagic(buf)) throw new Error(tiffMagicError(buf));
  let tiff;
  try {
    tiff = await fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
  } catch (e) {
    throw new Error(`GeoTIFF parse failed: ${(e as Error).message}`);
  }
  const imageCount = await tiff.getImageCount();
  if (imageCount < 1) throw new Error("GeoTIFF contains no image");
  const base = await tiff.getImage();
  const srcW = base.getWidth();
  const srcH = base.getHeight();
  if (!srcW || !srcH) throw new Error(`GeoTIFF image has invalid dimensions ${srcW}x${srcH}`);

  let nodata: number | null = null;
  try { nodata = base.getGDALNoData(); } catch { nodata = null; }
  if (nodata !== null && !Number.isFinite(nodata)) nodata = null;

  const warnings: string[] = [];
  if (imageCount > 1) {
    warnings.push(`file has ${imageCount} images (overviews); analysis reads the base (first) image only`);
  }

  const longEdge = Math.max(srcW, srcH);
  const scale = Math.min(1, MAX_PARSE_LONG_EDGE / longEdge);
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));
  let rasters;
  try {
    if (scale < 1) {
      warnings.push(`source ${srcW}x${srcH} exceeds the ${MAX_PARSE_LONG_EDGE}px long edge cap; analysis runs on a ${width}x${height} bilinear-resampled copy, not every full-resolution pixel`);
      rasters = await base.readRasters({ width, height, resampleMethod: "bilinear" });
    } else {
      rasters = await base.readRasters();
    }
  } catch (e) {
    throw new Error(`raster read failed: ${(e as Error).message}`);
  }
  const bandList: ArrayLike<number>[] = Array.isArray(rasters)
    ? (rasters as unknown as ArrayLike<number>[])
    : [rasters as unknown as ArrayLike<number>];
  if (!bandList.length || !bandList[0] || bandList[0].length === 0) {
    throw new Error("raster read returned zero samples");
  }
  const bands = bandList.map((b) => toFloat32(b));

  const geoKeys = (base.getGeoKeys() ?? {}) as Record<string, string | number>;
  const modelType = Number(geoKeys.GTModelTypeGeoKey ?? 0);
  const geographicType = geoKeys.GeographicTypeGeoKey != null ? Number(geoKeys.GeographicTypeGeoKey) : null;
  const projectedType = geoKeys.ProjectedCSTypeGeoKey != null ? Number(geoKeys.ProjectedCSTypeGeoKey) : null;
  const citation = (geoKeys.GeogCitationGeoKey ?? geoKeys.PCSCitationGeoKey ?? null) as string | null;
  let epsg: number | null = null;
  if (modelType === 2 && geographicType && geographicType !== 32767) epsg = geographicType;
  if (modelType === 1 && projectedType && projectedType !== 32767) epsg = projectedType;
  let crsNote: string;
  if (epsg !== null) crsNote = `EPSG:${epsg}${citation ? ` (${citation})` : ""}, GTModelType ${modelType}`;
  else if (modelType !== 0) crsNote = `CRS geokeys present but unresolved (GTModelType ${modelType}); pixels have no confirmed earth reference`;
  else crsNote = "no CRS geokeys present; pixels have no earth reference";

  let bbox: [number, number, number, number] | null = null;
  try {
    const b = base.getBoundingBox();
    if (b && b.every((v: number) => Number.isFinite(v))) bbox = [b[0], b[1], b[2], b[3]];
  } catch {
    bbox = null;
  }

  return { width, height, bandCount: bands.length, bands, nodata, bbox, crsNote, warnings };
}

// ---------------------------------------------------------------- stats

export function computeStats(data: Float32Array | Uint8Array, nodata: number | null): RasterStats {
  let lo = Infinity;
  let hi = -Infinity;
  let sum = 0;
  let valid = 0;
  let nodataCount = 0;
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    if (Number.isNaN(v) || (nodata !== null && v === nodata)) { nodataCount++; continue; }
    if (v < lo) lo = v;
    if (v > hi) hi = v;
    sum += v;
    valid++;
  }
  if (valid === 0) return { min: 0, max: 0, mean: 0, validCount: 0, nodataCount };
  return { min: lo, max: hi, mean: sum / valid, validCount: valid, nodataCount };
}

export function computeStatsMasked(data: Float32Array | Uint8Array, mask: Uint8Array): RasterStats {
  let lo = Infinity;
  let hi = -Infinity;
  let sum = 0;
  let valid = 0;
  let masked = 0;
  for (let i = 0; i < data.length; i++) {
    if (mask[i] === 0) { masked++; continue; }
    const v = data[i];
    if (Number.isNaN(v)) { masked++; continue; }
    if (v < lo) lo = v;
    if (v > hi) hi = v;
    sum += v;
    valid++;
  }
  if (valid === 0) return { min: 0, max: 0, mean: 0, validCount: 0, nodataCount: masked };
  return { min: lo, max: hi, mean: sum / valid, validCount: valid, nodataCount: masked };
}

export function maskFromNodata(data: Float32Array, nodata: number | null): Uint8Array {
  const mask = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) {
    const v = data[i];
    mask[i] = Number.isNaN(v) || (nodata !== null && v === nodata) ? 0 : 1;
  }
  return mask;
}

// ---------------------------------------------------------------- ndvi

export function ndvi(
  bands: Float32Array[],
  opts: { redBand?: number; nirBand?: number; nodata?: number | null } = {},
): NdviResult {
  const bandCount = bands.length;
  const redN = opts.redBand ?? 3;
  const nirN = opts.nirBand ?? 4;
  const bandWord = `${bandCount} band${bandCount === 1 ? "" : "s"}`;
  if (opts.redBand === undefined && opts.nirBand === undefined && bandCount < 4) {
    throw new Error(`NDVI requires at least 4 bands (band 3 red, band 4 NIR); this raster has ${bandWord}`);
  }
  if (redN < 1 || redN > bandCount) {
    throw new Error(`NDVI red band ${redN} is out of range; this raster has ${bandWord} (bands are 1..${bandCount})`);
  }
  if (nirN < 1 || nirN > bandCount) {
    throw new Error(`NDVI NIR band ${nirN} is out of range; this raster has ${bandWord} (bands are 1..${bandCount})`);
  }
  const red = bands[redN - 1];
  const nir = bands[nirN - 1];
  const nodata = opts.nodata ?? null;
  const len = Math.min(red.length, nir.length);
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const r = red[i];
    const n = nir[i];
    if (Number.isNaN(r) || Number.isNaN(n) || (nodata !== null && (r === nodata || n === nodata))) {
      out[i] = NaN;
      continue;
    }
    const denom = n + r;
    out[i] = denom === 0 ? NaN : (n - r) / denom;
  }
  return { data: out, stats: computeStats(out, null), redBand: redN, nirBand: nirN };
}

// ---------------------------------------------------------------- band math

type MathNode =
  | { kind: "num"; v: number }
  | { kind: "band"; idx: number }
  | { kind: "neg"; child: MathNode }
  | { kind: "bin"; op: "+" | "-" | "*" | "/"; l: MathNode; r: MathNode }
  | { kind: "call"; fn: "min" | "max" | "clamp"; args: MathNode[] };

type Token = { t: "num" | "name" | "op"; v: string; num: number; pos: number };

function tokenize(expr: string, bandCount: number): Token[] {
  const toks: Token[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i];
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") { i++; continue; }
    if (ch >= "0" && ch <= "9") {
      const start = i;
      while (i < expr.length && ((expr[i] >= "0" && expr[i] <= "9") || expr[i] === ".")) i++;
      if (i < expr.length && (expr[i] === "e" || expr[i] === "E")) {
        i++;
        if (i < expr.length && (expr[i] === "+" || expr[i] === "-")) i++;
        while (i < expr.length && expr[i] >= "0" && expr[i] <= "9") i++;
      }
      const text = expr.slice(start, i);
      const num = Number(text);
      if (!Number.isFinite(num)) throw new Error(`band math: '${text}' at position ${start} is not a valid number`);
      toks.push({ t: "num", v: text, num, pos: start });
      continue;
    }
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z")) {
      const start = i;
      while (i < expr.length && ((expr[i] >= "a" && expr[i] <= "z") || (expr[i] >= "A" && expr[i] <= "Z") || (expr[i] >= "0" && expr[i] <= "9"))) i++;
      toks.push({ t: "name", v: expr.slice(start, i), num: 0, pos: start });
      continue;
    }
    if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "(" || ch === ")" || ch === ",") {
      toks.push({ t: "op", v: ch, num: 0, pos: i });
      i++;
      continue;
    }
    throw new Error(`band math: unexpected character '${ch}' at position ${i}; allowed: numbers, + - * / ( ) , band refs b1..b${bandCount}, functions min max clamp`);
  }
  return toks;
}

function parseExpression(expr: string, bandCount: number): MathNode {
  if (!expr.trim()) {
    throw new Error("band math: expression is empty; provide something like (b4-b3)/(b4+b3) or b1*2+b2");
  }
  const toks = tokenize(expr, bandCount);
  let p = 0;
  const peek = (): Token | null => (p < toks.length ? toks[p] : null);
  const eatOp = (...vals: string[]): Token | null => {
    const t = peek();
    if (t && t.t === "op" && vals.includes(t.v)) { p++; return t; }
    return null;
  };

  function parsePrimary(): MathNode {
    const t = peek();
    if (!t) throw new Error("band math: expression ended unexpectedly; expected a number, band ref, function or '('");
    if (t.t === "num") { p++; return { kind: "num", v: t.num }; }
    if (t.t === "op" && t.v === "(") {
      p++;
      const inner = parseSum();
      const close = peek();
      if (!close || close.t !== "op" || close.v !== ")") {
        throw new Error(`band math: expected ')' to match the '(' at position ${t.pos}`);
      }
      p++;
      return inner;
    }
    if (t.t === "name") {
      p++;
      const name = t.v;
      const lower = name.toLowerCase();
      if (lower === "min" || lower === "max" || lower === "clamp") {
        const open = peek();
        if (!open || open.t !== "op" || open.v !== "(") {
          throw new Error(`band math: '${name}' is a function and needs '(' at position ${t.pos}, e.g. ${lower}(a, b)`);
        }
        p++;
        const args: MathNode[] = [parseSum()];
        while (eatOp(",")) args.push(parseSum());
        const close = peek();
        if (!close || close.t !== "op" || close.v !== ")") {
          throw new Error(`band math: expected ')' to close ${name}( at position ${t.pos}`);
        }
        p++;
        const need: number = lower === "clamp" ? 3 : 2;
        if (args.length !== need) {
          throw new Error(`band math: ${lower} expects ${need} argument${need === 1 ? "" : "s"}, got ${args.length}`);
        }
        return { kind: "call", fn: lower, args };
      }
      const bm = /^b(\d+)$/.exec(lower);
      if (bm) {
        const idx = Number(bm[1]);
        if (idx === 0) throw new Error(`band math: band references start at b1; b0 is not valid`);
        if (idx > bandCount) {
          throw new Error(`band math: band reference b${idx} exceeds band count ${bandCount}; bands are b1..b${bandCount}`);
        }
        return { kind: "band", idx: idx - 1 };
      }
      throw new Error(`band math: unknown name '${name}' at position ${t.pos}; band refs are b1..b${bandCount}, functions are min max clamp`);
    }
    if (t.t === "op" && t.v === ")") {
      throw new Error(`band math: unexpected ')' at position ${t.pos}`);
    }
    throw new Error(`band math: unexpected token '${t.v}' at position ${t.pos}`);
  }

  function parseUnary(): MathNode {
    const minus = eatOp("-");
    if (minus) return { kind: "neg", child: parseUnary() };
    const plus = eatOp("+");
    if (plus) return parseUnary();
    return parsePrimary();
  }

  function parseProduct(): MathNode {
    let l = parseUnary();
    for (;;) {
      const op = eatOp("*", "/");
      if (!op) break;
      const r = parseUnary();
      l = { kind: "bin", op: op.v as "*" | "/", l, r };
    }
    return l;
  }

  function parseSum(): MathNode {
    let l = parseProduct();
    for (;;) {
      const op = eatOp("+", "-");
      if (!op) break;
      const r = parseProduct();
      l = { kind: "bin", op: op.v as "+" | "-", l, r };
    }
    return l;
  }

  const root = parseSum();
  const extra = peek();
  if (extra) throw new Error(`band math: unexpected '${extra.v}' after the expression at position ${extra.pos}; check for missing operators or stray tokens`);
  return root;
}

function evalNode(node: MathNode, i: number, bands: Float32Array[], nodata: number | null): number {
  switch (node.kind) {
    case "num":
      return node.v;
    case "band": {
      const v = bands[node.idx][i];
      if (nodata !== null && v === nodata) return NaN;
      return v;
    }
    case "neg":
      return -evalNode(node.child, i, bands, nodata);
    case "bin": {
      const l = evalNode(node.l, i, bands, nodata);
      const r = evalNode(node.r, i, bands, nodata);
      switch (node.op) {
        case "+": return l + r;
        case "-": return l - r;
        case "*": return l * r;
        case "/": return r === 0 ? NaN : l / r;
      }
      break;
    }
    case "call": {
      const a = evalNode(node.args[0], i, bands, nodata);
      if (node.fn === "min") return Math.min(a, evalNode(node.args[1], i, bands, nodata));
      if (node.fn === "max") return Math.max(a, evalNode(node.args[1], i, bands, nodata));
      const lo = evalNode(node.args[1], i, bands, nodata);
      const hi = evalNode(node.args[2], i, bands, nodata);
      const v = a;
      if (v < lo) return lo;
      if (v > hi) return hi;
      return v;
    }
  }
  return NaN;
}

export function bandMath(bands: Float32Array[], expr: string, nodata?: number | null): BandMathResult {
  const nod = nodata ?? null;
  const root = parseExpression(expr, bands.length);
  const len = bands[0].length;
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) out[i] = evalNode(root, i, bands, nod);
  return { data: out, stats: computeStats(out, null), expression: expr };
}

// ---------------------------------------------------------------- stretch

function validSortedValues(band: Float32Array, nodata: number | null): Float64Array {
  const vals: number[] = [];
  for (let i = 0; i < band.length; i++) {
    const v = band[i];
    if (Number.isNaN(v) || (nodata !== null && v === nodata)) continue;
    vals.push(v);
  }
  const arr = Float64Array.from(vals);
  arr.sort();
  return arr;
}

export function stretch(
  band: Float32Array,
  mode: "none" | "minmax" | "percentile" | "equalize",
  nodata: number | null,
): StretchResult {
  const out = new Uint8Array(band.length);
  const mask = maskFromNodata(band, nodata);
  const warnings: string[] = [];
  let summary: StretchSummary;

  if (mode === "none") {
    for (let i = 0; i < band.length; i++) {
      if (mask[i] === 0) { out[i] = 0; continue; }
      const v = band[i];
      out[i] = v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
    }
    summary = { mode, lo: 0, hi: 255 };
  } else if (mode === "minmax") {
    const st = computeStats(band, nodata);
    if (st.validCount === 0) throw new Error("stretch minmax: the band has no valid pixels, nothing to stretch");
    let lo = st.min;
    let hi = st.max;
    if (hi <= lo) {
      warnings.push(`band is constant (${lo}); minmax stretch is degenerate, all valid pixels map to 0`);
      out.fill(0);
      summary = { mode, lo, hi };
    } else {
      const span = hi - lo;
      for (let i = 0; i < band.length; i++) {
        if (mask[i] === 0) { out[i] = 0; continue; }
        out[i] = Math.max(0, Math.min(255, Math.round(((band[i] - lo) / span) * 255)));
      }
      summary = { mode, lo, hi };
    }
  } else if (mode === "percentile") {
    const sorted = validSortedValues(band, nodata);
    if (sorted.length === 0) throw new Error("stretch percentile: the band has no valid pixels, nothing to stretch");
    const loIdx = Math.floor(0.02 * (sorted.length - 1));
    const hiIdx = Math.ceil(0.98 * (sorted.length - 1));
    let lo = sorted[loIdx];
    let hi = sorted[hiIdx];
    if (hi <= lo) {
      warnings.push(`2 percent clip collapsed to a single value (${lo}); falling back to the full minmax range`);
      lo = sorted[0];
      hi = sorted[sorted.length - 1];
    }
    if (hi <= lo) {
      warnings.push(`band is constant (${lo}); percentile stretch is degenerate, all valid pixels map to 0`);
      out.fill(0);
      summary = { mode, lo, hi, clipPercent: 2 };
    } else {
      const span = hi - lo;
      for (let i = 0; i < band.length; i++) {
        if (mask[i] === 0) { out[i] = 0; continue; }
        out[i] = Math.max(0, Math.min(255, Math.round(((band[i] - lo) / span) * 255)));
      }
      summary = { mode, lo, hi, clipPercent: 2 };
    }
  } else {
    // equalize: 256-bin histogram CDF over the valid value range
    const st = computeStats(band, nodata);
    if (st.validCount === 0) throw new Error("stretch equalize: the band has no valid pixels, nothing to equalize");
    const lo = st.min;
    const hi = st.max;
    if (hi <= lo) {
      warnings.push(`band is constant (${lo}); equalization is degenerate, all valid pixels map to 0`);
      out.fill(0);
      summary = { mode, lo, hi, cdfBins: new Array<number>(256).fill(0) };
    } else {
      const hist = new Float64Array(256);
      for (let i = 0; i < band.length; i++) {
        if (mask[i] === 0) continue;
        let bin = Math.floor(((band[i] - lo) / (hi - lo)) * 256);
        if (bin < 0) bin = 0;
        if (bin > 255) bin = 255;
        hist[bin] += 1;
      }
      const cdf = new Float64Array(256);
      let acc = 0;
      for (let b = 0; b < 256; b++) { acc += hist[b]; cdf[b] = acc; }
      const cdfBins: number[] = new Array<number>(256);
      for (let b = 0; b < 256; b++) cdfBins[b] = cdf[b] / st.validCount;
      for (let i = 0; i < band.length; i++) {
        if (mask[i] === 0) { out[i] = 0; continue; }
        let bin = Math.floor(((band[i] - lo) / (hi - lo)) * 256);
        if (bin < 0) bin = 0;
        if (bin > 255) bin = 255;
        out[i] = Math.max(0, Math.min(255, Math.round((255 * cdf[bin]) / st.validCount)));
      }
      summary = { mode, lo, hi, cdfBins };
    }
  }

  return { data: out, mask, summary, stats: computeStatsMasked(out, mask), warnings };
}

// ---------------------------------------------------------------- hillshade

export function hillshade(
  band: Float32Array,
  width: number,
  height: number,
  cellSize: number,
  azimuthDeg: number,
  altitudeDeg: number,
  nodata: number | null,
): HillshadeResult {
  if (!Number.isFinite(cellSize) || cellSize <= 0) {
    throw new Error(`hillshade: cellSize must be a positive number, got ${cellSize}`);
  }
  if (!Number.isFinite(azimuthDeg) || azimuthDeg < 0 || azimuthDeg > 360) {
    throw new Error(`hillshade: azimuth must be a number in [0, 360] degrees, got ${azimuthDeg}`);
  }
  if (!Number.isFinite(altitudeDeg) || altitudeDeg < 0 || altitudeDeg > 90) {
    throw new Error(`hillshade: altitude must be a number in [0, 90] degrees, got ${altitudeDeg}`);
  }
  const out = new Uint8Array(width * height);
  const mask = new Uint8Array(width * height);
  const isNodata = (v: number): boolean => Number.isNaN(v) || (nodata !== null && v === nodata);
  const zenith = ((90 - altitudeDeg) * Math.PI) / 180;
  const azMath = ((((360 - azimuthDeg) % 360) + 360) % 360 + 90) % 360;
  const azRad = (azMath * Math.PI) / 180;
  const at = (x: number, y: number): number => {
    const cx = x < 0 ? 0 : x >= width ? width - 1 : x;
    const cy = y < 0 ? 0 : y >= height ? height - 1 : y;
    return band[cy * width + cx];
  };
  let maskedCells = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const e = band[idx];
      if (isNodata(e)) { mask[idx] = 0; maskedCells++; continue; }
      // Horn 3x3 window (a b c / d e f / g h i), edges replicate
      const a = at(x - 1, y - 1);
      const b = at(x, y - 1);
      const c = at(x + 1, y - 1);
      const d = at(x - 1, y);
      const f = at(x + 1, y);
      const g = at(x - 1, y + 1);
      const h = at(x, y + 1);
      const ii = at(x + 1, y + 1);
      if (isNodata(a) || isNodata(b) || isNodata(c) || isNodata(d) || isNodata(f) || isNodata(g) || isNodata(h) || isNodata(ii)) {
        mask[idx] = 0;
        maskedCells++;
        continue;
      }
      const dzdx = (c + 2 * f + ii - (a + 2 * d + g)) / (8 * cellSize);
      const dzdy = (g + 2 * h + ii - (a + 2 * b + c)) / (8 * cellSize);
      const slope = Math.atan(Math.sqrt(dzdx * dzdx + dzdy * dzdy));
      const aspect = Math.atan2(dzdy, -dzdx);
      const shade = Math.cos(zenith) * Math.cos(slope) + Math.sin(zenith) * Math.sin(slope) * Math.cos(azRad - aspect);
      const v = Math.round(255 * shade);
      out[idx] = v < 0 ? 0 : v > 255 ? 255 : v;
      mask[idx] = 1;
    }
  }
  const warnings: string[] = [];
  if (nodata !== null && maskedCells > 0) {
    warnings.push(`hillshade masked ${maskedCells} cells whose 3x3 window touches nodata or NaN; those cells are transparent in the preview`);
  }
  return {
    data: out,
    mask,
    summary: { azimuthDeg, altitudeDeg, cellSize, algorithm: "Lambertian hillshade, Horn 3x3 gradient, edge replicate" },
    stats: computeStatsMasked(out, mask),
    warnings,
  };
}

// ---------------------------------------------------------------- histogram

export function histogram(band: Float32Array, nodata: number | null, bins: number): HistogramResult {
  if (!Number.isInteger(bins) || bins < 1 || bins > 1024) {
    throw new Error(`histogram: bins must be an integer between 1 and 1024, got ${bins}`);
  }
  let min = Infinity;
  let max = -Infinity;
  let valid = 0;
  let nodataCount = 0;
  for (let i = 0; i < band.length; i++) {
    const v = band[i];
    if (Number.isNaN(v) || (nodata !== null && v === nodata)) { nodataCount++; continue; }
    if (v < min) min = v;
    if (v > max) max = v;
    valid++;
  }
  const counts = new Array<number>(bins).fill(0);
  if (valid > 0) {
    const span = max - min;
    for (let i = 0; i < band.length; i++) {
      const v = band[i];
      if (Number.isNaN(v) || (nodata !== null && v === nodata)) continue;
      let b = span === 0 ? 0 : Math.floor(((v - min) / span) * bins);
      if (b < 0) b = 0;
      if (b >= bins) b = bins - 1;
      counts[b] += 1;
    }
    return { bins: counts, min, max, validCount: valid, nodataCount };
  }
  return { bins: counts, min: 0, max: 0, validCount: 0, nodataCount };
}

// ------------------------------------------------------- change detection

// Two-file change detection: grid alignment (no warping, ever), per-cell
// differencing (after minus before), union nodata masking, threshold
// classification and diverging previews. Every failure is thrown with a
// verbatim message; nothing is silently blanked.

export const CHANGE_BBOX_EPSILON = 0.001;

// class map codes (Uint8Array): 0 nodata, 1 stable, 2 gain, 3 loss
export const CHANGE_CLASS_NODATA = 0;
export const CHANGE_CLASS_STABLE = 1;
export const CHANGE_CLASS_GAIN = 2;
export const CHANGE_CLASS_LOSS = 3;

// diverging palette: gain emerald-500, loss red-500, stable zinc-500
export const CHANGE_COLORS = {
  gain: "rgb(16,185,129)",
  stable: "rgb(113,113,122)",
  loss: "rgb(239,68,68)",
} as const;

export type ChangeStats = RasterStats & { stddev: number };

export type ChangeClassCounts = { gain: number; loss: number; stable: number; nodata: number };

export type ChangeGrid = {
  data: Float32Array;
  width: number;
  height: number;
  bbox: [number, number, number, number] | null;
  label: string;
};

export type AlignedGrids = {
  a: ChangeGrid;
  b: ChangeGrid;
  width: number;
  height: number;
  aligned: boolean;
  warnings: string[];
};

export type ChangeLegendStop = { value: number; color: string; label: string };
export type ChangeLegend = { min: number; max: number; stops: ChangeLegendStop[] };

export type ChangeDetectResult = {
  difference: Float32Array;
  classMap: Uint8Array;
  stats: ChangeStats;
  classCounts: ChangeClassCounts;
  gainThreshold: number;
  lossThreshold: number;
};

export type NdviChangeResult = ChangeDetectResult & {
  width: number;
  height: number;
  bbox: [number, number, number, number] | null;
  aligned: boolean;
  warnings: string[];
  redBandA: number;
  nirBandA: number;
  redBandB: number;
  nirBandB: number;
};

function nearestResampleGrid(
  data: Float32Array,
  srcW: number,
  srcH: number,
  outW: number,
  outH: number,
): Float32Array {
  const out = new Float32Array(outW * outH);
  for (let y = 0; y < outH; y++) {
    const sy = Math.min(srcH - 1, Math.floor((y * srcH) / outH));
    for (let x = 0; x < outW; x++) {
      const sx = Math.min(srcW - 1, Math.floor((x * srcW) / outW));
      out[y * outW + x] = data[sy * srcW + sx];
    }
  }
  return out;
}

export function alignGrids(a: ChangeGrid, b: ChangeGrid): AlignedGrids {
  const warnings: string[] = [];
  if (a.bbox !== null && b.bbox !== null) {
    let maxDiff = 0;
    for (let i = 0; i < 4; i++) maxDiff = Math.max(maxDiff, Math.abs(a.bbox[i] - b.bbox[i]));
    if (maxDiff > CHANGE_BBOX_EPSILON) {
      throw new Error(
        `grids are misaligned: bbox ${a.label} ${JSON.stringify(a.bbox)} vs bbox ${b.label} ${JSON.stringify(b.bbox)} differ by up to ${maxDiff} bbox units (tolerance ${CHANGE_BBOX_EPSILON}); change detection does not warp or reproject, align the two rasters to a common grid first`,
      );
    }
  } else if (a.bbox === null && b.bbox === null) {
    warnings.push(
      `neither ${a.label} nor ${b.label} carries a georeferenced bbox; alignment was checked on grid dimensions only, the pixels may cover different places on earth`,
    );
  } else {
    const missing = a.bbox === null ? a.label : b.label;
    warnings.push(
      `${missing} has no georeferenced bbox; alignment was checked on grid dimensions only, the pixels may cover different places on earth`,
    );
  }

  if (a.width === b.width && a.height === b.height) {
    return { a, b, width: a.width, height: a.height, aligned: true, warnings };
  }

  // dims differ: decimate the larger grid to the smaller grid's exact dims
  // via nearest sampling. Never warp, never interpolate, say so loudly.
  const targetIsA = a.width * a.height <= b.width * b.height;
  const keep = targetIsA ? a : b;
  const shrink = targetIsA ? b : a;
  const resampled = nearestResampleGrid(shrink.data, shrink.width, shrink.height, keep.width, keep.height);
  const shrunken: ChangeGrid = { ...shrink, data: resampled, width: keep.width, height: keep.height };
  warnings.push(
    `grid sizes differ: ${a.label} is ${a.width}x${a.height} (${a.width * a.height} px), ${b.label} is ${b.width}x${b.height} (${b.width * b.height} px); ${shrink.label} was nearest-sampled down to ${keep.width}x${keep.height} to match ${keep.label}; change values come from decimated pixels, not every pixel of the larger grid`,
  );
  return {
    a: targetIsA ? a : shrunken,
    b: targetIsA ? shrunken : b,
    width: keep.width,
    height: keep.height,
    aligned: true,
    warnings,
  };
}

function validateThreshold(name: string, v: number | undefined, fallback: number): number {
  const t = v === undefined ? fallback : v;
  if (!Number.isFinite(t) || t < 0) {
    throw new Error(`${name} must be a finite number >= 0, got ${v === undefined ? fallback : v}`);
  }
  return t;
}

export function changeDetect(
  aBand: Float32Array,
  bBand: Float32Array,
  opts: {
    nodataA?: number | null;
    nodataB?: number | null;
    nodata?: number | null;
    gainThreshold?: number;
    lossThreshold?: number;
  } = {},
): ChangeDetectResult {
  if (aBand.length !== bBand.length) {
    throw new Error(`changeDetect: the two bands differ in length (A ${aBand.length}, B ${bBand.length}); align the grids first`);
  }
  const gainThreshold = validateThreshold("gainThreshold", opts.gainThreshold, 0);
  const lossThreshold = validateThreshold("lossThreshold", opts.lossThreshold, 0);
  const nodataA = opts.nodataA !== undefined ? opts.nodataA : (opts.nodata ?? null);
  const nodataB = opts.nodataB !== undefined ? opts.nodataB : (opts.nodata ?? null);
  const n = aBand.length;
  const difference = new Float32Array(n);
  const classMap = new Uint8Array(n);
  let gain = 0;
  let loss = 0;
  let stable = 0;
  let nodataCount = 0;
  for (let i = 0; i < n; i++) {
    const va = aBand[i];
    const vb = bBand[i];
    if (
      Number.isNaN(va) ||
      Number.isNaN(vb) ||
      (nodataA !== null && va === nodataA) ||
      (nodataB !== null && vb === nodataB)
    ) {
      difference[i] = NaN;
      classMap[i] = CHANGE_CLASS_NODATA;
      nodataCount++;
      continue;
    }
    const d = vb - va;
    difference[i] = d;
    // gain needs a strictly positive difference reaching +gainThreshold, loss a
    // strictly negative one reaching -lossThreshold; exact zero stays stable
    // even at threshold 0 (so identical files classify as all-stable).
    if (d > 0 && d >= gainThreshold) {
      classMap[i] = CHANGE_CLASS_GAIN;
      gain++;
    } else if (d < 0 && -d >= lossThreshold) {
      classMap[i] = CHANGE_CLASS_LOSS;
      loss++;
    } else {
      classMap[i] = CHANGE_CLASS_STABLE;
      stable++;
    }
  }
  let min = Infinity;
  let max = -Infinity;
  let sum = 0;
  let valid = 0;
  for (let i = 0; i < n; i++) {
    if (classMap[i] === CHANGE_CLASS_NODATA) continue;
    const d = difference[i];
    if (d < min) min = d;
    if (d > max) max = d;
    sum += d;
    valid++;
  }
  let mean = 0;
  let stddev = 0;
  if (valid > 0) {
    mean = sum / valid;
    let sq = 0;
    for (let i = 0; i < n; i++) {
      if (classMap[i] === CHANGE_CLASS_NODATA) continue;
      const dev = difference[i] - mean;
      sq += dev * dev;
    }
    stddev = Math.sqrt(sq / valid);
  } else {
    min = 0;
    max = 0;
  }
  return {
    difference,
    classMap,
    stats: { min, max, mean, stddev, validCount: valid, nodataCount },
    classCounts: { gain, loss, stable, nodata: nodataCount },
    gainThreshold,
    lossThreshold,
  };
}

export function ndviChange(
  a: ParsedRaster,
  b: ParsedRaster,
  opts: { redBand?: number; nirBand?: number; gainThreshold?: number; lossThreshold?: number } = {},
): NdviChangeResult {
  const gainThreshold = validateThreshold("gainThreshold", opts.gainThreshold, 0.05);
  const lossThreshold = validateThreshold("lossThreshold", opts.lossThreshold, 0.05);
  // band selection: explicit overrides win; otherwise bands 3/4 when both
  // rasters carry at least 4 bands (the NDVI convention); a two-band red+NIR
  // pair is served with bands 1/2 plus a loud warning; anything else fails
  // verbatim naming the file, nothing is guessed silently.
  let redBand = opts.redBand;
  let nirBand = opts.nirBand;
  const bandWarnings: string[] = [];
  if (redBand === undefined && nirBand === undefined) {
    if (a.bandCount >= 4 && b.bandCount >= 4) {
      redBand = 3;
      nirBand = 4;
    } else if (a.bandCount === 2 && b.bandCount === 2) {
      redBand = 1;
      nirBand = 2;
      bandWarnings.push(
        "no redBand/nirBand given and both rasters have exactly 2 bands; using band 1 as red and band 2 as NIR on both files",
      );
    }
  }
  let ndviA: NdviResult;
  let ndviB: NdviResult;
  try {
    ndviA = ndvi(a.bands, { redBand, nirBand, nodata: a.nodata });
  } catch (e) {
    throw new Error(`file A (before): ${(e as Error).message}`);
  }
  try {
    ndviB = ndvi(b.bands, { redBand, nirBand, nodata: b.nodata });
  } catch (e) {
    throw new Error(`file B (after): ${(e as Error).message}`);
  }
  const aligned = alignGrids(
    { data: ndviA.data, width: a.width, height: a.height, bbox: a.bbox, label: "file A (before)" },
    { data: ndviB.data, width: b.width, height: b.height, bbox: b.bbox, label: "file B (after)" },
  );
  const detected = changeDetect(aligned.a.data, aligned.b.data, { gainThreshold, lossThreshold });
  return {
    ...detected,
    width: aligned.width,
    height: aligned.height,
    bbox: aligned.a.bbox ?? aligned.b.bbox,
    aligned: aligned.aligned,
    warnings: [...aligned.warnings, ...bandWarnings],
    redBandA: ndviA.redBand,
    nirBandA: ndviA.nirBand,
    redBandB: ndviB.redBand,
    nirBandB: ndviB.nirBand,
  };
}

// RGBA previews for change results. The "classes" mode paints solid colors
// (gain green, loss red, stable gray, nodata transparent); the "difference"
// mode renders a diverging ramp from gray (no change) out to red (loss) and
// green (gain), scaled symmetrically around zero. The long edge is capped at
// PREVIEW_LONG_EDGE with the same nearest decimation the other previews use.
export function changeToPng(
  input:
    | { kind: "classes"; classMap: Uint8Array; width: number; height: number }
    | { kind: "difference"; difference: Float32Array; classMap: Uint8Array; width: number; height: number },
): { dataUrl: string; width: number; height: number; legend: ChangeLegend } {
  const width = input.width;
  const height = input.height;
  if (input.classMap.length !== width * height) {
    throw new Error(`changeToPng: class map length ${input.classMap.length} does not match ${width}x${height}`);
  }
  if (input.kind === "difference" && input.difference.length !== width * height) {
    throw new Error(`changeToPng: difference length ${input.difference.length} does not match ${width}x${height}`);
  }
  const decClass = decimate(input.classMap, null, width, height, PREVIEW_LONG_EDGE);
  const classes = Uint8Array.from(decClass.data);
  const w = decClass.width;
  const h = decClass.height;
  const rgba = new Uint8Array(w * h * 4);
  let legend: ChangeLegend;
  if (input.kind === "classes") {
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      const cls = classes[i];
      if (cls === CHANGE_CLASS_NODATA) {
        rgba[o + 3] = 0;
        continue;
      }
      const rgb = cls === CHANGE_CLASS_GAIN ? [16, 185, 129] : cls === CHANGE_CLASS_LOSS ? [239, 68, 68] : [113, 113, 122];
      rgba[o] = rgb[0];
      rgba[o + 1] = rgb[1];
      rgba[o + 2] = rgb[2];
      rgba[o + 3] = 255;
    }
    legend = {
      min: CHANGE_CLASS_STABLE,
      max: CHANGE_CLASS_LOSS,
      stops: [
        { value: CHANGE_CLASS_GAIN, color: CHANGE_COLORS.gain, label: "gain" },
        { value: CHANGE_CLASS_STABLE, color: CHANGE_COLORS.stable, label: "stable" },
        { value: CHANGE_CLASS_LOSS, color: CHANGE_COLORS.loss, label: "loss" },
      ],
    };
  } else {
    const diff = decimate(input.difference, null, width, height, PREVIEW_LONG_EDGE).data;
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < diff.length; i++) {
      if (classes[i] === CHANGE_CLASS_NODATA) continue;
      const d = diff[i];
      if (Number.isNaN(d)) continue;
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    const limit = Number.isFinite(lo) && Number.isFinite(hi) ? Math.max(Math.abs(lo), Math.abs(hi)) : 1;
    const lim = limit === 0 ? 1 : limit;
    for (let i = 0; i < w * h; i++) {
      const o = i * 4;
      const cls = classes[i];
      if (cls === CHANGE_CLASS_NODATA) {
        rgba[o + 3] = 0;
        continue;
      }
      const d = diff[i];
      let r = 113;
      let g = 113;
      let b = 122;
      if (cls === CHANGE_CLASS_GAIN) {
        const t = Math.min(1, Math.max(0, d / lim));
        r = Math.round(113 + (16 - 113) * t);
        g = Math.round(113 + (185 - 113) * t);
        b = Math.round(122 + (129 - 122) * t);
      } else if (cls === CHANGE_CLASS_LOSS) {
        const t = Math.min(1, Math.max(0, -d / lim));
        r = Math.round(113 + (239 - 113) * t);
        g = Math.round(113 + (68 - 113) * t);
        b = Math.round(122 + (68 - 122) * t);
      }
      rgba[o] = r;
      rgba[o + 1] = g;
      rgba[o + 2] = b;
      rgba[o + 3] = 255;
    }
    legend = {
      min: -lim,
      max: lim,
      stops: [
        { value: -lim, color: CHANGE_COLORS.loss, label: "strong loss" },
        { value: 0, color: CHANGE_COLORS.stable, label: "no change" },
        { value: lim, color: CHANGE_COLORS.gain, label: "strong gain" },
      ],
    };
  }
  return { dataUrl: toPreviewPng(rgba, w, h), width: w, height: h, legend };
}

// ---------------------------------------------------------------- previews

export function decimate(
  data: Float32Array | Uint8Array,
  mask: Uint8Array | null,
  width: number,
  height: number,
  maxLongEdge: number,
): { data: Float32Array; mask: Uint8Array | null; width: number; height: number } {
  const scale = Math.min(1, maxLongEdge / Math.max(width, height));
  if (scale >= 1) return { data: Float32Array.from(data), mask, width, height };
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const out = new Float32Array(w * h);
  let outMask: Uint8Array | null = null;
  if (mask) outMask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(height - 1, Math.floor((y * height) / h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(width - 1, Math.floor((x * width) / w));
      const src = sy * width + sx;
      out[y * w + x] = data[src];
      if (outMask && mask) outMask[y * w + x] = mask[src];
    }
  }
  return { data: out, mask: outMask, width: w, height: h };
}

// gray Float32 values are minmax stretched for display; Uint8 values pass
// through as-is; mask 0 cells become fully transparent.
export function grayToRgba(
  data: Float32Array | Uint8Array,
  mask: Uint8Array | null,
  width: number,
  height: number,
): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  let lo = Infinity;
  let hi = -Infinity;
  if (data instanceof Float32Array) {
    for (let i = 0; i < data.length; i++) {
      if (mask && mask[i] === 0) continue;
      const v = data[i];
      if (Number.isNaN(v)) continue;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (!Number.isFinite(lo) || hi <= lo) { lo = Number.isFinite(lo) ? lo : 0; hi = lo + 1; }
  }
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    let v = data[i];
    if (data instanceof Float32Array) v = Math.max(0, Math.min(255, Math.round(((v - lo) / (hi - lo)) * 255)));
    rgba[o] = v;
    rgba[o + 1] = v;
    rgba[o + 2] = v;
    rgba[o + 3] = mask && mask[i] === 0 ? 0 : 255;
  }
  return rgba;
}

// truecolor composer: one normalized band per channel
export function bandsToRgba(
  channels: { data: Float32Array | Uint8Array; lo: number; hi: number }[],
  mask: Uint8Array | null,
  width: number,
  height: number,
): Uint8Array {
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const o = i * 4;
    let alpha = mask && mask[i] === 0 ? 0 : 255;
    for (let c = 0; c < 3; c++) {
      const ch = channels[c] ?? null;
      let v = 0;
      if (ch) {
        const raw = ch.data[i];
        if (Number.isNaN(raw) || (mask && mask[i] === 0)) { v = 0; alpha = 0; }
        else v = Math.max(0, Math.min(255, Math.round(((raw - ch.lo) / (ch.hi - ch.lo)) * 255)));
      }
      rgba[o + c] = v;
    }
    rgba[o + 3] = alpha;
  }
  return rgba;
}

export function toPreviewPng(grayOrRgba: Uint8Array, width: number, height: number): string {
  const px = width * height;
  const png = new PNG({ width, height });
  if (grayOrRgba.length === px * 4) {
    Buffer.from(grayOrRgba.buffer, grayOrRgba.byteOffset, grayOrRgba.byteLength).copy(png.data);
  } else if (grayOrRgba.length === px) {
    for (let i = 0; i < px; i++) {
      const v = grayOrRgba[i];
      png.data[i * 4] = v;
      png.data[i * 4 + 1] = v;
      png.data[i * 4 + 2] = v;
      png.data[i * 4 + 3] = 255;
    }
  } else {
    throw new Error(`toPreviewPng expected ${px} gray or ${px * 4} RGBA bytes, got ${grayOrRgba.length}`);
  }
  const out = PNG.sync.write(png, { deflateLevel: 6 });
  return `data:image/png;base64,${out.toString("base64")}`;
}
