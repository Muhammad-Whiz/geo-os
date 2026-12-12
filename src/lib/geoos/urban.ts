// GEO OS urban and regional planning: department M tools. Five real
// capabilities, all pure deterministic math, no mock data:
//   1. Zoning capacity model: parcel area (planar shoelace in a local meter
//      space or spherical-excess geodesic area), FAR / coverage x height /
//      unit-size / parking / open-space arithmetic with honest binding
//      constraint identification.
//   2. Gravity population potential (Hansen 1959): P_i = sum_j M_j / d_ij^alpha
//      with haversine distances and an inverse-power impedance.
//   3. Weighted overlay suitability: min-max / threshold / breakpoint scoring
//      of numeric attributes, weighted sum plus weighted product variant, and
//      a weight-sensitivity rank stability check.
//   4. Transit catchment: circular-buffer-equivalent walk bands with a street
//      network correction factor, band areas, Sutherland-Hodgman clipping of
//      parcels into bands, and catchment population from parcel densities.
//   5. Parcel subdivision: split a parcel along a bearing into strips with
//      frontage / depth / area checks and a count-of-lots optimizer.
// Standards cited (as method, not as claims about any jurisdiction):
//   Hansen, W. G. (1959) "How Accessibility Shapes Land Use", JAPA 25(2) 73-76
//   (potential model). Chamberlain and Duquette (1989), JPL Pub. 89-7, "Some
//   Algorithms for Polygons on a Sphere" (spherical polygon area).
//   Sutherland and Hodgman (1974) "Reentrant Polygon Clipping", CACM 17(1).
//   McHarg (1969) "Design with Nature" (weighted overlay lineage).
// Zoning presets are editable illustrations of values common in ordinances,
// never claims about a specific city.

export const EARTH_RADIUS_M = 6371008.8;
// R-derived degree lengths keep the local projection consistent with the
// spherical geodesic area (the older navigational approximations 110540 and
// 111320 m/deg differ from R*pi/180 by up to 0.6 percent and would make the
// planar and geodesic results incomparable).
export const M_PER_DEG_LAT = (EARTH_RADIUS_M * Math.PI) / 180;
export const MAX_SUBDIVIDE_LOTS = 200;
export const CIRCLE_CLIP_SEGMENTS = 72;

export const PROJECTOR_VALIDITY_NOTE =
  "local equirectangular projection: x = dLon x (R*pi/180) x cos(lat0), y = dLat x (R*pi/180) with R = 6371008.8 m; " +
  "scale distortion grows with north-south distance from the origin as tan(lat0) x dLat, so at Karachi latitude " +
  "(24.9 N) a 50 km north-south span distorts areas by roughly 0.4 percent; valid for parcel to neighborhood scale " +
  "(under 50 km from the origin), not for city-wide or polar use";

export const CAPACITY_METHOD_NOTE =
  "zoning envelope arithmetic: max buildable floor area = min(site area x FAR, footprint x floors) where footprint = " +
  "site area x coverage and floors = floor(max height / floor height, partial top floors not counted); binding " +
  "constraint is named honestly (FAR, coverage x height, both within 1e-9 relative, or none when nothing is " +
  "buildable); units, parking (rounded up to whole spaces) and open space follow from the site area and the user " +
  "inputs; zoning presets are editable illustrations of values common in ordinances, not claims about any " +
  "specific jurisdiction";

export const HANSEN_METHOD_NOTE =
  "classic Hansen (1959) gravity potential: P_i = sum_j M_j / d_ij^alpha with an inverse-power impedance " +
  "(alpha default 2.0); masses are whatever the user supplies (jobs, residents, activity counts) and are not " +
  "interpreted here; distances are haversine on the mean Earth radius R = 6371008.8 m; accessibility share is " +
  "P_i divided by the sum of site potentials; the potential model is an accessibility index, not a calibrated " +
  "trip interaction model";

export const SUITABILITY_METHOD_NOTE =
  "weighted overlay suitability: each criterion is scored 0..1 per parcel by the chosen scoring function, then " +
  "combined. Min-max normalization is relative to the parcels supplied in this FeatureCollection, not absolute " +
  "standards; a criterion constant across all parcels scores a neutral 0.5. Threshold and breakpoint scores are " +
  "user assumptions. The weighted sum implies full compensability (a strong score can offset a zero); the " +
  "weighted product implies weak compensability (any zero-weighted criterion with a zero score zeroes the " +
  "product). Ranks break ties by input order. The sensitivity check swaps the top two weights and reports rank " +
  "displacement; it is a local check, not a full Monte Carlo weight uncertainty analysis.";

export const CATCHMENT_METHOD_NOTE =
  "circular-buffer-equivalent transit catchments: band radius = walk speed x minutes x 60 x network factor. The " +
  "default walk speed 1.2 m/s is a common planning walk speed (editable) and the default 0.75 network factor is " +
  "the standard planning circuity heuristic (network path length is roughly 1/0.75 of the straight line, so the " +
  "straight-line radius reachable in a given walk time is about 0.75 of speed x time). Band areas use exact " +
  "annulus formulas. Parcel band areas use Sutherland-Hodgman clipping against a 72-gon approximation of each " +
  "circle (about 0.12 percent conservative), with an exact fast path when the whole parcel lies inside the " +
  "circle; strongly concave parcels can produce degenerate seams, and a note is emitted for them. This is a " +
  "circular-equivalent model, not a street-network shortest-path analysis; overlapping stations are reported " +
  "per station (sums may double count) plus a nearest-station deduplicated allocation.";

export const SUBDIVIDE_METHOD_NOTE =
  "parcel subdivision: the ring is projected to local meters, rotated so the given bearing maps to the +x axis, " +
  "and divided into n vertical strips of equal width; each strip area is the exact Sutherland-Hodgman clip of " +
  "the parcel against two half-planes, so irregular parcel outlines are honored. Frontage is the strip width " +
  "along the division axis (an approximation on irregular parcels where the street-facing edge varies); depth " +
  "is effective depth = area / frontage. Minimum frontage and area checks use a 1e-9 m tolerance. The optimizer " +
  "scans n = 1..200 and returns the largest count whose every lot meets the target area and minima. The local " +
  "equirectangular projection is valid under 50 km scale";

export type LatLon = { lat: number; lon: number };
export type XY = [number, number];

