// GEO OS raster ingestion: GeoTIFF and COG (Cloud Optimized GeoTIFF) via
// geotiff.js. Produces a real RGBA preview PNG (pngjs) stored alongside the
// dataset, plus a WGS84 footprint polygon when the file is geographically
// referenced inside the WGS84 range. Every failure is returned verbatim,
// never silently blanked. Non-WGS84 CRS rasters are stored honestly with
// their native bbox in meta and no footprint (no silent reprojection).
import { fromArrayBuffer } from "geotiff";
import { PNG } from "pngjs";
import type { IngestResult } from "./ingest";

const PREVIEW_MAX = 320; // preview long edge in px (source decimation)
const MAX_PIXELS_FULL_READ = 4_000_000; // above this, only decimated reads

type RasterStats = { band: number; min: number; max: number; mean: number; nodataCount: number };

function tiffMagic(buf: Buffer): boolean {
  if (buf.length < 8) return false;
  const little = buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00;
  const big = buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a;
  return little || big;
}

function detectCog(buf: Buffer): boolean {
  // COG header pseudo-tag 42113 (GDAL_STRUCTURAL_METADATA) is written as
  // plain text right after the first IFD; a simple byte scan is honest here.
  const head = buf.subarray(0, Math.min(buf.length, 4096)).toString("latin1");
  return head.includes("GDAL_STRUCTURAL_METADATA");
}

function encodePng(rgba: Buffer, width: number, height: number): string {
  const png = new PNG({ width, height });
  rgba.copy(png.data);
  const out = PNG.sync.write(png, { deflateLevel: 6 });
  return `data:image/png;base64,${out.toString("base64")}`;
}

function normalizeBand(band: Float32Array | Uint8Array | Uint16Array | Uint32Array | Int8Array | Int16Array | Int32Array, nodata: number | null): { lo: number; hi: number; nodataCount: number } {
  let lo = Infinity;
  let hi = -Infinity;
  let nodataCount = 0;
  for (let i = 0; i < band.length; i++) {
    const v = band[i];
    if (nodata !== null && v === nodata) { nodataCount++; continue; }
    if (Number.isNaN(v)) { nodataCount++; continue; }
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi === lo) { lo = Number.isFinite(lo) ? lo : 0; hi = lo + 1; }
  return { lo, hi, nodataCount };
}

function bandStats(band: Float32Array | Uint8Array | Uint16Array | Uint32Array | Int8Array | Int16Array | Int32Array, nodata: number | null): RasterStats {
  const { lo, hi, nodataCount } = normalizeBand(band, nodata);
  let sum = 0;
  let n = 0;
  for (let i = 0; i < band.length; i++) {
    const v = band[i];
    if (nodata !== null && v === nodata) continue;
    if (Number.isNaN(v)) continue;
    sum += v;
    n++;
  }
  return { band: 0, min: lo, max: hi, mean: n ? sum / n : 0, nodataCount };
}

