// GEO OS hydrology: pure D8 flow-routing functions over a parsed DEM grid.
// Pipeline: fillSinks -> flowDirections -> flowAccumulation -> extractStreams
// / streamOrder / watershed, plus slopeAspect (Horn 3x3) and a PNG overlay
// composer. Every value comes from the real elevation pixels; every failure
// is thrown verbatim with a message the API surfaces unchanged.
//
// Cell size model (documented approximation, same as terrain3d):
//   meters per degree longitude = 111320 * cos(latMid), meters per degree
//   latitude = 110540, latMid = (south + north) / 2 of the bbox. The grid gets
//   one cellSizeM (mean of the east-west and north-south cell sizes in meters)
//   plus the two directional sizes cellSizeXM / cellSizeYM that flow distances
//   and the Horn gradient use directly. An explicit cellSizeOverride replaces
//   all three. The note is carried in unitsNote.
//
// D8 codes (Uint8Array, one code per cell, 0 = nodata or terminal):
//   1 = E, 2 = SE, 3 = S, 4 = SW, 5 = W, 6 = NW, 7 = N, 8 = NE
import type { ParsedRaster } from "./raster-analysis";
import { decimate, grayToRgba, toPreviewPng, PREVIEW_LONG_EDGE } from "./raster-analysis";

export const M_PER_DEG_LAT = 110540;
export const M_PER_DEG_LON_EQUATOR = 111320;
export const STREAM_CELL_CAP = 5000;
export const BOUNDARY_RING_CAP = 64;

export type GridDims = { cols: number; rows: number };
export type GridMetrics = GridDims & { cellSizeM: number; cellSizeXM: number; cellSizeYM: number };

export interface HydroGrid extends GridMetrics {
  values: Float32Array; // row-major, row 0 is the north edge
  nodata: number | null;
  bbox: [number, number, number, number] | null; // [west, south, east, north]
  cellSizeSource: "bbox" | "override";
  unitsNote: string;
  bandCount: number;
  sourceWidth: number;
  sourceHeight: number;
  crsNote: string;
}

export interface D8Neighbor { code: number; dc: number; dr: number; name: string }

// fixed iteration order for steepest-descent picks and priority flood
export const D8_NEIGHBORS: readonly D8Neighbor[] = [
  { code: 1, dc: 1, dr: 0, name: "E" },
  { code: 2, dc: 1, dr: 1, name: "SE" },
  { code: 3, dc: 0, dr: 1, name: "S" },
  { code: 4, dc: -1, dr: 1, name: "SW" },
  { code: 5, dc: -1, dr: 0, name: "W" },
  { code: 6, dc: -1, dr: -1, name: "NW" },
  { code: 7, dc: 0, dr: -1, name: "N" },
  { code: 8, dc: 1, dr: -1, name: "NE" },
];

export const ASPECT_BINS: readonly string[] = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

export type GeoJsonRing = [number, number][];
export interface GeoJsonPolygon { type: "Polygon"; coordinates: GeoJsonRing[] }
export interface GeoJsonMultiPolygon { type: "MultiPolygon"; coordinates: GeoJsonRing[][] }
export interface GeoJsonFeature {
  type: "Feature";
  properties: Record<string, number | string>;
  geometry: GeoJsonPolygon | GeoJsonMultiPolygon;
}
export interface GeoJsonFeatureCollection {
  type: "FeatureCollection";
  features: GeoJsonFeature[];
}

// ---------------------------------------------------------------- grid setup

export interface CellSizeInfo {
  cellSizeM: number;
  cellSizeXM: number;
  cellSizeYM: number;
  latMid: number;
  metersPerLon: number;
  metersPerLat: number;
  anisotropyPct: number;
}

export function cellSizeFromBbox(
  bbox: [number, number, number, number],
  cols: number,
  rows: number,
): CellSizeInfo {
  const [west, south, east, north] = bbox;
  if (!(east > west) || !(north > south)) {
    throw new Error(`degenerate bbox [${west}, ${south}, ${east}, ${north}]: east must be greater than west and north greater than south`);
  }
  if (cols < 1 || rows < 1) {
    throw new Error(`cellSizeFromBbox needs positive grid dimensions; received cols ${cols} rows ${rows}`);
  }
  const latMid = (south + north) / 2;
  const metersPerLon = M_PER_DEG_LON_EQUATOR * Math.cos((latMid * Math.PI) / 180);
  const metersPerLat = M_PER_DEG_LAT;
  const cellSizeXM = ((east - west) / cols) * metersPerLon;
  const cellSizeYM = ((north - south) / rows) * metersPerLat;
  const cellSizeM = (cellSizeXM + cellSizeYM) / 2;
  const anisotropyPct = cellSizeM === 0 ? 0 : (Math.abs(cellSizeXM - cellSizeYM) / cellSizeM) * 100;
  return { cellSizeM, cellSizeXM, cellSizeYM, latMid, metersPerLon, metersPerLat, anisotropyPct };
}

export function unitsNoteFor(cellSizeInfo: CellSizeInfo, overridden: boolean): string {
  const base = `cell sizes in meters approximated from WGS84 degrees with the flat-earth factors ${M_PER_DEG_LON_EQUATOR}*cos(latMid) per degree longitude (cos=${cellSizeInfo.metersPerLon / M_PER_DEG_LON_EQUATOR} at latMid ${cellSizeInfo.latMid}) and ${M_PER_DEG_LAT} per degree latitude; flow distances use the directional cell sizes and areas use the mean cell size squared`;
  return overridden ? `${base}; an explicit cell size override replaced the bbox-derived value` : base;
}

