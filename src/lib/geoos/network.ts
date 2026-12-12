// GEO OS network: linear referencing and connectivity math over line datasets.
// Pure functions on GeoJSON FeatureCollections. No I/O, no mock data. Every
// distance is a real haversine length on the mean Earth radius; every failure
// throws a verbatim Error message and is never blanked.
//
// Documented models and tolerances (stated, not hidden):
//   - Segment length and chainage: spherical haversine with the mean Earth
//     radius R = 6371008.8 m. Position interpolation along a segment is linear
//     in degrees between the segment endpoints.
//   - Node merge tolerance: coordinates are rounded to 6 decimal places
//     (1e-6 deg is about 0.11 m of latitude at any latitude and about
//     0.11 * cos(lat) m of longitude) and identical rounded pairs collapse
//     into one graph node. This merges endpoints of separately digitized
//     lines that agree to microdegree precision; the tolerance is reported
//     in every build result via mergeNote.
//   - Snap projection: point-to-segment distance is evaluated in a local
//     flat-earth meter space using the same approximation as terrain3d:
//     110540 m per degree of latitude and 111320 * cos(lat) m per degree of
//     longitude, evaluated at the query latitude. Fine at city scale; the
//     reported snap distance is the planar distance in that space.
//   - Service areas are an approximation: Dijkstra over the edge graph from
//     the nearest network vertex. Nothing is split mid-segment, so reach can
//     differ from a true walk by up to half a frontier segment. The label is
//     carried in every result.

export const EARTH_RADIUS_M = 6371008.8;
export const M_PER_DEG_LAT = 110540;
export const M_PER_DEG_LON_EQUATOR = 111320;
export const NODE_ROUND_DECIMALS = 6;
export const CONNECTIVITY_NODE_CAP = 2000;

export type Position = [number, number];

export function haversineM(a: Position, b: Position): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

// initial forward bearing a to b in degrees 0..360 (0 = north, 90 = east)
export function forwardBearingDeg(a: Position, b: Position): number {
  const rad = Math.PI / 180;
  const f1 = a[1] * rad;
  const f2 = b[1] * rad;
  const dl = (b[0] - a[0]) * rad;
  const y = Math.sin(dl) * Math.cos(f2);
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
  return ((Math.atan2(y, x) / rad) + 360) % 360;
}

export function metersPerDegLon(lat: number): number {
  return M_PER_DEG_LON_EQUATOR * Math.cos((lat * Math.PI) / 180);
}

// ---------- input validation and line extraction ----------

export interface ExtractedLine {
  lineIndex: number;
  featureIndex: number;
  partIndex: number;
  coords: Position[];
  cum: number[]; // cumulative haversine distance at each vertex; cum[0] = 0
  lengthM: number;
}

interface RawFeature {
  geometry: { type: unknown; coordinates: unknown } | null;
}

function isPosition(v: unknown): v is Position {
  return (
    Array.isArray(v) &&
    v.length >= 2 &&
    typeof v[0] === "number" &&
    typeof v[1] === "number" &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1])
  );
}

function isPositionArray(v: unknown): v is Position[] {
  return Array.isArray(v) && v.length > 0 && v.every(isPosition);
}

export function parseFeatureCollection(fc: unknown): RawFeature[] {
  if (!fc || typeof fc !== "object") {
    throw new Error("dataset content is not a GeoJSON object");
  }
  const obj = fc as { type?: unknown; features?: unknown };
  if (obj.type !== "FeatureCollection" || !Array.isArray(obj.features)) {
    throw new Error(`dataset content is not a GeoJSON FeatureCollection (type reads ${String(obj.type)})`);
  }
  return obj.features as RawFeature[];
}

export interface LineStats {
  lineCount: number;
  geometryHistogram: Record<string, number>;
  featureCount: number;
}

