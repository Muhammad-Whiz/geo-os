// GEO OS cadastre engine: pure analysis functions over a polygon
// FeatureCollection. Every number is computed from the stored coordinates;
// nothing is mocked. Each result carries a notes array so the methodology and
// every approximation travel verbatim next to the numbers they affect.

import area from "@turf/area";
import bearing from "@turf/bearing";
import booleanPointInPolygon from "@turf/boolean-point-in-polygon";
import centroid from "@turf/centroid";
import { point as makePoint } from "@turf/helpers";
import type { Feature, MultiPolygon, Polygon, Position } from "geojson";

// Two vertices whose coordinates differ by less than this many degrees in lon
// and lat are treated as the same vertex. Implemented by snapping coordinates
// onto a 1e-7 degree grid; two points within tolerance of each other normally
// share a snapped key (a point exactly on a grid boundary can straddle, which
// is stated in every result's notes rather than hidden).
export const VERTEX_TOL_DEG = 1e-7;

// Haversine segment lengths use the same mean Earth radius as the turf
// distance family (6371008.8 m) so our perimeters stay consistent with turf
// length outputs.
const EARTH_RADIUS_M = 6371008.8;

const POLY_TYPES = new Set(["Polygon", "MultiPolygon"]);

export type ParcelRow = {
  index: number; // 0-based position inside the stored FeatureCollection
  id: string; // properties[idProp] when present, else auto "P-###" from index
  areaM2: number;
  perimeterM: number; // exterior shell boundary length only
  holePerimeterM: number;
  centroidLonLat: [number, number];
  ringCount: number; // shells + holes
  holeCount: number;
  vertexCount: number; // positions excluding the closing repeat of the first vertex
  bbox: [number, number, number, number]; // [minLon, minLat, maxLon, maxLat]
  valid: boolean;
  issues: string[];
  duplicateOf: string | null; // id of the first parcel with identical rings
};

export type RegisterResult = {
  idProp: string | null;
  parcelCount: number;
  parcels: ParcelRow[]; // sorted by area desc, ties by original index asc
  totals: {
    totalAreaM2: number;
    totalPerimeterM: number;
    invalidParcels: number;
    duplicateParcels: number;
    totalHoles: number;
    skippedNonPolygon: number;
  };
  notes: string[];
};

export type AdjacencyPair = {
  a: string;
  b: string;
  sharedEdge: boolean; // at least one full segment (2 common consecutive vertices) exists in both parcels
  sharedLengthM: number | null; // null for vertex-only contacts
  sharedBearingDeg: number | null; // turf bearing of the longest shared edge
  coincident: boolean; // shared length equals the full shared perimeter (duplicate fabric)
};

export type AdjacencyResult = {
  idProp: string | null;
  parcelCount: number;
  adjacencies: AdjacencyPair[];
  byParcel: Record<string, { sharedEdges: number; vertexContacts: number; total: number }>;
  isolated: string[]; // parcels with zero contacts of any kind
  notes: string[];
};

export type OverlapSuspect = {
  a: string;
  b: string;
  classification: "suspect";
  overlapAreaM2: null; // unknown by design; full polygon clipping is not implemented
  basis: string;
};

export type OverlapDuplicate = {
  a: string;
  b: string;
  basis: "identical-rings";
};

export type OverlapResult = {
  idProp: string | null;
  parcelCount: number;
  suspects: OverlapSuspect[];
  duplicates: OverlapDuplicate[];
  bboxPrefilterPairs: number; // pairs whose bboxes overlapped and entered the centroid test
  notes: string[];
};

export type GapsResult = {
  hullCoordinates: Position[]; // hull vertices, first point not repeated at the end
  hullVertexCount: number;
  hullAreaM2: number;
  parcelAreaSumM2: number;
  gapAreaM2: number;
  parcelCount: number;
  method: string;
  notes: string[];
};

export type LookupResult = {
  idProp: string | null;
  query: string;
  totalParcels: number;
  matches: ParcelRow[];
};