function finite(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function deg2rad(d: number): number {
  return (d * Math.PI) / 180;
}

export function haversineM(a: LatLon, b: LatLon): number {
  const dLat = deg2rad(b.lat - a.lat);
  const dLon = deg2rad(b.lon - a.lon);
  const s =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(deg2rad(a.lat)) * Math.cos(deg2rad(b.lat)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

// ---------------------------------------------------------------------------
// Local projection, planar and geodesic areas, clipping primitives
// ---------------------------------------------------------------------------

export class LocalMeterProjector {
  readonly lat0: number;
  readonly lon0: number;
  private readonly lonScale: number;

  constructor(lat0: number, lon0: number) {
    if (!finite(lat0) || lat0 < -90 || lat0 > 90) {
      throw new Error(`projector origin lat out of range: ${lat0} (valid -90..90)`);
    }
    if (!finite(lon0) || lon0 < -180 || lon0 > 180) {
      throw new Error(`projector origin lon out of range: ${lon0} (valid -180..180)`);
    }
    this.lat0 = lat0;
    this.lon0 = lon0;
    this.lonScale = M_PER_DEG_LAT * Math.cos(deg2rad(lat0));
  }

  project(lat: number, lon: number): XY {
    return [(lon - this.lon0) * this.lonScale, (lat - this.lat0) * M_PER_DEG_LAT];
  }

  unproject(x: number, y: number): LatLon {
    return { lat: this.lat0 + y / M_PER_DEG_LAT, lon: this.lon0 + x / this.lonScale };
  }
}

export function parseRing(v: unknown, label: string): LatLon[] {
  if (!Array.isArray(v) || v.length < 3) {
    throw new Error(`${label} must be an array of at least 3 {lat, lon} points, got ${Array.isArray(v) ? v.length : typeof v}`);
  }
  const ring: LatLon[] = [];
  for (const [i, p] of v.entries()) {
    const o = p as Record<string, unknown>;
    if (typeof o.lat !== "number" || !Number.isFinite(o.lat) || typeof o.lon !== "number" || !Number.isFinite(o.lon)) {
      throw new Error(`${label}[${i}] must carry numeric lat and lon, got ${JSON.stringify(p).slice(0, 120)}`);
    }
    ring.push({ lat: o.lat, lon: o.lon });
  }
  return ring;
}

// Convert a GeoJSON lon/lat coordinate pair ring into a lat/lon ring.
function geojsonRingToLatLon(raw: unknown, label: string): LatLon[] {
  if (!Array.isArray(raw) || raw.length < 3) {
    throw new Error(`${label} must be a ring of at least 3 [lon, lat] coordinate pairs, got ${Array.isArray(raw) ? raw.length : typeof raw}`);
  }
  const ring: LatLon[] = [];
  for (const [i, c] of raw.entries()) {
    if (!Array.isArray(c) || c.length < 2 || !finite(c[0]) || !finite(c[1])) {
      throw new Error(`${label}[${i}] must be a [lon, lat] pair of finite numbers, got ${JSON.stringify(c).slice(0, 80)}`);
    }
    ring.push({ lat: c[1], lon: c[0] });
  }
  return ring;
}

function geometryRings(geometry: Record<string, unknown>, label: string): LatLon[][] {
  if (geometry.type === "Polygon") {
    const coords = geometry.coordinates as unknown;
    if (!Array.isArray(coords) || coords.length === 0 || !Array.isArray(coords[0])) {
      throw new Error(`${label} Polygon coordinates malformed: ${JSON.stringify(geometry).slice(0, 160)}`);
    }
    return [geojsonRingToLatLon(coords[0], `${label}.exterior`)];
  }
  if (geometry.type === "MultiPolygon") {
    const coords = geometry.coordinates as unknown;
    if (!Array.isArray(coords) || coords.length === 0 || !Array.isArray(coords[0]) || !Array.isArray(coords[0][0])) {
      throw new Error(`${label} MultiPolygon coordinates malformed: ${JSON.stringify(geometry).slice(0, 160)}`);
    }
    return [geojsonRingToLatLon(coords[0][0], `${label}.firstPolygon.exterior`)];
  }
  throw new Error(`${label} geometry must be Polygon or MultiPolygon, got ${String(geometry.type)}`);
}

// First polygon exterior ring from a GeoJSON FeatureCollection, Feature or
// bare geometry. Holes are ignored (documented limitation).
export function firstPolygonRing(v: unknown, label: string): { ring: LatLon[]; name?: string } {
  if (v === null || typeof v !== "object") {
    throw new Error(`${label} must be a GeoJSON object, got ${v === null ? "null" : typeof v}`);
  }
  const g = v as Record<string, unknown>;
  let geometry = g as Record<string, unknown>;
  let name: string | undefined;
  if (g.type === "FeatureCollection") {
    const features = g.features as unknown;
    if (!Array.isArray(features) || features.length === 0) {
      throw new Error(`${label} FeatureCollection must have a non-empty features array`);
    }
    const f0 = features[0] as Record<string, unknown>;
    if (f0.type !== "Feature") throw new Error(`${label}.features[0] must be a GeoJSON Feature, got ${String(f0.type)}`);
    if (f0.properties && typeof f0.properties === "object" && typeof (f0.properties as Record<string, unknown>).name === "string") {
      name = (f0.properties as Record<string, unknown>).name as string;
    }
    geometry = (f0.geometry ?? {}) as Record<string, unknown>;
  } else if (g.type === "Feature") {
    if (g.properties && typeof g.properties === "object" && typeof (g.properties as Record<string, unknown>).name === "string") {
      name = (g.properties as Record<string, unknown>).name as string;
    }
    geometry = (g.geometry ?? {}) as Record<string, unknown>;
  }
  return { ring: geometryRings(geometry, label)[0], name };
}

export type ParcelListEntry = { name?: string; ring: LatLon[]; popPerHa?: number };

// Parcel list from a GeoJSON FeatureCollection (properties.name,
// properties.popPerHa) or from an array of {name?, ring, popPerHa?}.
export function parcelsFromInput(v: unknown, label: string): ParcelListEntry[] {
  if (Array.isArray(v)) {
    return v.map((p, i) => {
      const o = p as Record<string, unknown>;
      const ring = parseRing(o.ring, `${label}[${i}].ring`);
      let popPerHa: number | undefined;
      if (o.popPerHa !== undefined) {
        if (!finite(o.popPerHa) || (o.popPerHa as number) < 0) {
          throw new Error(`${label}[${i}].popPerHa must be a finite number >= 0, got ${String(o.popPerHa)}`);
        }
        popPerHa = o.popPerHa as number;
      }
      return { name: typeof o.name === "string" && o.name.trim() !== "" ? o.name : undefined, ring, popPerHa };
    });
  }
  if (v === null || typeof v !== "object") {
    throw new Error(`${label} must be an array of {name?, ring, popPerHa?} or a GeoJSON FeatureCollection, got ${typeof v}`);
  }
  const g = v as Record<string, unknown>;
  if (g.type !== "FeatureCollection" || !Array.isArray(g.features) || g.features.length === 0) {
    throw new Error(`${label} must be a GeoJSON FeatureCollection with a non-empty features array`);
  }
  const out: ParcelListEntry[] = [];
  for (const [i, f] of (g.features as Record<string, unknown>[]).entries()) {
    if (f.type !== "Feature") throw new Error(`${label}.features[${i}] must be a GeoJSON Feature, got ${String(f.type)}`);
    const props = (f.properties ?? {}) as Record<string, unknown>;
    const rings = geometryRings((f.geometry ?? {}) as Record<string, unknown>, `${label}.features[${i}]`);
    let popPerHa: number | undefined;
    if (props.popPerHa !== undefined) {
      if (!finite(props.popPerHa) || (props.popPerHa as number) < 0) {
        throw new Error(`${label}.features[${i}].properties.popPerHa must be a finite number >= 0, got ${String(props.popPerHa)}`);
      }
      popPerHa = props.popPerHa as number;
    }
    out.push({
      name: typeof props.name === "string" && props.name.trim() !== "" ? props.name : undefined,
      ring: rings[0],
      popPerHa,
    });
  }
  return out;
}

// Planar shoelace area of a lat/lon ring in the local equirectangular meter
// space (origin at the vertex mean, so floating point stays well conditioned).
export function planarAreaM2(ring: LatLon[]): number {
  if (!Array.isArray(ring) || ring.length < 3) {
    throw new Error(`planar area needs at least 3 vertices, got ${Array.isArray(ring) ? ring.length : typeof ring}`);
  }
  const proj = ringProjector(ring);
  return shoelaceAreaXY(ring.map((p) => proj.project(p.lat, p.lon)));
}

export function ringProjector(ring: LatLon[]): LocalMeterProjector {
  let latSum = 0;
  let lonSum = 0;
  for (const p of ring) {
    latSum += p.lat;
    lonSum += p.lon;
  }
  return new LocalMeterProjector(latSum / ring.length, lonSum / ring.length);
}

export function shoelaceAreaXY(poly: XY[]): number {
  let sum = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

// Spherical polygon area via the Chamberlain and Duquette (1989, JPL Pub.
// 89-7) line-integral formula: A = R^2/2 x sum over edges of dLambda x
// (2 + sin(lat1) + sin(lat2)). Exact for polygons whose edges follow
// parallels and meridians; an excellent approximation at parcel scale
// otherwise. Holes are ignored (single exterior ring input).
export function geodesicAreaM2(ring: LatLon[]): number {
  if (!Array.isArray(ring) || ring.length < 3) {
    throw new Error(`geodesic area needs at least 3 vertices, got ${Array.isArray(ring) ? ring.length : typeof ring}`);
  }
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    if (!finite(p.lat) || !finite(p.lon) || !finite(q.lat) || !finite(q.lon)) {
      throw new Error(`geodesic area vertex ${i} has non-finite coordinates`);
    }
    total += deg2rad(q.lon - p.lon) * (2 + Math.sin(deg2rad(p.lat)) + Math.sin(deg2rad(q.lat)));
  }
  return (Math.abs(total) * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2;
}

// Sutherland-Hodgman (1974) clip of an XY polygon against the half plane
// n.x <= c. Exact for convex subjects; concave subjects can yield degenerate
// seam vertices but the algebraic area stays correct.
export function clipPolygonHalfPlaneXY(poly: XY[], nx: number, ny: number, c: number): XY[] {
  const out: XY[] = [];
  const n = poly.length;
  if (n === 0) return out;
  for (let i = 0; i < n; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % n];
    const dp = nx * p[0] + ny * p[1] - c;
    const dq = nx * q[0] + ny * q[1] - c;
    if (dp <= 0) out.push(p);
    if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
      const t = dp / (dp - dq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return out;
}

export function isConvexXY(poly: XY[]): boolean {
  let sign = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const c = poly[(i + 2) % n];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) < 1e-12) continue;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

// Regular n-gon inscribed in the circle (used as a Sutherland-Hodgman clip
// window: clip against every edge half-plane).
export function circlePolygonXY(cx: number, cy: number, r: number, segments = CIRCLE_CLIP_SEGMENTS): XY[] {
  const pts: XY[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (2 * Math.PI * i) / segments;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

// ---------------------------------------------------------------------------
// 1. Zoning capacity model
// ---------------------------------------------------------------------------

export type ZoningInputs = {
  farMax: number;
  coveragePctMax: number;
  maxHeightM: number;
  floorHeightM?: number;
  minUnitAreaM2: number;
  parkingPerUnit: number;
  openSpacePct: number;
};

export type BindingConstraint = "far" | "coverage_height" | "both" | "none";

export type CapacityResult = {
  parcelName?: string;
  areaMethod: "geodesic" | "planar";
  siteAreaM2: number;
  zoning: Required<ZoningInputs>;
  footprintM2: number;
  floorsMax: number;
  floorAreaFarM2: number;
  floorAreaEnvelopeM2: number;
  maxFloorAreaM2: number;
  bindingConstraint: BindingConstraint;
  bindingDetail: string;
  floorsEffective: number;
  unitsMax: number;
  unitsIfFarOnly: number;
  unitsIfEnvelopeOnly: number;
  requiredParkingSpaces: number;
  requiredOpenSpaceM2: number;
  notes: string[];
  methodNote: string;
};

// Editable presets illustrating values common in zoning ordinances. These are
// NOT claims about any specific jurisdiction; every field is meant to be
// overridden by the user.
export const ZONING_PRESETS: { name: string; zoning: Required<ZoningInputs>; note: string }[] = [
  {
    name: "residential mid-rise preset",
    zoning: { farMax: 2, coveragePctMax: 40, maxHeightM: 15, floorHeightM: 3, minUnitAreaM2: 80, parkingPerUnit: 1, openSpacePct: 20 },
    note: "editable illustration of mid-rise residential values common in ordinances; not a claim about any specific jurisdiction",
  },
  {
    name: "commercial core preset",
    zoning: { farMax: 5, coveragePctMax: 70, maxHeightM: 40, floorHeightM: 4, minUnitAreaM2: 50, parkingPerUnit: 0.5, openSpacePct: 10 },
    note: "editable illustration of central commercial values common in ordinances; not a claim about any specific jurisdiction",
  },
  {
    name: "industrial light preset",
    zoning: { farMax: 1, coveragePctMax: 60, maxHeightM: 12, floorHeightM: 6, minUnitAreaM2: 200, parkingPerUnit: 0.3, openSpacePct: 15 },
    note: "editable illustration of light industrial values common in ordinances; not a claim about any specific jurisdiction",
  },
];

function zoningWithDefaults(z: ZoningInputs): Required<ZoningInputs> {
  return { ...z, floorHeightM: z.floorHeightM ?? 3 };
}

function validateZoning(z: ZoningInputs, label: string): Required<ZoningInputs> {
  if (z === null || typeof z !== "object") {
    throw new Error(`${label} must be an object with farMax, coveragePctMax, maxHeightM, minUnitAreaM2, parkingPerUnit, openSpacePct`);
  }
  const withDef = zoningWithDefaults(z);
  const checks: [keyof Required<ZoningInputs>, number, number, string][] = [
    ["farMax", 0, 100, ">= 0"],
    ["coveragePctMax", 0, 100, "in 0..100 percent"],
    ["maxHeightM", 0.1, 1000, "in 0.1..1000 m"],
    ["floorHeightM", 0.5, 20, "in 0.5..20 m"],
    ["minUnitAreaM2", 0.1, 10000, "in 0.1..10000 m2"],
    ["parkingPerUnit", 0, 20, "in 0..20 spaces per unit"],
    ["openSpacePct", 0, 100, "in 0..100 percent"],
  ];
  for (const [key, min, max, desc] of checks) {
    const v = withDef[key];
    if (!finite(v) || v < min || v > max) {
      throw new Error(`${label}.${String(key)} must be a finite number ${desc}, got ${String(v)}`);
    }
  }
  return withDef;
}

export function zoningCapacity(
  ring: LatLon[],
  zoning: ZoningInputs,
  opts: { areaMethod?: "geodesic" | "planar"; parcelName?: string } = {}
): CapacityResult {
  if (!Array.isArray(ring) || ring.length < 3) {
    throw new Error(`parcel ring must be an array of at least 3 {lat, lon} points, got ${Array.isArray(ring) ? ring.length : typeof ring}`);
  }
  const z = validateZoning(zoning, "zoning");
  const areaMethod = opts.areaMethod ?? "geodesic";
  if (areaMethod !== "geodesic" && areaMethod !== "planar") {
    throw new Error(`areaMethod must be "geodesic" or "planar", got ${String(opts.areaMethod)}`);
  }
  const notes: string[] = [];
  const siteAreaM2 = areaMethod === "geodesic" ? geodesicAreaM2(ring) : planarAreaM2(ring);
  if (!Number.isFinite(siteAreaM2) || siteAreaM2 <= 1e-6) {
    throw new Error(`parcel ring has degenerate (near-zero) area: ${siteAreaM2} m2`);
  }
  if (areaMethod === "planar") notes.push("planar shoelace area in the local equirectangular meter space; geodesic option available");
  if (areaMethod === "geodesic") notes.push("geodesic area via Chamberlain-Duquette spherical excess; planar option available");

  const footprintM2 = (siteAreaM2 * z.coveragePctMax) / 100;
  const floorsMax = Math.floor(z.maxHeightM / z.floorHeightM);
  const floorAreaFarM2 = siteAreaM2 * z.farMax;
  const floorAreaEnvelopeM2 = footprintM2 * floorsMax;
  const maxFloorAreaM2 = Math.min(floorAreaFarM2, floorAreaEnvelopeM2);

  let bindingConstraint: BindingConstraint;
  let bindingDetail: string;
  const relDiff = Math.abs(floorAreaFarM2 - floorAreaEnvelopeM2) / Math.max(1e-9, Math.max(floorAreaFarM2, floorAreaEnvelopeM2));
  if (maxFloorAreaM2 <= 1e-9) {
    bindingConstraint = "none";
    bindingDetail = "no buildable floor area: check FAR, coverage and height inputs";
  } else if (relDiff <= 1e-9) {
    bindingConstraint = "both";
    bindingDetail = "FAR and the coverage x height envelope allow exactly the same floor area; both bind equally";
  } else if (floorAreaFarM2 < floorAreaEnvelopeM2) {
    bindingConstraint = "far";
    bindingDetail = `FAR binds: floor area ratio allows ${fmt(floorAreaFarM2)} m2 while the coverage x height envelope would allow ${fmt(floorAreaEnvelopeM2)} m2`;
  } else {
    bindingConstraint = "coverage_height";
    bindingDetail = `coverage x height envelope binds: it allows ${fmt(floorAreaEnvelopeM2)} m2 while the FAR would allow ${fmt(floorAreaFarM2)} m2`;
  }

  const floorsEffective =
    footprintM2 <= 1e-9 ? 0 : bindingConstraint === "far" ? floorEps(floorAreaFarM2 / footprintM2) : floorsMax;
  const unitsMax = floorEps(maxFloorAreaM2 / z.minUnitAreaM2);
  const unitsIfFarOnly = floorEps(floorAreaFarM2 / z.minUnitAreaM2);
  const unitsIfEnvelopeOnly = floorEps(floorAreaEnvelopeM2 / z.minUnitAreaM2);
  const requiredParkingSpaces = unitsMax > 0 ? ceilEps(unitsMax * z.parkingPerUnit) : 0;
  const requiredOpenSpaceM2 = (siteAreaM2 * z.openSpacePct) / 100;

  if (floorsMax === 0 && bindingConstraint === "coverage_height") {
    notes.push(`max height ${fmt(z.maxHeightM)} m is below one floor of ${fmt(z.floorHeightM)} m: floors rounds to 0, so the envelope allows no floor area`);
  }
  if (z.openSpacePct > 0) {
    notes.push(`required open space is ${z.openSpacePct} percent of the site area, an input assumption, not an ordinance lookup`);
  }

  return {
    parcelName: opts.parcelName,
    areaMethod,
    siteAreaM2,
    zoning: z,
    footprintM2,
    floorsMax,
    floorAreaFarM2,
    floorAreaEnvelopeM2,
    maxFloorAreaM2,
    bindingConstraint,
    bindingDetail,
    floorsEffective,
    unitsMax,
    unitsIfFarOnly,
    unitsIfEnvelopeOnly,
    requiredParkingSpaces,
    requiredOpenSpaceM2,
    notes,
    methodNote: CAPACITY_METHOD_NOTE,
  };
}

function fmt(v: number): string {
  return String(Number(v.toFixed(6)));
}

// floor/ceil with a small relative epsilon so floating point noise in the
// projected coordinates cannot drop an integral unit, space or floor that the
// exact arithmetic would grant (a true 149.9999999995 value would require
// contrived inputs at the 1e-11 relative level).
function floorEps(v: number): number {
  return Math.floor(v + 1e-9 * Math.max(1, Math.abs(v)));
}

function ceilEps(v: number): number {
  return Math.ceil(v - 1e-9 * Math.max(1, Math.abs(v)));
}

// ---------------------------------------------------------------------------
// 2. Gravity population potential (Hansen 1959)
// ---------------------------------------------------------------------------

export type GravityDestination = { name?: string; lat: number; lon: number; mass: number };
export type GravitySite = { name?: string; lat: number; lon: number };

export type GravitySiteResult = {
  name: string;
  lat: number;
  lon: number;
  potential: number;
  sharePct: number;
  rank: number;
  nearestDestination: { name: string; distanceM: number };
};

export type GravityResult = {
  alpha: number;
  sites: GravitySiteResult[];
  totalPotential: number;
  destinations: { name: string; lat: number; lon: number; mass: number }[];
  methodNote: string;
};

export function gravityPotential(
  destinations: GravityDestination[],
  sites: GravitySite[],
  opts: { alpha?: number } = {}
): GravityResult {
  if (!Array.isArray(destinations) || destinations.length === 0) {
    throw new Error(`destinations must be a non-empty array of {name?, lat, lon, mass}, got ${Array.isArray(destinations) ? destinations.length : typeof destinations}`);
  }
  if (!Array.isArray(sites) || sites.length === 0) {
    throw new Error(`sites must be a non-empty array of {name?, lat, lon}, got ${Array.isArray(sites) ? sites.length : typeof sites}`);
  }
  const alpha = opts.alpha ?? 2;
  if (!finite(alpha) || alpha <= 0) {
    throw new Error(`alpha must be a positive finite number, got ${String(alpha)}`);
  }
  const dests = destinations.map((d, i) => {
    if (!finite(d.lat) || !finite(d.lon)) {
      throw new Error(`destinations[${i}] must carry numeric lat and lon, got ${JSON.stringify(d).slice(0, 120)}`);
    }
    if (!finite(d.mass) || d.mass <= 0) {
      throw new Error(`destinations[${i}].mass must be a positive finite number, got ${String(d?.mass)}`);
    }
    return { name: d.name?.trim() ? d.name : `D${i + 1}`, lat: d.lat, lon: d.lon, mass: d.mass };
  });
  const sitePts = sites.map((s, i) => {
    if (!finite(s.lat) || !finite(s.lon)) {
      throw new Error(`sites[${i}] must carry numeric lat and lon, got ${JSON.stringify(s).slice(0, 120)}`);
    }
    return { name: s.name?.trim() ? s.name : `S${i + 1}`, lat: s.lat, lon: s.lon };
  });

  const potentials = sitePts.map((s) => {
    let p = 0;
    let nearestIdx = 0;
    let nearestD = Infinity;
    for (const [di, d] of dests.entries()) {
      const dist = haversineM(s, d);
      if (dist < 1e-6) {
        throw new Error(
          `site "${s.name}" and destination "${d.name}" are coincident (distance below 1e-6 m); the inverse-power potential is infinite for coincident points, move one of them`
        );
      }
      p += d.mass / Math.pow(dist, alpha);
      if (dist < nearestD) {
        nearestD = dist;
        nearestIdx = di;
      }
    }
    return { site: s, potential: p, nearest: dests[nearestIdx], nearestDistM: nearestD };
  });

  const total = potentials.reduce((acc, r) => acc + r.potential, 0);
  const order = potentials
    .map((r, i) => ({ i, p: r.potential }))
    .sort((a, b) => b.p - a.p || a.i - b.i);
  const rankByIndex = new Map<number, number>();
  order.forEach((o, pos) => rankByIndex.set(o.i, pos + 1));

  const siteResults: GravitySiteResult[] = potentials.map((r, i) => ({
    name: r.site.name,
    lat: r.site.lat,
    lon: r.site.lon,
    potential: r.potential,
    sharePct: (r.potential / total) * 100,
    rank: rankByIndex.get(i) ?? i + 1,
    nearestDestination: { name: r.nearest.name, distanceM: r.nearestDistM },
  }));

  return {
    alpha,
    sites: siteResults,
    totalPotential: total,
    destinations: dests,
    methodNote: HANSEN_METHOD_NOTE,
  };
}

// ---------------------------------------------------------------------------
// 3. Weighted overlay suitability
// ---------------------------------------------------------------------------

export type SuitabilityScoring =
  | { type: "minmax"; direction: "higher" | "lower" }
  | { type: "threshold"; direction: "above" | "below"; cutoff: number }
  | { type: "breakpoints"; points: [number, number][] };

export type SuitabilityCriterion = {
  attribute: string;
  weight: number;
  scoring: SuitabilityScoring;
};

export type SuitabilityParcel = {
  name: string;
  ring: LatLon[];
  areaM2: number;
  values: Record<string, number>;
  scores: Record<string, number>;
  weightedSum: number;
  weightedProduct: number | null;
  rank: number;
  productRank: number | null;
};

export type SuitabilityResult = {
  parcels: SuitabilityParcel[];
  criteria: { attribute: string; weight: number; normalizedWeight: number; scoring: SuitabilityScoring }[];
  sensitivity: {
    swapped: [string, string];
    topBefore: string;
    topAfter: string;
    changed: boolean;
    maxRankShift: number;
    ranksAfter: Record<string, number>;
  } | null;
  notes: string[];
  methodNote: string;
};

function validateScoring(scoring: SuitabilityScoring, label: string): SuitabilityScoring {
  if (scoring === null || typeof scoring !== "object") {
    throw new Error(`${label} must be a scoring object ({type: minmax|threshold|breakpoints, ...}), got ${typeof scoring}`);
  }
  if (scoring.type === "minmax") {
    if (scoring.direction !== "higher" && scoring.direction !== "lower") {
      throw new Error(`${label}.direction must be "higher" or "lower" for minmax scoring, got ${String(scoring.direction)}`);
    }
    return scoring;
  }
  if (scoring.type === "threshold") {
    if (scoring.direction !== "above" && scoring.direction !== "below") {
      throw new Error(`${label}.direction must be "above" or "below" for threshold scoring, got ${String(scoring.direction)}`);
    }
    if (!finite(scoring.cutoff)) {
      throw new Error(`${label}.cutoff must be a finite number, got ${String(scoring.cutoff)}`);
    }
    return scoring;
  }
  if (scoring.type === "breakpoints") {
    const pts = scoring.points;
    if (!Array.isArray(pts) || pts.length < 2) {
      throw new Error(`${label}.points must have at least 2 [value, score] pairs, got ${Array.isArray(pts) ? pts.length : typeof pts}`);
    }
    const cleaned = pts.map((p, i) => {
      if (!Array.isArray(p) || p.length < 2 || !finite(p[0]) || !finite(p[1])) {
        throw new Error(`${label}.points[${i}] must be a [value, score] pair of finite numbers, got ${JSON.stringify(p).slice(0, 80)}`);
      }
      return [p[0], p[1]] as [number, number];
    });
    cleaned.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < cleaned.length; i++) {
      if (cleaned[i][0] <= cleaned[i - 1][0]) {
        throw new Error(`${label}.points values must be strictly increasing after sorting, duplicate or reversed value ${cleaned[i][0]}`);
      }
    }
    return { type: "breakpoints", points: cleaned };
  }
  throw new Error(`${label}.type must be "minmax", "threshold" or "breakpoints", got ${String((scoring as { type?: unknown }).type)}`);
}

function scoreWith(scoring: SuitabilityScoring, v: number, min: number, max: number): number {
  if (scoring.type === "minmax") {
    const span = max - min;
    if (span <= 0) return 0.5;
    return scoring.direction === "higher" ? (v - min) / span : (max - v) / span;
  }
  if (scoring.type === "threshold") {
    return scoring.direction === "above" ? (v >= scoring.cutoff ? 1 : 0) : v <= scoring.cutoff ? 1 : 0;
  }
  const pts = scoring.points;
  if (v <= pts[0][0]) return pts[0][1];
  if (v >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  for (let i = 1; i < pts.length; i++) {
    if (v <= pts[i][0]) {
      const t = (v - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
      return pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1]);
    }
  }
  return pts[pts.length - 1][1];
}

export function weightedSuitability(geojson: unknown, criteria: SuitabilityCriterion[]): SuitabilityResult {
  if (geojson === null || typeof geojson !== "object" || (geojson as Record<string, unknown>).type !== "FeatureCollection") {
    throw new Error(`geojson must be a GeoJSON FeatureCollection, got ${geojson === null ? "null" : typeof (geojson as Record<string, unknown>)?.type}`);
  }
  const features = (geojson as Record<string, unknown>).features as unknown;
  if (!Array.isArray(features) || features.length === 0) {
    throw new Error(`geojson.features must be a non-empty array, got ${Array.isArray(features) ? features.length : typeof features}`);
  }
  if (!Array.isArray(criteria) || criteria.length === 0) {
    throw new Error(`criteria must be a non-empty array of {attribute, weight, scoring}, got ${Array.isArray(criteria) ? criteria.length : typeof criteria}`);
  }

  const crits = criteria.map((c, i) => {
    if (typeof c.attribute !== "string" || c.attribute.trim() === "") {
      throw new Error(`criteria[${i}].attribute must be a non-empty string, got ${JSON.stringify(c?.attribute)}`);
    }
    if (!finite(c.weight) || c.weight < 0) {
      throw new Error(`criteria[${i}].weight must be a finite number >= 0, got ${String(c?.weight)}`);
    }
    return { attribute: c.attribute, weight: c.weight, scoring: validateScoring(c.scoring, `criteria[${i}].scoring`) };
  });
  const weightTotal = crits.reduce((acc, c) => acc + c.weight, 0);
  if (weightTotal <= 0) {
    throw new Error("total criterion weight must be positive, got 0");
  }

  const notes: string[] = [];
  const parcels: SuitabilityParcel[] = features.map((f, i) => {
    const feat = f as Record<string, unknown>;
    if (feat.type !== "Feature") {
      throw new Error(`features[${i}] must be a GeoJSON Feature, got ${String(feat.type)}`);
    }
    const rings = geometryRings((feat.geometry ?? {}) as Record<string, unknown>, `features[${i}]`);
    const props = (feat.properties ?? {}) as Record<string, unknown>;
    const values: Record<string, number> = {};
    for (const [ci, c] of crits.entries()) {
      const v = props[c.attribute];
      if (!finite(v)) {
        throw new Error(
          `features[${i}] (${typeof props.name === "string" ? props.name : "unnamed"}) is missing numeric attribute "${c.attribute}" required by criterion ${ci}`
        );
      }
      values[c.attribute] = v;
    }
    const name = typeof props.name === "string" && props.name.trim() !== "" ? props.name : `parcel ${i + 1}`;
    return { name, ring: rings[0], areaM2: planarAreaM2(rings[0]), values, scores: {}, weightedSum: 0, weightedProduct: null, rank: 0, productRank: null };
  });

  let constantNoted = false;
  for (const c of crits) {
    const vals = parcels.map((p) => p.values[c.attribute]);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    if (c.scoring.type === "minmax" && max - min <= 0 && !constantNoted) {
      notes.push(`criterion "${c.attribute}" has identical values on every parcel; min-max scores fall back to a neutral 0.5`);
      constantNoted = true;
    }
    for (const p of parcels) {
      p.scores[c.attribute] = scoreWith(c.scoring, p.values[c.attribute], min, max);
    }
  }

  for (const p of parcels) {
    p.weightedSum = crits.reduce((acc, c) => acc + (c.weight / weightTotal) * p.scores[c.attribute], 0);
    let product = 1;
    let zeroed = false;
    for (const c of crits) {
      const w = c.weight / weightTotal;
      const s = p.scores[c.attribute];
      if (w > 0 && s <= 0) zeroed = true;
      if (w > 0) product *= Math.pow(s, w);
    }
    p.weightedProduct = zeroed ? 0 : product;
  }

  const bySum = parcels.map((p, i) => ({ i, s: p.weightedSum })).sort((a, b) => b.s - a.s || a.i - b.i);
  bySum.forEach((o, pos) => (parcels[o.i].rank = pos + 1));
  const byProduct = parcels.map((p, i) => ({ i, s: p.weightedProduct ?? 0 })).sort((a, b) => b.s - a.s || a.i - b.i);
  byProduct.forEach((o, pos) => (parcels[o.i].productRank = pos + 1));
  if (notes.length === 0 && crits.length > 1) {
    notes.push("weighted product reported alongside the weighted sum; low scores punish the product strongly");
  }

  let sensitivity: SuitabilityResult["sensitivity"] = null;
  if (crits.length >= 2) {
    const orderIdx = crits.map((c, i) => ({ i, w: c.weight })).sort((a, b) => b.w - a.w || a.i - b.i);
    const top1 = orderIdx[0].i;
    const top2 = orderIdx[1].i;
    const swappedWeights = crits.map((c, i) => (i === top1 ? crits[top2].weight : i === top2 ? crits[top1].weight : c.weight));
    const sumsAfter = parcels.map((p) => crits.reduce((acc, c, ci) => acc + (swappedWeights[ci] / weightTotal) * p.scores[c.attribute], 0));
    const orderAfter = sumsAfter.map((s, i) => ({ i, s })).sort((a, b) => b.s - a.s || a.i - b.i);
    const ranksAfter = new Map<number, number>();
    orderAfter.forEach((o, pos) => ranksAfter.set(o.i, pos + 1));
    let maxShift = 0;
    for (let i = 0; i < parcels.length; i++) {
      maxShift = Math.max(maxShift, Math.abs((ranksAfter.get(i) ?? i + 1) - parcels[i].rank));
    }
    const ranksObj: Record<string, number> = {};
    for (let i = 0; i < parcels.length; i++) ranksObj[parcels[i].name] = ranksAfter.get(i) ?? i + 1;
    sensitivity = {
      swapped: [crits[top1].attribute, crits[top2].attribute],
      topBefore: parcels[bySum[0].i].name,
      topAfter: parcels[orderAfter[0].i].name,
      changed: orderAfter[0].i !== bySum[0].i,
      maxRankShift: maxShift,
      ranksAfter: ranksObj,
    };
  }

  return {
    parcels,
    criteria: crits.map((c) => ({ ...c, normalizedWeight: c.weight / weightTotal })),
    sensitivity,
    notes,
    methodNote: SUITABILITY_METHOD_NOTE,
  };
}

// ---------------------------------------------------------------------------
// 4. Transit catchment (circular-buffer-equivalent walk bands)
// ---------------------------------------------------------------------------

export type TransitStation = { name?: string; lat: number; lon: number };

export type CatchmentOptions = {
  walkSpeedMs?: number;
  minutesBands?: number[];
  networkFactor?: number;
};

export type CatchmentParcelResult = {
  name: string;
  ring: LatLon[];
  areaM2: number;
  convex: boolean;
  popPerHa: number | null;
  perStation: { station: string; bandAreasM2: number[]; bandPopulations: (number | null)[] | null }[];
  nearestStation: string;
  nearestStationDistM: number;
};

export type CatchmentStationResult = {
  name: string;
  lat: number;
  lon: number;
  radiiM: number[];
  idealBandAreasM2: number[];
  bandAreasM2: number[];
  bandPopulations: (number | null)[];
  totalAreaM2: number;
};

export type CatchmentResult = {
  params: { walkSpeedMs: number; minutesBands: number[]; networkFactor: number; radiiPerBandM: number[] };
  stations: CatchmentStationResult[];
  parcels: CatchmentParcelResult[];
  totals: {
    bandAreasM2: number[];
    bandPopulations: (number | null)[];
    dedupBandPopulations: (number | null)[];
    dedupPopulationTotal: number;
    populationParcelCount: number;
  };
  notes: string[];
  methodNote: string;
};

export function transitCatchment(
  stations: TransitStation[],
  parcels: ParcelListEntry[],
  opts: CatchmentOptions = {}
): CatchmentResult {
  if (!Array.isArray(stations) || stations.length === 0) {
    throw new Error(`stations must be a non-empty array of {name?, lat, lon}, got ${Array.isArray(stations) ? stations.length : typeof stations}`);
  }
  if (!Array.isArray(parcels) || parcels.length === 0) {
    throw new Error(`parcels must be a non-empty array of {name?, ring, popPerHa?} or a parcels GeoJSON FeatureCollection, got ${Array.isArray(parcels) ? parcels.length : typeof parcels}`);
  }
  const walkSpeedMs = opts.walkSpeedMs ?? 1.2;
  if (!finite(walkSpeedMs) || walkSpeedMs <= 0 || walkSpeedMs > 10) {
    throw new Error(`walkSpeedMs must be a positive finite number (0..10), got ${String(walkSpeedMs)}`);
  }
  const minutesBands = opts.minutesBands ?? [5, 10, 15];
  if (!Array.isArray(minutesBands) || minutesBands.length < 1 || minutesBands.length > 8) {
    throw new Error(`minutesBands must be an array of 1 to 8 minute values, got ${Array.isArray(minutesBands) ? minutesBands.length : typeof minutesBands}`);
  }
  for (const [i, m] of minutesBands.entries()) {
    if (!finite(m) || m <= 0 || m > 120) {
      throw new Error(`minutesBands[${i}] must be a finite minute value in (0..120], got ${String(m)}`);
    }
    if (i > 0 && m <= minutesBands[i - 1]) {
      throw new Error(`minutesBands must be strictly increasing, got ${minutesBands[i - 1]} before ${m} at index ${i}`);
    }
  }
  const networkFactor = opts.networkFactor ?? 0.75;
  if (!finite(networkFactor) || networkFactor <= 0 || networkFactor > 1) {
    throw new Error(`networkFactor must be a finite number in (0, 1], got ${String(networkFactor)}`);
  }

  const stPts = stations.map((s, i) => {
    if (!finite(s.lat) || !finite(s.lon)) {
      throw new Error(`stations[${i}] must carry numeric lat and lon, got ${JSON.stringify(s).slice(0, 120)}`);
    }
    return { name: s.name?.trim() ? s.name : `station ${i + 1}`, lat: s.lat, lon: s.lon };
  });

  const notes: string[] = [];
  const radii = minutesBands.map((m) => walkSpeedMs * 60 * m * networkFactor);

  const parcelResults: CatchmentParcelResult[] = parcels.map((p, pi) => {
    const ring = p.ring;
    if (!Array.isArray(ring) || ring.length < 3) {
      throw new Error(`parcels[${pi}].ring must be an array of at least 3 {lat, lon} points, got ${Array.isArray(ring) ? ring.length : typeof ring}`);
    }
    const proj = ringProjector(ring);
    const xy = ring.map((v) => proj.project(v.lat, v.lon));
    const parcelArea = shoelaceAreaXY(xy);
    if (parcelArea <= 1e-6) {
      throw new Error(`parcels[${pi}] has degenerate (near-zero) area: ${parcelArea} m2`);
    }
    const convex = isConvexXY(xy);
    const parcelName = p.name ?? `parcel ${pi + 1}`;
    if (!convex) notes.push(`${parcelName} is concave; Sutherland-Hodgman band areas are approximate for concave rings (possible degenerate seams)`);

    const xs = xy.map((v) => v[0]);
    const ys = xy.map((v) => v[1]);
    const bbox = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };

    function withinCircleAreaM2(sx: number, sy: number, r: number): number {
      if (r <= 0) return 0;
      const clampedX = Math.min(bbox.maxX, Math.max(bbox.minX, sx));
      const clampedY = Math.min(bbox.maxY, Math.max(bbox.minY, sy));
      if (Math.hypot(sx - clampedX, sy - clampedY) >= r) return 0;
      const maxVertexDist = Math.max(...xy.map((v) => Math.hypot(v[0] - sx, v[1] - sy)));
      if (maxVertexDist <= r) return parcelArea;
      let clipped = xy;
      const segs = CIRCLE_CLIP_SEGMENTS;
      const halfStep = Math.PI / segs;
      const c = r * Math.cos(halfStep);
      for (let k = 0; k < segs; k++) {
        const mid = (2 * Math.PI * (k + 0.5)) / segs;
        clipped = clipPolygonHalfPlaneXY(clipped, Math.cos(mid), Math.sin(mid), c);
        if (clipped.length === 0) return 0;
      }
      return shoelaceAreaXY(clipped);
    }

    const perStation = stPts.map((s) => {
      const [sx, sy] = proj.project(s.lat, s.lon);
      const bandAreas: number[] = [];
      let prev = 0;
      for (const r of radii) {
        const within = withinCircleAreaM2(sx, sy, r);
        bandAreas.push(within - prev);
        prev = within;
      }
      const bandPopulations: (number | null)[] | null =
        p.popPerHa === undefined ? null : bandAreas.map((a) => (a / 10000) * (p.popPerHa as number));
      return { station: s.name, bandAreasM2: bandAreas, bandPopulations };
    });

    let nearestIdx = 0;
    let nearestD = Infinity;
    let latSum = 0;
    let lonSum = 0;
    for (const v of ring) {
      latSum += v.lat;
      lonSum += v.lon;
    }
    const centroid = { lat: latSum / ring.length, lon: lonSum / ring.length };
    stPts.forEach((s, si) => {
      const d = haversineM(centroid, s);
      if (d < nearestD) {
        nearestD = d;
        nearestIdx = si;
      }
    });

    return {
      name: parcelName,
      ring,
      areaM2: parcelArea,
      convex,
      popPerHa: p.popPerHa ?? null,
      perStation,
      nearestStation: stPts[nearestIdx].name,
      nearestStationDistM: nearestD,
    };
  });

  const stationResults: CatchmentStationResult[] = stPts.map((s, si) => {
    const bandAreas = radii.map(() => 0);
    for (const pr of parcelResults) {
      pr.perStation[si].bandAreasM2.forEach((a, bi) => (bandAreas[bi] += a));
    }
    const idealBandAreas = radii.map((r, bi) => Math.PI * (r * r - (bi === 0 ? 0 : radii[bi - 1] * radii[bi - 1])));
    const bandPopulations: (number | null)[] = radii.map((_, bi) => {
      if (parcelResults.every((pr) => pr.popPerHa === null)) return null;
      return parcelResults.reduce((acc, pr) => acc + (pr.perStation[si].bandPopulations?.[bi] ?? 0), 0);
    });
    return {
      name: s.name,
      lat: s.lat,
      lon: s.lon,
      radiiM: radii,
      idealBandAreasM2: idealBandAreas,
      bandAreasM2: bandAreas,
      bandPopulations,
      totalAreaM2: Math.PI * radii[radii.length - 1] * radii[radii.length - 1],
    };
  });

  const totalsBandAreas = radii.map((_, bi) => stationResults.reduce((acc, s) => acc + s.bandAreasM2[bi], 0));
  const withPop = parcelResults.filter((p) => p.popPerHa !== null);
  if (withPop.length < parcelResults.length) {
    notes.push(`${parcelResults.length - withPop.length} parcel(s) lack popPerHa and are excluded from population sums`);
  }
  if (stPts.length > 1) {
    notes.push("station catchments can overlap: per-station sums are not a union and may double count; a nearest-station deduplicated allocation is also reported");
  }
  const bandPopulations = radii.map((_, bi) =>
    withPop.length === 0 ? null : stationResults.reduce((acc, s) => acc + (s.bandPopulations[bi] ?? 0), 0)
  );
  const dedupBandPopulations = radii.map((_, bi) =>
    withPop.length === 0
      ? null
      : parcelResults.reduce((acc, pr) => {
          const st = pr.perStation.find((ps) => ps.station === pr.nearestStation);
          return acc + (st?.bandPopulations?.[bi] ?? 0);
        }, 0)
  );
  const dedupTotal = withPop.length === 0 ? 0 : (dedupBandPopulations as number[]).reduce((a, b) => a + b, 0);
  if (stPts.length > 1 && withPop.length > 0) {
    notes.push("deduplicated allocation assigns each parcel wholly to its nearest station (from the parcel vertex-mean centroid); parcels near two stations are approximated");
  }

  return {
    params: { walkSpeedMs, minutesBands, networkFactor, radiiPerBandM: radii },
    stations: stationResults,
    parcels: parcelResults,
    totals: {
      bandAreasM2: totalsBandAreas,
      bandPopulations,
      dedupBandPopulations,
      dedupPopulationTotal: dedupTotal,
      populationParcelCount: withPop.length,
    },
    notes,
    methodNote: CATCHMENT_METHOD_NOTE,
  };
}

// ---------------------------------------------------------------------------
// 5. Parcel subdivision along a bearing
// ---------------------------------------------------------------------------

export type SubdivideInputs = {
  ring: LatLon[];
  bearingDeg: number;
  count?: number;
  requestedFrontageM?: number;
  minFrontageM?: number;
  minLotAreaM2?: number;
  targetLotAreaM2?: number;
};

export type SubdivideLot = {
  index: number;
  frontageM: number;
  depthM: number | null;
  areaM2: number;
  xRangeM: [number, number];
  frontageOk: boolean;
  areaOk: boolean;
  passesMinima: boolean;
  polygon: LatLon[];
};

export type SubdivideResult = {
  parcelAreaM2: number;
  bearingDeg: number;
  extentsM: { alongBearingM: number; acrossBearingM: number };
  count: number;
  widthPerLotM: number;
  requestedFrontageM: number | null;
  deviationFromRequestedM: number | null;
  withinFrontageTolerance: boolean | null;
  minFrontageM: number | null;
  minLotAreaM2: number | null;
  lots: SubdivideLot[];
  lotsPassingMinima: number;
  optimizer: { targetLotAreaM2: number; bestCount: number; bestAreasM2: number[] } | null;
  notes: string[];
  methodNote: string;
};

function rotateXY(p: XY, phi: number): XY {
  return [p[0] * Math.cos(phi) - p[1] * Math.sin(phi), p[0] * Math.sin(phi) + p[1] * Math.cos(phi)];
}

type ProjectedParcel = { proj: LocalMeterProjector; rotXY: XY[]; phi: number; areaM2: number };

function projectAndRotate(ring: LatLon[], bearingDeg: number, label: string): ProjectedParcel {
  if (!finite(bearingDeg)) {
    throw new Error(`${label} bearingDeg must be a finite number, got ${String(bearingDeg)}`);
  }
  if (!Array.isArray(ring) || ring.length < 3) {
    throw new Error(`${label} ring must be an array of at least 3 {lat, lon} points, got ${Array.isArray(ring) ? ring.length : typeof ring}`);
  }
  const proj = ringProjector(ring);
  const phi = deg2rad(bearingDeg - 90);
  const rotXY = ring.map((v) => {
    const [x, y] = proj.project(v.lat, v.lon);
    return rotateXY([x, y], phi);
  });
  const areaM2 = shoelaceAreaXY(rotXY);
  if (areaM2 <= 1e-6) {
    throw new Error(`${label} has degenerate (near-zero) area: ${areaM2} m2`);
  }
  return { proj, rotXY, phi, areaM2 };
}

// Exact strip areas: clip the rotated parcel against x >= x0 and x <= x1.
function stripAreas(pp: ProjectedParcel, edges: number[]): { areas: number[]; polys: XY[][] } {
  const areas: number[] = [];
  const polys: XY[][] = [];
  for (let k = 0; k < edges.length - 1; k++) {
    let clipped = clipPolygonHalfPlaneXY(pp.rotXY, -1, 0, -edges[k]);
    clipped = clipPolygonHalfPlaneXY(clipped, 1, 0, edges[k + 1]);
    const a = clipped.length >= 3 ? shoelaceAreaXY(clipped) : 0;
    areas.push(a);
    polys.push(clipped);
  }
  return { areas, polys };
}

export function subdivideParcel(inputs: SubdivideInputs): SubdivideResult {
  if (inputs === null || typeof inputs !== "object") {
    throw new Error(`inputs must be an object with ring, bearingDeg and subdivision parameters, got ${typeof inputs}`);
  }
  if (inputs.count !== undefined && inputs.targetLotAreaM2 !== undefined) {
    throw new Error("provide either count or targetLotAreaM2, not both");
  }
  const pp = projectAndRotate(inputs.ring, inputs.bearingDeg, "parcel");
  const xs = pp.rotXY.map((v) => v[0]);
  const ys = pp.rotXY.map((v) => v[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const alongBearingM = maxX - minX;
  const acrossBearingM = Math.max(...ys) - Math.min(...ys);
  if (alongBearingM <= 1e-9) {
    throw new Error(`parcel has zero extent along the division bearing ${inputs.bearingDeg} deg; pick a different bearing`);
  }

  const notes: string[] = [];
  let count: number;
  let requestedFrontageM: number | null = null;
  let deviationFromRequestedM: number | null = null;
  let withinFrontageTolerance: boolean | null = null;
  let optimizer: SubdivideResult["optimizer"] = null;

  if (inputs.targetLotAreaM2 !== undefined) {
    if (!finite(inputs.targetLotAreaM2) || inputs.targetLotAreaM2 <= 0) {
      throw new Error(`targetLotAreaM2 must be a positive finite number, got ${String(inputs.targetLotAreaM2)}`);
    }
    let bestCount = 0;
    let bestAreas: number[] = [];
    for (let n = 1; n <= MAX_SUBDIVIDE_LOTS; n++) {
      const w = alongBearingM / n;
      if (inputs.minFrontageM !== undefined && w < inputs.minFrontageM - 1e-9) {
        // narrower n values keep frontage >= min; once frontage fails, larger n fail too
        break;
      }
      const edges = Array.from({ length: n + 1 }, (_, k) => minX + (alongBearingM * k) / n);
      const { areas } = stripAreas(pp, edges);
      const minArea = Math.min(...areas);
      const need = Math.max(inputs.targetLotAreaM2, inputs.minLotAreaM2 ?? 0);
      // full scan 1..200: strip areas are not guaranteed monotone in n on
      // irregular outlines, so no early stop beyond the exact frontage break
      if (minArea >= need - 1e-9 * Math.max(1, need)) {
        bestCount = n;
        bestAreas = areas;
      }
    }
    if (bestCount === 0) {
      notes.push(`no count up to ${MAX_SUBDIVIDE_LOTS} lots meets the target area ${fmt(inputs.targetLotAreaM2)} m2 and the minima; best effort reported as 0`);
    }
    optimizer = { targetLotAreaM2: inputs.targetLotAreaM2, bestCount, bestAreasM2: bestAreas };
    count = Math.max(1, bestCount);
    if (bestCount === 0) count = 1;
  } else if (inputs.count !== undefined) {
    if (!finite(inputs.count) || Math.floor(inputs.count) !== inputs.count || inputs.count < 1 || inputs.count > MAX_SUBDIVIDE_LOTS) {
      throw new Error(`count must be an integer between 1 and ${MAX_SUBDIVIDE_LOTS}, got ${String(inputs.count)}`);
    }
    count = inputs.count;
    if (inputs.requestedFrontageM !== undefined) {
      if (!finite(inputs.requestedFrontageM) || inputs.requestedFrontageM <= 0) {
        throw new Error(`requestedFrontageM must be a positive finite number, got ${String(inputs.requestedFrontageM)}`);
      }
      requestedFrontageM = inputs.requestedFrontageM;
      const width = alongBearingM / count;
      deviationFromRequestedM = width - requestedFrontageM;
      const tol = Math.max(0.5, 0.02 * requestedFrontageM);
      withinFrontageTolerance = Math.abs(deviationFromRequestedM) <= tol;
      if (!withinFrontageTolerance) {
        notes.push(
          `achieved frontage ${fmt(width)} m deviates from the requested ${fmt(requestedFrontageM)} m by ${fmt(Math.abs(deviationFromRequestedM))} m (tolerance ${fmt(tol)} m); adjust count or bearing`
        );
      }
    }
  } else if (inputs.requestedFrontageM !== undefined) {
    if (!finite(inputs.requestedFrontageM) || inputs.requestedFrontageM <= 0) {
      throw new Error(`requestedFrontageM must be a positive finite number, got ${String(inputs.requestedFrontageM)}`);
    }
    requestedFrontageM = inputs.requestedFrontageM;
    count = Math.max(1, Math.floor(alongBearingM / requestedFrontageM + 1e-9));
    const width = alongBearingM / count;
    deviationFromRequestedM = width - requestedFrontageM;
    const tol = Math.max(0.5, 0.02 * requestedFrontageM);
    withinFrontageTolerance = Math.abs(deviationFromRequestedM) <= tol;
    notes.push(`count derived from requested frontage: ${count} strips of ${fmt(width)} m (parcel extent ${fmt(alongBearingM)} m along bearing ${inputs.bearingDeg} deg)`);
  } else {
    throw new Error("provide count, requestedFrontageM or targetLotAreaM2");
  }

  if (inputs.minFrontageM !== undefined && (!finite(inputs.minFrontageM) || inputs.minFrontageM < 0)) {
    throw new Error(`minFrontageM must be a finite number >= 0, got ${String(inputs.minFrontageM)}`);
  }
  if (inputs.minLotAreaM2 !== undefined && (!finite(inputs.minLotAreaM2) || inputs.minLotAreaM2 < 0)) {
    throw new Error(`minLotAreaM2 must be a finite number >= 0, got ${String(inputs.minLotAreaM2)}`);
  }

  const widthPerLotM = alongBearingM / count;
  const edges = Array.from({ length: count + 1 }, (_, k) => minX + (alongBearingM * k) / count);
  const { areas, polys } = stripAreas(pp, edges);
  const lots: SubdivideLot[] = areas.map((a, k) => {
    const frontageOk = inputs.minFrontageM === undefined ? true : widthPerLotM >= inputs.minFrontageM - 1e-9 * Math.max(1, inputs.minFrontageM);
    const areaOk = inputs.minLotAreaM2 === undefined ? true : a >= inputs.minLotAreaM2 - 1e-9 * Math.max(1, inputs.minLotAreaM2);
    const backRot = polys[k].map(([x, y]) => {
      const [ux, uy] = rotateXY([x, y], -pp.phi);
      return pp.proj.unproject(ux, uy);
    });
    return {
      index: k + 1,
      frontageM: widthPerLotM,
      depthM: widthPerLotM > 1e-9 ? a / widthPerLotM : null,
      areaM2: a,
      xRangeM: [edges[k], edges[k + 1]],
      frontageOk,
      areaOk,
      passesMinima: frontageOk && areaOk,
      polygon: backRot,
    };
  });
  const lotsPassingMinima = lots.filter((l) => l.passesMinima).length;
  if (inputs.minFrontageM !== undefined || inputs.minLotAreaM2 !== undefined) {
    if (lotsPassingMinima < lots.length) {
      notes.push(`${lots.length - lotsPassingMinima} of ${lots.length} lots fail the minimum frontage / area inputs`);
    }
  }

  return {
    parcelAreaM2: pp.areaM2,
    bearingDeg: inputs.bearingDeg,
    extentsM: { alongBearingM, acrossBearingM },
    count,
    widthPerLotM,
    requestedFrontageM,
    deviationFromRequestedM,
    withinFrontageTolerance,
    minFrontageM: inputs.minFrontageM ?? null,
    minLotAreaM2: inputs.minLotAreaM2 ?? null,
    lots,
    lotsPassingMinima,
    optimizer,
    notes,
    methodNote: SUBDIVIDE_METHOD_NOTE,
  };
}