// shape census used by the API to explain rejections verbatim
export function lineGeometryStats(fc: unknown): LineStats {
  const features = parseFeatureCollection(fc);
  const histogram: Record<string, number> = {};
  let lineCount = 0;
  for (const f of features) {
    const gt = typeof f.geometry?.type === "string" ? (f.geometry.type as string) : "none";
    histogram[gt] = (histogram[gt] ?? 0) + 1;
    if (gt === "LineString" || gt === "MultiLineString") lineCount++;
  }
  return { lineCount, geometryHistogram: histogram, featureCount: features.length };
}

// extract every LineString (and every part of every MultiLineString) as a
// measured line with cumulative haversine distances at each vertex
export function extractLines(fc: unknown): { lines: ExtractedLine[]; nonLineFeatures: number } {
  const features = parseFeatureCollection(fc);
  const lines: ExtractedLine[] = [];
  let nonLineFeatures = 0;
  for (let fi = 0; fi < features.length; fi++) {
    const f = features[fi];
    const g = f.geometry;
    if (!g || (g.type !== "LineString" && g.type !== "MultiLineString")) {
      nonLineFeatures++;
      continue;
    }
    const parts: unknown[] =
      g.type === "LineString"
        ? [g.coordinates]
        : Array.isArray(g.coordinates)
          ? (g.coordinates as unknown[])
          : [];
    for (let pi = 0; pi < parts.length; pi++) {
      const coords = parts[pi];
      if (!isPositionArray(coords)) {
        throw new Error(`feature ${fi} ${g.type} part ${pi}: coordinates are not an array of [lon, lat] positions`);
      }
      if (coords.length < 2) {
        throw new Error(`feature ${fi} ${g.type} part ${pi} has only ${coords.length} positions; a line needs at least 2`);
      }
      const cum: number[] = [0];
      for (let i = 1; i < coords.length; i++) {
        cum.push(cum[i - 1] + haversineM(coords[i - 1], coords[i]));
      }
      lines.push({
        lineIndex: lines.length,
        featureIndex: fi,
        partIndex: pi,
        coords,
        cum,
        lengthM: cum[cum.length - 1],
      });
    }
  }
  return { lines, nonLineFeatures };
}

function requireLines(fc: unknown): { lines: ExtractedLine[]; nonLineFeatures: number } {
  const ex = extractLines(fc);
  if (ex.lines.length === 0) {
    throw new Error("no LineString or MultiLineString geometry found in the FeatureCollection; linear referencing needs lines");
  }
  return ex;
}

// ---------- shared graph build ----------

export interface GraphNode {
  key: string;
  index: number;
  lon: number;
  lat: number;
  degree: number;
}

export interface GraphEdge {
  edgeIndex: number;
  u: number; // node index
  v: number; // node index
  aKey: string;
  bKey: string;
  aPos: Position;
  bPos: Position;
  lengthM: number;
  lineIndex: number;
}

export interface BuiltGraph {
  lines: ExtractedLine[];
  nodes: GraphNode[];
  nodeByKey: Map<string, GraphNode>;
  edges: GraphEdge[];
  totalLengthM: number;
  nonLineFeatures: number;
  degenerateSegments: number; // consecutive duplicate vertices collapsed
}

function nodeKeyOf(lon: number, lat: number): string {
  const p = Math.pow(10, NODE_ROUND_DECIMALS);
  return `${Math.round(lon * p)}:${Math.round(lat * p)}`;
}

export function buildGraph(fc: unknown): BuiltGraph {
  const { lines, nonLineFeatures } = requireLines(fc);
  const nodeByKey = new Map<string, GraphNode>();
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  let degenerateSegments = 0;
  let totalLengthM = 0;

  const getNode = (lon: number, lat: number): GraphNode => {
    const key = nodeKeyOf(lon, lat);
    let n = nodeByKey.get(key);
    if (!n) {
      n = { key, index: nodes.length, lon, lat, degree: 0 };
      nodeByKey.set(key, n);
      nodes.push(n);
    }
    return n;
  };

  for (const line of lines) {
    for (let i = 1; i < line.coords.length; i++) {
      const a = line.coords[i - 1];
      const b = line.coords[i];
      const na = getNode(a[0], a[1]);
      const nb = getNode(b[0], b[1]);
      if (na.key === nb.key) {
        degenerateSegments++;
        continue;
      }
      const len = line.cum[i] - line.cum[i - 1];
      edges.push({
        edgeIndex: edges.length,
        u: na.index,
        v: nb.index,
        aKey: na.key,
        bKey: nb.key,
        aPos: a,
        bPos: b,
        lengthM: len,
        lineIndex: line.lineIndex,
      });
      na.degree++;
      nb.degree++;
      totalLengthM += len;
    }
  }
  return { lines, nodes, nodeByKey, edges, totalLengthM, nonLineFeatures, degenerateSegments };
}