type WorkParcel = {
  index: number;
  id: string;
  feature: Feature<Polygon | MultiPolygon>;
  rings: number[][][]; // flattened rings (shells first ring of each polygon, then holes interleaved as stored)
  shells: number[][][];
  holes: number[][][];
  vertexKeys: string[][]; // per ring, snapped keys per position
  vertexKeySet: Set<string>;
  edgeMap: Map<string, { a: Position; b: Position }>; // undirected snapped segment -> endpoints
  perimeterM: number;
  bbox: [number, number, number, number];
  signature: string;
};

type CadastreFeatureInput = {
  type?: "Feature";
  geometry: { type: string; coordinates?: unknown } | null;
  properties?: Record<string, unknown> | null;
  id?: string | number;
};

type CadastreFCInput = { type?: string; features?: CadastreFeatureInput[] };

function haversineM(a: Position, b: Position): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLon = (b[0] - a[0]) * rad;
  const lat1 = a[1] * rad;
  const lat2 = b[1] * rad;
  const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

// Length of one ring as consecutive segment pairs; a closed ring therefore
// includes its closing segment exactly once.
function ringLengthM(ring: number[][]): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) sum += haversineM(ring[i], ring[i + 1]);
  return sum;
}

function vertexKey(p: Position): string {
  return `${Math.round(p[0] / VERTEX_TOL_DEG)}|${Math.round(p[1] / VERTEX_TOL_DEG)}`;
}

function edgeKeyOf(k1: string, k2: string): string {
  return k1 < k2 ? `${k1}~${k2}` : `${k2}~${k1}`;
}

function samePosition(a: Position, b: Position): boolean {
  return a[0] === b[0] && a[1] === b[1];
}

// Ring coordinate sequence for exact duplicate comparison: the closing repeat
// of the first vertex is dropped so a closed ring and its stored twin compare
// equal; rotation and winding are intentionally not normalized.
function signatureOf(rings: number[][][]): string {
  return JSON.stringify(
    rings.map((ring) => {
      if (ring.length > 1 && samePosition(ring[0], ring[ring.length - 1])) return ring.slice(0, -1);
      return ring;
    })
  );
}

function polygonRings(geom: { type: string; coordinates?: unknown } | null): { rings: number[][][]; shells: number[][][]; holes: number[][][] } | null {
  if (!geom || (geom.type !== "Polygon" && geom.type !== "MultiPolygon")) return null;
  if (geom.type === "Polygon") {
    const coords = geom.coordinates as number[][][];
    if (!Array.isArray(coords)) return null;
    return { rings: coords, shells: coords.length > 0 ? [coords[0]] : [], holes: coords.slice(1) };
  }
  const polys = geom.coordinates as number[][][][];
  if (!Array.isArray(polys)) return null;
  const rings: number[][][] = [];
  const shells: number[][][] = [];
  const holes: number[][][] = [];
  for (const poly of polys) {
    if (!Array.isArray(poly)) continue;
    for (let r = 0; r < poly.length; r++) {
      rings.push(poly[r]);
      if (r === 0) shells.push(poly[r]);
      else holes.push(poly[r]);
    }
  }
  return { rings, shells, holes };
}

function parcelId(props: Record<string, unknown> | null | undefined, index: number, idProp?: string): string {
  if (idProp && props) {
    const v = props[idProp];
    if (v !== null && v !== undefined && v !== "") return String(v);
  }
  return `P-${String(index + 1).padStart(3, "0")}`;
}

function bboxOfRings(rings: number[][][]): [number, number, number, number] {
  let minLon = Infinity;
  let minLat = Infinity;
  let maxLon = -Infinity;
  let maxLat = -Infinity;
  for (const ring of rings) {
    for (const p of ring) {
      if (p[0] < minLon) minLon = p[0];
      if (p[1] < minLat) minLat = p[1];
      if (p[0] > maxLon) maxLon = p[0];
      if (p[1] > maxLat) maxLat = p[1];
    }
  }
  return [minLon, minLat, maxLon, maxLat];
}

function vertexCountOfRings(rings: number[][][]): number {
  let n = 0;
  for (const ring of rings) {
    if (ring.length > 1 && samePosition(ring[0], ring[ring.length - 1])) n += ring.length - 1;
    else n += ring.length;
  }
  return n;
}

function asPolyFeature(f: CadastreFeatureInput): Feature<Polygon | MultiPolygon> {
  return f as unknown as Feature<Polygon | MultiPolygon>;
}

