// GEO OS agriculture and forestry (department K): deterministic ag/forest math
// plus real keyless fetchers. Weather sources: Open-Meteo Archive API (ERA5
// reanalysis, keyless, CC BY 4.0) for historical growing-season climate and
// for the trailing-week fire-weather window; no forecast is used anywhere.
// Raster work reuses the shared raster-analysis parser and NDVI primitive.
//
// Honesty rules, same as the rest of GEO OS:
//   * a null in an archive row means the reanalysis grid has no value for
//     that variable on that day; the day is skipped and counted, never
//     filled with a synthetic number;
//   * geometry is computed with published spherical-earth formulas
//     (Chamberlain and Duquette 1989 spherical excess; haversine distance on
//     the IUGG mean radius 6371008.8 m, the same constants turf uses);
//   * the fire index is labelled a prototype in every UI surface: it is the
//     published Fosberg (1971) weather-only index and ignores fuel, slope
//     and live-fuel moisture entirely.
import { fetchJsonVerbose } from "./http";
import { computeStats, ndvi, type ParsedRaster, type RasterStats } from "./raster-analysis";

export const AGRI_SOURCE_ARCHIVE = "open-meteo-archive";
export const AGRI_SOURCE_FORECAST = "open-meteo-archive-trailing-window";
export const AGRI_ATTRIBUTION = "Data by Open-Meteo.com (CC BY 4.0)";
const ARCHIVE_URL = "https://archive-api.open-meteo.com/v1/archive";
const TIMEOUT_MS = 15_000;

// Mean Earth radius (IUGG), metres. Same constant the turf geometry stack
// uses, so cross-checks in scripts/verify-agri.mjs compare like with like.
export const EARTH_RADIUS_M = 6371008.8;

export const FIRE_PROTOTYPE_NOTE =
  "Prototype index: the published Fosberg (1971) fire-weather index computed from reanalysis weather only (temperature, relative humidity, wind). It carries no fuel load, slope, aspect or live-fuel information and is not an operational fire danger rating.";

export type LonLat = [number, number];

export type ArchiveDailyRow = {
  date: string;
  tmaxC: number | null;
  tminC: number | null;
  precipMm: number | null;
  et0Mm: number | null;
};

export type AgriArchiveData = {
  lat: number;
  lon: number;
  gridElevationM: number | null;
  timezone: string;
  requestedYears: { startYear: number; endYear: number };
  dailyUnits: Record<string, string>;
  rows: ArchiveDailyRow[];
  nullCounts: { tmax: number; tmin: number; precip: number; et0: number };
  source: typeof AGRI_SOURCE_ARCHIVE;
  attribution: string;
  fetchedAt: string;
};

// ------------------------------------------------------------ small helpers

export function isFiniteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function numOrNull(v: unknown): number | null {
  return isFiniteNumber(v) ? v : null;
}