// ---------- union-find (disjoint set with path compression) ----------

export class UnionFind {
  private parent: Int32Array;
  private size: Int32Array;
  private count: number;

  constructor(n: number) {
    this.parent = new Int32Array(n);
    this.size = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      this.parent[i] = i;
      this.size[i] = 1;
    }
    this.count = n;
  }

  find(x: number): number {
    let root = x;
    while (this.parent[root] !== root) root = this.parent[root];
    while (this.parent[x] !== root) {
      const next = this.parent[x];
      this.parent[x] = root;
      x = next;
    }
    return root;
  }

  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;
    if (this.size[ra] < this.size[rb]) {
      this.parent[ra] = rb;
      this.size[rb] += this.size[ra];
    } else {
      this.parent[rb] = ra;
      this.size[ra] += this.size[rb];
    }
    this.count--;
  }

  componentCount(): number {
    return this.count;
  }

  componentSizes(): number[] {
    const sizes = new Map<number, number>();
    for (let i = 0; i < this.parent.length; i++) {
      const r = this.find(i);
      sizes.set(r, (sizes.get(r) ?? 0) + 1);
    }
    return [...sizes.values()].sort((a, b) => b - a);
  }
}

// ---------- buildNetwork ----------

export interface BuildResult {
  nodeCount: number;
  edgeCount: number;
  segments: number; // number of measured LineStrings (lines) the graph came from
  totalLengthM: number;
  components: number;
  disconnectedComponents: number[]; // component sizes, largest first; more than one entry means the network is disconnected
  lines: { lineIndex: number; featureIndex: number; partIndex: number; vertexCount: number; lengthM: number }[];
  nonLineFeatures: number;
  degenerateSegments: number;
  mergeNote: string;
}

export function buildNetwork(fc: unknown): BuildResult {
  const g = buildGraph(fc);
  const uf = new UnionFind(g.nodes.length);
  for (const e of g.edges) uf.union(e.u, e.v);
  const sizes = g.nodes.length === 0 ? [] : uf.componentSizes();
  return {
    nodeCount: g.nodes.length,
    edgeCount: g.edges.length,
    segments: g.lines.length,
    totalLengthM: g.totalLengthM,
    components: g.nodes.length === 0 ? 0 : uf.componentCount(),
    disconnectedComponents: sizes,
    lines: g.lines.map((l) => ({
      lineIndex: l.lineIndex,
      featureIndex: l.featureIndex,
      partIndex: l.partIndex,
      vertexCount: l.coords.length,
      lengthM: l.lengthM,
    })),
    nonLineFeatures: g.nonLineFeatures,
    degenerateSegments: g.degenerateSegments,
    mergeNote: `nodes merge coordinates rounded to ${NODE_ROUND_DECIMALS} decimals (about 0.11 m at the equator) so shared endpoints and junction vertices become one node`,
  };
}

// ---------- position along a line (shared walker) ----------

function positionAtDistance(line: ExtractedLine, distanceM: number): { lat: number; lon: number; bearingDeg: number } {
  const cum = line.cum;
  let seg = 0;
  for (let i = 0; i < cum.length - 1; i++) {
    if (distanceM <= cum[i + 1] || i === cum.length - 2) {
      seg = i;
      break;
    }
  }
  const span = cum[seg + 1] - cum[seg];
  const f = span > 0 ? (distanceM - cum[seg]) / span : 0;
  const a = line.coords[seg];
  const b = line.coords[seg + 1];
  return {
    lon: a[0] + f * (b[0] - a[0]),
    lat: a[1] + f * (b[1] - a[1]),
    bearingDeg: forwardBearingDeg(a, b),
  };
}