// Build a HydroGrid from a ParsedRaster (band 1 is elevation). Throws verbatim
// when there is neither a usable bbox nor an explicit override.
export function gridFromParsed(parsed: ParsedRaster, cellSizeOverride?: number): HydroGrid {
  if (parsed.bandCount < 1 || !parsed.bands[0] || parsed.bands[0].length === 0) {
    throw new Error(`raster has no readable band 1 to use as elevation (${parsed.bandCount} bands)`);
  }
  let info: CellSizeInfo;
  let source: "bbox" | "override";
  if (cellSizeOverride !== undefined) {
    if (typeof cellSizeOverride !== "number" || !Number.isFinite(cellSizeOverride) || cellSizeOverride <= 0) {
      throw new Error(`cellSizeOverride must be a finite number greater than 0; received ${JSON.stringify(cellSizeOverride)}`);
    }
    info = {
      cellSizeM: cellSizeOverride,
      cellSizeXM: cellSizeOverride,
      cellSizeYM: cellSizeOverride,
      latMid: parsed.bbox ? (parsed.bbox[1] + parsed.bbox[3]) / 2 : 0,
      metersPerLon: M_PER_DEG_LON_EQUATOR,
      metersPerLat: M_PER_DEG_LAT,
      anisotropyPct: 0,
    };
    source = "override";
  } else {
    if (!parsed.bbox) {
      throw new Error("raster has no georeferenced bounding box; hydrology needs one to convert pixels to meters, or pass an explicit cellSizeOverride");
    }
    info = cellSizeFromBbox(parsed.bbox, parsed.width, parsed.height);
    source = "bbox";
  }
  return {
    cols: parsed.width,
    rows: parsed.height,
    values: parsed.bands[0],
    nodata: parsed.nodata,
    bbox: parsed.bbox ? ([...parsed.bbox] as [number, number, number, number]) : null,
    cellSizeM: info.cellSizeM,
    cellSizeXM: info.cellSizeXM,
    cellSizeYM: info.cellSizeYM,
    cellSizeSource: source,
    unitsNote: unitsNoteFor(info, source === "override"),
    bandCount: parsed.bandCount,
    sourceWidth: parsed.width,
    sourceHeight: parsed.height,
    crsNote: parsed.crsNote,
  };
}

export function isValidCell(values: Float32Array, nodata: number | null, idx: number): boolean {
  const v = values[idx];
  if (Number.isNaN(v) || !Number.isFinite(v)) return false;
  if (nodata !== null && v === nodata) return false;
  return true;
}

// D8 target index for a cell and code; -1 when the neighbor is off-grid.
export function d8Target(idx: number, code: number, cols: number, rows: number): number {
  const nb = D8_NEIGHBORS[code - 1];
  if (!nb) return -1;
  const c = (idx % cols) + nb.dc;
  const r = Math.floor(idx / cols) + nb.dr;
  if (c < 0 || c >= cols || r < 0 || r >= rows) return -1;
  return r * cols + c;
}

// -------------------------------------------------------------- fill sinks

// Priority-flood depression filling (Planchon-Darboux / Wang-Liu family,
// Barnes et al. 2014 "Priority-Flood+epsilon" variant):
//   1. Seed a binary min-heap with every valid cell that sits on the grid
//      edge or is 4-adjacent to a nodata or invalid cell (water can leave the
//      domain through those cells, so they cannot be depression bottoms).
//   2. Repeatedly pop the lowest seeded cell. For each unvisited 8-neighbor:
//      if the neighbor is at or below the popped elevation it is inside a
//      depression or a flat, so raise it to popped + epsilon and push it;
//      otherwise push it unchanged. Every cell is pushed exactly once.
//   3. The epsilon staircase gives every filled flat a strictly descending
//      path to its spill point, so D8 flow can route across it (a purely flat
//      fill would strand D8 on flats with no lower neighbor).
// filledCellCount counts cells whose final elevation is strictly above their
// original value (depression bottoms and epsilon-raised flat cells alike).
export interface FillResult {
  filled: Float64Array;
  filledCellCount: number;
  maxRaiseM: number;
  epsilonM: number;
  seedCount: number;
}

class MinHeap {
  private elevs: Float64Array;
  private idxs: Int32Array;
  private count = 0;

  constructor(initialCapacity: number) {
    const cap = Math.max(16, initialCapacity);
    this.elevs = new Float64Array(cap);
    this.idxs = new Int32Array(cap);
  }

  get size(): number {
    return this.count;
  }

  private grow(): void {
    const cap = this.elevs.length * 2;
    const e = new Float64Array(cap);
    e.set(this.elevs);
    const i = new Int32Array(cap);
    i.set(this.idxs);
    this.elevs = e;
    this.idxs = i;
  }

  push(elev: number, idx: number): void {
    if (this.count === this.elevs.length) this.grow();
    let hole = this.count++;
    while (hole > 0) {
      const parent = (hole - 1) >> 1;
      if (this.elevs[parent] <= elev) break;
      this.elevs[hole] = this.elevs[parent];
      this.idxs[hole] = this.idxs[parent];
      hole = parent;
    }
    this.elevs[hole] = elev;
    this.idxs[hole] = idx;
  }

  pop(): { elev: number; idx: number } | null {
    if (this.count === 0) return null;
    const top = { elev: this.elevs[0], idx: this.idxs[0] };
    this.count--;
    if (this.count === 0) return top;
    const elev = this.elevs[this.count];
    const idx = this.idxs[this.count];
    let hole = 0;
    for (;;) {
      let child = 2 * hole + 1;
      if (child >= this.count) break;
      if (child + 1 < this.count && this.elevs[child + 1] < this.elevs[child]) child++;
      if (this.elevs[child] >= elev) break;
      this.elevs[hole] = this.elevs[child];
      this.idxs[hole] = this.idxs[child];
      hole = child;
    }
    this.elevs[hole] = elev;
    this.idxs[hole] = idx;
    return top;
  }
}

