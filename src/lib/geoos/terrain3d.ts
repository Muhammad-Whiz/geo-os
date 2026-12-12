// GEO OS terrain3d: pure math that turns a parsed GeoTIFF elevation raster
// into react-three-fiber renderable buffers. No mock data: every value comes
// from the file; every failure is thrown verbatim, never blanked.
//
// Coordinate model (documented approximation):
//   Horizontal plane is meters derived from WGS84 degrees in the bbox using
//   the flat-earth approximation 111320 * cos(latMid) meters per degree of
//   longitude and 110540 meters per degree of latitude. Fine for city-scale
//   tiles, wrong at continental scales; the note is carried in unitsNote.
//   Vertical axis is normalized elevation (0 at grid min, 1 at grid max)
//   multiplied by the exaggeration factor, so vertical units are NOT meters.
import type { GeoTIFF } from "geotiff";

export const M_PER_DEG_LAT = 110540;
export const M_PER_DEG_LON_EQUATOR = 111320;
export const DEFAULT_GRID_CAP = 128;
export const MAX_EXAGGERATION = 1000;

// hypsometric ramp, 5 stops, t in [0,1] of the normalized elevation range
export interface HypsometricStop {
  t: number;
  rgb: [number, number, number];
  label: string;
}
export const HYPSOMETRIC_STOPS: HypsometricStop[] = [
  { t: 0.0, rgb: [26, 77, 46], label: "deep green" }, // #1a4d2e
  { t: 0.25, rgb: [78, 122, 60], label: "lowland green" }, // #4e7a3c
  { t: 0.5, rgb: [194, 178, 128], label: "tan" }, // #c2b280
  { t: 0.75, rgb: [224, 214, 189], label: "high tan" }, // #e0d6bd
  { t: 1.0, rgb: [255, 255, 255], label: "white" }, // #ffffff
];
export const NODATA_COLOR: [number, number, number] = [120, 120, 128];

export interface TerrainGrid {
  cols: number;
  rows: number;
  values: Float32Array; // row-major, row 0 is the north edge
  nodata: number | null;
  bbox: [number, number, number, number]; // [west, south, east, north]
  unitsNote: string;
  sourceWidth: number;
  sourceHeight: number;
  bandCount: number;
  decimated: boolean;
}

export interface GridExtents {
  minElev: number;
  maxElev: number;
  validCount: number;
  nodataCount: number;
}

export interface TerrainMeshData {
  positions: Float32Array; // x,y,z per vertex, length cols*rows*3
  elevations: Float32Array; // meters per vertex, length cols*rows
  colors: Uint8Array; // rgb 0-255 per vertex, length cols*rows*3
  nodataCount: number;
  cols: number;
  rows: number;
  metersPerLon: number;
  metersPerLat: number;
  latMid: number;
  widthMeters: number;
  heightMeters: number;
}

export interface TerrainSummary {
  minElev: number;
  maxElev: number;
  exaggeration: number;
  metersPerLon: number;
  metersPerLat: number;
  cols: number;
  rows: number;
  bbox: [number, number, number, number];
  unitsNote: string;
}

export function unitsNoteFor(latMid: number): string {
  const cos = Math.cos((latMid * Math.PI) / 180);
  return `horizontal plane in meters approximated from WGS84 degrees with the flat-earth factors ${M_PER_DEG_LON_EQUATOR}*cos(latMid) per degree longitude (cos(latMid)=${cos.toFixed(6)} at latMid ${latMid.toFixed(4)}) and ${M_PER_DEG_LAT} per degree latitude; vertical axis is normalized elevation (0 at min, 1 at max) times the exaggeration factor, so vertical units are unitless and differ from horizontal meters`;
}

function tiffMagic(buf: Buffer): boolean {
  if (buf.length < 8) return false;
  const little = buf[0] === 0x49 && buf[1] === 0x49 && buf[2] === 0x2a && buf[3] === 0x00;
  const big = buf[0] === 0x4d && buf[1] === 0x4d && buf[2] === 0x00 && buf[3] === 0x2a;
  return little || big;
}