// Build the shared working set: polygon features only, with snapped vertex
// keys, undirected edge map, perimeters and exact-duplicate signatures.
function buildParcels(fc: CadastreFCInput, idProp?: string): { parcels: WorkParcel[]; skippedNonPolygon: number; idCollisions: boolean } {
  const features = Array.isArray(fc.features) ? fc.features : [];
  let skippedNonPolygon = 0;
  const parcels: WorkParcel[] = [];
  features.forEach((f, index) => {
    const parsed = polygonRings(f.geometry ?? null);
    if (!parsed) {
      skippedNonPolygon += 1;
      return;
    }
    const { rings, shells, holes } = parsed;
    const vertexKeys = rings.map((ring) => ring.map((p) => vertexKey(p)));
    const vertexKeySet = new Set<string>();
    for (const keys of vertexKeys) for (const k of keys) vertexKeySet.add(k);
    const edgeMap = new Map<string, { a: Position; b: Position }>();
    for (let ri = 0; ri < rings.length; ri++) {
      const ring = rings[ri];
      const keys = vertexKeys[ri];
      for (let i = 0; i < ring.length - 1; i++) {
        const k1 = keys[i];
        const k2 = keys[i + 1];
        if (k1 === k2) continue; // zero-length snapped segment
        edgeMap.set(edgeKeyOf(k1, k2), { a: ring[i], b: ring[i + 1] });
      }
    }
    const feature = asPolyFeature(f);
    let perimeterM = 0;
    for (const shell of shells) perimeterM += ringLengthM(shell);
    parcels.push({
      index,
      id: parcelId(f.properties, index, idProp),
      feature,
      rings,
      shells,
      holes,
      vertexKeys,
      vertexKeySet,
      edgeMap,
      perimeterM,
      bbox: bboxOfRings(rings),
      signature: signatureOf(rings),
    });
  });
  const seen = new Set<string>();
  let idCollisions = false;
  for (const p of parcels) {
    if (seen.has(p.id)) idCollisions = true;
    seen.add(p.id);
  }
  return { parcels, skippedNonPolygon, idCollisions };
}

// Copy-paste of the parcel list must stay impossible to fake: this re-derives
// validity per row from the raw rings (closed, at least 4 positions, positive
// area) and collects issues verbatim.
function selfCheckRow(p: WorkParcel, areaM2: number): { issues: string[]; valid: boolean } {
  const issues: string[] = [];
  for (let ri = 0; ri < p.rings.length; ri++) {
    const ring = p.rings[ri];
    if (ring.length < 4) {
      issues.push(`ring ${ri} has ${ring.length} positions; a closed linear ring needs at least 4`);
      continue;
    }
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (!samePosition(first, last)) {
      issues.push(`ring ${ri} is not closed: first [${first.join(", ")}] differs from last [${last.join(", ")}]`);
    }
  }
  if (!(areaM2 > 0)) {
    issues.push(`computed area is ${areaM2} m2; a parcel must enclose positive area`);
  }
  return { issues, valid: issues.length === 0 };
}

function centroidOfFeature(f: Feature<Polygon | MultiPolygon>): Position {
  const c = centroid(f);
  const pos = c.geometry?.coordinates ?? [0, 0];
  return [pos[0], pos[1]];
}

// ---------------------------------------------------------------------------
// Register
// ---------------------------------------------------------------------------