export function fillSinks(grid: HydroGrid): FillResult {
  const { cols, rows, values, nodata } = grid;
  const n = cols * rows;
  if (n < 1) throw new Error("grid is empty (0 cells); fillSinks needs at least one elevation cell");
  const valid = new Uint8Array(n);
  let validCount = 0;
  let minElev = Infinity;
  let maxElev = -Infinity;
  for (let i = 0; i < n; i++) {
    if (!isValidCell(values, nodata, i)) continue;
    valid[i] = 1;
    validCount++;
    const v = values[i];
    if (v < minElev) minElev = v;
    if (v > maxElev) maxElev = v;
  }
  if (validCount === 0) {
    throw new Error(`grid contains no valid elevation samples (all ${n} cells are nodata, NaN or non-finite); fillSinks cannot run`);
  }
  // epsilon must survive float64 arithmetic at elevation magnitude: relative
  // to the range keeps it meaningful for both 5 m pits and 8000 m peaks
  const epsilonM = Math.max(1e-9, (maxElev - minElev) * 1e-9);
  const filled = new Float64Array(n).fill(NaN);
  for (let i = 0; i < n; i++) {
    if (valid[i]) filled[i] = values[i];
  }
  const visited = new Uint8Array(n);
  const heap = new MinHeap(Math.min(n, 1 << 16));
  let seedCount = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (!valid[i]) continue;
      const onEdge = r === 0 || r === rows - 1 || c === 0 || c === cols - 1;
      let touchesNodata = false;
      if (!onEdge) {
        touchesNodata =
          !valid[i - 1] || !valid[i + 1] || !valid[i - cols] || !valid[i + cols];
      }
      if (onEdge || touchesNodata) {
        visited[i] = 1;
        heap.push(filled[i], i);
        seedCount++;
      }
    }
  }
  let filledCellCount = 0;
  let maxRaiseM = 0;
  while (heap.size > 0) {
    const top = heap.pop();
    if (!top) break;
    const i = top.idx;
    const elev = top.elev;
    const r = Math.floor(i / cols);
    const c = i % cols;
    for (const nb of D8_NEIGHBORS) {
      const nr = r + nb.dr;
      const nc = c + nb.dc;
      if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
      const j = nr * cols + nc;
      if (visited[j] || !valid[j]) continue;
      visited[j] = 1;
      if (filled[j] <= elev) {
        const raised = elev + epsilonM;
        filled[j] = raised;
        if (raised > values[j]) {
          filledCellCount++;
          const raise = raised - values[j];
          if (raise > maxRaiseM) maxRaiseM = raise;
        }
      }
      heap.push(filled[j], j);
    }
  }
  return { filled, filledCellCount, maxRaiseM, epsilonM, seedCount };
}

// ---------------------------------------------------------- flow directions

export interface FlowResult {
  dirs: Uint8Array;
  terminalCellCount: number;
  directionHistogram: number[]; // index 0 = terminal or nodata, 1..8 = codes
}

// D8 steepest descent on the FILLED surface: per cell pick the neighbor with
// the highest dz per meter of planimetric distance (cardinal moves use the
// directional cell size, diagonals the Euclidean combination). Among equal
// slopes the lower neighbor wins and then the fixed E,SE,S,SW,W,NW,N,NE order
// decides, which implements the "smallest elevation that is lower" rule for
// flat cells inside the strictly-lower candidate set. A cell with no strictly
// lower neighbor (grid-edge outlets and, on an unfilled grid, flat cells) gets
// code 0 and is counted as terminal; the pipeline always fills first, so after
// fillSinks only true domain outlets are terminal.
export function flowDirections(grid: HydroGrid, filled: Float64Array): FlowResult {
  const { cols, rows, values, nodata, cellSizeXM, cellSizeYM } = grid;
  const n = cols * rows;
  const dirs = new Uint8Array(n);
  const hist = new Array<number>(9).fill(0);
  const diag = Math.sqrt(cellSizeXM * cellSizeXM + cellSizeYM * cellSizeYM);
  const distByCode = [0, cellSizeXM, diag, cellSizeYM, diag, cellSizeXM, diag, cellSizeYM, diag];
  let terminalCellCount = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (!isValidCell(values, nodata, i) || Number.isNaN(filled[i])) {
        dirs[i] = 0;
        hist[0]++;
        continue;
      }
      let bestCode = 0;
      let bestSlope = 0;
      let bestElev = Infinity;
      const zi = filled[i];
      for (const nb of D8_NEIGHBORS) {
        const nr = r + nb.dr;
        const nc = c + nb.dc;
        if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
        const j = nr * cols + nc;
        if (Number.isNaN(filled[j])) continue;
        const dz = zi - filled[j];
        if (dz <= 0) continue;
        const slope = dz / distByCode[nb.code];
        if (slope > bestSlope || (slope === bestSlope && filled[j] < bestElev)) {
          bestCode = nb.code;
          bestSlope = slope;
          bestElev = filled[j];
        }
      }
      if (bestCode === 0) {
        dirs[i] = 0;
        terminalCellCount++;
        hist[0]++;
      } else {
        dirs[i] = bestCode;
        hist[bestCode]++;
      }
    }
  }
  return { dirs, terminalCellCount, directionHistogram: hist };
}

// -------------------------------------------------------- flow accumulation

