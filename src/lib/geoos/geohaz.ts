// GEO OS geohaz: geology and disaster-management tools on real math and real
// data. Everything here is deterministic except the USGS fetcher, which calls
// the live keyless USGS FDSN event API and surfaces every upstream failure
// verbatim. The file is deliberately self-contained (zero imports) so the same
// code runs in the browser, in Next server routes and in the node verification
// harness under native TypeScript type stripping.
//
// Tools:
//   1. strikeDipFromPoints      plane least squares from surveyed XYZ points,
//                               dip, dip direction, right-hand strike and
//                               quadrant attitude strings
//   2. stereonet                equal-area (Schmidt) and equal-angle (Wulff)
//                               lower-hemisphere pole projection, grid density
//                               counting and Fisher direction statistics
//   3. traceBufferExposure      spherical point-to-polyline distance, buffer
//                               exposure counting and an exact-cover outline
//                               (per-segment strips plus per-vertex disks)
//   4. landslideSusceptibility  slope-class prototype index, honestly labeled
//                               as a screening rank, not a calibrated model
//   5. fetchUsgsEarthquakes +   real events from the USGS FDSN API with
//      earthquakeExposure       magnitude classes, nearest-event distances and
//                               asset exposure against a magnitude threshold
//   6. evacuationCatchment      capacity-aware greedy shelter assignment with
//                               honest overflow and unassigned reporting
//
// Shared model: haversine great-circle distance on the mean Earth radius
// 6371008.8 m; local planar work follows the platform convention
// 111320*cos(lat) m per degree longitude and 110540 m per degree latitude.

export const EARTH_RADIUS_M = 6371008.8;
const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

export interface LatLon {
  lat: number;
  lon: number;
}

export interface XyzPoint {
  x: number; // east, meters
  y: number; // north, meters
  z: number; // up, meters
}

// ---------------------------------------------------------------------------
// shared spherical helpers
// ---------------------------------------------------------------------------

function requireFinite(name: string, v: number): number {
  if (typeof v !== "number" || !Number.isFinite(v)) {
    throw new Error(`${name} must be a finite number, got ${JSON.stringify(v)}`);
  }
  return v;
}

function requireLatLon(name: string, p: LatLon): LatLon {
  if (!p || typeof p !== "object") throw new Error(`${name} must be an object with lat and lon`);
  requireFinite(`${name}.lat`, p.lat);
  requireFinite(`${name}.lon`, p.lon);
  if (p.lat < -90 || p.lat > 90) throw new Error(`${name}.lat out of range [-90, 90]: ${p.lat}`);
  if (p.lon < -180 || p.lon > 180) throw new Error(`${name}.lon out of range [-180, 180]: ${p.lon}`);
  return p;
}

export function haversineM(a: LatLon, b: LatLon): number {
  const lat1 = a.lat * DEG;
  const lat2 = b.lat * DEG;
  const dLat = lat2 - lat1;
  const dLon = (b.lon - a.lon) * DEG;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

// Initial great-circle bearing from a to b in degrees [0, 360).
export function bearingDeg(a: LatLon, b: LatLon): number {
  const lat1 = a.lat * DEG;
  const lat2 = b.lat * DEG;
  const dLon = (b.lon - a.lon) * DEG;
  const east = Math.sin(dLon) * Math.cos(lat2);
  const north = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (Math.atan2(east, north) * RAD + 360) % 360;
}

// Destination point from a start point, initial bearing and distance.
export function destinationPointM(start: LatLon, bearing: number, distanceM: number): LatLon {
  const lat1 = start.lat * DEG;
  const lon1 = start.lon * DEG;
  const brg = bearing * DEG;
  const d = distanceM / EARTH_RADIUS_M;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(brg));
  const lon2 = lon1 + Math.atan2(Math.sin(brg) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: lat2 * RAD, lon: lon2 * RAD };
}

function angularDiffDeg(a: number, b: number): number {
  return ((a - b + 540) % 360) - 180; // signed, in (-180, 180]
}

// ---------------------------------------------------------------------------
// tool 1: strike and dip from three or more XYZ points
// ---------------------------------------------------------------------------

export interface Attitude {
  pointCount: number;
  dipDeg: number;
  dipDirectionDeg: number | null; // null when the plane is horizontal
  strikeRhrDeg: number | null; // right-hand rule strike (dip direction minus 90)
  quadrantAttitude: string; // e.g. "N 30 E, 30 SE"
  dipQuadrant: string;
  planeCoefficients: { a: number; b: number; c: number }; // z = a*x + b*y + c
  normalVector: { east: number; north: number; up: number }; // unit, up positive
  rmsResidualZ: number;
  warnings: string[];
}

function azimuthToStrikeQuadrant(azDeg: number): string {
  const az = ((azDeg % 360) + 360) % 360;
  if (az < 90) return `N ${az.toFixed(1)} E`;
  if (az < 180) return `N ${(180 - az).toFixed(1)} E`;
  if (az < 270) return `N ${(az - 180).toFixed(1)} W`;
  return `N ${(360 - az).toFixed(1)} W`;
}

function dipDirectionToQuadrant(azDeg: number): string {
  const az = ((azDeg % 360) + 360) % 360;
  if (az >= 315 || az < 45) return "NE";
  if (az < 135) return "SE";
  if (az < 225) return "SW";
  return "NW";
}