// ---------- chainage ----------

export interface ChainageStation {
  lineIndex: number;
  distanceM: number;
  lat: number;
  lon: number;
}

export interface ChainageResult {
  measureEveryM: number;
  totalLengthM: number;
  stationCount: number;
  lines: { lineIndex: number; totalM: number; stationCount: number }[];
  stations: ChainageStation[]; // grouped by line in line order; each line starts with the 0 m station and ends with the line endpoint (final partial station when the endpoint is not on an interval)
}

export function chainage(fc: unknown, measureEveryM: number): ChainageResult {
  if (typeof measureEveryM !== "number" || !Number.isFinite(measureEveryM) || measureEveryM <= 0) {
    throw new Error(`measureEveryM must be a positive finite number of meters; got ${String(measureEveryM)}`);
  }
  const { lines } = requireLines(fc);
  const stations: ChainageStation[] = [];
  const perLine: { lineIndex: number; totalM: number; stationCount: number }[] = [];
  const eps = 1e-9;
  for (const line of lines) {
    let count = 0;
    for (let k = 0; k * measureEveryM <= line.lengthM + eps; k++) {
      const d = k * measureEveryM;
      const p = positionAtDistance(line, Math.min(d, line.lengthM));
      stations.push({ lineIndex: line.lineIndex, distanceM: Math.min(d, line.lengthM), lat: p.lat, lon: p.lon });
      count++;
    }
    const last = stations[stations.length - 1];
    if (!last || line.lengthM - last.distanceM > eps) {
      const p = positionAtDistance(line, line.lengthM);
      stations.push({ lineIndex: line.lineIndex, distanceM: line.lengthM, lat: p.lat, lon: p.lon });
      count++;
    }
    perLine.push({ lineIndex: line.lineIndex, totalM: line.lengthM, stationCount: count });
  }
  return {
    measureEveryM,
    totalLengthM: lines.reduce((s, l) => s + l.lengthM, 0),
    stationCount: stations.length,
    lines: perLine,
    stations,
  };
}

// ---------- pointAt ----------

export interface PointAtResult {
  lineIndex: number;
  distanceM: number;
  lat: number;
  lon: number;
  bearingDeg: number;
  lineLengthM: number;
  featureIndex: number;
  partIndex: number;
}

export function pointAt(fc: unknown, lineIndex: number, distanceM: number): PointAtResult {
  if (typeof lineIndex !== "number" || !Number.isInteger(lineIndex)) {
    throw new Error(`lineIndex must be an integer; got ${String(lineIndex)}`);
  }
  if (typeof distanceM !== "number" || !Number.isFinite(distanceM)) {
    throw new Error(`distanceM must be a finite number of meters; got ${String(distanceM)}`);
  }
  const { lines } = requireLines(fc);
  if (lineIndex < 0 || lineIndex >= lines.length) {
    throw new Error(`lineIndex ${lineIndex} is out of range: the dataset has ${lines.length} lines (0 to ${lines.length - 1})`);
  }
  const line = lines[lineIndex];
  if (distanceM < 0) {
    throw new Error(`distanceM ${distanceM} is negative; chainage starts at 0 m`);
  }
  if (distanceM > line.lengthM) {
    throw new Error(
      `distanceM ${distanceM} m is out of range for line ${lineIndex}: total chainage is ${line.lengthM} m (valid range 0 to ${line.lengthM} m)`,
    );
  }
  const p = positionAtDistance(line, distanceM);
  return {
    lineIndex,
    distanceM,
    lat: p.lat,
    lon: p.lon,
    bearingDeg: p.bearingDeg,
    lineLengthM: line.lengthM,
    featureIndex: line.featureIndex,
    partIndex: line.partIndex,
  };
}