// Topological accumulation: process cells in descending filled elevation so
// every strictly-higher upstream contributor has already deposited its flow;
// each cell then adds itself and passes the total to its D8 target. Ties never
// exchange flow (flow needs a strictly lower neighbor) so the index tiebreak
// only makes the sort deterministic.
export function flowAccumulation(grid: GridDims, filled: Float64Array, dirs: Uint8Array): Float32Array {
  const { cols, rows } = grid;
  const n = cols * rows;
  const order: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!Number.isNaN(filled[i])) order.push(i);
  }
  order.sort((a, b) => filled[b] - filled[a] || a - b);
  const acc = new Float32Array(n);
  for (const i of order) {
    acc[i] += 1;
    const d = dirs[i];
    if (d === 0) continue;
    const t = d8Target(i, d, cols, rows);
    if (t >= 0) acc[t] += acc[i];
  }
  return acc;
}

// ----------------------------------------------------------- stream network

export interface StreamNet {
  threshold: number;
  mask: Uint8Array; // 1 where acc >= threshold
  count: number;
  cells: [number, number][]; // [col, row], row-major order, capped
  cellsTruncated: boolean;
  totalLengthM: number; // sum of edge lengths between consecutive stream cells
}

// Stream cells are cells whose accumulated upstream count reaches the
// threshold. totalLengthM walks the network along flow paths: every stream
// cell contributes the planimetric length of its edge to its downstream
// neighbor when that neighbor is also a stream cell (cardinal edges use the
// directional cell size, diagonal edges the Euclidean combination), so each
// network edge is counted exactly once.
export function extractStreams(
  grid: GridMetrics,
  dirs: Uint8Array,
  acc: Float32Array,
  threshold: number,
  cellCap: number = STREAM_CELL_CAP,
): StreamNet {
  const { cols, rows, cellSizeXM, cellSizeYM } = grid;
  if (typeof threshold !== "number" || !Number.isFinite(threshold) || threshold < 1) {
    throw new Error(`stream threshold must be a finite number >= 1 (accumulation counts every cell including itself); received ${JSON.stringify(threshold)}`);
  }
  const n = cols * rows;
  const mask = new Uint8Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) {
    if (acc[i] >= threshold) {
      mask[i] = 1;
      count++;
    }
  }
  const diag = Math.sqrt(cellSizeXM * cellSizeXM + cellSizeYM * cellSizeYM);
  const distByCode = [0, cellSizeXM, diag, cellSizeYM, diag, cellSizeXM, diag, cellSizeYM, diag];
  let totalLengthM = 0;
  for (let i = 0; i < n; i++) {
    if (!mask[i]) continue;
    const d = dirs[i];
    if (d === 0) continue;
    const t = d8Target(i, d, cols, rows);
    if (t >= 0 && mask[t]) totalLengthM += distByCode[d];
  }
  const cap = Math.max(0, Math.floor(cellCap));
  const cells: [number, number][] = [];
  let cellsTruncated = false;
  for (let i = 0; i < n; i++) {
    if (!mask[i]) continue;
    if (cells.length >= cap) {
      cellsTruncated = true;
      break;
    }
    cells.push([i % cols, Math.floor(i / cols)]);
  }
  return { threshold, mask, count, cells, cellsTruncated, totalLengthM };
}

// ------------------------------------------------------------ Strahler order

export interface StrahlerResult {
  orders: Uint8Array;
  maxOrder: number;
  perOrderCounts: number[]; // index = order, value = cell count
}

// Per-cell Strahler order over the stream mask (Kahn topological order, no
// elevation needed): headwater stream cells get order 1; a cell whose upstream
// stream cells carry a maximum order m from two or more distinct upstream
// neighbors gets m + 1, otherwise m. Cells only receive their order once every
// upstream stream cell has been processed, so the result is well defined for
// any converging D8 network.
export function streamOrder(grid: GridDims, dirs: Uint8Array, streams: Uint8Array): StrahlerResult {
  const { cols, rows } = grid;
  const n = cols * rows;
  if (dirs.length !== n || streams.length !== n) {
    throw new Error(`streamOrder: dirs length ${dirs.length} and streams length ${streams.length} must both equal cols*rows = ${n}`);
  }
  const orders = new Uint8Array(n);
  const best = new Uint8Array(n);
  const bestCount = new Uint16Array(n);
  const indeg = new Uint16Array(n);
  let streamCount = 0;
  for (let i = 0; i < n; i++) {
    if (!streams[i]) continue;
    streamCount++;
    const t = d8Target(i, dirs[i], cols, rows);
    if (t >= 0 && streams[t]) indeg[t]++;
  }
  const queue: number[] = [];
  for (let i = 0; i < n; i++) {
    if (streams[i] && indeg[i] === 0) queue.push(i);
  }
  let head = 0;
  let processed = 0;
  let maxOrder = 0;
  const perOrder: number[] = [];
  while (head < queue.length) {
    const i = queue[head++];
    processed++;
    const ord = bestCount[i] >= 2 ? best[i] + 1 : Math.max(1, best[i]);
    orders[i] = ord;
    perOrder[ord] = (perOrder[ord] ?? 0) + 1;
    if (ord > maxOrder) maxOrder = ord;
    const t = d8Target(i, dirs[i], cols, rows);
    if (t >= 0 && streams[t]) {
      if (ord > best[t]) {
        best[t] = ord;
        bestCount[t] = 1;
      } else if (ord === best[t]) {
        bestCount[t]++;
      }
      indeg[t]--;
      if (indeg[t] === 0) queue.push(t);
    }
  }
  if (processed < streamCount) {
    throw new Error(`flow directions contain a cycle among ${streamCount - processed} stream cells; Strahler ordering needs an acyclic D8 network (run on a filled grid)`);
  }
  const perOrderCounts: number[] = new Array(maxOrder).fill(0);
  for (let o = 1; o <= maxOrder; o++) perOrderCounts[o - 1] = perOrder[o] ?? 0;
  return { orders, maxOrder, perOrderCounts };
}