export async function parseGeoTiff(buf: Buffer): Promise<IngestResult & { previewDataUrl: string | null }> {
  if (!tiffMagic(buf)) {
    throw new Error(`not a TIFF: the first 4 bytes ${Array.from(buf.subarray(0, 4)).map((b) => b.toString(16).padStart(2, "0")).join(" ")} are not II*\\0 or MM\\0*; geotiff/cog imports need a real GeoTIFF`);
  }
  const cogDetected = detectCog(buf);
  let tiff;
  try {
    tiff = await fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
  } catch (e) {
    throw new Error(`GeoTIFF parse failed: ${(e as Error).message}`);
  }
  const imageCount = await tiff.getImageCount();
  if (imageCount < 1) throw new Error("GeoTIFF contains no image");
  const base = await tiff.getImage();
  const width = base.getWidth();
  const height = base.getHeight();
  if (!width || !height) throw new Error(`GeoTIFF image has invalid dimensions ${width}x${height}`);

  const geoKeys = (base.getGeoKeys() ?? {}) as Record<string, string | number>;
  const modelType = Number(geoKeys.GTModelTypeGeoKey ?? 0);
  const geographicType = geoKeys.GeographicTypeGeoKey != null ? Number(geoKeys.GeographicTypeGeoKey) : null;
  const projectedType = geoKeys.ProjectedCSTypeGeoKey != null ? Number(geoKeys.ProjectedCSTypeGeoKey) : null;
  const citation = (geoKeys.GeogCitationGeoKey ?? geoKeys.PCSCitationGeoKey ?? null) as string | null;
  let epsg: number | null = null;
  if (modelType === 2 && geographicType && geographicType !== 32767) epsg = geographicType;
  if (modelType === 1 && projectedType && projectedType !== 32767) epsg = projectedType;

  const fd = base.getFileDirectory();
  const readTag = (tag: string): number | string | undefined => {
    try { return fd.getValue(tag) as number | string | undefined; } catch { return undefined; }
  };
  const bitsPerSample = base.getBitsPerSample();
  const samplesPerPixel = base.getSamplesPerPixel();
  const planarConfig = readTag("PlanarConfiguration");
  const compression = readTag("Compression");
  let nodata: number | null = null;
  try { nodata = base.getGDALNoData(); } catch { nodata = null; }
  const tiled = fd.hasTag("TileOffsets");

  let bbox: [number, number, number, number] | null = null;
  const warnings: string[] = [];
  try {
    const b = base.getBoundingBox();
    if (b && b.every((v: number) => Number.isFinite(v))) bbox = [b[0], b[1], b[2], b[3]];
  } catch (e) {
    warnings.push(`bounding box unavailable: ${(e as Error).message}`);
  }
  const wgs84 = modelType === 2 && (epsg === 4326 || epsg === 4269 || epsg === null) && bbox !== null
    && bbox[0] >= -180 && bbox[0] <= 180 && bbox[1] >= -90 && bbox[1] <= 90
    && bbox[2] >= -180 && bbox[2] <= 180 && bbox[3] >= -90 && bbox[3] <= 90;
  if (bbox && !wgs84) {
    warnings.push(`crs is not geographic WGS84 (model type ${modelType}, EPSG ${epsg ?? "unknown"}): bbox stored in native CRS ${bbox.join(", ")}, no reprojection performed, no footprint emitted`);
  }

  // preview: read a decimated view (geotiff.js resamples when width/height given)
  let previewDataUrl: string | null = null;
  const stats: RasterStats[] = [];
  const scale = Math.min(1, PREVIEW_MAX / Math.max(width, height));
  const previewW = Math.max(1, Math.round(width * scale));
  const previewH = Math.max(1, Math.round(height * scale));
  const rgbBands = Math.min(3, samplesPerPixel);
  let usedBands = 0;
  const totalPixels = width * height;
  const pixelLimitNote = totalPixels > MAX_PIXELS_FULL_READ ? "preview and stats come from a decimated read, not every full-resolution pixel" : null;
  try {
    const rasters = (await base.readRasters({
      width: previewW,
      height: previewH,
      resampleMethod: "nearest",
    })) as unknown as ArrayLike<number>[] | (ArrayLike<number> & { length: number });
    const bands: ArrayLike<number>[] = Array.isArray(rasters) ? (rasters as unknown as ArrayLike<number>[]) : [rasters as unknown as ArrayLike<number>];
    const bLen = bands[0]?.length ?? 0;
    if (!bLen) throw new Error("raster read returned zero samples");
    const rgba = Buffer.alloc(previewW * previewH * 4);
    const used = Math.min(rgbBands, bands.length);
    usedBands = used;
    const norms: { lo: number; hi: number }[] = [];
    const bandList: ArrayLike<number>[] = [];
    for (let b = 0; b < used; b++) {
      const n = normalizeBand(bands[b] as Float32Array, nodata);
      norms.push({ lo: n.lo, hi: n.hi });
      const st = bandStats(bands[b] as Float32Array, nodata);
      st.band = b + 1;
      stats.push(st);
      bandList.push(bands[b]);
    }
    for (let y = 0; y < previewH; y++) {
      for (let x = 0; x < previewW; x++) {
        const srcIdx = y * previewW + x;
        const outIdx = srcIdx * 4;
        let isNodata = false;
        const v0 = bands[0][srcIdx];
        if (nodata !== null && v0 === nodata) isNodata = true;
        if (Number.isNaN(v0)) isNodata = true;
        if (isNodata) { rgba[outIdx + 3] = 0; continue; }
        for (let b = 0; b < used; b++) {
          const raw = bandList[b][srcIdx];
          const n = norms[b];
          rgba[outIdx + b] = Math.max(0, Math.min(255, Math.round(((raw - n.lo) / (n.hi - n.lo)) * 255)));
        }
        for (let b = used; b < 3; b++) rgba[outIdx + b] = used === 1 ? rgba[outIdx] : 0;
        rgba[outIdx + 3] = 255;
      }
    }
    previewDataUrl = encodePng(rgba, previewW, previewH);
  } catch (e) {
    throw new Error(`raster preview read failed: ${(e as Error).message}`);
  }

  // footprint polygon in WGS84 when applicable
  const features: unknown[] = [];
  let polygonCount = 0;
  if (wgs84 && bbox) {
    const ring = [
      [bbox[0], bbox[1]],
      [bbox[2], bbox[1]],
      [bbox[2], bbox[3]],
      [bbox[0], bbox[3]],
      [bbox[0], bbox[1]],
    ];
    features.push({
      type: "Feature",
      properties: {
        source: "raster footprint",
        format: cogDetected ? "COG" : "GeoTIFF",
        width,
        height,
        epsg: epsg ?? 4326,
      },
      geometry: { type: "Polygon", coordinates: [ring] },
    });
    polygonCount = 1;
  }

  const meta = {
    driver: "geotiff",
    cogDetected,
    imageCount,
    overviewCount: Math.max(0, imageCount - 1),
    width,
    height,
    samplesPerPixel,
    bitsPerSample,
    planarConfig: planarConfig === 2 ? "pixel-interleaved" : "band-sequential",
    compression,
    tiled,
    nodata,
    crs: { modelType, epsg, geographicType, projectedType, citation },
    preview: { width: previewW, height: previewH, bandsUsed: usedBands, bytes: previewDataUrl ? Math.round((previewDataUrl.length * 3) / 4) : 0, normalization: "per band min/max on the decimated preview" },
    stats,
    warnings: pixelLimitNote ? [...warnings, pixelLimitNote] : warnings,
  };

  return {
    geojson: { type: "FeatureCollection", features },
    featureCount: features.length,
    pointCount: 0,
    lineCount: 0,
    polygonCount,
    bbox,
    meta,
    previewDataUrl,
  };
}