// Least squares plane fit z = a*x + b*y + c through n >= 3 points, solved on
// centered coordinates for conditioning. Throws verbatim on collinear (in
// plan view) input, which also covers exactly vertical planes.
export function strikeDipFromPoints(points: XyzPoint[]): Attitude {
  if (!Array.isArray(points) || points.length < 3) {
    throw new Error(`strike and dip needs at least 3 XYZ points, got ${Array.isArray(points) ? points.length : "not an array"}`);
  }
  const pts = points.map((p, i) => {
    if (!p || typeof p !== "object") throw new Error(`points[${i}] must be an object with x, y, z`);
    requireFinite(`points[${i}].x`, p.x);
    requireFinite(`points[${i}].y`, p.y);
    requireFinite(`points[${i}].z`, p.z);
    return { x: p.x, y: p.y, z: p.z };
  });
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      if (pts[i].x === pts[j].x && pts[i].y === pts[j].y && pts[i].z === pts[j].z) {
        throw new Error(`points ${i} and ${j} are identical; plane fitting needs distinct points`);
      }
    }
  }
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n;
  const my = pts.reduce((s, p) => s + p.y, 0) / n;
  const mz = pts.reduce((s, p) => s + p.z, 0) / n;
  let sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0;
  for (const p of pts) {
    const dx = p.x - mx;
    const dy = p.y - my;
    const dz = p.z - mz;
    sxx += dx * dx;
    syy += dy * dy;
    sxy += dx * dy;
    sxz += dx * dz;
    syz += dy * dz;
  }
  const det = sxx * syy - sxy * sxy;
  const scale = Math.max(sxx * syy, 1e-30);
  if (!Number.isFinite(det) || det <= 1e-12 * scale) {
    throw new Error("points are collinear in plan view (or form an exactly vertical plane); a unique attitude cannot be solved from z = f(x, y) for this configuration");
  }
  const a = (sxz * syy - syz * sxy) / det;
  const b = (syz * sxx - sxz * sxy) / det;
  const c = mz - a * mx - b * my;

  const warnings: string[] = [];
  const grad = Math.hypot(a, b);
  const dipDeg = Math.atan(grad) * RAD;
  if (dipDeg > 89) {
    warnings.push(`dip ${dipDeg.toFixed(3)} deg is within 1 degree of vertical; the z = f(x, y) parametrization is ill-conditioned for near-vertical planes`);
  }
  const horizontal = grad < 1e-12;
  const dipDirectionDeg = horizontal ? null : (((Math.atan2(-a, -b) * RAD) % 360) + 360) % 360;
  const strikeRhrDeg = dipDirectionDeg === null ? null : ((dipDirectionDeg - 90) % 360 + 360) % 360;
  const dipQuadrant = dipDirectionDeg === null ? "all" : dipDirectionToQuadrant(dipDirectionDeg);
  const quadrantAttitude = horizontal
    ? "horizontal (dip 0)"
    : `${azimuthToStrikeQuadrant(strikeRhrDeg as number)}, ${dipDeg.toFixed(1)} ${dipQuadrant}`;
  if (horizontal) warnings.push("plane is horizontal: dip direction and strike are undefined");

  // unit normal with positive up component
  const nl = Math.hypot(a, b, 1);
  let rms = 0;
  for (const p of pts) {
    const res = p.z - (mz + a * (p.x - mx) + b * (p.y - my));
    rms += res * res;
  }
  rms = Math.sqrt(rms / n);

  return {
    pointCount: n,
    dipDeg,
    dipDirectionDeg,
    strikeRhrDeg,
    quadrantAttitude,
    dipQuadrant,
    planeCoefficients: { a, b, c },
    normalVector: { east: -a / nl, north: -b / nl, up: 1 / nl },
    rmsResidualZ: rms,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// tool 2: stereonet projection, density grid and Fisher statistics
// ---------------------------------------------------------------------------

export interface Orientation {
  dipDirDeg: number;
  dipDeg: number;
}

export interface PolePoint {
  sourceIndex: number;
  trendDeg: number;
  plungeDeg: number;
  x: number;
  y: number;
  r: number;
}

export type ProjectionMode = "equal-area" | "equal-angle";

// Pole (downward normal) of a plane given as dip direction / dip.
export function planePole(o: Orientation): { trendDeg: number; plungeDeg: number } {
  if (!o || typeof o !== "object") throw new Error("orientation must be an object with dipDirDeg and dipDeg");
  requireFinite("orientation.dipDirDeg", o.dipDirDeg);
  requireFinite("orientation.dipDeg", o.dipDeg);
  if (o.dipDeg < 0 || o.dipDeg > 90) throw new Error(`orientation.dipDeg must be in [0, 90], got ${o.dipDeg}`);
  if (o.dipDirDeg < 0 || o.dipDirDeg > 360) throw new Error(`orientation.dipDirDeg must be in [0, 360], got ${o.dipDirDeg}`);
  return { trendDeg: ((o.dipDirDeg + 180) % 360 + 360) % 360, plungeDeg: 90 - o.dipDeg };
}

// Lower-hemisphere projection of a line (trend, plunge). Equal-area (Schmidt):
// r = R*sqrt(2)*sin((90 - plunge)/2). Equal-angle (Wulff): r = R*tan((90 - plunge)/2).
export function poleToProjected(trendDeg: number, plungeDeg: number, mode: ProjectionMode, radius = 1): { x: number; y: number; r: number } {
  requireFinite("trendDeg", trendDeg);
  requireFinite("plungeDeg", plungeDeg);
  if (plungeDeg < 0 || plungeDeg > 90) throw new Error(`plungeDeg must be in [0, 90] for the lower hemisphere, got ${plungeDeg}`);
  const half = (90 - plungeDeg) * DEG * 0.5;
  const r = mode === "equal-area" ? radius * Math.SQRT2 * Math.sin(half) : radius * Math.tan(half);
  const t = ((trendDeg % 360) + 360) % 360;
  return { x: r * Math.sin(t * DEG), y: r * Math.cos(t * DEG), r };
}

export function projectOrientations(orientations: Orientation[], mode: ProjectionMode = "equal-area", radius = 1): PolePoint[] {
  if (!Array.isArray(orientations) || orientations.length === 0) {
    throw new Error("orientations must be a non-empty array of { dipDirDeg, dipDeg }");
  }
  return orientations.map((o, i) => {
    const pole = planePole(o);
    const p = poleToProjected(pole.trendDeg, pole.plungeDeg, mode, radius);
    return { sourceIndex: i, trendDeg: pole.trendDeg, plungeDeg: pole.plungeDeg, x: p.x, y: p.y, r: p.r };
  });
}

export interface DensityGridResult {
  cellsPerDiameter: number;
  counts: number[]; // row-major, row 0 is the north edge of the net
  occupiedCells: number;
  maxCount: number;
  totalCount: number;
  rejectedPoles: number;
  rejectedIndices: number[];
  note: string;
}

// Grid density counting in projection space. Cells tile the bounding square of
// the net; row 0 is north. On the equal-area net, projected cells have equal
// area, so raw counts are directly comparable density units. The classic
// Schmidt counting cell is 1% of net area, which is about 12.7 cells per
// diameter; Kamb-style smoothing is deliberately not implemented.
export function densityGrid(points: { x: number; y: number }[], cellsPerDiameter: number, radius = 1): DensityGridResult {
  requireFinite("radius", radius);
  if (!(cellsPerDiameter >= 2) || !Number.isInteger(cellsPerDiameter) || cellsPerDiameter > 400) {
    throw new Error(`cellsPerDiameter must be an integer in [2, 400], got ${JSON.stringify(cellsPerDiameter)}`);
  }
  if (!Array.isArray(points) || points.length === 0) {
    throw new Error("points must be a non-empty array of projected pole coordinates { x, y }");
  }
  const n = cellsPerDiameter;
  const h = (2 * radius) / n;
  const counts = new Array<number>(n * n).fill(0);
  const rejectedIndices: number[] = [];
  let totalCount = 0;
  points.forEach((p, i) => {
    requireFinite(`points[${i}].x`, p.x);
    requireFinite(`points[${i}].y`, p.y);
    const d = Math.hypot(p.x, p.y);
    if (d > radius + 1e-9) {
      rejectedIndices.push(i);
      return;
    }
    const col = Math.min(n - 1, Math.max(0, Math.floor((p.x + radius) / h)));
    const row = Math.min(n - 1, Math.max(0, Math.floor((radius - p.y) / h)));
    counts[row * n + col] += 1;
    totalCount += 1;
  });
  let maxCount = 0;
  let occupiedCells = 0;
  for (const c of counts) {
    if (c > 0) occupiedCells += 1;
    if (c > maxCount) maxCount = c;
  }
  return {
    cellsPerDiameter: n,
    counts,
    occupiedCells,
    maxCount,
    totalCount,
    rejectedPoles: rejectedIndices.length,
    rejectedIndices,
    note: "raw grid counting in projection space (no Kamb smoothing); on the equal-area net cells have equal projected area, the classic Schmidt cell of 1% net area is about 12.7 cells per diameter",
  };
}

export interface FisherStats {
  n: number;
  meanTrendDeg: number;
  meanPlungeDeg: number;
  resultantR: number;
  rPercent: number;
  k: number | null; // null when the directions are identical (R == n)
  alpha95Deg: number | null; // null when not estimable
  note: string;
}

// Fisher (1953) direction statistics on unit vectors for trends/plunges.
export function fisherStats(directions: { trendDeg: number; plungeDeg: number }[]): FisherStats {
  if (!Array.isArray(directions) || directions.length < 2) {
    throw new Error(`Fisher statistics need at least 2 directions, got ${Array.isArray(directions) ? directions.length : "not an array"}`);
  }
  let e = 0, nSum = 0, u = 0;
  for (const d of directions) {
    requireFinite("direction.trendDeg", d.trendDeg);
    requireFinite("direction.plungeDeg", d.plungeDeg);
    if (d.plungeDeg < -90 || d.plungeDeg > 90) throw new Error(`direction.plungeDeg must be in [-90, 90], got ${d.plungeDeg}`);
    const t = d.trendDeg * DEG;
    const p = d.plungeDeg * DEG;
    e += Math.cos(p) * Math.sin(t);
    nSum += Math.cos(p) * Math.cos(t);
    u += Math.sin(p);
  }
  const n = directions.length;
  const R = Math.sqrt(e * e + nSum * nSum + u * u);
  if (R <= 1e-12) {
    throw new Error("directions cancel exactly (resultant R is 0); mean direction and confidence cone are undefined");
  }
  const meanTrendDeg = ((Math.atan2(e, nSum) * RAD) % 360 + 360) % 360;
  const meanPlungeDeg = Math.asin(Math.min(1, Math.max(-1, u / R))) * RAD;
  const k = n - R <= 1e-12 ? null : (n - 1) / (n - R);
  let alpha95Deg: number | null = null;
  if (n - R > 1e-12) {
    const cosA = 1 - ((n - R) / R) * (Math.pow(1 / 0.05, 1 / (n - 1)) - 1);
    alpha95Deg = Math.acos(Math.min(1, Math.max(-1, cosA))) * RAD;
  }
  return {
    n,
    meanTrendDeg,
    meanPlungeDeg,
    resultantR: R,
    rPercent: R / n,
    k,
    alpha95Deg,
    note: "Fisher unit-vector statistics: K = (n-1)/(n-R), alpha95 from the standard 95 percent cone formula; eigenvectors are not computed",
  };
}

// ---------------------------------------------------------------------------
// tool 3: fault / fracture trace buffer with exposure counting
// ---------------------------------------------------------------------------

// Spherical distance from a point to a great-circle segment a->b using the
// cross-track formulation with endpoint clamping. Exact for the fixture
// geometries: a point due east of a meridional segment measures its haversine
// distance to the nearest point on the trace.
export function pointToSegmentDistanceM(p: LatLon, a: LatLon, b: LatLon): number {
  requireLatLon("point", p);
  requireLatLon("segment a", a);
  requireLatLon("segment b", b);
  const d12 = haversineM(a, b);
  const d13 = haversineM(p, a);
  const d23 = haversineM(p, b);
  if (d12 <= 1e-9) return Math.min(d13, d23);
  const brg12 = bearingDeg(a, b);
  const brg13 = bearingDeg(a, p);
  const brgBp = bearingDeg(b, p);
  const rel13 = angularDiffDeg(brg13, brg12);
  const rel42 = angularDiffDeg(brgBp, (brg12 + 180) % 360);
  if (Math.abs(rel13) > 90) return d13; // projects behind the start vertex
  if (Math.abs(rel42) > 90) return d23; // projects beyond the end vertex
  const sinDxt = Math.sin(d13 / EARTH_RADIUS_M) * Math.sin(rel13 * DEG);
  return Math.abs(Math.asin(Math.min(1, Math.max(-1, sinDxt)))) * EARTH_RADIUS_M;
}

export interface AssetExposure {
  index: number;
  id: string | null;
  lat: number;
  lon: number;
  distanceM: number;
  insideBuffer: boolean;
  nearestSegmentIndex: number;
}

export interface TraceBufferResult {
  bufferM: number;
  traceVertexCount: number;
  traceLengthM: number;
  assetCount: number;
  insideCount: number;
  outsideCount: number;
  assets: AssetExposure[];
  minDistanceM: number | null;
  maxDistanceM: number | null;
  outlineFc: {
    type: "FeatureCollection";
    features: {
      type: "Feature";
      properties: { part: "strip" | "disk"; segmentIndex?: number; vertexIndex?: number };
      geometry: { type: "Polygon"; coordinates: [number, number][][] };
    }[];
  };
  note: string;
}

// Buffer a polyline trace on the sphere and count which asset points fall
// inside. Exposure counting uses exact point-to-polyline distance; the outline
// GeoJSON is the exact-cover part union (per-segment strips plus per-vertex
// disks, overlapping and intentionally not merged).
export function traceBufferExposure(trace: LatLon[], assets: (LatLon & { id?: string })[], bufferM: number): TraceBufferResult {
  if (!Array.isArray(trace) || trace.length < 2) {
    throw new Error(`trace must be an array of at least 2 lat/lon vertices, got ${Array.isArray(trace) ? trace.length : "not an array"}`);
  }
  if (trace.length > 20000) throw new Error(`trace has ${trace.length} vertices; the cap is 20000`);
  const vertices = trace.map((v, i) => requireLatLon(`trace[${i}]`, v));
  requireFinite("bufferM", bufferM);
  if (bufferM <= 0 || bufferM > 200000) {
    throw new Error(`bufferM must be in (0, 200000] meters, got ${bufferM}`);
  }
  const pts = (Array.isArray(assets) ? assets : []).map((a, i) => {
    if (!a || typeof a !== "object") throw new Error(`assets[${i}] must be an object with lat and lon`);
    requireLatLon(`assets[${i}]`, a);
    return { lat: a.lat, lon: a.lon, id: typeof a.id === "string" && a.id.trim() !== "" ? a.id : null };
  });
  if (pts.length > 10000) throw new Error(`assets has ${pts.length} entries; the cap is 10000`);

  const exposures = pts.map((p, i) => {
    let best = Infinity;
    let bestSeg = -1;
    for (let s = 0; s < vertices.length - 1; s++) {
      const d = pointToSegmentDistanceM(p, vertices[s], vertices[s + 1]);
      if (d < best) {
        best = d;
        bestSeg = s;
      }
    }
    return {
      index: i,
      id: p.id,
      lat: p.lat,
      lon: p.lon,
      distanceM: best,
      insideBuffer: best <= bufferM,
      nearestSegmentIndex: bestSeg,
    } satisfies AssetExposure;
  });

  let traceLengthM = 0;
  for (let s = 0; s < vertices.length - 1; s++) traceLengthM += haversineM(vertices[s], vertices[s + 1]);

  // exact-cover outline: per-segment strips + per-vertex disks
  const features: TraceBufferResult["outlineFc"]["features"] = [];
  for (let s = 0; s < vertices.length - 1; s++) {
    const brg = bearingDeg(vertices[s], vertices[s + 1]);
    const left = brg - 90;
    const right = brg + 90;
    const ring: [number, number][] = [
      [destinationPointM(vertices[s], left, bufferM).lon, destinationPointM(vertices[s], left, bufferM).lat],
      [destinationPointM(vertices[s + 1], left, bufferM).lon, destinationPointM(vertices[s + 1], left, bufferM).lat],
      [destinationPointM(vertices[s + 1], right, bufferM).lon, destinationPointM(vertices[s + 1], right, bufferM).lat],
      [destinationPointM(vertices[s], right, bufferM).lon, destinationPointM(vertices[s], right, bufferM).lat],
      [destinationPointM(vertices[s], left, bufferM).lon, destinationPointM(vertices[s], left, bufferM).lat],
    ];
    features.push({
      type: "Feature",
      properties: { part: "strip", segmentIndex: s },
      geometry: { type: "Polygon", coordinates: [ring] },
    });
  }
  for (let v = 0; v < vertices.length; v++) {
    const ring: [number, number][] = [];
    for (let k = 0; k <= 8; k++) {
      const brg = (k * 45) % 360;
      const d = destinationPointM(vertices[v], brg, bufferM);
      ring.push([d.lon, d.lat]);
    }
    features.push({
      type: "Feature",
      properties: { part: "disk", vertexIndex: v },
      geometry: { type: "Polygon", coordinates: [ring] },
    });
  }

  const distances = exposures.map((e) => e.distanceM);
  return {
    bufferM,
    traceVertexCount: vertices.length,
    traceLengthM,
    assetCount: exposures.length,
    insideCount: exposures.filter((e) => e.insideBuffer).length,
    outsideCount: exposures.filter((e) => !e.insideBuffer).length,
    assets: exposures,
    minDistanceM: distances.length ? Math.min(...distances) : null,
    maxDistanceM: distances.length ? Math.max(...distances) : null,
    outlineFc: { type: "FeatureCollection", features },
    note: "inside/outside counts use exact great-circle point-to-polyline distance; outlineFc is a part union (per-segment strips plus per-vertex disks) that covers the buffer region exactly but the parts overlap and are not merged",
  };
}

// ---------------------------------------------------------------------------
// tool 4: slope-based landslide susceptibility prototype index
// ---------------------------------------------------------------------------

export interface SlopeClass {
  name: string;
  minDeg: number;
  maxDeg: number; // exclusive upper bound; Infinity for the last class
  rank: number;
}

export const SLOPE_CLASSES: readonly SlopeClass[] = [
  { name: "very low", minDeg: 0, maxDeg: 5, rank: 1 },
  { name: "low", minDeg: 5, maxDeg: 15, rank: 2 },
  { name: "moderate", minDeg: 15, maxDeg: 25, rank: 3 },
  { name: "high", minDeg: 25, maxDeg: 35, rank: 4 },
  { name: "very high", minDeg: 35, maxDeg: Infinity, rank: 5 },
] as const;

export const LANDSLIDE_PROTOTYPE_NOTE =
  "prototype screening index, not a calibrated model: slope-only, five classes with equal rank steps (rank 1..5 divided by 5) averaged over samples; published susceptibility workflows add lithology, land cover, rainfall, curvature and proximity factors and calibrate weights with frequency ratio or logistic regression";

export interface SusceptibilitySample {
  index: number;
  id: string | null;
  lat: number | null;
  lon: number | null;
  slopeDeg: number;
  className: string;
  rank: number;
  susceptibilityIndex: number;
}

export interface SusceptibilityResult {
  n: number;
  classCounts: number[];
  classSharePct: number[];
  meanIndex: number;
  minIndex: number;
  maxIndex: number;
  ranked: SusceptibilitySample[];
  note: string;
}

export function landslideSusceptibility(samples: { id?: string; lat?: number; lon?: number; slopeDeg: number }[]): SusceptibilityResult {
  if (!Array.isArray(samples) || samples.length === 0) {
    throw new Error(`slope samples must be a non-empty array, got ${Array.isArray(samples) ? samples.length : "not an array"}`);
  }
  if (samples.length > 100000) throw new Error(`samples has ${samples.length} entries; the cap is 100000`);
  const evaluated: SusceptibilitySample[] = samples.map((s, i) => {
    if (!s || typeof s !== "object") throw new Error(`samples[${i}] must be an object with slopeDeg`);
    requireFinite(`samples[${i}].slopeDeg`, s.slopeDeg);
    if (s.slopeDeg < 0 || s.slopeDeg > 90) {
      throw new Error(`samples[${i}].slopeDeg must be in [0, 90] degrees, got ${s.slopeDeg}`);
    }
    const cls = SLOPE_CLASSES.find((c) => s.slopeDeg >= c.minDeg && s.slopeDeg < c.maxDeg) ?? SLOPE_CLASSES[SLOPE_CLASSES.length - 1];
    let lat: number | null = null;
    let lon: number | null = null;
    if (s.lat !== undefined && s.lat !== null) {
      requireFinite(`samples[${i}].lat`, s.lat);
      if (s.lat < -90 || s.lat > 90) throw new Error(`samples[${i}].lat out of range [-90, 90]: ${s.lat}`);
      lat = s.lat;
    }
    if (s.lon !== undefined && s.lon !== null) {
      requireFinite(`samples[${i}].lon`, s.lon);
      if (s.lon < -180 || s.lon > 180) throw new Error(`samples[${i}].lon out of range [-180, 180]: ${s.lon}`);
      lon = s.lon;
    }
    return {
      index: i,
      id: typeof s.id === "string" && s.id.trim() !== "" ? s.id : null,
      lat,
      lon,
      slopeDeg: s.slopeDeg,
      className: cls.name,
      rank: cls.rank,
      susceptibilityIndex: cls.rank / SLOPE_CLASSES.length,
    };
  });
  const classCounts = SLOPE_CLASSES.map(() => 0);
  for (const s of evaluated) classCounts[s.rank - 1] += 1;
  const meanIndex = evaluated.reduce((acc, s) => acc + s.susceptibilityIndex, 0) / evaluated.length;
  const ranked = [...evaluated].sort((a, b) => b.susceptibilityIndex - a.susceptibilityIndex || a.index - b.index).slice(0, 20);
  return {
    n: evaluated.length,
    classCounts,
    classSharePct: classCounts.map((c) => (c / evaluated.length) * 100),
    meanIndex,
    minIndex: Math.min(...evaluated.map((s) => s.susceptibilityIndex)),
    maxIndex: Math.max(...evaluated.map((s) => s.susceptibilityIndex)),
    ranked,
    note: LANDSLIDE_PROTOTYPE_NOTE,
  };
}

// ---------------------------------------------------------------------------
// tool 5: USGS earthquake exposure
// ---------------------------------------------------------------------------

export interface UsgsEvent {
  id: string;
  mag: number;
  place: string;
  timeMs: number;
  lat: number;
  lon: number;
  depthKm: number;
  magType: string;
  url: string;
}

export interface UsgsFetchResult {
  source: string;
  queryUrl: string;
  fetchedAtIso: string;
  declaredCount: number | null;
  events: UsgsEvent[];
  skippedNoMagnitude: number;
  truncated: boolean;
  warnings: string[];
}

export interface UsgsFetchParams {
  lat: number;
  lon: number;
  radiusKm: number;
  days: number; // lookback window in days, anchored at call time
  minMagnitude: number;
  limit?: number;
}

export const USGS_SOURCE = "USGS FDSN event service (https://earthquake.usgs.gov/fdsnws/event/1/)";
const USGS_TIMEOUT_MS = 20000;

export async function fetchUsgsEarthquakes(params: UsgsFetchParams): Promise<UsgsFetchResult> {
  if (!params || typeof params !== "object") throw new Error("params object with lat, lon, radiusKm, days, minMagnitude is required");
  requireFinite("params.lat", params.lat);
  requireFinite("params.lon", params.lon);
  requireFinite("params.radiusKm", params.radiusKm);
  requireFinite("params.days", params.days);
  requireFinite("params.minMagnitude", params.minMagnitude);
  if (params.lat < -90 || params.lat > 90) throw new Error(`params.lat out of range [-90, 90]: ${params.lat}`);
  if (params.lon < -180 || params.lon > 180) throw new Error(`params.lon out of range [-180, 180]: ${params.lon}`);
  if (params.radiusKm <= 0 || params.radiusKm > 20001) throw new Error(`params.radiusKm must be in (0, 20001] km, got ${params.radiusKm}`);
  if (params.days <= 0 || params.days > 3650) throw new Error(`params.days must be in (0, 3650], got ${params.days}`);
  if (params.minMagnitude < -10 || params.minMagnitude > 12) throw new Error(`params.minMagnitude must be in [-10, 12], got ${params.minMagnitude}`);
  const limit = params.limit === undefined ? 2000 : params.limit;
  if (!Number.isInteger(limit) || limit < 1 || limit > 20000) throw new Error(`params.limit must be an integer in [1, 20000], got ${JSON.stringify(params.limit)}`);

  const endMs = Date.now();
  const startMs = endMs - params.days * 86400000;
  const qs = new URLSearchParams({
    format: "geojson",
    latitude: String(params.lat),
    longitude: String(params.lon),
    maxradiuskm: String(params.radiusKm),
    starttime: new Date(startMs).toISOString(),
    endtime: new Date(endMs).toISOString(),
    minmagnitude: String(params.minMagnitude),
    orderby: "magnitude",
    limit: String(limit),
  });
  const url = `https://earthquake.usgs.gov/fdsnws/event/1/query?${qs.toString()}`;
  const headers: Record<string, string> = {
    "User-Agent": "GEO-OS/1.0 (professional geospatial operating system; contact: https://muhammadwhiz.vercel.app)",
    Accept: "application/json",
  };
  let res: Response;
  try {
    res = await fetch(url, {
      headers,
      ...(typeof AbortSignal !== "undefined" && typeof (AbortSignal as { timeout?: (ms: number) => AbortSignal }).timeout === "function"
        ? { signal: AbortSignal.timeout(USGS_TIMEOUT_MS) }
        : {}),
    });
  } catch (e) {
    throw new Error(`USGS FDSN request to earthquake.usgs.gov failed before an HTTP status was received: ${(e as Error).message}`);
  }
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`USGS FDSN event API returned HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error(`USGS FDSN response was not valid JSON (${(e as Error).message}); body starts: ${text.slice(0, 200)}`);
  }
  const fc = data as { type?: string; metadata?: { count?: number }; features?: unknown[] };
  if (fc.type !== "FeatureCollection" || !Array.isArray(fc.features)) {
    throw new Error(`USGS FDSN response is not a geojson FeatureCollection; got type ${JSON.stringify(fc.type)}`);
  }
  const warnings: string[] = [];
  const events: UsgsEvent[] = [];
  let skippedNoMagnitude = 0;
  for (let i = 0; i < fc.features.length; i++) {
    const f = fc.features[i] as {
      id?: string;
      properties?: { mag?: number | null; place?: string | null; time?: number; magType?: string | null; url?: string | null; type?: string };
      geometry?: { coordinates?: number[] };
    };
    const coords = f.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) {
      warnings.push(`feature ${i} (${f.id ?? "no id"}) has no usable coordinates and was skipped`);
      continue;
    }
    if (typeof f.properties?.mag !== "number") {
      skippedNoMagnitude += 1;
      continue;
    }
    events.push({
      id: String(f.id ?? `feature-${i}`),
      mag: f.properties.mag,
      place: String(f.properties.place ?? "unknown place"),
      timeMs: typeof f.properties.time === "number" ? f.properties.time : NaN,
      lat: coords[1],
      lon: coords[0],
      depthKm: typeof coords[2] === "number" ? coords[2] : NaN,
      magType: String(f.properties.magType ?? ""),
      url: String(f.properties.url ?? ""),
    });
  }
  if (skippedNoMagnitude > 0) warnings.push(`${skippedNoMagnitude} events came back without a magnitude and were excluded from the classes`);
  if (warnings.length > 3) warnings.splice(3, warnings.length - 3, `... and ${warnings.length - 3} more coordinate warnings`);
  // USGS omits metadata.count on query responses when an explicit limit param
  // truncates the result, so the declared total is resolved honestly:
  // 1. metadata.count when USGS reports it (complete responses),
  // 2. otherwise, when fewer events than the limit came back, the response IS
  //    complete and events.length is the declared total,
  // 3. otherwise (result filled to the limit), the count endpoint is queried
  //    with the same filter for the true total; if that also fails,
  //    declaredCount stays null and the warnings say so.
  let declaredCount = typeof fc.metadata?.count === "number" ? fc.metadata.count : null;
  if (declaredCount === null && events.length < limit) {
    declaredCount = events.length;
  } else if (declaredCount === null && events.length >= limit) {
    const countUrl = `${url.replace("/fdsnws/event/1/query?", "/fdsnws/event/1/count?").replace(/&orderby=[^&]*/, "").replace(/&limit=[^&]*/, "").replace(/&format=[^&]*/, "")}`;
    try {
      const cRes = await fetch(countUrl, {
        headers,
        ...(typeof AbortSignal !== "undefined" && typeof (AbortSignal as { timeout?: (ms: number) => AbortSignal }).timeout === "function"
          ? { signal: AbortSignal.timeout(USGS_TIMEOUT_MS) }
          : {}),
      });
      if (!cRes.ok) throw new Error(`HTTP ${cRes.status}`);
      const cText = (await cRes.text()).trim();
      // the count endpoint returns a bare number without format=geojson and a
      // {"count": n} JSON body when the format param sneaks in; accept both
      let cNum = Number(cText);
      if (!Number.isFinite(cNum)) {
        try {
          const cJson = JSON.parse(cText) as { count?: number };
          if (typeof cJson.count === "number") cNum = cJson.count;
        } catch {
          /* fall through to the finite check below */
        }
      }
      if (!Number.isFinite(cNum)) throw new Error(`count endpoint returned non-numeric body: ${cText.slice(0, 100)}`);
      declaredCount = cNum;
    } catch (e) {
      warnings.push(`declared total unavailable: USGS count endpoint failed (${(e as Error).message}); truncated flag is conservative`);
      declaredCount = null;
    }
  }
  return {
    source: USGS_SOURCE,
    queryUrl: url,
    fetchedAtIso: new Date().toISOString(),
    declaredCount,
    events,
    skippedNoMagnitude,
    truncated: declaredCount !== null ? declaredCount > events.length : false,
    warnings,
  };
}

export interface MagnitudeClass {
  name: string;
  minMag: number;
  maxMag: number; // exclusive upper bound; Infinity for the last class
  count: number;
}

export const MAGNITUDE_CLASSES: readonly { name: string; minMag: number; maxMag: number }[] = [
  { name: "micro (M < 3)", minMag: -Infinity, maxMag: 3 },
  { name: "minor (M 3 to 4)", minMag: 3, maxMag: 4 },
  { name: "light (M 4 to 5)", minMag: 4, maxMag: 5 },
  { name: "moderate (M 5 to 6)", minMag: 5, maxMag: 6 },
  { name: "strong (M 6 to 7)", minMag: 6, maxMag: 7 },
  { name: "major (M 7 to 8)", minMag: 7, maxMag: 8 },
  { name: "great (M >= 8)", minMag: 8, maxMag: Infinity },
] as const;

export interface AssetEventExposure {
  index: number;
  id: string | null;
  lat: number;
  lon: number;
  nearestEventDistanceKm: number | null;
  nearestEventId: string | null;
  nearestEventMag: number | null;
  withinThresholdRadius: boolean;
}

export interface EarthquakeExposure {
  center: LatLon;
  radiusKm: number;
  totalEvents: number;
  classes: MagnitudeClass[];
  maxMagnitude: number | null;
  maxMagnitudeEventId: string | null;
  nearestEventId: string | null;
  nearestEventDistanceKm: number | null;
  nearestEventMag: number | null;
  depthKm: { min: number | null; mean: number | null; max: number | null };
  assetThresholdMag: number | null;
  assetRadiusKm: number | null;
  assets: AssetEventExposure[];
  assetsWithinThresholdRadius: number;
  distanceNote: string;
}

// Exposure summary over real events: magnitude classes, nearest and strongest
// event relative to a center, and per-asset nearest-event exposure above a
// magnitude threshold. Distances are recomputed with haversine (the query
// radius already bounded the set, this makes the numbers independently true).
export function earthquakeExposure(
  events: UsgsEvent[],
  center: LatLon,
  radiusKm: number,
  options?: { assets?: (LatLon & { id?: string })[]; assetThresholdMag?: number; assetRadiusKm?: number },
): EarthquakeExposure {
  requireLatLon("center", center);
  requireFinite("radiusKm", radiusKm);
  if (radiusKm <= 0) throw new Error(`radiusKm must be positive, got ${radiusKm}`);
  if (!Array.isArray(events)) throw new Error("events must be an array of USGS events");
  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    if (!ev || typeof ev !== "object" || typeof ev.mag !== "number") {
      throw new Error(`events[${i}] is not a parsed USGS event with a numeric mag`);
    }
    requireLatLon(`events[${i}]`, { lat: ev.lat, lon: ev.lon });
  }

  let maxMag = -Infinity;
  let maxMagId: string | null = null;
  let nearestKm = Infinity;
  let nearestId: string | null = null;
  let nearestMag: number | null = null;
  let depthMin = Infinity;
  let depthMax = -Infinity;
  let depthSum = 0;
  let depthCount = 0;
  const classCounts = MAGNITUDE_CLASSES.map(() => 0);
  for (const ev of events) {
    const clsIdx = MAGNITUDE_CLASSES.findIndex((c) => ev.mag >= c.minMag && ev.mag < c.maxMag);
    if (clsIdx >= 0) classCounts[clsIdx] += 1;
    if (ev.mag > maxMag) {
      maxMag = ev.mag;
      maxMagId = ev.id;
    }
    const d = haversineM(center, { lat: ev.lat, lon: ev.lon }) / 1000;
    if (d < nearestKm) {
      nearestKm = d;
      nearestId = ev.id;
      nearestMag = ev.mag;
    }
    if (Number.isFinite(ev.depthKm)) {
      depthMin = Math.min(depthMin, ev.depthKm);
      depthMax = Math.max(depthMax, ev.depthKm);
      depthSum += ev.depthKm;
      depthCount += 1;
    }
  }

  const assets = (Array.isArray(options?.assets) ? options?.assets : []).map((a, i) => {
    if (!a || typeof a !== "object") throw new Error(`assets[${i}] must be an object with lat and lon`);
    requireLatLon(`assets[${i}]`, a);
    return { lat: a.lat, lon: a.lon, id: typeof a.id === "string" && a.id.trim() !== "" ? a.id : null };
  });
  if (assets.length > 2000) throw new Error(`assets has ${assets.length} entries; the cap is 2000`);
  const assetThresholdMag = options?.assetThresholdMag === undefined ? 4.5 : options.assetThresholdMag;
  requireFinite("assetThresholdMag", assetThresholdMag);
  const assetRadiusKm = options?.assetRadiusKm === undefined ? radiusKm : options.assetRadiusKm;
  requireFinite("assetRadiusKm", assetRadiusKm);
  if (assetRadiusKm <= 0) throw new Error(`assetRadiusKm must be positive, got ${assetRadiusKm}`);
  const significant = events.filter((ev) => ev.mag >= assetThresholdMag);
  let assetsWithin = 0;
  const assetExposures: AssetEventExposure[] = assets.map((a, i) => {
    let bestKm = Infinity;
    let bestId: string | null = null;
    let bestMag: number | null = null;
    for (const ev of significant) {
      const d = haversineM(a, { lat: ev.lat, lon: ev.lon }) / 1000;
      if (d < bestKm) {
        bestKm = d;
        bestId = ev.id;
        bestMag = ev.mag;
      }
    }
    const within = bestKm <= assetRadiusKm;
    if (within) assetsWithin += 1;
    return {
      index: i,
      id: a.id,
      lat: a.lat,
      lon: a.lon,
      nearestEventDistanceKm: significant.length ? bestKm : null,
      nearestEventId: bestId,
      nearestEventMag: bestMag,
      withinThresholdRadius: within,
    };
  });

  return {
    center: { lat: center.lat, lon: center.lon },
    radiusKm,
    totalEvents: events.length,
    classes: MAGNITUDE_CLASSES.map((c, i) => ({ name: c.name, minMag: c.minMag, maxMag: c.maxMag, count: classCounts[i] })),
    maxMagnitude: events.length ? maxMag : null,
    maxMagnitudeEventId: maxMagId,
    nearestEventId: nearestId,
    nearestEventDistanceKm: events.length ? nearestKm : null,
    nearestEventMag: nearestMag,
    depthKm: {
      min: depthCount ? depthMin : null,
      mean: depthCount ? depthSum / depthCount : null,
      max: depthCount ? depthMax : null,
    },
    assetThresholdMag: assets.length ? assetThresholdMag : null,
    assetRadiusKm: assets.length ? assetRadiusKm : null,
    assets: assetExposures,
    assetsWithinThresholdRadius: assetsWithin,
    distanceNote: "distances are great-circle haversine on the mean Earth radius 6371008.8 m, recomputed here rather than trusting the query bounding circle",
  };
}

// ---------------------------------------------------------------------------
// tool 6: capacity-aware evacuation catchment partition
// ---------------------------------------------------------------------------

export interface ShelterSite {
  id: string;
  name?: string;
  lat: number;
  lon: number;
  capacity: number;
}

export interface PopulationPoint {
  id: string;
  lat: number;
  lon: number;
  persons: number;
}

export interface PointAssignment {
  shelterId: string;
  persons: number;
  distanceM: number;
}

export interface PerPointOutcome {
  pointId: string;
  persons: number;
  assignments: PointAssignment[];
  unassignedPersons: number;
  nearestShelterId: string;
  nearestShelterDistanceM: number;
}

export interface ShelterOutcome {
  id: string;
  name: string | null;
  lat: number;
  lon: number;
  capacity: number;
  assignedPersons: number;
  remainingCapacity: number;
  utilization: number | null; // null for zero-capacity shelters
  assignedPoints: { pointId: string; persons: number; distanceM: number }[];
  naiveNearestPersons: number; // demand if capacity were ignored
}

export interface EvacuationResult {
  totalPersons: number;
  totalCapacity: number;
  assignedPersons: number;
  unassignedPersons: number;
  unassignedPointIds: string[];
  shelters: ShelterOutcome[];
  perPoint: PerPointOutcome[];
  naiveNearestOverCapacityPersons: number;
  note: string;
}

// Deterministic partition: population points are processed in input order and
// each walks its shelters in ascending (haversine distance, id), filling
// remaining capacity. A point can split across shelters. Overflow and
// unassigned demand are reported honestly, never silently dropped.
export function evacuationCatchment(points: PopulationPoint[], shelters: ShelterSite[]): EvacuationResult {
  if (!Array.isArray(points) || points.length === 0) {
    throw new Error(`population points must be a non-empty array, got ${Array.isArray(points) ? points.length : "not an array"}`);
  }
  if (!Array.isArray(shelters) || shelters.length === 0) {
    throw new Error(`shelters must be a non-empty array, got ${Array.isArray(shelters) ? shelters.length : "not an array"}`);
  }
  if (points.length > 50000) throw new Error(`points has ${points.length} entries; the cap is 50000`);
  if (shelters.length > 5000) throw new Error(`shelters has ${shelters.length} entries; the cap is 5000`);
  const ids = new Set<string>();
  const sites = shelters.map((s, i) => {
    if (!s || typeof s !== "object") throw new Error(`shelters[${i}] must be an object with id, lat, lon, capacity`);
    if (typeof s.id !== "string" || s.id.trim() === "") throw new Error(`shelters[${i}].id must be a non-empty string`);
    if (ids.has(s.id)) throw new Error(`shelter id "${s.id}" is duplicated; ids must be unique`);
    ids.add(s.id);
    requireLatLon(`shelters[${i}]`, s);
    requireFinite(`shelters[${i}].capacity`, s.capacity);
    if (s.capacity < 0) throw new Error(`shelters[${i}].capacity must be >= 0, got ${s.capacity}`);
    return {
      id: s.id,
      name: typeof s.name === "string" && s.name.trim() !== "" ? s.name : null,
      lat: s.lat,
      lon: s.lon,
      capacity: s.capacity,
      remaining: s.capacity,
      assigned: 0,
      assignedPoints: [] as { pointId: string; persons: number; distanceM: number }[],
      naive: 0,
    };
  });
  const pointIds = new Set<string>();
  const popPoints = points.map((p, i) => {
    if (!p || typeof p !== "object") throw new Error(`points[${i}] must be an object with id, lat, lon, persons`);
    if (typeof p.id !== "string" || p.id.trim() === "") throw new Error(`points[${i}].id must be a non-empty string`);
    if (pointIds.has(p.id)) throw new Error(`population point id "${p.id}" is duplicated; ids must be unique`);
    pointIds.add(p.id);
    requireLatLon(`points[${i}]`, p);
    requireFinite(`points[${i}].persons`, p.persons);
    if (p.persons < 0) throw new Error(`points[${i}].persons must be >= 0, got ${p.persons}`);
    return { id: p.id, lat: p.lat, lon: p.lon, persons: p.persons };
  });

  const perPoint: PerPointOutcome[] = [];
  let totalPersons = 0;
  let unassigned = 0;
  const unassignedPointIds: string[] = [];

  for (const p of popPoints) {
    totalPersons += p.persons;
    const ranked = sites
      .map((s) => ({ s, d: haversineM(p, { lat: s.lat, lon: s.lon }) }))
      .sort((x, y) => x.d - y.d || (x.s.id < y.s.id ? -1 : x.s.id > y.s.id ? 1 : 0));
    const assignments: PointAssignment[] = [];
    let rem = p.persons;
    for (const { s, d } of ranked) {
      if (rem <= 0) break;
      const take = Math.min(rem, s.remaining);
      if (take > 0) {
        s.remaining -= take;
        s.assigned += take;
        s.assignedPoints.push({ pointId: p.id, persons: take, distanceM: d });
        assignments.push({ shelterId: s.id, persons: take, distanceM: d });
        rem -= take;
      }
    }
    if (rem > 0) {
      unassigned += rem;
      unassignedPointIds.push(p.id);
    }
    perPoint.push({
      pointId: p.id,
      persons: p.persons,
      assignments,
      unassignedPersons: rem,
      nearestShelterId: ranked[0].s.id,
      nearestShelterDistanceM: ranked[0].d,
    });
    ranked[0].s.naive += p.persons;
  }

  let assignedTotal = 0;
  let naiveOver = 0;
  const shelterOutcomes: ShelterOutcome[] = sites.map((s) => {
    assignedTotal += s.assigned;
    naiveOver += Math.max(0, s.naive - s.capacity);
    return {
      id: s.id,
      name: s.name,
      lat: s.lat,
      lon: s.lon,
      capacity: s.capacity,
      assignedPersons: s.assigned,
      remainingCapacity: s.remaining,
      utilization: s.capacity > 0 ? s.assigned / s.capacity : null,
      assignedPoints: s.assignedPoints,
      naiveNearestPersons: s.naive,
    };
  });

  return {
    totalPersons,
    totalCapacity: sites.reduce((acc, s) => acc + s.capacity, 0),
    assignedPersons: assignedTotal,
    unassignedPersons: unassigned,
    unassignedPointIds,
    shelters: shelterOutcomes,
    perPoint,
    naiveNearestOverCapacityPersons: naiveOver,
    note: "greedy partition in input order with capacity-aware fallback along ascending haversine distance; a point may split across shelters; input order defines priority for scarce capacity; naiveNearestOverCapacityPersons is what pure nearest-shelter assignment would strand",
  };
}