// ---------------------------------------------------------------- watershed

export interface WatershedResult {
  outletCol: number;
  outletRow: number;
  cells: number;
  areaM2: number;
  mask: Uint8Array; // 1 = upstream contributing cell of the outlet
  boundaryFc: GeoJsonFeatureCollection | null;
  boundaryNote: string;
  rings: number;
  ringsTruncated: boolean;
}

// Upstream contributing area of an outlet: build the reverse D8 adjacency,
// then walk it from the outlet collecting every cell whose flow path reaches
// it (the outlet itself included). The mask boundary is traced as an honest
// rectilinear polygon along cell edges: every boundary edge between a mask
// cell and a non-mask cell or the grid edge becomes a directed segment
// (interior on the right in screen space, which converts to RFC 7946
// counterclockwise exterior rings after the latitude flip), and segments are
// chained with a right-turn-first preference so diagonally pinching masks
// produce separate rings instead of a figure eight. Multiple rings are
// returned as a MultiPolygon; rings are capped at BOUNDARY_RING_CAP.
export function watershed(
  grid: HydroGrid,
  dirs: Uint8Array,
  outletCol: number,
  outletRow: number,
): WatershedResult {
  const { cols, rows, values, nodata } = grid;
  if (!Number.isInteger(outletCol) || !Number.isInteger(outletRow)) {
    throw new Error(`outlet must be integer grid coordinates; received col ${JSON.stringify(outletCol)}, row ${JSON.stringify(outletRow)}`);
  }
  if (outletCol < 0 || outletCol >= cols) {
    throw new Error(`outletCol ${outletCol} is out of range for a ${cols}-column grid (valid columns are 0..${cols - 1})`);
  }
  if (outletRow < 0 || outletRow >= rows) {
    throw new Error(`outletRow ${outletRow} is out of range for a ${rows}-row grid (valid rows are 0..${rows - 1})`);
  }
  const outletIdx = outletRow * cols + outletCol;
  if (!isValidCell(values, nodata, outletIdx)) {
    throw new Error(`outlet cell (col ${outletCol}, row ${outletRow}) is nodata or NaN; the watershed outlet must be a real elevation cell`);
  }
  const n = cols * rows;
  // reverse adjacency in CSR form (counting sort by target)
  const counts = new Int32Array(n + 1);
  for (let i = 0; i < n; i++) {
    const d = dirs[i];
    if (d === 0) continue;
    const t = d8Target(i, d, cols, rows);
    if (t >= 0) counts[t + 1]++;
  }
  for (let t = 0; t < n; t++) counts[t + 1] += counts[t];
  const src = new Int32Array(counts[n]);
  const cursor = Int32Array.from(counts.subarray(0, n));
  for (let i = 0; i < n; i++) {
    const d = dirs[i];
    if (d === 0) continue;
    const t = d8Target(i, d, cols, rows);
    if (t >= 0) src[cursor[t]++] = i;
  }
  const mask = new Uint8Array(n);
  const stack = new Int32Array(n);
  let sp = 0;
  stack[sp++] = outletIdx;
  mask[outletIdx] = 1;
  let cells = 1;
  while (sp > 0) {
    const t = stack[--sp];
    for (let k = counts[t]; k < counts[t + 1]; k++) {
      const s = src[k];
      if (mask[s]) continue;
      mask[s] = 1;
      cells++;
      stack[sp++] = s;
    }
  }
  const areaM2 = cells * grid.cellSizeM * grid.cellSizeM;

  let boundaryFc: GeoJsonFeatureCollection | null = null;
  let boundaryNote = "";
  let rings = 0;
  let ringsTruncated = false;
  if (!grid.bbox) {
    boundaryNote = "no georeferenced bbox on this raster; watershed boundary GeoJSON omitted (cells and area are still exact)";
  } else {
    const bbox = grid.bbox;
    const traced = traceMaskBoundary(grid, mask);
    rings = traced.rings.length;
    ringsTruncated = traced.truncated;
    boundaryNote = traced.note;
    const ringCoords = traced.rings.map((ring) =>
      ring.map(([x, y]) => [bbox[0] + x * ((bbox[2] - bbox[0]) / cols), bbox[3] - y * ((bbox[3] - bbox[1]) / rows)] as [number, number]),
    );
    const geometry: GeoJsonPolygon | GeoJsonMultiPolygon =
      ringCoords.length === 1
        ? { type: "Polygon", coordinates: [ringCoords[0]] }
        : { type: "MultiPolygon", coordinates: ringCoords.map((r) => [r]) };
    boundaryFc = {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {
            cellCount: cells,
            areaM2,
            ringCount: ringCoords.length,
            trace: "rectilinear cell-edge trace of the watershed mask; exterior rings are counterclockwise per RFC 7946",
          },
          geometry,
        },
      ],
    };
  }
  return { outletCol, outletRow, cells, areaM2, mask, boundaryFc, boundaryNote, rings, ringsTruncated };
}

interface TraceResult {
  rings: [number, number][][]; // grid corner coordinates (col edge index, row edge index)
  truncated: boolean;
  note: string;
}