export function parcelRegister(fc: CadastreFCInput, idProp?: string): RegisterResult {
  const { parcels, skippedNonPolygon, idCollisions } = buildParcels(fc, idProp);

  // Exact duplicate detection: identical ring coordinate sequences. The first
  // parcel carrying a signature owns it; later twins point back at it.
  const signatureOwner = new Map<string, string>();
  const duplicateOf = new Map<number, string>();
  for (const p of parcels) {
    const owner = signatureOwner.get(p.signature);
    if (owner === undefined) signatureOwner.set(p.signature, p.id);
    else duplicateOf.set(p.index, owner);
  }

  const rows: ParcelRow[] = parcels.map((p) => {
    const areaM2 = area(p.feature);
    const check = selfCheckRow(p, areaM2);
    const c = centroidOfFeature(p.feature);
    return {
      index: p.index,
      id: p.id,
      areaM2,
      perimeterM: p.perimeterM,
      holePerimeterM: p.holes.reduce((sum, ring) => sum + ringLengthM(ring), 0),
      centroidLonLat: [c[0], c[1]],
      ringCount: p.rings.length,
      holeCount: p.holes.length,
      vertexCount: vertexCountOfRings(p.rings),
      bbox: p.bbox,
      valid: check.valid,
      issues: check.issues,
      duplicateOf: duplicateOf.get(p.index) ?? null,
    };
  });

  // sorted by area desc, ties keep the original feature order
  rows.sort((x, y) => y.areaM2 - x.areaM2 || x.index - y.index);

  const totals = {
    totalAreaM2: rows.reduce((s, r) => s + r.areaM2, 0),
    totalPerimeterM: rows.reduce((s, r) => s + r.perimeterM, 0),
    invalidParcels: rows.filter((r) => !r.valid).length,
    duplicateParcels: rows.filter((r) => r.duplicateOf !== null).length,
    totalHoles: rows.reduce((s, r) => s + r.holeCount, 0),
    skippedNonPolygon,
  };

  const notes = [
    "areas from turf area (spherical excess, WGS84); perimeters and shared lengths from per-segment haversine distance with mean Earth radius 6371008.8 m",
    "parcel ids use properties[idProp] when present and non-empty, otherwise auto P-### from the 1-based feature index",
    "perimeterM covers the exterior shell boundary only; hole boundaries are reported separately in holePerimeterM",
    "vertexCount counts positions per ring without the closing repeat of the first vertex; ringCount counts shells plus holes",
    "duplicate detection is exact: identical ring coordinate sequences after dropping the closing repeat of the first vertex; rotation and winding are not normalized",
    `vertex identity tolerance is ${VERTEX_TOL_DEG} degree (coordinates snapped to a ${VERTEX_TOL_DEG} degree grid)`,
  ];
  if (idCollisions) notes.push("duplicate id values are present in the dataset; rows referencing ids may be ambiguous");
  if (totals.invalidParcels > 0) notes.push(`${totals.invalidParcels} parcel rows failed the validity self-check; their issues are listed verbatim on the row`);
  if (skippedNonPolygon > 0) notes.push(`${skippedNonPolygon} features skipped: geometry is not Polygon or MultiPolygon`);

  return { idProp: idProp ?? null, parcelCount: rows.length, parcels: rows, totals, notes };
}

// ---------------------------------------------------------------------------
// Adjacency
// ---------------------------------------------------------------------------