// ---------- snapToNetwork ----------

export interface SnapResult {
  lat: number; // snapped position
  lon: number;
  distanceM: number; // planar distance in the local meter space described in the header
  lineIndex: number;
  segmentIndex: number;
  stationM: number; // chainage of the snapped position along its line
  query: { lat: number; lon: number };
}

export function snapToNetwork(fc: unknown, lat: number, lon: number): SnapResult {
  if (typeof lat !== "number" || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new Error(`lat must be a finite number in [-90, 90]; got ${String(lat)}`);
  }
  if (typeof lon !== "number" || !Number.isFinite(lon) || lon < -180 || lon > 180) {
    throw new Error(`lon must be a finite number in [-180, 180]; got ${String(lon)}`);
  }
  if (Math.abs(lat) > 89.9) {
    throw new Error(`snap is not defined within 0.1 degrees of the poles: the local meter projection divides by cos(lat) and cos(${lat}) is degenerate`);
  }
  const { lines } = requireLines(fc);
  const mPerLon = metersPerDegLon(lat);
  let best: SnapResult | null = null;
  for (const line of lines) {
    for (let i = 0; i < line.coords.length - 1; i++) {
      const a = line.coords[i];
      const b = line.coords[i + 1];
      // query point sits at the local-space origin (0, 0)
      const x1 = (a[0] - lon) * mPerLon;
      const y1 = (a[1] - lat) * M_PER_DEG_LAT;
      const x2 = (b[0] - lon) * mPerLon;
      const y2 = (b[1] - lat) * M_PER_DEG_LAT;
      const dx = x2 - x1;
      const dy = y2 - y1;
      const l2 = dx * dx + dy * dy;
      const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, (-(x1 * dx + y1 * dy)) / l2));
      const cx = x1 + t * dx;
      const cy = y1 + t * dy;
      const d2 = cx * cx + cy * cy;
      if (best === null || d2 < best.distanceM * best.distanceM) {
        best = {
          lat: lat + cy / M_PER_DEG_LAT,
          lon: lon + cx / mPerLon,
          distanceM: Math.sqrt(d2),
          lineIndex: line.lineIndex,
          segmentIndex: i,
          stationM: line.cum[i] + t * (line.cum[i + 1] - line.cum[i]),
          query: { lat, lon },
        };
      }
    }
  }
  if (best === null) throw new Error("no segments available to snap to (every line collapsed to a single node)");
  return best;
}

// ---------- binary min-heap for Dijkstra ----------

class MinHeap {
  private ids: number[] = [];
  private keys: number[] = [];

  get size(): number {
    return this.ids.length;
  }

  push(id: number, key: number): void {
    this.ids.push(id);
    this.keys.push(key);
    let i = this.ids.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= this.keys[i]) break;
      [this.ids[p], this.ids[i]] = [this.ids[i], this.ids[p]];
      [this.keys[p], this.keys[i]] = [this.keys[i], this.keys[p]];
      i = p;
    }
  }

  pop(): { id: number; key: number } | null {
    if (this.ids.length === 0) return null;
    const id = this.ids[0];
    const key = this.keys[0];
    const lastId = this.ids.pop() as number;
    const lastKey = this.keys.pop() as number;
    if (this.ids.length > 0) {
      this.ids[0] = lastId;
      this.keys[0] = lastKey;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = 2 * i + 2;
        let m = i;
        if (l < this.ids.length && this.keys[l] < this.keys[m]) m = l;
        if (r < this.ids.length && this.keys[r] < this.keys[m]) m = r;
        if (m === i) break;
        [this.ids[m], this.ids[i]] = [this.ids[i], this.ids[m]];
        [this.keys[m], this.keys[i]] = [this.keys[i], this.keys[m]];
        i = m;
      }
    }
    return { id, key };
  }
}

// ---------- serviceAreaApprox ----------