function traceMaskBoundary(grid: GridDims, mask: Uint8Array): TraceResult {
  const { cols, rows } = grid;
  const inMask = (r: number, c: number): boolean => r >= 0 && r < rows && c >= 0 && c < cols && mask[r * cols + c] === 1;
  // directed boundary segments keyed by start corner; dir 0 = east, 1 = south,
  // 2 = west, 3 = north in grid space (y grows southward)
  const out = new Map<string, { x: number; y: number; dir: number }[]>();
  const pushSeg = (x: number, y: number, dir: number): void => {
    const key = `${x},${y}`;
    const list = out.get(key);
    const seg = { x, y, dir };
    if (list) list.push(seg);
    else out.set(key, [seg]);
  };
  let total = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!inMask(r, c)) continue;
      // north edge: walking east keeps the interior on the right
      if (!inMask(r - 1, c)) { pushSeg(c, r, 0); total++; }
      // east edge: walking south
      if (!inMask(r, c + 1)) { pushSeg(c + 1, r, 1); total++; }
      // south edge: walking west
      if (!inMask(r + 1, c)) { pushSeg(c + 1, r + 1, 2); total++; }
      // west edge: walking north
      if (!inMask(r, c - 1)) { pushSeg(c, r + 1, 3); total++; }
    }
  }
  const rings: [number, number][][] = [];
  let remaining = total;
  let closedEarly = 0;
  const takeFrom = (list: { x: number; y: number; dir: number }[], seg: { x: number; y: number; dir: number }): void => {
    const k = list.indexOf(seg);
    if (k >= 0) list.splice(k, 1);
  };
  while (remaining > 0) {
    let first: { x: number; y: number; dir: number } | null = null;
    let firstList: { x: number; y: number; dir: number }[] | null = null;
    for (const list of out.values()) {
      if (list.length > 0) {
        first = list[0];
        firstList = list;
        break;
      }
    }
    if (!first || !firstList) break;
    takeFrom(firstList, first);
    remaining--;
    const startX = first.x;
    const startY = first.y;
    const pts: [number, number][] = [[startX, startY]];
    let dir = first.dir;
    let x = first.x + (dir === 0 ? 1 : dir === 2 ? -1 : 0);
    let y = first.y + (dir === 1 ? 1 : dir === 3 ? -1 : 0);
    const maxSteps = 4 * total + 8;
    for (let step = 0; step < maxSteps; step++) {
      if (x === startX && y === startY) break;
      const list = out.get(`${x},${y}`) ?? [];
      // turn preference: right turn first, then straight, then back, then
      // left; this keeps diagonally pinching masks as separate tight rings
      const prefs = [(dir + 1) % 4, dir, (dir + 2) % 4, (dir + 3) % 4];
      let picked: { x: number; y: number; dir: number } | null = null;
      for (const pd of prefs) {
        const found = list.find((s) => s.dir === pd);
        if (found) {
          picked = found;
          break;
        }
      }
      if (!picked) {
        closedEarly++;
        pts.push([x, y]);
        break;
      }
      takeFrom(list, picked);
      remaining--;
      // only emit a vertex when the boundary turns; collinear continuation
      // (same direction) is merged so a straight run stays one segment
      if (picked.dir !== dir) pts.push([x, y]);
      dir = picked.dir;
      x = picked.x + (dir === 0 ? 1 : dir === 2 ? -1 : 0);
      y = picked.y + (dir === 1 ? 1 : dir === 3 ? -1 : 0);
    }
    // GeoJSON rings must be explicitly closed: repeat the first corner last
    pts.push([startX, startY]);
    rings.push(pts);
  }
  const truncated = rings.length > BOUNDARY_RING_CAP;
  const kept = truncated ? rings.slice(0, BOUNDARY_RING_CAP) : rings;
  // flip each ring to counterclockwise in geographic space (RFC 7946): the
  // trace runs clockwise in grid space where y grows southward
  for (const ring of kept) ring.reverse();
  return {
    rings: kept,
    truncated,
    note:
      closedEarly === 0
        ? "rectilinear cell-edge trace of the watershed mask, exterior rings counterclockwise"
        : `rectilinear cell-edge trace with ${closedEarly} ring(s) closed defensively at an unbalanced corner`,
  };
}

// ------------------------------------------------------------ slope / aspect

export interface SlopeAspectSummary {
  meanSlopePct: number;
  maxSlopePct: number;
  meanSlopeDeg: number;
  maxSlopeDeg: number;
  aspectHistogram: number[]; // 8 bins of 45 degrees, ASPECT_BINS labels, flat cells excluded
  flatCells: number;
}

export interface SlopeAspectResult {
  slopePct: Float32Array;
  aspectDeg: Float32Array; // -1 on flat cells, NaN where not computed
  computedCells: number;
  edgeCells: number;
  nodataNeighborCells: number;
  summary: SlopeAspectSummary;
}