export function adjacency(fc: CadastreFCInput, idProp?: string): AdjacencyResult {
  const { parcels, idCollisions } = buildParcels(fc, idProp);

  const adjacencies: AdjacencyPair[] = [];
  for (let i = 0; i < parcels.length; i++) {
    for (let j = i + 1; j < parcels.length; j++) {
      const A = parcels[i];
      const B = parcels[j];

      // shared full segments: undirected snapped edges present in both parcels
      const sharedEdges: { a: Position; b: Position }[] = [];
      for (const [ek, seg] of A.edgeMap) {
        if (B.edgeMap.has(ek)) sharedEdges.push(seg);
      }

      // weaker contact: at least one common vertex but no common segment
      let sharedVertices = 0;
      if (sharedEdges.length === 0) {
        for (const k of A.vertexKeySet) if (B.vertexKeySet.has(k)) sharedVertices += 1;
        if (sharedVertices === 0) continue; // no contact at all
      }

      let sharedLengthM: number | null = null;
      let sharedBearingDeg: number | null = null;
      let coincident = false;
      if (sharedEdges.length > 0) {
        let total = 0;
        let longest = sharedEdges[0];
        let longestLen = -1;
        for (const seg of sharedEdges) {
          const len = haversineM(seg.a, seg.b);
          total += len;
          if (len > longestLen) {
            longestLen = len;
            longest = seg;
          }
        }
        sharedLengthM = total;
        sharedBearingDeg = bearing(longest.a, longest.b);
        const minPerimeter = Math.min(A.perimeterM, B.perimeterM);
        coincident = minPerimeter > 0 && sharedLengthM >= 0.999 * minPerimeter;
      }

      adjacencies.push({
        a: A.id,
        b: B.id,
        sharedEdge: sharedEdges.length > 0,
        sharedLengthM,
        sharedBearingDeg,
        coincident,
      });
    }
  }

  adjacencies.sort((x, y) => (x.a < y.a ? -1 : x.a > y.a ? 1 : x.b < y.b ? -1 : x.b > y.b ? 1 : 0));

  const byParcel: Record<string, { sharedEdges: number; vertexContacts: number; total: number }> = {};
  for (const p of parcels) byParcel[p.id] = { sharedEdges: 0, vertexContacts: 0, total: 0 };
  for (const pair of adjacencies) {
    const a = byParcel[pair.a];
    const b = byParcel[pair.b];
    if (a) {
      if (pair.sharedEdge) a.sharedEdges += 1;
      else a.vertexContacts += 1;
      a.total += 1;
    }
    if (b) {
      if (pair.sharedEdge) b.sharedEdges += 1;
      else b.vertexContacts += 1;
      b.total += 1;
    }
  }
  const isolated = parcels.filter((p) => (byParcel[p.id]?.total ?? 0) === 0).map((p) => p.id);

  const notes = [
    "two parcels share an edge when at least two of their vertices are common and consecutive along a segment present in both parcels",
    `vertex identity tolerance is ${VERTEX_TOL_DEG} degree (coordinates snapped to a ${VERTEX_TOL_DEG} degree grid; a point exactly on a grid boundary can straddle keys)`,
    "vertex-only contacts (common vertex, no common segment) are listed with sharedEdge false and sharedLengthM null; these are the weaker corner-touch cases",
    "isolated parcels have zero contacts of any kind (no shared vertex at all)",
    "coincident parcels (duplicate fabric) share their full perimeter and are flagged coincident true",
    "sharedBearingDeg is the turf bearing (initial forward bearing) of the longest shared edge",
  ];
  if (idCollisions) notes.push("duplicate id values are present in the dataset; byParcel counts merge colliding ids");

  return {
    idProp: idProp ?? null,
    parcelCount: parcels.length,
    adjacencies,
    byParcel,
    isolated,
    notes,
  };
}

// ---------------------------------------------------------------------------
// Overlap detection
// ---------------------------------------------------------------------------

export function overlapDetect(fc: CadastreFCInput, idProp?: string): OverlapResult {
  const { parcels } = buildParcels(fc, idProp);

  const centroidCache = new Map<number, Position>();
  for (const p of parcels) centroidCache.set(p.index, centroidOfFeature(p.feature));

  const suspects: OverlapSuspect[] = [];
  let bboxPrefilterPairs = 0;
  for (let i = 0; i < parcels.length; i++) {
    for (let j = i + 1; j < parcels.length; j++) {
      const A = parcels[i];
      const B = parcels[j];
      // bbox overlap prefilter
      const overlap =
        A.bbox[0] <= B.bbox[2] && B.bbox[0] <= A.bbox[2] && A.bbox[1] <= B.bbox[3] && B.bbox[1] <= A.bbox[3];
      if (!overlap) continue;
      bboxPrefilterPairs += 1;
      const ca = centroidCache.get(A.index)!;
      const cb = centroidCache.get(B.index)!;
      const aInB = booleanPointInPolygon(makePoint(ca), B.feature);
      const bInA = booleanPointInPolygon(makePoint(cb), A.feature);
      if (aInB || bInA) {
        suspects.push({
          a: A.id,
          b: B.id,
          classification: "suspect",
          overlapAreaM2: null,
          basis: aInB && bInA ? "both centroids inside the other parcel (bbox overlap)" : aInB ? `centroid of ${A.id} inside ${B.id} (bbox overlap)` : `centroid of ${B.id} inside ${A.id} (bbox overlap)`,
        });
      }
    }
  }

  // exact duplicate geometry: identical ring coordinate sequences
  const signatureOwner = new Map<string, string>();
  const duplicates: OverlapDuplicate[] = [];
  for (const p of parcels) {
    const owner = signatureOwner.get(p.signature);
    if (owner === undefined) {
      signatureOwner.set(p.signature, p.id);
    } else {
      duplicates.push({ a: owner, b: p.id, basis: "identical-rings" });
    }
  }

  const notes = [
    "overlap classification is an approximation: bbox-overlap prefilter, then the centroid-in-other-parcel test; full polygon clipping is not implemented, so overlap areas are unknown and pairs are classified suspect, not measured",
    "the centroid test misses partial overlaps where neither centroid falls inside the other polygon, and it flags some non-overlapping shapes; treat suspects as a review list, not a verdict",
    "duplicate detection is exact: identical ring coordinate sequences (closing repeat of the first vertex ignored; rotation and winding not normalized)",
    "edge-sharing neighbors normally produce no suspect because centroids stay outside the neighbor polygon",
  ];

  return {
    idProp: idProp ?? null,
    parcelCount: parcels.length,
    suspects,
    duplicates,
    bboxPrefilterPairs,
    notes,
  };
}