export interface ServiceAreaResult {
  approximation: string;
  center: { lat: number; lon: number };
  radiusM: number;
  snapped: { nodeKey: string; lat: number; lon: number; distanceM: number };
  reachableNodeCount: number;
  reachableEdgeCount: number;
  unreachableEdgeCount: number;
  reachableNetworkLengthM: number;
  totalNetworkLengthM: number;
  reachableEdges: {
    type: "FeatureCollection";
    features: {
      type: "Feature";
      geometry: { type: "LineString"; coordinates: Position[] };
      properties: { edgeIndex: number; lengthM: number; networkDistanceM: number };
    }[];
  };
}

export function serviceAreaApprox(fc: unknown, center: { lat: number; lon: number }, radiusM: number): ServiceAreaResult {
  if (typeof center?.lat !== "number" || !Number.isFinite(center.lat) || center.lat < -90 || center.lat > 90) {
    throw new Error(`center.lat must be a finite number in [-90, 90]; got ${String(center?.lat)}`);
  }
  if (typeof center?.lon !== "number" || !Number.isFinite(center.lon) || center.lon < -180 || center.lon > 180) {
    throw new Error(`center.lon must be a finite number in [-180, 180]; got ${String(center?.lon)}`);
  }
  if (typeof radiusM !== "number" || !Number.isFinite(radiusM) || radiusM <= 0) {
    throw new Error(`radiusM must be a positive finite number of meters; got ${String(radiusM)}`);
  }
  const g = buildGraph(fc);
  if (g.nodes.length === 0) {
    throw new Error("network has no nodes: nothing is reachable");
  }
  // entry point: the nearest graph vertex by haversine (edge-based approximation)
  let src = g.nodes[0];
  let srcDist = haversineM([center.lon, center.lat], [src.lon, src.lat]);
  for (const n of g.nodes) {
    const d = haversineM([center.lon, center.lat], [n.lon, n.lat]);
    if (d < srcDist) {
      srcDist = d;
      src = n;
    }
  }
  // Dijkstra over the edge graph
  const dist = new Array<number>(g.nodes.length).fill(Infinity);
  dist[src.index] = 0;
  const adj: { to: number; len: number; edgeIndex: number }[][] = g.nodes.map(() => []);
  for (const e of g.edges) {
    adj[e.u].push({ to: e.v, len: e.lengthM, edgeIndex: e.edgeIndex });
    adj[e.v].push({ to: e.u, len: e.lengthM, edgeIndex: e.edgeIndex });
  }
  const heap = new MinHeap();
  heap.push(src.index, 0);
  while (heap.size > 0) {
    const top = heap.pop();
    if (!top || top.key > dist[top.id]) continue;
    for (const a of adj[top.id]) {
      const nd = top.key + a.len;
      if (nd < dist[a.to]) {
        dist[a.to] = nd;
        heap.push(a.to, nd);
      }
    }
  }
  const eps = 1e-9;
  const reachableEdges = g.edges.filter((e) => {
    const fromNear = Math.min(dist[e.u], dist[e.v]);
    return fromNear + e.lengthM <= radiusM + eps && dist[e.u] <= radiusM + eps && dist[e.v] <= radiusM + eps;
  });
  const reachableNetworkLengthM = reachableEdges.reduce((s, e) => s + e.lengthM, 0);
  return {
    approximation:
      "approximation: Dijkstra over the edge graph from the nearest network vertex; reach is computed edge by edge with no mid-segment splitting, so it can differ from a true walk by up to half a frontier segment",
    center: { lat: center.lat, lon: center.lon },
    radiusM,
    snapped: { nodeKey: src.key, lat: src.lat, lon: src.lon, distanceM: srcDist },
    reachableNodeCount: dist.filter((d) => d <= radiusM + eps).length,
    reachableEdgeCount: reachableEdges.length,
    unreachableEdgeCount: g.edges.length - reachableEdges.length,
    reachableNetworkLengthM,
    totalNetworkLengthM: g.totalLengthM,
    reachableEdges: {
      type: "FeatureCollection",
      features: reachableEdges.map((e) => ({
        type: "Feature" as const,
        geometry: { type: "LineString" as const, coordinates: [e.aPos, e.bPos] },
        properties: {
          edgeIndex: e.edgeIndex,
          lengthM: e.lengthM,
          networkDistanceM: Math.min(dist[e.u], dist[e.v]),
        },
      })),
    },
  };
}