// Horn 3x3 gradient on the ORIGINAL (unfilled) elevation values, interior
// cells only: dz/dx = ((NE + 2E + SE) - (NW + 2W + SW)) / (8 * cellSizeXM) and
// dz/dyNorth = ((NW + 2N + NE) - (SW + 2S + SE)) / (8 * cellSizeYM), which is
// exact on planar ramps. Slope percent = 100 * sqrt(dzdx^2 + dzdy^2); aspect
// is the compass bearing of the downslope direction atan2(-dzdx, -dzdyNorth),
// normalized to [0, 360), with -1 on flat cells. Grid-edge cells and interior
// cells with a nodata neighbor are not computed (Horn needs a full 3x3
// window) and are disclosed by count instead of silently approximated.
export function slopeAspect(grid: HydroGrid): SlopeAspectResult {
  const { cols, rows, values, nodata, cellSizeXM, cellSizeYM } = grid;
  const n = cols * rows;
  const slopePct = new Float32Array(n).fill(NaN);
  const aspectDeg = new Float32Array(n).fill(NaN);
  const hist = new Array<number>(8).fill(0);
  let computed = 0;
  let flatCells = 0;
  let sumPct = 0;
  let maxPct = 0;
  let sumDeg = 0;
  let maxDeg = 0;
  let nodataNeighborCells = 0;
  if (rows >= 3 && cols >= 3) {
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        const i = r * cols + c;
        let fullWindow = isValidCell(values, nodata, i);
        if (fullWindow) {
          for (const nb of D8_NEIGHBORS) {
            if (!isValidCell(values, nodata, (r + nb.dr) * cols + (c + nb.dc))) {
              fullWindow = false;
              break;
            }
          }
        }
        if (!fullWindow) {
          nodataNeighborCells++;
          continue;
        }
        const z1 = values[i - cols - 1];
        const z2 = values[i - cols];
        const z3 = values[i - cols + 1];
        const z4 = values[i - 1];
        const z6 = values[i + 1];
        const z7 = values[i + cols - 1];
        const z8 = values[i + cols];
        const z9 = values[i + cols + 1];
        const dzdx = (z3 + 2 * z6 + z9 - (z1 + 2 * z4 + z7)) / (8 * cellSizeXM);
        const dzdyNorth = (z1 + 2 * z2 + z3 - (z7 + 2 * z8 + z9)) / (8 * cellSizeYM);
        const slope = Math.sqrt(dzdx * dzdx + dzdyNorth * dzdyNorth);
        const pct = 100 * slope;
        slopePct[i] = pct;
        computed++;
        sumPct += pct;
        if (pct > maxPct) maxPct = pct;
        const deg = (Math.atan(slope) * 180) / Math.PI;
        sumDeg += deg;
        if (deg > maxDeg) maxDeg = deg;
        if (slope <= 1e-12) {
          aspectDeg[i] = -1;
          flatCells++;
        } else {
          let bearing = (Math.atan2(-dzdx, -dzdyNorth) * 180) / Math.PI;
          bearing = ((bearing % 360) + 360) % 360;
          aspectDeg[i] = bearing;
          hist[Math.round(bearing / 45) % 8]++;
        }
      }
    }
  }
  const edgeCells = n - (rows >= 3 && cols >= 3 ? (rows - 2) * (cols - 2) : 0);
  const meanPct = computed > 0 ? sumPct / computed : 0;
  const meanDeg = computed > 0 ? sumDeg / computed : 0;
  return {
    slopePct,
    aspectDeg,
    computedCells: computed,
    edgeCells,
    nodataNeighborCells,
    summary: {
      meanSlopePct: meanPct,
      maxSlopePct: maxPct,
      meanSlopeDeg: meanDeg,
      maxSlopeDeg: maxDeg,
      aspectHistogram: hist,
      flatCells,
    },
  };
}

// ------------------------------------------------------------- PNG overlay

export interface OverlayResult {
  dataUrl: string;
  width: number;
  height: number;
}

// DEM gray preview (minmax stretched valid pixels, transparent nodata) with
// the watershed tinted emerald, stream cells painted blue and the outlet
// marked red; the long edge is capped at PREVIEW_LONG_EDGE (512) with the
// same nearest decimation the other GEO OS previews use.
export function streamOverlayPng(
  grid: HydroGrid,
  streams: Uint8Array | null,
  watershedMask: Uint8Array | null,
  outlet: { col: number; row: number } | null,
): OverlayResult {
  const { cols, rows, values, nodata } = grid;
  const n = cols * rows;
  const mask = new Uint8Array(n);
  for (let i = 0; i < n; i++) mask[i] = isValidCell(values, nodata, i) ? 1 : 0;
  const rgba = grayToRgba(values, mask, cols, rows);
  if (watershedMask) {
    for (let i = 0; i < n; i++) {
      if (!watershedMask[i] || mask[i] === 0) continue;
      const o = i * 4;
      rgba[o] = Math.round(rgba[o] * 0.45 + 16 * 0.55);
      rgba[o + 1] = Math.round(rgba[o + 1] * 0.45 + 185 * 0.55);
      rgba[o + 2] = Math.round(rgba[o + 2] * 0.45 + 129 * 0.55);
    }
  }
  if (streams) {
    for (let i = 0; i < n; i++) {
      if (!streams[i]) continue;
      const o = i * 4;
      rgba[o] = 59;
      rgba[o + 1] = 130;
      rgba[o + 2] = 246;
      rgba[o + 3] = 255;
    }
  }
  if (outlet) {
    const oi = outlet.row * cols + outlet.col;
    if (oi >= 0 && oi < n) {
      const o = oi * 4;
      rgba[o] = 239;
      rgba[o + 1] = 68;
      rgba[o + 2] = 68;
      rgba[o + 3] = 255;
    }
  }
  const dec = decimate(rgba, null, cols, rows, PREVIEW_LONG_EDGE);
  const dataUrl = toPreviewPng(Uint8Array.from(dec.data), dec.width, dec.height);
  return { dataUrl, width: dec.width, height: dec.height };
}

// ------------------------------------------------------------ stage report

// Default stream threshold when the caller does not pass streamThreshold: the
// accumulation value is a count of upstream cells, so 200 means a cell needs
// 200 upstream cells (including itself) before it counts as a stream.
export const DEFAULT_STREAM_THRESHOLD = 200;

// The outlet cell list in the flow summary is capped so a pathological grid
// with thousands of edge outlets cannot bloat the response.
export const OUTLET_CELL_CAP = 64;

export interface FillSummary {
  validCells: number;
  filledCellCount: number;
  maxRaiseM: number;
  epsilonM: number;
  seedCount: number;
}