// ---------------------------------------------------------------------------
// Gaps within the convex hull
// ---------------------------------------------------------------------------

// Andrew monotone chain on planar lon/lat degrees. Fine for parcel fabrics far
// from the antimeridian and the poles; stated rather than hidden.
function convexHull(points: Position[]): Position[] {
  const uniq = new Map<string, Position>();
  for (const p of points) uniq.set(`${p[0]}|${p[1]}`, p);
  const pts = [...uniq.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return [];
  const cross = (o: Position, a: Position, b: Position) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Position[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Position[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

export function gapsWithinHull(fc: CadastreFCInput): GapsResult {
  const { parcels, skippedNonPolygon } = buildParcels(fc);

  const points: Position[] = [];
  for (const p of parcels) for (const ring of p.rings) for (const pos of ring) points.push([pos[0], pos[1]]);

  const hull = convexHull(points);

  const parcelAreaSumM2 = parcels.reduce((s, p) => s + area(p.feature), 0);

  let hullAreaM2 = 0;
  if (hull.length >= 3) {
    const hullFeature: Feature<Polygon> = {
      type: "Feature",
      properties: {},
      geometry: { type: "Polygon", coordinates: [[...hull, hull[0]]] },
    };
    hullAreaM2 = area(hullFeature);
  }

  const gapAreaM2 = hullAreaM2 - parcelAreaSumM2;

  const method =
    "convex hull (Andrew monotone chain, planar cross products on lon/lat degrees) area minus the sum of parcel areas; approximation (hull method): the hull is not the true parcel fabric boundary";

  const notes = [
    method,
    "gapAreaM2 is an honest residual, not clipped land: interior voids bounded by parcels are only captured where the hull spans them",
    "gapAreaM2 can go negative when parcels overlap or duplicate each other; that reading means double counting, not free land",
    "hull topology is computed planar on degrees; datasets crossing the antimeridian or spanning polar regions would need projected or spherical hull logic, which is not implemented",
  ];
  if (hull.length < 3) notes.push("fewer than 3 distinct parcel vertices: the convex hull is undefined, hull area reported as 0");
  if (skippedNonPolygon > 0) notes.push(`${skippedNonPolygon} non-polygon features excluded from the hull and the area sum`);

  return {
    hullCoordinates: hull,
    hullVertexCount: hull.length,
    hullAreaM2,
    parcelAreaSumM2,
    gapAreaM2,
    parcelCount: parcels.length,
    method,
    notes,
  };
}

// ---------------------------------------------------------------------------
// Lookup
// ---------------------------------------------------------------------------

export function parcelLookup(fc: CadastreFCInput, idProp: string | undefined, query: string): LookupResult {
  const reg = parcelRegister(fc, idProp);
  const q = query.trim().toLowerCase();
  const matches = reg.parcels.filter((r) => r.id.toLowerCase().includes(q));
  return { idProp: reg.idProp, query: query.trim(), totalParcels: reg.parcelCount, matches };
}

// ---------------------------------------------------------------------------
// id property candidates (UI helper): keys from the first polygon feature
// ---------------------------------------------------------------------------

export function idPropCandidates(fc: CadastreFCInput): string[] {
  const features = Array.isArray(fc.features) ? fc.features : [];
  for (const f of features) {
    if (f.geometry && POLY_TYPES.has(f.geometry.type) && f.properties && typeof f.properties === "object") {
      return Object.keys(f.properties);
    }
  }
  return [];
}