function strOrNull(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 ? v : null;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function dayDiffUtc(isoA: string, isoB: string): number {
  const a = Date.parse(`${isoA}T00:00:00Z`);
  const b = Date.parse(`${isoB}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

// ------------------------------------------------------------ spherical geometry
// Ring area via the published spherical-excess formula (Chamberlain and
// Duquette 1989, JPLPub 07-03 / also used by the turf stack): signed, positive
// for counterclockwise rings, in square metres.

export function ringGeodesicAreaM2(ring: LonLat[]): number {
  if (!Array.isArray(ring) || ring.length < 3) return 0;
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % ring.length];
    if (!Array.isArray(p1) || !Array.isArray(p2)) continue;
    const lon1 = toRad(p1[0]);
    const lat1 = toRad(p1[1]);
    const lon2 = toRad(p2[0]);
    const lat2 = toRad(p2[1]);
    total += (lon2 - lon1) * (2 + Math.sin(lat1) + Math.sin(lat2));
  }
  return (total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2;
}

export function haversineDistanceM(a: LonLat, b: LonLat): number {
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Closed-ring geodesic length: sums every consecutive vertex pair plus the
// closing segment. A ring stored with an explicit duplicate last vertex
// contributes a zero-length closing step, which keeps the result identical.
export function ringGeodesicLengthM(ring: LonLat[]): number {
  if (!Array.isArray(ring) || ring.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < ring.length; i++) {
    const p1 = ring[i];
    const p2 = ring[(i + 1) % ring.length];
    if (!Array.isArray(p1) || !Array.isArray(p2)) continue;
    total += haversineDistanceM([p1[0], p1[1]] as LonLat, [p2[0], p2[1]] as LonLat);
  }
  return total;
}

export function polygonGeodesicAreaM2(polygon: number[][][]): number {
  if (!Array.isArray(polygon) || polygon.length === 0) return 0;
  const ext = Math.abs(ringGeodesicAreaM2(polygon[0] as LonLat[]));
  let holes = 0;
  for (let r = 1; r < polygon.length; r++) {
    holes += Math.abs(ringGeodesicAreaM2(polygon[r] as LonLat[]));
  }
  return Math.max(0, ext - holes);
}

function ringIsClosed(ring: unknown[]): boolean {
  if (ring.length < 2) return false;
  const first = ring[0] as unknown[];
  const last = ring[ring.length - 1] as unknown[];
  return Array.isArray(first) && Array.isArray(last) && first[0] === last[0] && first[1] === last[1];
}

// Accepts a FeatureCollection, a Feature, or a bare geometry and returns the
// list of Polygon coordinate arrays it contains (MultiPolygon flattened).
function collectPolygons(input: unknown): { coords: number[][][]; where: string }[] {
  if (typeof input !== "object" || input === null) {
    throw new Error("parcel audit input must be GeoJSON (FeatureCollection, Feature or geometry)");
  }
  const obj = input as Record<string, unknown>;
  const type = typeof obj.type === "string" ? obj.type : "";
  const out: { coords: number[][][]; where: string }[] = [];
  if (type === "FeatureCollection") {
    const feats = Array.isArray(obj.features) ? obj.features : [];
    feats.forEach((f, i) => out.push(...collectPolygons(f).map((p) => ({ ...p, where: p.where === "geometry" ? `feature ${i}` : `feature ${i} ${p.where}` }))));
    return out;
  }
  if (type === "Feature") {
    return collectPolygons(obj.geometry).map((p) => (p.where === "geometry" ? { ...p, where: "geometry" } : p));
  }
  if (type === "Polygon") {
    const coords = obj.coordinates;
    if (!Array.isArray(coords) || coords.length === 0 || !Array.isArray(coords[0])) {
      throw new Error("Polygon geometry has no ring coordinates");
    }
    return [{ coords: coords as number[][][], where: "geometry" }];
  }
  if (type === "MultiPolygon") {
    const coords = obj.coordinates;
    if (!Array.isArray(coords)) throw new Error("MultiPolygon geometry has no coordinates");
    return (coords as number[][][][]).map((poly, i) => ({ coords: poly, where: `polygon ${i}` }));
  }
  throw new Error(`parcel audit requires Polygon or MultiPolygon geometry; got type ${type}`);
}

export type ParcelRingAudit = {
  ringIndex: number;
  role: "exterior" | "hole";
  vertexCount: number;
  closed: boolean;
  closureGapM: number;
  areaM2: number;
  perimeterM: number;
  winding: "ccw" | "cw";
};

export type ParcelFeatureAudit = {
  polygonIndex: number;
  areaM2: number;
  exteriorPerimeterM: number;
  holesPerimeterM: number;
  bbox: [number, number, number, number] | null;
  rings: ParcelRingAudit[];
  warnings: string[];
};

export type AgriParcelAudit = {
  featureCount: number;
  polygonCount: number;
  totalAreaM2: number;
  totalAreaHa: number;
  totalExteriorPerimeterM: number;
  closedRings: number;
  unclosedRings: number;
  exteriorCcwRings: number;
  exteriorCwRings: number;
  warnings: string[];
  polygons: ParcelFeatureAudit[];
};

// Full parcel audit: geodesic area (outer minus holes), closed perimeter,
// ring closure gap against the written vertices, ring winding versus the
// RFC 7946 right-hand rule, and per-ring warnings. Problems that do not
// prevent computation are reported as warnings, never hidden.
export function auditParcelGeometry(input: unknown): AgriParcelAudit {
  const polys = collectPolygons(input);
  if (polys.length === 0) throw new Error("parcel audit found no Polygon geometry in the input");
  const audit: AgriParcelAudit = {
    featureCount: polys.length,
    polygonCount: polys.length,
    totalAreaM2: 0,
    totalAreaHa: 0,
    totalExteriorPerimeterM: 0,
    closedRings: 0,
    unclosedRings: 0,
    exteriorCcwRings: 0,
    exteriorCwRings: 0,
    warnings: [],
    polygons: [],
  };
  polys.forEach((entry, polyIdx) => {
    const { coords } = entry;
    const feature: ParcelFeatureAudit = {
      polygonIndex: polyIdx,
      areaM2: 0,
      exteriorPerimeterM: 0,
      holesPerimeterM: 0,
      bbox: null,
      rings: [],
      warnings: [],
    };
    let extArea = 0;
    let holesArea = 0;
    let minLon = Infinity;
    let minLat = Infinity;
    let maxLon = -Infinity;
    let maxLat = -Infinity;
    coords.forEach((ringRaw, ringIdx) => {
      if (!Array.isArray(ringRaw)) {
        feature.warnings.push(`ring ${ringIdx} is not an array of positions`);
        return;
      }
      const ring = ringRaw as unknown[];
      const positions: LonLat[] = [];
      for (const pos of ring) {
        if (Array.isArray(pos) && isFiniteNumber(pos[0]) && isFiniteNumber(pos[1])) {
          const lon = pos[0];
          const lat = pos[1];
          positions.push([lon, lat]);
          if (lon < minLon) minLon = lon;
          if (lat < minLat) minLat = lat;
          if (lon > maxLon) maxLon = lon;
          if (lat > maxLat) maxLat = lat;
        } else {
          feature.warnings.push(`ring ${ringIdx} has a position without finite lon/lat`);
        }
      }
      if (positions.length < 3) {
        feature.warnings.push(`ring ${ringIdx} has only ${positions.length} usable positions; a linear ring needs 4 (closed)`);
      }
      const closed = ringIsClosed(positions as unknown[]);
      let closureGap = 0;
      if (closed) {
        audit.closedRings += 1;
      } else {
        audit.unclosedRings += 1;
        if (positions.length >= 2) {
          closureGap = haversineDistanceM(positions[0], positions[positions.length - 1]);
          feature.warnings.push(`ring ${ringIdx} is not closed; first and last vertices are ${closureGap.toFixed(2)} m apart (RFC 7946 requires an explicitly closed ring)`);
        }
      }
      const signed = ringGeodesicAreaM2(positions);
      const ringAbsArea = Math.abs(signed);
      // Chamberlain-Duquette signed area is positive for clockwise rings and
      // negative for counterclockwise ones (verified against turf in
      // scripts/verify-agri.mjs). RFC 7946: exterior counterclockwise,
      // holes clockwise.
      const role: "exterior" | "hole" = ringIdx === 0 ? "exterior" : "hole";
      if (role === "exterior") {
        extArea = ringAbsArea;
        if (signed < 0) audit.exteriorCcwRings += 1;
        else {
          audit.exteriorCwRings += 1;
          feature.warnings.push(`ring ${ringIdx} exterior is clockwise; RFC 7946 recommends counterclockwise exteriors (right-hand rule)`);
        }
      } else {
        holesArea += ringAbsArea;
        if (signed < 0) feature.warnings.push(`ring ${ringIdx} hole is counterclockwise; RFC 7946 recommends clockwise holes`);
        if (ringAbsArea > extArea && extArea > 0) feature.warnings.push(`ring ${ringIdx} hole area exceeds the exterior ring area`);
      }
      feature.rings.push({
        ringIndex: ringIdx,
        role,
        vertexCount: positions.length,
        closed,
        closureGapM: closureGap,
        areaM2: Math.abs(signed),
        perimeterM: ringGeodesicLengthM(positions),
        winding: signed > 0 ? "cw" : "ccw",
      });
      if (role === "exterior") feature.exteriorPerimeterM = ringGeodesicLengthM(positions);
      else feature.holesPerimeterM += ringGeodesicLengthM(positions);
    });
    feature.areaM2 = Math.max(0, extArea - holesArea);
    if (minLon !== Infinity) feature.bbox = [minLon, minLat, maxLon, maxLat];
    audit.totalAreaM2 += feature.areaM2;
    audit.totalExteriorPerimeterM += feature.exteriorPerimeterM;
    audit.warnings.push(...feature.warnings.map((w) => `polygon ${polyIdx}: ${w}`));
    audit.polygons.push(feature);
  });
  audit.totalAreaHa = audit.totalAreaM2 / 10_000;
  return audit;
}

export type MarginSegment = { fromLon: number; fromLat: number; toLon: number; toLat: number; lengthM: number };

export type MarginFeature = {
  polygonIndex: number;
  areaM2: number;
  exteriorPerimeterM: number;
  holesPerimeterM: number;
  compactness: number;
  perimeterPerHa: number;
  segmentCount: number;
  meanSegmentM: number;
  longestSegmentM: number;
  hedgerowSegmentCount: number;
  hedgerowLengthM: number;
  hedgerowSegments: MarginSegment[];
};

export type FieldMarginSummary = {
  fieldCount: number;
  totalAreaM2: number;
  totalExteriorPerimeterM: number;
  meanExteriorPerimeterM: number;
  minExteriorPerimeterM: number;
  maxExteriorPerimeterM: number;
  minPerimeterPolygon: number;
  maxPerimeterPolygon: number;
  hedgerowMinLengthM: number;
  hedgerowSegmentCount: number;
  totalHedgerowLengthM: number;
  longestHedgerowSegmentM: number;
  meanCompactness: number;
  totalSegments: number;
  meanSegmentM: number;
  warnings: string[];
  polygons: MarginFeature[];
};

// Field margin and hedgerow statistics over a field set. Every exterior-ring
// edge between consecutive stored vertices is a boundary segment; segments at
// least hedgerowMinLengthM long are counted as hedgerow candidates. The
// implicit closing edge of an unclosed ring is NOT a hedgerow candidate
// (it is a data gap, reported by auditParcelGeometry, not a fence line).
export function fieldMarginStats(input: unknown, hedgerowMinLengthM: number): FieldMarginSummary {
  if (!isFiniteNumber(hedgerowMinLengthM) || hedgerowMinLengthM < 0) {
    throw new Error(`hedgerowMinLengthM must be a finite number >= 0; got ${String(hedgerowMinLengthM)}`);
  }
  const audit = auditParcelGeometry(input);
  const summary: FieldMarginSummary = {
    fieldCount: audit.polygons.length,
    totalAreaM2: audit.totalAreaM2,
    totalExteriorPerimeterM: audit.totalExteriorPerimeterM,
    meanExteriorPerimeterM: 0,
    minExteriorPerimeterM: 0,
    maxExteriorPerimeterM: 0,
    minPerimeterPolygon: 0,
    maxPerimeterPolygon: 0,
    hedgerowMinLengthM,
    hedgerowSegmentCount: 0,
    totalHedgerowLengthM: 0,
    longestHedgerowSegmentM: 0,
    meanCompactness: 0,
    totalSegments: 0,
    meanSegmentM: 0,
    warnings: audit.warnings,
    polygons: [],
  };
  let compactSum = 0;
  let segLenSum = 0;
  let perimMin = Infinity;
  let perimMax = -Infinity;
  audit.polygons.forEach((p, idx) => {
    const segments: MarginSegment[] = [];
    // Walk the polygon's exterior ring positions again to build the boundary
    // segment list (audit rows keep aggregates, not vertex lists).
    const segs = collectPolygons(input)[idx].coords[0] as unknown[];
    const positions: LonLat[] = [];
    for (const pos of segs) {
      if (Array.isArray(pos) && isFiniteNumber(pos[0]) && isFiniteNumber(pos[1])) positions.push([pos[0] as number, pos[1] as number]);
    }
    // For a closed ring, iterate only up to the last distinct vertex so the
    // wrap-around segment is included exactly once; for an unclosed ring the
    // implicit closing edge is not a stored segment and is skipped.
    const limit = positions.length >= 3 ? (ringIsClosed(positions as unknown[]) ? positions.length - 1 : positions.length) : 0;
    for (let i = 0; i < limit; i++) {
      const a = positions[i];
      const b = positions[(i + 1) % positions.length];
      const lengthM = haversineDistanceM(a, b);
      if (lengthM <= 0) continue;
      segments.push({ fromLon: a[0], fromLat: a[1], toLon: b[0], toLat: b[1], lengthM });
    }
    const hedgerow = segments.filter((s) => s.lengthM >= hedgerowMinLengthM);
    const comp = p.areaM2 > 0 ? p.exteriorPerimeterM / (2 * Math.sqrt(Math.PI * p.areaM2)) : 0;
    const perHa = p.areaM2 > 0 ? p.exteriorPerimeterM / (p.areaM2 / 10_000) : 0;
    compactSum += comp;
    segLenSum += p.exteriorPerimeterM;
    if (p.exteriorPerimeterM < perimMin) {
      perimMin = p.exteriorPerimeterM;
      summary.minPerimeterPolygon = idx;
    }
    if (p.exteriorPerimeterM > perimMax) {
      perimMax = p.exteriorPerimeterM;
      summary.maxPerimeterPolygon = idx;
    }
    summary.hedgerowSegmentCount += hedgerow.length;
    summary.totalHedgerowLengthM += hedgerow.reduce((acc, s) => acc + s.lengthM, 0);
    summary.totalSegments += segments.length;
    const longest = hedgerow.reduce((acc, s) => Math.max(acc, s.lengthM), 0);
    summary.longestHedgerowSegmentM = Math.max(summary.longestHedgerowSegmentM, longest);
    summary.polygons.push({
      polygonIndex: idx,
      areaM2: p.areaM2,
      exteriorPerimeterM: p.exteriorPerimeterM,
      holesPerimeterM: p.holesPerimeterM,
      compactness: comp,
      perimeterPerHa: perHa,
      segmentCount: segments.length,
      meanSegmentM: segments.length > 0 ? p.exteriorPerimeterM / segments.length : 0,
      longestSegmentM: segments.reduce((acc, s) => Math.max(acc, s.lengthM), 0),
      hedgerowSegmentCount: hedgerow.length,
      hedgerowLengthM: hedgerow.reduce((acc, s) => acc + s.lengthM, 0),
      hedgerowSegments: hedgerow,
    });
  });
  summary.meanExteriorPerimeterM = audit.polygons.length > 0 ? audit.totalExteriorPerimeterM / audit.polygons.length : 0;
  summary.minExteriorPerimeterM = Number.isFinite(perimMin) ? perimMin : 0;
  summary.maxExteriorPerimeterM = Number.isFinite(perimMax) ? perimMax : 0;
  summary.meanCompactness = audit.polygons.length > 0 ? compactSum / audit.polygons.length : 0;
  summary.meanSegmentM = summary.totalSegments > 0 ? segLenSum / summary.totalSegments : 0;
  return summary;
}

// ------------------------------------------------------------ growing season

export type GddYearResult = {
  year: number;
  totalGdd: number;
  contributingDays: number;
  skippedNullDays: number;
  firstGddDate: string | null;
  lastGddDate: string | null;
};

export type GddSummary = {
  baseC: number;
  capC: number | null;
  dayCount: number;
  contributingDays: number;
  skippedNullDays: number;
  totalGdd: number;
  perYear: GddYearResult[];
  meanYearGdd: number | null;
  minYearGdd: number | null;
  maxYearGdd: number | null;
  medianYearGdd: number | null;
};

// Growing degree days with the truncated averaging method: each day
// contributes max(0, (min(tmax, cap) + max(tmin, base)) / 2 - base). Days
// with a null tmax or tmin are skipped and counted, never synthetised.
export function growingDegreeDays(rows: ArchiveDailyRow[], opts: { baseC: number; capC: number | null }): GddSummary {
  if (!isFiniteNumber(opts.baseC)) throw new Error(`growingDegreeDays baseC must be a finite number; got ${String(opts.baseC)}`);
  if (opts.capC !== null && (!isFiniteNumber(opts.capC) || opts.capC <= opts.baseC)) {
    throw new Error(`growingDegreeDays capC must be null or a finite number greater than baseC ${opts.baseC}; got ${String(opts.capC)}`);
  }
  const perYear = new Map<number, GddYearResult>();
  const summary: GddSummary = {
    baseC: opts.baseC,
    capC: opts.capC,
    dayCount: rows.length,
    contributingDays: 0,
    skippedNullDays: 0,
    totalGdd: 0,
    perYear: [],
    meanYearGdd: null,
    minYearGdd: null,
    maxYearGdd: null,
    medianYearGdd: null,
  };
  for (const row of rows) {
    const year = Number(row.date.slice(0, 4));
    let yr = perYear.get(year);
    if (!yr) {
      yr = { year, totalGdd: 0, contributingDays: 0, skippedNullDays: 0, firstGddDate: null, lastGddDate: null };
      perYear.set(year, yr);
    }
    if (!isFiniteNumber(row.tmaxC) || !isFiniteNumber(row.tminC)) {
      summary.skippedNullDays += 1;
      yr.skippedNullDays += 1;
      continue;
    }
    const tmaxE = opts.capC === null ? row.tmaxC : Math.min(row.tmaxC as number, opts.capC);
    const tminE = Math.max(row.tminC as number, opts.baseC);
    const gdd = Math.max(0, (tmaxE + tminE) / 2 - opts.baseC);
    if (gdd > 0) {
      if (yr.firstGddDate === null) yr.firstGddDate = row.date;
      yr.lastGddDate = row.date;
    }
    yr.totalGdd += gdd;
    yr.contributingDays += 1;
    summary.totalGdd += gdd;
    summary.contributingDays += 1;
  }
  summary.perYear = [...perYear.values()].sort((a, b) => a.year - b.year);
  const totals = summary.perYear.map((y) => y.totalGdd);
  if (totals.length > 0) {
    summary.meanYearGdd = totals.reduce((a, b) => a + b, 0) / totals.length;
    summary.minYearGdd = Math.min(...totals);
    summary.maxYearGdd = Math.max(...totals);
    const sorted = [...totals].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    summary.medianYearGdd = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return summary;
}

export type FrostYearResult = {
  year: number;
  thresholdC: number;
  lastSpringFrostDate: string | null;
  firstFallFrostDate: string | null;
  frostFreeDays: number | null;
  springFrostDays: number;
  fallFrostDays: number;
  nullTminDays: number;
  note: string;
};

// Frost dates for one calendar year from daily tmin. Windows: spring is
// Jan 1 to Jun 30 (last frost date), fall is Jul 1 to Dec 31 (first frost
// date). frostFreeDays counts the days strictly between the two dates
// (difference in days minus 1) and is null when either boundary is absent,
// which happens in climates with no frost in that window.
export function frostDates(rows: ArchiveDailyRow[], year: number, thresholdC: number): FrostYearResult {
  if (!Number.isInteger(year)) throw new Error(`frostDates year must be an integer year; got ${String(year)}`);
  if (!isFiniteNumber(thresholdC)) throw new Error(`frostDates thresholdC must be a finite number; got ${String(thresholdC)}`);
  const prefix = `${year}-`;
  let lastSpring: string | null = null;
  let firstFall: string | null = null;
  let springFrostDays = 0;
  let fallFrostDays = 0;
  let nullTminDays = 0;
  for (const row of rows) {
    if (!row.date.startsWith(prefix)) continue;
    if (!isFiniteNumber(row.tminC)) {
      nullTminDays += 1;
      continue;
    }
    const inSpring = row.date <= `${year}-06-30`;
    const isFrost = (row.tminC as number) <= thresholdC;
    if (inSpring) {
      if (isFrost) {
        springFrostDays += 1;
        if (lastSpring === null || row.date > lastSpring) lastSpring = row.date;
      }
    } else {
      if (isFrost) {
        fallFrostDays += 1;
        if (firstFall === null || row.date < firstFall) firstFall = row.date;
      }
    }
  }
  const frostFreeDays = lastSpring !== null && firstFall !== null ? dayDiffUtc(lastSpring, firstFall) - 1 : null;
  const note =
    lastSpring === null && firstFall === null
      ? "no frost day in the year's windows (or every tmin is null); no frost-free period can be bounded"
      : lastSpring === null
        ? "no spring-window frost day; frost-free period unbounded at the start"
        : firstFall === null
          ? "no fall-window frost day; frost-free period unbounded at the end"
          : "frost-free days count the days strictly between the last spring frost and the first fall frost";
  return {
    year,
    thresholdC,
    lastSpringFrostDate: lastSpring,
    firstFallFrostDate: firstFall,
    frostFreeDays,
    springFrostDays,
    fallFrostDays,
    nullTminDays,
    note,
  };
}

export type CropWaterUseResult = {
  kc: number;
  et0TotalMm: number;
  etcTotalMm: number;
  dayCount: number;
  nullEt0Days: number;
  peakEt0: { date: string; et0Mm: number } | null;
  peakEtc: { date: string; etcMm: number } | null;
  rows: { date: string; et0Mm: number | null; etcMm: number | null }[];
};

// Crop water use, FAO Irrigation and Drainage Paper 56 single-coefficient
// form: ETc = Kc x ET0, with the archive's et0_fao_evapotranspiration as the
// daily reference ET. Constant Kc is the single-stage simplification; stage
// curves are a documented gap. Null ET0 days are skipped and counted.
export function cropWaterUse(rows: ArchiveDailyRow[], kc: number): CropWaterUseResult {
  if (!isFiniteNumber(kc) || kc < 0 || kc > 3) {
    throw new Error(`cropWaterUse kc must be a finite number between 0 and 3; got ${String(kc)}`);
  }
  const result: CropWaterUseResult = {
    kc,
    et0TotalMm: 0,
    etcTotalMm: 0,
    dayCount: rows.length,
    nullEt0Days: 0,
    peakEt0: null,
    peakEtc: null,
    rows: [],
  };
  for (const row of rows) {
    const et0 = numOrNull(row.et0Mm);
    const etc = et0 === null ? null : kc * et0;
    if (et0 === null) result.nullEt0Days += 1;
    else {
      result.et0TotalMm += et0;
      if (result.peakEt0 === null || et0 > result.peakEt0.et0Mm) result.peakEt0 = { date: row.date, et0Mm: et0 };
    }
    if (etc !== null) {
      result.etcTotalMm += etc;
      if (result.peakEtc === null || etc > result.peakEtc.etcMm) result.peakEtc = { date: row.date, etcMm: etc };
    }
    result.rows.push({ date: row.date, et0Mm: et0, etcMm: etc });
  }
  return result;
}

// ------------------------------------------------------------ fire weather

export type FosbergCategory = { band: number; name: string };

// Published Fosberg (1971) fire-weather index: equilibrium moisture content
// from temperature and RH (three published branches, T in Fahrenheit),
// moisture response eta = 1 - 2mr + 1.5mr^2 - 0.5mr^3 with mr = m/30, and
// the wind term sqrt(1 + U^2)/0.3002 with U in mph. Capped at 100. Inputs
// outside physical ranges throw verbatim.
export function fosbergFireWeatherIndex(tempC: number, relHumidityPct: number, windKmh: number): number {
  if (!isFiniteNumber(tempC)) throw new Error(`fosbergFireWeatherIndex tempC must be a finite number; got ${String(tempC)}`);
  if (!isFiniteNumber(relHumidityPct) || relHumidityPct < 0 || relHumidityPct > 100) {
    throw new Error(`fosbergFireWeatherIndex relHumidityPct must be a finite number in 0..100; got ${String(relHumidityPct)}`);
  }
  if (!isFiniteNumber(windKmh) || windKmh < 0) {
    throw new Error(`fosbergFireWeatherIndex windKmh must be a finite number >= 0; got ${String(windKmh)}`);
  }
  const tf = tempC * (9 / 5) + 32;
  const uMph = windKmh / 1.609344;
  let m: number;
  if (relHumidityPct < 10) {
    m = 0.03229 + 0.281073 * relHumidityPct - 0.000578 * relHumidityPct * tf;
  } else if (relHumidityPct < 50) {
    m = 2.22749 + 0.160107 * relHumidityPct - 0.014784 * tf;
  } else {
    m = 21.0606 + 0.005565 * relHumidityPct * relHumidityPct - 0.00035 * relHumidityPct * tf - 0.483199 * relHumidityPct;
  }
  m = Math.min(30, Math.max(0, m));
  const mr = m / 30;
  const eta = 1 - 2 * mr + 1.5 * mr * mr - 0.5 * mr * mr * mr;
  const index = (eta * Math.sqrt(1 + uMph * uMph)) / 0.3002;
  return Math.min(100, index);
}

// Display bands for the prototype index. These are tool bands for UI tone,
// not official agency thresholds.
export function fosbergCategory(index: number): FosbergCategory {
  if (index < 25) return { band: 0, name: "low" };
  if (index < 50) return { band: 1, name: "moderate" };
  if (index < 75) return { band: 2, name: "high" };
  return { band: 3, name: "extreme" };
}

export type FireWeatherRow = {
  time: string;
  tempC: number | null;
  relHumidityPct: number | null;
  windKmh: number | null;
  fosberg: number | null;
  category: string | null;
};

export type FireWeatherDay = {
  date: string;
  hoursIndexed: number;
  maxFosberg: number | null;
  maxFosbergTime: string | null;
  meanTempC: number | null;
  minRhPct: number | null;
  maxWindKmh: number | null;
};

export type FireWeatherWindow = {
  lat: number;
  lon: number;
  gridElevationM: number | null;
  window: { startDay: string; endDay: string };
  rows: FireWeatherRow[];
  days: FireWeatherDay[];
  summary: {
    hoursTotal: number;
    hoursIndexed: number;
    peakFosberg: number | null;
    peakFosbergTime: string | null;
    meanFosberg: number | null;
    peakCategory: string | null;
  };
  indexNote: string;
  source: typeof AGRI_SOURCE_FORECAST;
  attribution: string;
  fetchedAt: string;
};

function computeFireWindow(raw: {
  lat: number;
  lon: number;
  elevation: number | null;
  startDay: string;
  endDay: string;
  time: (string | null)[];
  temp: (number | null)[];
  rh: (number | null)[];
  wind: (number | null)[];
}): FireWeatherWindow {
  const rows: FireWeatherRow[] = [];
  for (let i = 0; i < raw.time.length; i++) {
    const t = numOrNull(raw.temp[i]);
    const h = numOrNull(raw.rh[i]);
    const w = numOrNull(raw.wind[i]);
    const idx = t !== null && h !== null && w !== null ? fosbergFireWeatherIndex(t, h, w) : null;
    rows.push({
      time: strOrNull(raw.time[i]) ?? "",
      tempC: t,
      relHumidityPct: h,
      windKmh: w,
      fosberg: idx,
      category: idx === null ? null : fosbergCategory(idx).name,
    });
  }
  const dayMap = new Map<string, { max: number | null; maxTime: string | null; tSum: number; tCount: number; rhMin: number | null; windMax: number | null; indexed: number }>();
  for (const row of rows) {
    const date = row.time.slice(0, 10);
    let d = dayMap.get(date);
    if (!d) {
      d = { max: null, maxTime: null, tSum: 0, tCount: 0, rhMin: null, windMax: null, indexed: 0 };
      dayMap.set(date, d);
    }
    if (row.fosberg !== null) {
      d.indexed += 1;
      if (d.max === null || row.fosberg > d.max) {
        d.max = row.fosberg;
        d.maxTime = row.time;
      }
    }
    if (row.tempC !== null) {
      d.tSum += row.tempC;
      d.tCount += 1;
    }
    if (row.relHumidityPct !== null && (d.rhMin === null || row.relHumidityPct < d.rhMin)) d.rhMin = row.relHumidityPct;
    if (row.windKmh !== null && (d.windMax === null || row.windKmh > d.windMax)) d.windMax = row.windKmh;
  }
  const days: FireWeatherDay[] = [...dayMap.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, d]) => ({
    date,
    hoursIndexed: d.indexed,
    maxFosberg: d.max,
    maxFosbergTime: d.maxTime,
    meanTempC: d.tCount > 0 ? d.tSum / d.tCount : null,
    minRhPct: d.rhMin,
    maxWindKmh: d.windMax,
  }));
  let peak: number | null = null;
  let peakTime: string | null = null;
  let idxSum = 0;
  let idxCount = 0;
  for (const row of rows) {
    if (row.fosberg === null) continue;
    idxSum += row.fosberg;
    idxCount += 1;
    if (peak === null || row.fosberg > peak) {
      peak = row.fosberg;
      peakTime = row.time;
    }
  }
  return {
    lat: raw.lat,
    lon: raw.lon,
    gridElevationM: raw.elevation,
    window: { startDay: raw.startDay, endDay: raw.endDay },
    rows,
    days,
    summary: {
      hoursTotal: rows.length,
      hoursIndexed: idxCount,
      peakFosberg: peak,
      peakFosbergTime: peakTime,
      meanFosberg: idxCount > 0 ? idxSum / idxCount : null,
      peakCategory: peak === null ? null : fosbergCategory(peak).name,
    },
    indexNote: FIRE_PROTOTYPE_NOTE,
    source: AGRI_SOURCE_FORECAST,
    attribution: AGRI_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  };
}

// Trailing-window fire weather from the archive API (ERA5 reanalysis of the
// recent past, not a forecast). Defaults to the 7 days ending 6 days ago,
// which is safely inside ERA5 availability; pass endDayIso to pin a window.
export async function fetchFireWeatherWindow(
  lat: number,
  lon: number,
  opts: { days?: number; endDayIso?: string } = {}
): Promise<FireWeatherWindow> {
  validateLatLon(lat, lon);
  const days = opts.days ?? 7;
  if (!Number.isInteger(days) || days < 1 || days > 30) {
    throw new Error(`fire window days must be an integer in 1..30; got ${String(days)}`);
  }
  const endIso = opts.endDayIso ?? utcDayIso(Date.now() - 6 * 86_400_000);
  const endTime = Date.parse(`${endIso}T00:00:00Z`);
  if (Number.isNaN(endTime)) throw new Error(`fire window endDayIso is not an ISO date: ${String(opts.endDayIso)}`);
  const startIso = utcDayIso(endTime - (days - 1) * 86_400_000);
  const url =
    `${ARCHIVE_URL}?latitude=${lat}&longitude=${lon}` +
    `&start_date=${startIso}&end_date=${endIso}` +
    `&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m&timezone=UTC`;
  const raw = (await withTimeout(fetchJsonVerbose(url))) as ArchiveHourlyRaw;
  const hourly = raw.hourly ?? {};
  return computeFireWindow({
    lat: isFiniteNumber(raw.latitude) ? raw.latitude : lat,
    lon: isFiniteNumber(raw.longitude) ? raw.longitude : lon,
    elevation: numOrNull(raw.elevation),
    startDay: startIso,
    endDay: endIso,
    time: (hourly.time as (string | null)[] | undefined) ?? [],
    temp: (hourly.temperature_2m as (number | null)[] | undefined) ?? [],
    rh: (hourly.relative_humidity_2m as (number | null)[] | undefined) ?? [],
    wind: (hourly.wind_speed_10m as (number | null)[] | undefined) ?? [],
  });
}

// ------------------------------------------------------------ raster zoning

export type HeatUnitZone = {
  label: string;
  lowerBound: number | null;
  upperBound: number | null;
  pixelCount: number;
  areaM2: number;
  areaHa: number;
  fraction: number;
  meanValue: number | null;
  minValue: number | null;
  maxValue: number | null;
};

export type HeatUnitZoning = {
  bandIndex: number;
  thresholds: number[];
  width: number;
  height: number;
  pixelWidthDeg: number;
  pixelHeightDeg: number;
  nodata: number | null;
  bandStats: RasterStats;
  zones: HeatUnitZone[];
  nodataZone: { pixelCount: number; areaM2: number; fraction: number };
  totalDataAreaM2: number;
  totalAreaM2: number;
  crsNote: string;
  warnings: string[];
};

// Crop heat-unit zoning: classifies every band pixel into contiguous value
// zones between the given thresholds and integrates each zone's area with
// per-row spherical pixel areas (pixel width shrinks with cos(latitude) of
// the row centre). Requires a georeferenced raster: without a bbox there is
// no honest way to state an area, so it throws instead of guessing.
export function zoneHeatUnits(parsed: ParsedRaster, bandIndex: number, thresholds: number[]): HeatUnitZoning {
  if (!Number.isInteger(bandIndex) || bandIndex < 1 || bandIndex > parsed.bandCount) {
    throw new Error(`heat-unit zoning band index ${String(bandIndex)} is out of range; this raster has ${parsed.bandCount} band(s) (bands are 1..${parsed.bandCount})`);
  }
  if (!Array.isArray(thresholds) || thresholds.length === 0 || thresholds.length > 12) {
    throw new Error(`heat-unit zoning thresholds must be a non-empty array of at most 12 numbers; got ${Array.isArray(thresholds) ? String(thresholds.length) : typeof thresholds}`);
  }
  if (!thresholds.every(isFiniteNumber)) throw new Error("heat-unit zoning thresholds must all be finite numbers");
  if (parsed.bbox === null) throw new Error("heat-unit zoning needs a georeferenced raster (no bbox geokeys found; cannot compute honest areas)");
  const sorted = [...new Set([...thresholds].sort((a, b) => a - b))];
  const band = parsed.bands[bandIndex - 1];
  const [minLon, minLat, maxLon, maxLat] = parsed.bbox;
  const pixelWidthDeg = (maxLon - minLon) / parsed.width;
  const pixelHeightDeg = (maxLat - minLat) / parsed.height;
  const zones: { label: string; lower: number | null; upper: number | null; count: number; area: number; sum: number; min: number; max: number }[] = [];
  for (let i = 0; i <= sorted.length; i++) {
    const lower = i === 0 ? null : sorted[i - 1];
    const upper = i === sorted.length ? null : sorted[i];
    const label = lower === null ? `< ${sorted[0]}` : upper === null ? `>= ${lower}` : `${lower} to ${upper}`;
    zones.push({ label, lower, upper, count: 0, area: 0, sum: 0, min: Infinity, max: -Infinity });
  }
  let nodataCount = 0;
  let nodataArea = 0;
  for (let y = 0; y < parsed.height; y++) {
    const rowLat = maxLat - (y + 0.5) * pixelHeightDeg;
    const rowArea = pixelWidthDeg * toRad(1) * EARTH_RADIUS_M * Math.max(0, Math.cos(toRad(rowLat))) * (pixelHeightDeg * toRad(1) * EARTH_RADIUS_M);
    for (let x = 0; x < parsed.width; x++) {
      const v = band[y * parsed.width + x];
      if (Number.isNaN(v) || (parsed.nodata !== null && v === parsed.nodata)) {
        nodataCount += 1;
        nodataArea += rowArea;
        continue;
      }
      let zi = 0;
      while (zi < sorted.length && v >= sorted[zi]) zi += 1;
      const z = zones[zi];
      z.count += 1;
      z.area += rowArea;
      z.sum += v;
      if (v < z.min) z.min = v;
      if (v > z.max) z.max = v;
    }
  }
  const totalPixels = parsed.width * parsed.height;
  const dataPixels = totalPixels - nodataCount;
  const bandStats = computeStats(band, parsed.nodata);
  return {
    bandIndex,
    thresholds: sorted,
    width: parsed.width,
    height: parsed.height,
    pixelWidthDeg,
    pixelHeightDeg,
    nodata: parsed.nodata,
    bandStats,
    zones: zones.map((z) => ({
      label: z.label,
      lowerBound: z.lower,
      upperBound: z.upper,
      pixelCount: z.count,
      areaM2: z.area,
      areaHa: z.area / 10_000,
      fraction: dataPixels > 0 ? z.count / dataPixels : 0,
      meanValue: z.count > 0 ? z.sum / z.count : null,
      minValue: z.count > 0 ? z.min : null,
      maxValue: z.count > 0 ? z.max : null,
    })),
    nodataZone: { pixelCount: nodataCount, areaM2: nodataArea, fraction: totalPixels > 0 ? nodataCount / totalPixels : 0 },
    totalDataAreaM2: zones.reduce((acc, z) => acc + z.area, 0),
    totalAreaM2: zones.reduce((acc, z) => acc + z.area, 0) + nodataArea,
    crsNote: parsed.crsNote,
    warnings: parsed.warnings,
  };
}

export type CanopyIndexResult = {
  redBand: number;
  nirBand: number;
  coverThreshold: number;
  stats: RasterStats;
  stdDev: number;
  canopyCoverFraction: number;
  gapFraction: number;
  canopyPixelCount: number;
  validPixelCount: number;
  histogram: { bins: number[]; lo: number; hi: number };
  width: number;
  height: number;
  nodata: number | null;
  crsNote: string;
  warnings: string[];
};

// Canopy / vegetation index: NDVI band math from the shared raster-analysis
// primitive, plus canopy cover fraction at a threshold and a fixed 16-bin
// histogram over [-1, 1] for display.
export function canopyIndexAnalysis(
  parsed: ParsedRaster,
  opts: { redBand: number; nirBand: number; coverThreshold: number }
): CanopyIndexResult {
  if (!isFiniteNumber(opts.coverThreshold) || opts.coverThreshold < -1 || opts.coverThreshold > 1) {
    throw new Error(`canopy coverThreshold must be a finite number in -1..1; got ${String(opts.coverThreshold)}`);
  }
  const result = ndvi(parsed.bands, { redBand: opts.redBand, nirBand: opts.nirBand, nodata: parsed.nodata });
  let canopy = 0;
  let valid = 0;
  let sumSq = 0;
  let sum = 0;
  const bins = new Array(16).fill(0) as number[];
  for (let i = 0; i < result.data.length; i++) {
    const v = result.data[i];
    if (Number.isNaN(v)) continue;
    valid += 1;
    sum += v;
    sumSq += v * v;
    if (v >= opts.coverThreshold) canopy += 1;
    const b = Math.min(15, Math.max(0, Math.floor(((v + 1) / 2) * 16)));
    bins[b] += 1;
  }
  const variance = valid > 0 ? Math.max(0, sumSq / valid - (sum / valid) * (sum / valid)) : 0;
  return {
    redBand: result.redBand,
    nirBand: result.nirBand,
    coverThreshold: opts.coverThreshold,
    stats: result.stats,
    stdDev: Math.sqrt(variance),
    canopyCoverFraction: valid > 0 ? canopy / valid : 0,
    gapFraction: valid > 0 ? 1 - canopy / valid : 1,
    canopyPixelCount: canopy,
    validPixelCount: valid,
    histogram: { bins, lo: -1, hi: 1 },
    width: parsed.width,
    height: parsed.height,
    nodata: parsed.nodata,
    crsNote: parsed.crsNote,
    warnings: parsed.warnings,
  };
}

// ------------------------------------------------------------ fetch plumbing

type ArchiveDailyRaw = {
  latitude?: number;
  longitude?: number;
  elevation?: number | null;
  timezone?: string;
  daily_units?: Record<string, string>;
  daily?: Record<string, (string | number | null)[]>;
};

type ArchiveHourlyRaw = {
  latitude?: number;
  longitude?: number;
  elevation?: number | null;
  hourly?: Record<string, (string | number | null)[]>;
};

export function validateLatLon(lat: number, lon: number): void {
  if (!isFiniteNumber(lat) || lat < -90 || lat > 90) {
    throw new Error(`lat out of range: ${String(lat)} (valid -90..90)`);
  }
  if (!isFiniteNumber(lon) || lon < -180 || lon > 180) {
    throw new Error(`lon out of range: ${String(lon)} (valid -180..180)`);
  }
}

function utcDayIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function withTimeout<T>(p: Promise<T>): Promise<T> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  const guard = new Promise<never>((_, reject) => {
    ac.signal.addEventListener("abort", () => reject(new Error(`agri upstream timeout after ${TIMEOUT_MS}ms (${ARCHIVE_URL} unreachable or stalled)`)), { once: true });
  });
  return Promise.race([p, guard]).finally(() => clearTimeout(timer));
}

// Historical daily climate from the Open-Meteo Archive API (ERA5 reanalysis,
// keyless). One call covers the whole year range; full calendar years only.
export async function fetchAgriArchive(lat: number, lon: number, startYear: number, endYear: number): Promise<AgriArchiveData> {
  validateLatLon(lat, lon);
  const thisYear = new Date().getUTCFullYear();
  if (!Number.isInteger(startYear) || startYear < 1940 || startYear > thisYear) {
    throw new Error(`startYear must be an integer in 1940..${thisYear}; got ${String(startYear)}`);
  }
  if (!Number.isInteger(endYear) || endYear < 1940 || endYear > thisYear) {
    throw new Error(`endYear must be an integer in 1940..${thisYear}; got ${String(endYear)}`);
  }
  if (endYear < startYear) throw new Error(`endYear ${endYear} is before startYear ${startYear}`);
  if (endYear - startYear > 30) throw new Error(`year range ${startYear}..${endYear} spans ${endYear - startYear + 1} years; the archive tool caps at 31 years per request`);
  const url =
    `${ARCHIVE_URL}?latitude=${lat}&longitude=${lon}` +
    `&start_date=${startYear}-01-01&end_date=${endYear}-12-31` +
    `&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration&timezone=UTC`;
  const raw = (await withTimeout(fetchJsonVerbose(url))) as ArchiveDailyRaw;
  const daily = raw.daily ?? {};
  const time = (daily.time as (string | null)[] | undefined) ?? [];
  const tmax = daily.temperature_2m_max ?? [];
  const tmin = daily.temperature_2m_min ?? [];
  const precip = daily.precipitation_sum ?? [];
  const et0 = daily.et0_fao_evapotranspiration ?? [];
  const rows: ArchiveDailyRow[] = time.map((t, i) => ({
    date: typeof t === "string" ? t : "",
    tmaxC: numOrNull(tmax[i]),
    tminC: numOrNull(tmin[i]),
    precipMm: numOrNull(precip[i]),
    et0Mm: numOrNull(et0[i]),
  }));
  return {
    lat: isFiniteNumber(raw.latitude) ? raw.latitude : lat,
    lon: isFiniteNumber(raw.longitude) ? raw.longitude : lon,
    gridElevationM: numOrNull(raw.elevation),
    timezone: strOrNull(raw.timezone) ?? "",
    requestedYears: { startYear, endYear },
    dailyUnits: raw.daily_units ?? {},
    rows,
    nullCounts: {
      tmax: rows.filter((r) => r.tmaxC === null).length,
      tmin: rows.filter((r) => r.tminC === null).length,
      precip: rows.filter((r) => r.precipMm === null).length,
      et0: rows.filter((r) => r.et0Mm === null).length,
    },
    source: AGRI_SOURCE_ARCHIVE,
    attribution: AGRI_ATTRIBUTION,
    fetchedAt: new Date().toISOString(),
  };
}