function hexHead(buf: Buffer): string {
  return Array.from(buf.subarray(0, Math.min(4, buf.length)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join(" ");
}

// geotiff is loaded lazily so client bundles that only need the constants
// above (the 3D UI legend) do not pull the whole geotiff parser in.
let geotiffMod: typeof import("geotiff") | null = null;
async function loadGeotiff(): Promise<typeof import("geotiff")> {
  if (!geotiffMod) geotiffMod = await import("geotiff");
  return geotiffMod;
}

export function assertExaggeration(exaggeration: number): void {
  if (typeof exaggeration !== "number" || !Number.isFinite(exaggeration)) {
    throw new Error(`exaggeration must be a finite number greater than 0; received ${JSON.stringify(exaggeration)}`);
  }
  if (exaggeration <= 0) {
    throw new Error(`exaggeration must be a finite number greater than 0; received ${exaggeration}`);
  }
  if (exaggeration > MAX_EXAGGERATION) {
    throw new Error(`exaggeration must be at most ${MAX_EXAGGERATION} to keep the mesh numeric-safe; received ${exaggeration}`);
  }
}

export function gridMeters(bbox: [number, number, number, number]): {
  metersPerLon: number;
  metersPerLat: number;
  latMid: number;
  widthMeters: number;
  heightMeters: number;
} {
  const [west, south, east, north] = bbox;
  const latMid = (south + north) / 2;
  const metersPerLon = M_PER_DEG_LON_EQUATOR * Math.cos((latMid * Math.PI) / 180);
  const metersPerLat = M_PER_DEG_LAT;
  return {
    metersPerLon,
    metersPerLat,
    latMid,
    widthMeters: (east - west) * metersPerLon,
    heightMeters: (north - south) * metersPerLat,
  };
}

function isValidSample(v: number, nodata: number | null): boolean {
  if (Number.isNaN(v)) return false;
  if (nodata !== null && v === nodata) return false;
  return Number.isFinite(v);
}

export function gridExtents(grid: TerrainGrid): GridExtents {
  let min = Infinity;
  let max = -Infinity;
  let valid = 0;
  let nodataCount = 0;
  for (let i = 0; i < grid.values.length; i++) {
    const v = grid.values[i];
    if (!isValidSample(v, grid.nodata)) {
      nodataCount++;
      continue;
    }
    valid++;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (valid === 0) {
    throw new Error(`grid contains no valid elevation samples (all ${grid.values.length} cells are nodata or NaN); terrain3d cannot normalize a hypsometric ramp without at least one real value`);
  }
  return { minElev: min, maxElev: max, validCount: valid, nodataCount };
}

// Parse a GeoTIFF buffer into a decimated elevation grid (<= capGrid on the
// long edge, nearest-neighbor resample by geotiff.js).
export async function gridFromTiff(buf: Buffer, capGrid: number = DEFAULT_GRID_CAP): Promise<TerrainGrid> {
  if (!tiffMagic(buf)) {
    throw new Error(`not a TIFF: the first 4 bytes ${hexHead(buf)} are not II*\\0 or MM\\0*; terrain3d needs a real GeoTIFF elevation raster`);
  }
  const { fromArrayBuffer } = await loadGeotiff();
  let tiff: GeoTIFF;
  try {
    tiff = await fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
  } catch (e) {
    throw new Error(`GeoTIFF parse failed: ${(e as Error).message}`);
  }
  const imageCount = await tiff.getImageCount();
  if (imageCount < 1) throw new Error("GeoTIFF contains no image; terrain3d cannot build a grid");
  const base = await tiff.getImage();
  const sourceWidth = base.getWidth();
  const sourceHeight = base.getHeight();
  if (!sourceWidth || !sourceHeight) {
    throw new Error(`GeoTIFF image has invalid dimensions ${sourceWidth}x${sourceHeight}`);
  }
  const cap = Math.max(1, Math.floor(capGrid));
  const scale = Math.min(1, cap / Math.max(sourceWidth, sourceHeight));
  const cols = Math.max(1, Math.round(sourceWidth * scale));
  const rows = Math.max(1, Math.round(sourceHeight * scale));
  const decimated = cols !== sourceWidth || rows !== sourceHeight;

  const rasters = (await base.readRasters({
    width: cols,
    height: rows,
    resampleMethod: "nearest",
  })) as unknown as ArrayLike<number>[] | ArrayLike<number>;
  const bands: ArrayLike<number>[] = Array.isArray(rasters)
    ? (rasters as unknown as ArrayLike<number>[])
    : [rasters as unknown as ArrayLike<number>];
  const band = bands[0];
  if (!band || band.length === 0) {
    throw new Error("raster read returned zero samples; terrain3d needs at least one band of elevation values");
  }

  let nodata: number | null = null;
  try {
    nodata = base.getGDALNoData();
  } catch {
    nodata = null;
  }

  let bbox: [number, number, number, number] | null = null;
  try {
    const b = base.getBoundingBox();
    if (b && b.length >= 4 && b.every((v: number) => Number.isFinite(v))) {
      bbox = [b[0], b[1], b[2], b[3]];
    }
  } catch (e) {
    throw new Error(`GeoTIFF bounding box unavailable: ${(e as Error).message}; terrain3d cannot place the mesh on a meter plane without georeferencing`);
  }
  if (!bbox) {
    throw new Error("GeoTIFF bounding box missing or non-finite; terrain3d cannot place the mesh on a meter plane without georeferencing");
  }

  const grid: TerrainGrid = {
    cols,
    rows,
    values: Float32Array.from(band),
    nodata: nodata === null || !Number.isFinite(nodata) ? null : nodata,
    bbox,
    unitsNote: unitsNoteFor((bbox[1] + bbox[3]) / 2),
    sourceWidth,
    sourceHeight,
    bandCount: bands.length,
    decimated,
  };
  // fail fast when the raster has no usable elevation at all
  gridExtents(grid);
  return grid;
}

// Linear interpolate the hypsometric ramp at t in [0,1]; returns 0-255 rgb.
export function rampColor(t: number): [number, number, number] {
  const stops = HYPSOMETRIC_STOPS;
  if (t <= stops[0].t) return [...stops[0].rgb] as [number, number, number];
  if (t >= stops[stops.length - 1].t) return [...stops[stops.length - 1].rgb] as [number, number, number];
  for (let s = 0; s < stops.length - 1; s++) {
    const a = stops[s];
    const b = stops[s + 1];
    if (t >= a.t && t <= b.t) {
      const f = (t - a.t) / (b.t - a.t);
      return [
        Math.round(a.rgb[0] + (b.rgb[0] - a.rgb[0]) * f),
        Math.round(a.rgb[1] + (b.rgb[1] - a.rgb[1]) * f),
        Math.round(a.rgb[2] + (b.rgb[2] - a.rgb[2]) * f),
      ];
    }
  }
  return [...stops[stops.length - 1].rgb] as [number, number, number];
}

// Map every grid cell to a 3D vertex. x/z span the bbox in meters (flat-earth
// approximation, see unitsNoteFor), y is normalized elevation * exaggeration.
// Nodata or NaN cells are pinned to the minimum elevation and tinted gray;
// the count is returned so callers can disclose it.
export function vertices(grid: TerrainGrid, exaggeration: number): TerrainMeshData {
  assertExaggeration(exaggeration);
  const { cols, rows, values, nodata, bbox } = grid;
  const extents = gridExtents(grid);
  const { metersPerLon, metersPerLat, latMid, widthMeters, heightMeters } = gridMeters(bbox);
  const lonMid = (bbox[0] + bbox[2]) / 2;
  const dx = (bbox[2] - bbox[0]) / cols;
  const dy = (bbox[3] - bbox[1]) / rows;
  const span = extents.maxElev - extents.minElev;

  const count = cols * rows;
  const positions = new Float32Array(count * 3);
  const elevations = new Float32Array(count);
  const colors = new Uint8Array(count * 3);
  let nodataCount = 0;

  for (let r = 0; r < rows; r++) {
    // row 0 is the north edge (readRasters row order); keep north away from
    // the default +z camera: north maps to negative z
    const lat = bbox[3] - (r + 0.5) * dy;
    const z = (latMid - lat) * metersPerLat;
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const lon = bbox[0] + (c + 0.5) * dx;
      const x = (lon - lonMid) * metersPerLon;
      const v = values[idx];
      const valid = isValidSample(v, nodata);
      let t = 0;
      let elev = extents.minElev;
      if (valid) {
        elev = v;
        t = span > 0 ? (v - extents.minElev) / span : 0;
      } else {
        nodataCount++;
      }
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = t * exaggeration;
      positions[idx * 3 + 2] = z;
      elevations[idx] = elev;
      const rgb = valid ? rampColor(t) : NODATA_COLOR;
      colors[idx * 3] = rgb[0];
      colors[idx * 3 + 1] = rgb[1];
      colors[idx * 3 + 2] = rgb[2];
    }
  }

  return {
    positions,
    elevations,
    colors,
    nodataCount,
    cols,
    rows,
    metersPerLon,
    metersPerLat,
    latMid,
    widthMeters,
    heightMeters,
  };
}

// Triangle indices for a (cols x rows) vertex grid: two triangles per cell.
// Winding is chosen so face normals point up (+y).
export function indices(cols: number, rows: number): Uint32Array {
  if (!Number.isFinite(cols) || !Number.isFinite(rows) || cols < 1 || rows < 1) {
    throw new Error(`indices needs positive integer grid dimensions; received cols ${cols} rows ${rows}`);
  }
  const quads = (cols - 1) * (rows - 1);
  if (quads < 1) return new Uint32Array(0);
  const out = new Uint32Array(quads * 6);
  let o = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      out[o++] = a;
      out[o++] = d;
      out[o++] = b;
      out[o++] = b;
      out[o++] = d;
      out[o++] = e;
    }
  }
  return out;
}

export function summary(grid: TerrainGrid, exaggeration: number): TerrainSummary {
  assertExaggeration(exaggeration);
  const extents = gridExtents(grid);
  const { metersPerLon, metersPerLat } = gridMeters(grid.bbox);
  return {
    minElev: extents.minElev,
    maxElev: extents.maxElev,
    exaggeration,
    metersPerLon,
    metersPerLat,
    cols: grid.cols,
    rows: grid.rows,
    bbox: [...grid.bbox] as [number, number, number, number],
    unitsNote: grid.unitsNote,
  };
}