// ---------- connectivityReport ----------

export interface CutNode {
  nodeKey: string;
  lat: number;
  lon: number;
  degree: number;
  componentsAfterRemoval: number;
}

export interface ConnectivityResult {
  nodeCount: number;
  edgeCount: number;
  segments: number;
  totalLengthM: number;
  components: number;
  componentSizes: number[];
  cutNodes: CutNode[];
  cutNodeScan: string;
  orphanSegments: { lineIndex: number; lengthM: number; note: string }[];
  isolatedNodeCount: number;
}

function countComponentsExcluding(nodes: GraphNode[], edges: GraphEdge[], exclude: number): number {
  const uf = new UnionFind(nodes.length);
  for (const e of edges) {
    if (e.u === exclude || e.v === exclude) continue;
    uf.union(e.u, e.v);
  }
  // components among nodes that still exist (the excluded node leaves the graph)
  const roots = new Set<number>();
  for (const n of nodes) {
    if (n.index === exclude) continue;
    roots.add(uf.find(n.index));
  }
  return roots.size;
}

export function connectivityReport(fc: unknown): ConnectivityResult {
  const g = buildGraph(fc);
  const uf = new UnionFind(g.nodes.length);
  for (const e of g.edges) uf.union(e.u, e.v);
  const componentSizes = g.nodes.length === 0 ? [] : uf.componentSizes();
  const components = g.nodes.length === 0 ? 0 : uf.componentCount();

  const cutNodes: CutNode[] = [];
  let cutNodeScan: string;
  if (g.nodes.length > CONNECTIVITY_NODE_CAP) {
    cutNodeScan = `skipped: ${g.nodes.length} nodes exceeds the ${CONNECTIVITY_NODE_CAP}-node brute force cap; the cut node list is empty because it was not computed, not because there are none`;
  } else {
    for (const n of g.nodes) {
      const after = countComponentsExcluding(g.nodes, g.edges, n.index);
      if (after > components) {
        cutNodes.push({
          nodeKey: n.key,
          lat: n.lat,
          lon: n.lon,
          degree: n.degree,
          componentsAfterRemoval: after,
        });
      }
    }
    cutNodeScan = `full brute force over ${g.nodes.length} nodes (cap ${CONNECTIVITY_NODE_CAP}): each node removed and remaining components recounted`;
  }

  // orphan segments: lines none of whose nodes are shared with any other line
  const nodeLines = new Map<string, Set<number>>();
  for (const line of g.lines) {
    for (const p of line.coords) {
      const key = nodeKeyOf(p[0], p[1]);
      const set = nodeLines.get(key);
      if (set) set.add(line.lineIndex);
      else nodeLines.set(key, new Set([line.lineIndex]));
    }
  }
  const orphanSegments: { lineIndex: number; lengthM: number; note: string }[] = [];
  for (const line of g.lines) {
    const keys = new Set(line.coords.map((p) => nodeKeyOf(p[0], p[1])));
    const shared = [...keys].some((k) => (nodeLines.get(k)?.size ?? 0) > 1);
    if (!shared) {
      orphanSegments.push({
        lineIndex: line.lineIndex,
        lengthM: line.lengthM,
        note: `line ${line.lineIndex} shares no node with any other line: it is its own disconnected piece`,
      });
    }
  }
  const isolatedNodeCount = g.nodes.filter((n) => n.degree === 0).length;
  return {
    nodeCount: g.nodes.length,
    edgeCount: g.edges.length,
    segments: g.lines.length,
    totalLengthM: g.totalLengthM,
    components,
    componentSizes,
    cutNodes,
    cutNodeScan,
    orphanSegments,
    isolatedNodeCount,
  };
}