export interface FlowSummary {
  terminalCellCount: number; // includes nodata cells (they also get code 0)
  directionHistogram: number[]; // index 0 = terminal or nodata, 1..8 = codes
  outletCells: [number, number][]; // valid cells with no lower neighbor, capped
  outletsTruncated: boolean;
}

export interface AccumulationSummary {
  max: number;
  mean: number; // over valid cells
  maxCell: { col: number; row: number } | null;
}

export interface StreamsSummary {
  threshold: number;
  count: number;
  cells: [number, number][]; // [col, row], row-major order, capped at STREAM_CELL_CAP
  cellsTruncated: boolean;
  totalLengthM: number;
  strahlerMaxOrder: number;
  strahlerPerOrderCounts: number[];
}

export interface StrahlerSummary {
  maxOrder: number;
  perOrderCounts: number[]; // index 0 = order 1
}

export interface SlopeSummary {
  computedCells: number;
  edgeCells: number;
  nodataNeighborCells: number;
  meanSlopePct: number;
  maxSlopePct: number;
  meanSlopeDeg: number;
  maxSlopeDeg: number;
  aspectHistogram: number[]; // 8 bins of 45 degrees, ASPECT_BINS labels
  flatCells: number;
}

export interface HydroReportStages {
  fill: FillSummary;
  flow: FlowSummary;
  accumulation: AccumulationSummary;
  streams: StreamsSummary;
  strahler: StrahlerSummary;
  slope: SlopeSummary;
}

export interface HydroReportResult {
  stages: HydroReportStages;
  filled: Float64Array;
  dirs: Uint8Array;
  acc: Float32Array;
  streams: StreamNet;
  strahler: StrahlerResult;
  slope: SlopeAspectResult;
}

// Full D8 chain in one call: fillSinks -> flowDirections -> flowAccumulation
// -> extractStreams -> streamOrder, plus slopeAspect on the original surface.
// Returns the serializable stage summaries the API "report" operation emits
// (plain numbers and arrays only, no typed arrays) together with the raw stage
// arrays so callers can render overlays or run watershed() against the same
// directions without recomputing the chain.
export function hydroReport(grid: HydroGrid, streamThreshold: number): HydroReportResult {
  const { cols, rows, values, nodata } = grid;
  const n = cols * rows;
  let validCells = 0;
  for (let i = 0; i < n; i++) {
    if (isValidCell(values, nodata, i)) validCells++;
  }

  const fill = fillSinks(grid);
  const flow = flowDirections(grid, fill.filled);
  const acc = flowAccumulation(grid, fill.filled, flow.dirs);
  const net = extractStreams(grid, flow.dirs, acc, streamThreshold);
  const strahler = streamOrder(grid, flow.dirs, net.mask);
  const slope = slopeAspect(grid);

  const outletCells: [number, number][] = [];
  let outletsTruncated = false;
  for (let i = 0; i < n; i++) {
    if (flow.dirs[i] !== 0 || Number.isNaN(fill.filled[i])) continue;
    if (outletCells.length >= OUTLET_CELL_CAP) {
      outletsTruncated = true;
      break;
    }
    outletCells.push([i % cols, Math.floor(i / cols)]);
  }

  let accMax = 0;
  let accMaxIdx = -1;
  let accSum = 0;
  for (let i = 0; i < n; i++) {
    if (Number.isNaN(fill.filled[i])) continue;
    accSum += acc[i];
    if (acc[i] > accMax) {
      accMax = acc[i];
      accMaxIdx = i;
    }
  }

  const fillSummary: FillSummary = {
    validCells,
    filledCellCount: fill.filledCellCount,
    maxRaiseM: fill.maxRaiseM,
    epsilonM: fill.epsilonM,
    seedCount: fill.seedCount,
  };
  const flowSummary: FlowSummary = {
    terminalCellCount: flow.terminalCellCount,
    directionHistogram: flow.directionHistogram,
    outletCells,
    outletsTruncated,
  };
  const accumulationSummary: AccumulationSummary = {
    max: accMax,
    mean: validCells > 0 ? accSum / validCells : 0,
    maxCell: accMaxIdx >= 0 ? { col: accMaxIdx % cols, row: Math.floor(accMaxIdx / cols) } : null,
  };
  const streamsSummary: StreamsSummary = {
    threshold: net.threshold,
    count: net.count,
    cells: net.cells,
    cellsTruncated: net.cellsTruncated,
    totalLengthM: net.totalLengthM,
    strahlerMaxOrder: strahler.maxOrder,
    strahlerPerOrderCounts: strahler.perOrderCounts,
  };
  const strahlerSummary: StrahlerSummary = {
    maxOrder: strahler.maxOrder,
    perOrderCounts: strahler.perOrderCounts,
  };
  const slopeSummary: SlopeSummary = {
    computedCells: slope.computedCells,
    edgeCells: slope.edgeCells,
    nodataNeighborCells: slope.nodataNeighborCells,
    meanSlopePct: slope.summary.meanSlopePct,
    maxSlopePct: slope.summary.maxSlopePct,
    meanSlopeDeg: slope.summary.meanSlopeDeg,
    maxSlopeDeg: slope.summary.maxSlopeDeg,
    aspectHistogram: slope.summary.aspectHistogram,
    flatCells: slope.summary.flatCells,
  };

  return {
    stages: {
      fill: fillSummary,
      flow: flowSummary,
      accumulation: accumulationSummary,
      streams: streamsSummary,
      strahler: strahlerSummary,
      slope: slopeSummary,
    },
    filled: fill.filled,
    dirs: flow.dirs,
    acc,
    streams: net,
    strahler,
    slope,
  };
}
