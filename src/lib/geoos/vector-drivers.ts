// GEO OS vector import drivers, part 2: GeoPackage (.gpkg), GML (.gml/.xml)
// and DXF (.dxf). Part 1 (GeoJSON, CSV/WKT, KML, KMZ, zipped Shapefile) lives
// in ingest.ts and its shared helpers are reused from there. Every failure is
// returned verbatim, never silently blanked.
//
// GeoPackage is a SQLite database whose feature tables store OGC WKB geometry
// blobs behind a "GP" binary header. This driver reads it with sql.js (WASM
// SQLite, no native binding) and decodes standard WKB itself, so no GDAL is
// involved anywhere. Tile (raster) tables inside a GeoPackage are skipped with
// an honest count because raster pipelines are a separate planned capability.
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Database, SqlJsStatic } from "sql.js";
import { DOMParser } from "@xmldom/xmldom";
import { IngestResult, bumpType, normalizeGeojsonFeatures, trackBbox } from "./ingest";

// ---------------------------------------------------------------------------
// sql.js loader: the wasm binary is read from disk explicitly so bundlers
// never have to resolve the module-relative locateFile path at runtime.
// ---------------------------------------------------------------------------

let sqlPromise: Promise<SqlJsStatic> | null = null;

function loadSql(): Promise<SqlJsStatic> {
  if (!sqlPromise) {
    sqlPromise = (async () => {
      const initSqlJs = (await import("sql.js")).default;
      const wasmPath = path.join(process.cwd(), "node_modules", "sql.js", "dist", "sql-wasm.wasm");
      let wasmBinary: Buffer;
      try {
        wasmBinary = readFileSync(wasmPath);
      } catch (e) {
        throw new Error(`sql.js wasm binary not found at ${wasmPath}: ${(e as Error).message}`);
      }
      return initSqlJs({ wasmBinary: wasmBinary.buffer.slice(wasmBinary.byteOffset, wasmBinary.byteOffset + wasmBinary.byteLength) as ArrayBuffer });
    })();
  }
  return sqlPromise;
}

function queryRows(db: Database, sql: string): Record<string, unknown>[] {
  const stmt = db.prepare(sql);
  const rows: Record<string, unknown>[] = [];
  try {
    while (stmt.step()) rows.push(stmt.getAsObject());
  } finally {
    stmt.free();
  }
  return rows;
}

// ---------------------------------------------------------------------------
// WKB decoding (OGC simple features, standard 2D WKB plus Z/M tolerance)
// ---------------------------------------------------------------------------

type Geom = { type: string; coordinates?: unknown; geometries?: unknown };

class WkbReader {
  private view: DataView;
  pos = 0;
  constructor(private bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  private need(n: number) {
    if (this.pos + n > this.view.byteLength) {
      throw new Error(`truncated WKB: needed ${n} bytes at offset ${this.pos} of ${this.view.byteLength}`);
    }
  }
  u8(): number {
    this.need(1);
    return this.view.getUint8(this.pos++);
  }
  u32(little: boolean): number {
    this.need(4);
    const v = this.view.getUint32(this.pos, little);
    this.pos += 4;
    return v;
  }
  f64(little: boolean): number {
    this.need(8);
    const v = this.view.getFloat64(this.pos, little);
    this.pos += 8;
    return v;
  }
  point(little: boolean, extraDoubles: number): [number, number] {
    const x = this.f64(little);
    const y = this.f64(little);
    this.need(extraDoubles * 8);
    this.pos += extraDoubles * 8; // Z and/or M coordinates are skipped (2D import)
    return [x, y];
  }
}

// PostGIS EWKB SRID flag lives in the high bits; GeoPackage uses plain WKB but
// a defensive check keeps the error honest if a nonstandard blob shows up.
const EWKB_SRID_FLAG = 0x20000000;

function decodeWkb(r: WkbReader): Geom {
  const orderByte = r.u8();
  if (orderByte !== 0 && orderByte !== 1) throw new Error(`WKB byte order byte is ${orderByte}; expected 0 or 1`);
  const little = orderByte === 1;
  const rawType = r.u32(little);
  if (rawType & EWKB_SRID_FLAG) throw new Error("EWKB with embedded SRID is not supported by this driver (standard WKB expected)");
  const dims = Math.floor(rawType / 1000); // 0 = xy, 1 = z, 2 = m, 3 = zm
  const extra = dims >= 1 ? (dims === 3 ? 2 : 1) : 0;
  const baseType = rawType % 1000;
  const count = () => r.u32(little);
  if (baseType === 1) return { type: "Point", coordinates: r.point(little, extra) };
  if (baseType === 2) {
    const n = count();
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) pts.push(r.point(little, extra));
    return { type: "LineString", coordinates: pts };
  }
  if (baseType === 3) {
    const rings: [number, number][][] = [];
    const nRings = count();
    for (let i = 0; i < nRings; i++) {
      const n = count();
      const ring: [number, number][] = [];
      for (let j = 0; j < n; j++) ring.push(r.point(little, extra));
      rings.push(ring);
    }
    return { type: "Polygon", coordinates: rings };
  }
  if (baseType === 4 || baseType === 5 || baseType === 6 || baseType === 7) {
    const n = count();
    const parts: Geom[] = [];
    for (let i = 0; i < n; i++) parts.push(decodeWkb(r));
    if (baseType === 4) return { type: "MultiPoint", coordinates: parts.map((p) => p.coordinates) };
    if (baseType === 5) return { type: "MultiLineString", coordinates: parts.map((p) => p.coordinates) };
    if (baseType === 6) return { type: "MultiPolygon", coordinates: parts.map((p) => p.coordinates) };
    return { type: "GeometryCollection", geometries: parts };
  }
  throw new Error(`unsupported WKB geometry type ${baseType} (supported: Point, LineString, Polygon, MultiPoint, MultiLineString, MultiPolygon, GeometryCollection)`);
}

export function decodeWkbGeometry(bytes: Uint8Array): Geom {
  return decodeWkb(new WkbReader(bytes));
}

// ---------------------------------------------------------------------------
// GeoPackage binary geometry blob: "GP" + version + flags + srs_id + envelope
// + standard WKB. Flags bit 0 = header byte order, bits 1-3 = envelope
// indicator (0 none, 1 xy, 2 xyz, 3 xym, 4 xyzm), bit 4 = empty geometry,
// bit 5 = extended GeoPackage binary (unsupported here).
// ---------------------------------------------------------------------------

const ENV_DOUBLES = [0, 4, 6, 6, 6];

type BlobHeader = { srsId: number; empty: boolean };

function decodeGpkgBlob(bytes: Uint8Array): { header: BlobHeader; geom: Geom | null } {
  if (bytes.length < 8) throw new Error(`GeoPackage geometry blob too small (${bytes.length} bytes; the GP header alone needs 8)`);
  if (bytes[0] !== 0x47 || bytes[1] !== 0x50) {
    throw new Error(`geometry blob is missing the "GP" GeoPackage magic (first bytes were ${Array.from(bytes.slice(0, 2)).join(" ")})`);
  }
  const flags = bytes[3];
  const headerLittle = (flags & 1) === 1;
  const envInd = (flags >> 1) & 7;
  const empty = ((flags >> 4) & 1) === 1;
  const extended = ((flags >> 5) & 1) === 1;
  if (extended) throw new Error("extended GeoPackage geometry binary (flags bit 5 set) is not supported by this driver");
  if (envInd > 4) throw new Error(`invalid GeoPackage envelope indicator ${envInd} (valid: 0 to 4)`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const srsId = view.getInt32(4, headerLittle);
  const geomStart = 8 + ENV_DOUBLES[envInd] * 8;
  if (empty) return { header: { srsId, empty }, geom: null };
  const geom = decodeWkbGeometry(bytes.slice(geomStart));
  return { header: { srsId, empty }, geom };
}

// Lenient bbox: same walk as trackBbox but never throws. Used for sources that
// legitimately carry non-WGS84 or raw CAD coordinates (GeoPackage with a
// projected srs_id, DXF without any CRS): the features are still stored for
// attribute and geometry work, and the meta explains what map rendering means.
export function trackBboxLenient(coords: unknown, bbox: [number, number, number, number] | null): [number, number, number, number] | null {
  let b = bbox;
  const walk = (c: unknown) => {
    if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") {
      const [x, y] = c as [number, number];
      if (!b) b = [x, y, x, y];
      else {
        b[0] = Math.min(b[0], x);
        b[1] = Math.min(b[1], y);
        b[2] = Math.max(b[2], x);
        b[3] = Math.max(b[3], y);
      }
    } else if (Array.isArray(c)) c.forEach(walk);
  };
  walk(coords);
  return b;
}

// ---------------------------------------------------------------------------
// GeoPackage driver
// ---------------------------------------------------------------------------

export async function parseGpkg(buf: Buffer): Promise<IngestResult> {
  if (buf.length < 100 || buf.toString("latin1", 0, 16) !== "SQLite format 3\u0000") {
    throw new Error("file is not a SQLite database (a GeoPackage is a SQLite file): header magic does not read \"SQLite format 3\"");
  }
  const SQL = await loadSql();
  let db: Database;
  try {
    db = new SQL.Database(new Uint8Array(buf));
  } catch (e) {
    throw new Error(`SQLite open failed: ${(e as Error).message}`);
  }
  let contents: Record<string, unknown>[];
  try {
    contents = queryRows(db, "SELECT table_name, data_type, identifier, srs_id FROM gpkg_contents");
  } catch (e) {
    throw new Error(`not a GeoPackage: reading gpkg_contents failed with "${(e as Error).message}". A plain SQLite database without the GeoPackage system tables is not a GeoPackage`);
  }
  const featureTables = contents.filter((r) => r.data_type === "features") as { table_name: string; srs_id: number }[];
  const tileTables = contents.filter((r) => r.data_type === "tiles").map((r) => String(r.table_name));
  if (!featureTables.length) {
    const kinds = contents.map((r) => `${String(r.table_name)} (${String(r.data_type)})`).join(", ");
    throw new Error(`GeoPackage has no feature (vector) tables in gpkg_contents; registered tables: ${kinds || "none"}. Tile/raster tables are not imported by this driver`);
  }
  let geomCols: Record<string, unknown>[] = [];
  try {
    geomCols = queryRows(db, "SELECT table_name, column_name, geometry_type_name FROM gpkg_geometry_columns");
  } catch {
    // per spec gpkg_geometry_columns must exist when features exist; keep the honest error
    throw new Error("GeoPackage declares feature tables but gpkg_geometry_columns is missing or unreadable");
  }
  const allFeatures: unknown[] = [];
  const tableSummaries: { table: string; features: number; srsId: number | null; geomColumn: string }[] = [];
  for (const t of featureTables) {
    const tableName = String(t.table_name);
    const gc = geomCols.find((g) => String(g.table_name) === tableName);
    const geomCol = gc ? String(gc.column_name) : "geom";
    let rows: Record<string, unknown>[];
    try {
      rows = queryRows(db, `SELECT * FROM "${tableName.replace(/"/g, '""')}"`);
    } catch (e) {
      throw new Error(`reading feature table "${tableName}" failed: ${(e as Error).message}`);
    }
    const srsId = typeof t.srs_id === "number" ? t.srs_id : null;
    let used = 0;
    let geometryless = 0;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const raw = row[geomCol];
      if (!(raw instanceof Uint8Array) && !(raw instanceof Buffer) && !Array.isArray(raw)) {
        geometryless++;
        continue;
      }
      const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw as number[]);
      let geom: Geom | null;
      try {
        geom = decodeGpkgBlob(bytes).geom;
      } catch (e) {
        throw new Error(`feature table "${tableName}" row ${i + 1}: ${(e as Error).message}`);
      }
      if (!geom) {
        geometryless++;
        continue;
      }
      const props: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(row)) {
        if (k === geomCol) continue;
        props[k] = v === undefined ? null : v;
      }
      allFeatures.push({ type: "Feature", geometry: geom, properties: props });
      used++;
    }
    tableSummaries.push({ table: tableName, features: used, srsId, geomColumn: geomCol });
    if (geometryless) tableSummaries.push({ table: `${tableName} (rows skipped: no geometry blob or empty geometry)`, features: geometryless, srsId, geomColumn: geomCol });
  }
  if (!allFeatures.length) throw new Error("GeoPackage feature tables contained zero usable geometries");
  const geometryTypes = new Set<string>();
  const counts = { point: 0, line: 0, polygon: 0 };
  let bbox: [number, number, number, number] | null = null;
  const srsIds = new Set<number | null>();
  let nonWgs84 = false;
  for (const f of allFeatures as { geometry: Geom }[]) {
    geometryTypes.add(f.geometry.type);
    bumpType(f.geometry.type, counts);
  }
  for (const s of tableSummaries) {
    srsIds.add(s.srsId);
    if (s.srsId !== null && s.srsId !== 4326) nonWgs84 = true;
  }
  // bbox: strict WGS84 validation only when every table declares srs_id 4326
  if (!nonWgs84) {
    try {
      for (const f of allFeatures as { geometry: Geom }[]) bbox = trackBbox(f.geometry.coordinates, bbox);
    } catch (e) {
      // declared 4326 but values out of range: fall back to the lenient walk and keep the reason
      bbox = null;
      for (const f of allFeatures as { geometry: Geom }[]) bbox = trackBboxLenient(f.geometry.coordinates, bbox);
      return {
        geojson: { type: "FeatureCollection", features: allFeatures },
        featureCount: allFeatures.length,
        pointCount: counts.point,
        lineCount: counts.line,
        polygonCount: counts.polygon,
        bbox,
        meta: {
          source: "gpkg",
          tables: tableSummaries,
          geometryTypes: Array.from(geometryTypes),
          tileTablesSkipped: tileTables,
          note: `declared srs_id 4326 but coordinates fall outside WGS84 lon/lat range (${(e as Error).message}); bbox stored without range validation and map rendering may sit off-view`,
        },
      };
    }
  } else {
    for (const f of allFeatures as { geometry: Geom }[]) bbox = trackBboxLenient(f.geometry.coordinates, bbox);
  }
  if (allFeatures.length > 50000) throw new Error(`GeoPackage has ${allFeatures.length} features; the limit is 50000`);
  return {
    geojson: { type: "FeatureCollection", features: allFeatures },
    featureCount: allFeatures.length,
    pointCount: counts.point,
    lineCount: counts.line,
    polygonCount: counts.polygon,
    bbox,
    meta: {
      source: "gpkg",
      tables: tableSummaries,
      geometryTypes: Array.from(geometryTypes),
      tileTablesSkipped: tileTables,
      srsIds: Array.from(srsIds),
      ...(nonWgs84
        ? { note: `srs_id ${Array.from(srsIds).filter((s) => s !== null && s !== 4326).join(", ")} is not WGS84: coordinates are stored as-is without reprojection, so map layers may sit off-view; geometry and attribute operations still work` }
        : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// GML driver
//
// Supports the shapes real feeds ship: WFS 1.x gml:featureMember, GML 3.2
// gml:featureMembers and WFS 2.0 wfs:member wrappers, with Point, LineString,
// Polygon (exterior + interior rings, or GML2 outer/innerBoundaryIs),
// MultiPoint, MultiLineString, MultiPolygon, MultiCurve, MultiSurface, Curve
// segments and Envelope (converted to a bbox polygon, flagged in meta).
//
// Axis order follows the geometry srsName: the urn:ogc:def:crs:EPSG::4326 and
// http://www.opengis.net/def/crs/EPSG/0/4326 forms use EPSG axis order
// (latitude first) and are swapped to lon/lat; the short "EPSG:4326" form and
// missing srsName are treated as lon/lat, with an out-of-range plausibility
// swap as a last resort. Both decisions are recorded in meta.
// ---------------------------------------------------------------------------

const GML_LOCAL_GEOMS = new Set([
  "Point", "LineString", "Curve", "Polygon", "MultiPoint", "MultiLineString",
  "MultiPolygon", "MultiCurve", "MultiSurface", "Envelope", "LinearRing",
]);

function localName(el: Element): string {
  const n = el.nodeName;
  const i = n.indexOf(":");
  return i >= 0 ? n.slice(i + 1) : n;
}

function children(el: Element): Element[] {
  return Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1);
}

function nodeText(el: Element): string {
  return (el.textContent ?? "").trim();
}

function num(el: Element, code: string): string {
  return el.getAttribute(code) ?? "";
}

type PosOpts = { dim?: number };

function parsePos(textStr: string, opts: PosOpts): [number, number] {
  const parts = textStr.split(/\s+/).filter(Boolean).map(Number);
  const dim = opts.dim ?? 2;
  if (parts.length < dim || parts.some((n) => Number.isNaN(n))) {
    throw new Error(`gml:pos "${textStr.slice(0, 60)}" does not contain ${dim} numbers`);
  }
  return [parts[0], parts[1]];
}

function parsePosList(textStr: string, opts: PosOpts): [number, number][] {
  const parts = textStr.split(/\s+/).filter(Boolean).map(Number);
  const dim = opts.dim ?? 2;
  if (!parts.length || parts.some((n) => Number.isNaN(n))) {
    throw new Error(`gml:posList "${textStr.slice(0, 60)}..." contains non-numeric values`);
  }
  if (parts.length % dim !== 0) {
    throw new Error(`gml:posList has ${parts.length} numbers which is not a multiple of srsDimension ${dim}`);
  }
  const pts: [number, number][] = [];
  for (let i = 0; i < parts.length; i += dim) pts.push([parts[i], parts[i + 1]]);
  return pts;
}

function parseLegacyCoordinates(textStr: string): [number, number][] {
  // deprecated gml:coordinates: decimal '.' , coordinate separator ',', tuple separator ' '
  const tuples = textStr.split(/\s+/).filter(Boolean);
  const pts: [number, number][] = [];
  for (const t of tuples) {
    const nums = t.split(",").map(Number);
    if (nums.length < 2 || nums.some((n) => Number.isNaN(n))) {
      throw new Error(`gml:coordinates tuple "${t}" is not two comma separated numbers`);
    }
    pts.push([nums[0], nums[1]]);
  }
  return pts;
}

function firstDescendantByLocal(root: Element, names: string[]): Element | null {
  const set = new Set(names);
  const stack = [...children(root)];
  while (stack.length) {
    const el = stack.pop() as Element;
    if (set.has(localName(el))) return el;
    stack.push(...children(el));
  }
  return null;
}

function descendantsByLocal(root: Element, name: string): Element[] {
  const out: Element[] = [];
  const stack = [...children(root)];
  while (stack.length) {
    const el = stack.pop() as Element;
    if (localName(el) === name) out.push(el);
    stack.push(...children(el));
  }
  return out;
}

// Reads the member list of a ring/multi container: any child element that
// resolves to a geometry (surfaceMember, curveMember, pointMember,
// polygonMember, lineStringMember or direct geometry elements).
function parseMemberGeometry(el: Element): Geom | null {
  for (const child of children(el)) {
    const ln = localName(child);
    if (GML_LOCAL_GEOMS.has(ln)) {
      const g = parseGmlGeometry(child);
      if (g) return g;
    }
  }
  return null;
}

function swapPoints(pts: [number, number][]): [number, number][] {
  return pts.map(([x, y]) => [y, x] as [number, number]);
}

function parseGmlGeometry(el: Element): Geom | null {
  const ln = localName(el);
  const srsName = el.getAttribute("srsName") ?? "";
  const urnLike = /urn:ogc:def:crs:EPSG::4326/i.test(srsName) || /www\.opengis\.net\/def\/crs\/EPSG\/0\/4326/i.test(srsName);
  const dim = Number(num(el, "srsDimension")) || 2;
  const dimOf = (e: Element) => Number(e.getAttribute("srsDimension")) || dim;

  const swapIfNeeded = (pts: [number, number][], swappedFlag: { swapped: boolean; reason: string }): [number, number][] => {
    if (urnLike) {
      swappedFlag.swapped = true;
      swappedFlag.reason = "srsName is the EPSG axis-order form; coordinates swapped latitude-first to lon/lat";
      return swapPoints(pts);
    }
    // plausibility fallback: if the pair reads as lat/lon out of range, swap once
    const badAsIs = pts.some(([, y]) => Math.abs(y) > 90);
    if (badAsIs) {
      const asSwapped = pts.every(([x, y]) => Math.abs(y) <= 180 && Math.abs(x) <= 90);
      if (asSwapped) {
        swappedFlag.swapped = true;
        swappedFlag.reason = "coordinates read out of WGS84 range in lon/lat order; swapped once as a latitude-first plausibility fix";
        return swapPoints(pts);
      }
    }
    return pts;
  };

  if (ln === "Point") {
    const pos = firstDescendantByLocal(el, ["pos", "coordinates"]);
    if (!pos) throw new Error("gml:Point without a pos or coordinates child");
    const flag = { swapped: false, reason: "" };
    const isLegacyCoords = localName(pos) === "coordinates";
    const p = swapIfNeeded([isLegacyCoords ? parseLegacyCoordinates(nodeText(pos))[0] : parsePos(nodeText(pos), { dim: dimOf(pos) })], flag);
    if (flag.swapped) pendingAxisNotes.push(flag.reason);
    return { type: "Point", coordinates: p };
  }
  if (ln === "LineString" || ln === "LinearRing") {
    const posList = firstDescendantByLocal(el, ["posList"]);
    const flag = { swapped: false, reason: "" };
    let pts: [number, number][];
    if (posList) pts = parsePosList(nodeText(posList), { dim: dimOf(posList) });
    else {
      const coordsEl = firstDescendantByLocal(el, ["coordinates"]);
      if (coordsEl) pts = parseLegacyCoordinates(nodeText(coordsEl));
      else {
        const posEls = descendantsByLocal(el, "pos");
        if (!posEls.length) throw new Error(`gml:${ln} without posList, coordinates or pos children`);
        pts = posEls.map((p) => parsePos(nodeText(p), { dim: dimOf(p) }));
      }
    }
    if (!pts.length) throw new Error(`gml:${ln} has zero positions`);
    pts = swapIfNeeded(pts, flag);
    if (flag.swapped) pendingAxisNotes.push(flag.reason);
    return { type: "LineString", coordinates: pts };
  }
  if (ln === "Curve") {
    const seg = firstDescendantByLocal(el, ["LineStringSegment"]);
    if (!seg) throw new Error("gml:Curve without a LineStringSegment (other segment types are not supported)");
    const posList = firstDescendantByLocal(seg, ["posList"]);
    if (!posList) throw new Error("gml:LineStringSegment without posList");
    const flag = { swapped: false, reason: "" };
    const pts = swapIfNeeded(parsePosList(nodeText(posList), { dim: dimOf(posList) }), flag);
    if (flag.swapped) pendingAxisNotes.push(flag.reason);
    return { type: "LineString", coordinates: pts };
  }
  if (ln === "Envelope") {
    const lc = firstDescendantByLocal(el, ["lowerCorner"]);
    const uc = firstDescendantByLocal(el, ["upperCorner"]);
    if (!lc || !uc) throw new Error("gml:Envelope without lowerCorner/upperCorner");
    const a = parsePos(nodeText(lc), { dim: dimOf(lc) });
    const b = parsePos(nodeText(uc), { dim: dimOf(uc) });
    const flag = { swapped: false, reason: "" };
    const p1 = swapIfNeeded([a], flag);
    const p2 = swapIfNeeded([b], flag);
    if (flag.swapped) pendingAxisNotes.push(flag.reason);
    pendingEnvelope++;
    const ring: [number, number][] = [
      [p1[0][0], p1[0][1]],
      [p2[0][0], p1[0][1]],
      [p2[0][0], p2[0][1]],
      [p1[0][0], p2[0][1]],
      [p1[0][0], p1[0][1]],
    ];
    return { type: "Polygon", coordinates: [ring] };
  }
  if (ln === "Polygon") {
    const extEl = firstDescendantByLocal(el, ["exterior", "outerBoundaryIs"]);
    if (!extEl) throw new Error("gml:Polygon without an exterior/outerBoundaryIs boundary");
    const ringEl = firstDescendantByLocal(extEl, ["LinearRing"]);
    if (!ringEl) throw new Error("gml:Polygon exterior without a LinearRing");
    const ext = parseGmlGeometry(ringEl) as { type: "LineString"; coordinates: [number, number][] };
    const rings: [number, number][][] = [ext.coordinates];
    const intEls = descendantsByLocal(el, "interior").concat(descendantsByLocal(el, "innerBoundaryIs"));
    for (const intEl of intEls) {
      const intRing = firstDescendantByLocal(intEl, ["LinearRing"]);
      if (!intRing) continue;
      const g = parseGmlGeometry(intRing) as { coordinates: [number, number][] };
      rings.push(g.coordinates);
    }
    return { type: "Polygon", coordinates: rings };
  }
  if (ln === "MultiPoint" || ln === "MultiLineString" || ln === "MultiPolygon" || ln === "MultiCurve" || ln === "MultiSurface") {
    const memberLocal = ln === "MultiPoint" ? "pointMember" : ln === "MultiLineString" ? "lineStringMember" : ln === "MultiPolygon" ? "polygonMember" : ln === "MultiCurve" ? "curveMember" : "surfaceMember";
    const parts: Geom[] = [];
    const memberEls = descendantsByLocal(el, memberLocal);
    if (memberEls.length) {
      for (const m of memberEls) {
        const g = parseMemberGeometry(m);
        if (g) parts.push(g);
      }
    } else {
      // WFS feeds sometimes nest geometries directly under the multi element
      for (const child of children(el)) {
        if (GML_LOCAL_GEOMS.has(localName(child))) {
          const g = parseGmlGeometry(child);
          if (g) parts.push(g);
        }
      }
    }
    if (!parts.length) throw new Error(`gml:${ln} has no usable member geometries`);
    if (ln === "MultiPoint") return { type: "MultiPoint", coordinates: parts.map((p) => p.coordinates) };
    if (ln === "MultiLineString" || ln === "MultiCurve") return { type: "MultiLineString", coordinates: parts.map((p) => p.coordinates) };
    return { type: "MultiPolygon", coordinates: parts.map((p) => p.coordinates) };
  }
  return null;
}

// module-level scratch state for honesty notes produced while a single GML
// document is being parsed (the parse is fully synchronous per document)
let pendingAxisNotes: string[] = [];
let pendingEnvelope = 0;

export function parseGml(text: string): IngestResult {
  if (!text.trim().startsWith("<")) throw new Error("GML content does not look like XML (expected it to start with <)");
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(text, "text/xml") as unknown as Document;
  } catch (e) {
    throw new Error(`GML XML parse error: ${(e as Error).message}`);
  }
  const root = doc.documentElement;
  if (!root) throw new Error("GML XML has no document element");
  pendingAxisNotes = [];
  pendingEnvelope = 0;

  // feature members: gml:featureMember / gml:featureMembers / wfs:member / wfs:member(s)
  const wrapperNames = new Set(["featureMember", "featureMembers", "member", "members"]);
  const featureEls: Element[] = [];
  const stack = [...children(root)];
  let sawWrapper = false;
  while (stack.length) {
    const el = stack.pop() as Element;
    const ln = localName(el);
    if (wrapperNames.has(ln)) {
      sawWrapper = true;
      if (ln === "featureMembers" || ln === "members") featureEls.push(...children(el));
      else for (const c of children(el)) featureEls.push(c);
    } else {
      stack.push(...children(el));
    }
  }
  if (!sawWrapper) {
    // tolerate a bare collection of feature elements under the root
    for (const c of children(root)) {
      if (!wrapperNames.has(localName(c)) && localName(c) !== "boundedBy") featureEls.push(c);
    }
  }
  const features: unknown[] = [];
  let geometryless = 0;
  let propCount = 0;
  for (let i = 0; i < featureEls.length; i++) {
    const f = featureEls[i];
    const geomEl = firstDescendantByLocal(f, Array.from(GML_LOCAL_GEOMS));
    if (!geomEl) {
      geometryless++;
      continue;
    }
    let geom: Geom | null;
    try {
      geom = parseGmlGeometry(geomEl);
    } catch (e) {
      throw new Error(`feature ${i + 1} (${localName(f)}): ${(e as Error).message}`);
    }
    if (!geom) {
      geometryless++;
      continue;
    }
    const props: Record<string, unknown> = {};
    for (const child of children(f)) {
      const containsGeom = !!firstDescendantByLocal(child, Array.from(GML_LOCAL_GEOMS)) || localName(child) === localName(geomEl) || child === geomEl;
      if (containsGeom) continue;
      if (children(child).length === 0 && nodeText(child) !== "") {
        props[localName(child)] = nodeText(child);
        propCount++;
      }
    }
    features.push({ type: "Feature", geometry: geom, properties: props });
  }
  const axisNotes = Array.from(new Set(pendingAxisNotes));
  const envelopeCount = pendingEnvelope;
  pendingAxisNotes = [];
  pendingEnvelope = 0;
  if (!features.length) {
    throw new Error(`GML parsed but produced zero features with geometry (found ${featureEls.length} feature elements, ${geometryless} without any GML geometry; supported geometry elements: ${Array.from(GML_LOCAL_GEOMS).join(", ")})`);
  }
  const base = normalizeGeojsonFeatures(features, "gml");
  return {
    ...base,
    meta: {
      ...base.meta,
      featureElements: featureEls.length,
      propertyCount: propCount,
      ...(envelopeCount ? { envelopeConvertedToBboxPolygons: envelopeCount, envelopeNote: "gml:Envelope geometries were converted to their bbox polygons" } : {}),
      ...(axisNotes.length ? { axisOrderNotes: axisNotes } : {}),
    },
  };
}

// ---------------------------------------------------------------------------
// DXF driver (own group-code scanner, deterministic; dxf-parser 1.1.2 was
// measured to return empty LWPOLYLINE vertices on some inputs, so this driver
// reads the group codes itself for the six entity types it imports)
// ---------------------------------------------------------------------------

type Group = { code: number; value: string };

function readGroups(text: string): Group[] {
  const lines = text.split(/\r\n|\r|\n/);
  const groups: Group[] = [];
  let i = 0;
  while (i < lines.length) {
    const codeLine = lines[i].trim();
    i++;
    if (i >= lines.length) break;
    const value = lines[i];
    i++;
    if (codeLine === "") continue;
    if (!/^-?\d+$/.test(codeLine)) {
      throw new Error(`not a DXF file: expected a numeric group code, found "${codeLine.slice(0, 40)}" (binary DXF files are not supported by this driver)`);
    }
    groups.push({ code: Number(codeLine), value });
  }
  return groups;
}

type DxfEntity = { type: string; groups: Group[]; vertices: { x: number; y: number }[] };

function entitiesFromGroups(groups: Group[]): DxfEntity[] {
  const entities: DxfEntity[] = [];
  let inEntities = false;
  let i = 0;
  while (i < groups.length) {
    const g = groups[i];
    if (g.code === 0) {
      const t = g.value.trim().toUpperCase();
      if (t === "SECTION") {
        const name = groups[i + 1];
        if (name && name.code === 2 && name.value.trim().toUpperCase() === "ENTITIES") inEntities = true;
      } else if (t === "ENDSEC") {
        inEntities = false;
      } else if (inEntities) {
        const ent: DxfEntity = { type: t, groups: [], vertices: [] };
        i++;
        while (i < groups.length && groups[i].code !== 0) {
          ent.groups.push(groups[i]);
          i++;
        }
        entities.push(ent);
        continue;
      }
    }
    i++;
  }
  return entities;
}

function pairsToPoints(groups: Group[]): [number, number][] {
  const pts: [number, number][] = [];
  let curX: number | null = null;
  for (const g of groups) {
    if (g.code === 10) {
      if (curX !== null) {
        // a second 10 arrived before its 20: drop the incomplete point honestly
        curX = null;
      }
      curX = Number(g.value);
    } else if (g.code === 20 && curX !== null) {
      const y = Number(g.value);
      if (Number.isFinite(curX) && Number.isFinite(y)) pts.push([curX, y]);
      curX = null;
    }
  }
  return pts;
}

function groupVal(groups: Group[], code: number): string | null {
  const g = groups.find((x) => x.code === code);
  return g ? g.value : null;
}

function numVal(groups: Group[], code: number): number | null {
  const v = groupVal(groups, code);
  if (v === null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function parseDxf(text: string): IngestResult {
  const groups = readGroups(text);
  const entities = entitiesFromGroups(groups);
  if (!entities.length) {
    throw new Error("DXF contains no entities in the ENTITIES section (nothing to import)");
  }
  const features: unknown[] = [];
  const skipped: Record<string, number> = {};
  let brokenPolylines = 0;
  const notes: string[] = [];
  for (let i = 0; i < entities.length; i++) {
    const ent = entities[i];
    const layer = groupVal(ent.groups, 8) ?? "";
    const handle = groupVal(ent.groups, 5) ?? "";
    const baseProps: Record<string, unknown> = { ...(layer ? { layer } : {}), ...(handle ? { handle } : {}), dxfType: ent.type };
    try {
      if (ent.type === "LINE") {
        // a LINE carries start at 10/20 and end at 11/21; pairsToPoints only
        // reads 10/20 pairs, so read the second endpoint explicitly
        const start = pairsToPoints(ent.groups);
        const endX = numVal(ent.groups, 11);
        const endY = numVal(ent.groups, 21);
        if (!start.length || endX === null || endY === null) throw new Error("LINE without both endpoints (group codes 10/20 and 11/21)");
        features.push({ type: "Feature", geometry: { type: "LineString", coordinates: [start[0], [endX, endY]] }, properties: { ...baseProps } });
      } else if (ent.type === "LWPOLYLINE") {
        const closed = ((numVal(ent.groups, 70) ?? 0) & 1) === 1;
        const pts = pairsToPoints(ent.groups);
        const declared = numVal(ent.groups, 90);
        if (declared !== null && pts.length < declared) {
          brokenPolylines++;
          notes.push(`LWPOLYLINE entity ${i + 1}: ${declared} vertices declared but only ${pts.length} readable; the readable ones are used`);
        }
        if (pts.length < 2) throw new Error(`LWPOLYLINE with fewer than 2 readable vertices (declared ${declared ?? "?"})`);
        if (closed && pts.length >= 3) {
          const ring = [...pts, pts[0]];
          features.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: { ...baseProps, closed: true } });
        } else {
          features.push({ type: "Feature", geometry: { type: "LineString", coordinates: pts }, properties: { ...baseProps } });
        }
      } else if (ent.type === "POLYLINE") {
        // old-style polyline: VERTEX sub-entities follow until SEQEND
        const closed = ((numVal(ent.groups, 70) ?? 0) & 1) === 1;
        const pts: [number, number][] = [];
        let j = i + 1;
        while (j < entities.length && entities[j].type === "VERTEX") {
          pts.push(...pairsToPoints(entities[j].groups));
          j++;
        }
        if (entities[j] && entities[j].type === "SEQEND") i = j; // consume through SEQEND
        if (pts.length < 2) throw new Error(`POLYLINE with fewer than 2 readable VERTEX points`);
        if (closed && pts.length >= 3) {
          const ring = [...pts, pts[0]];
          features.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [ring] }, properties: { ...baseProps, closed: true } });
        } else {
          features.push({ type: "Feature", geometry: { type: "LineString", coordinates: pts }, properties: { ...baseProps } });
        }
      } else if (ent.type === "POINT") {
        const pts = pairsToPoints(ent.groups);
        if (!pts.length) throw new Error("POINT without coordinates (group codes 10/20)");
        features.push({ type: "Feature", geometry: { type: "Point", coordinates: pts[0] }, properties: { ...baseProps } });
      } else if (ent.type === "CIRCLE") {
        const pts = pairsToPoints(ent.groups);
        const radius = numVal(ent.groups, 40);
        if (!pts.length || radius === null) throw new Error("CIRCLE without center (10/20) or radius (40)");
        features.push({
          type: "Feature",
          geometry: { type: "Point", coordinates: pts[0] },
          properties: { ...baseProps, radius: radius, note: "circle stored as its center point with the radius attribute; no polygon approximation was generated" },
        });
      } else if (ent.type === "TEXT" || ent.type === "MTEXT") {
        const pts = pairsToPoints(ent.groups);
        const t = groupVal(ent.groups, 1) ?? "";
        if (!pts.length || !t.trim()) {
          skipped[ent.type] = (skipped[ent.type] ?? 0) + 1;
          continue;
        }
        features.push({ type: "Feature", geometry: { type: "Point", coordinates: pts[0] }, properties: { ...baseProps, text: t } });
      } else {
        skipped[ent.type] = (skipped[ent.type] ?? 0) + 1;
      }
    } catch (e) {
      skipped[`${ent.type} (error: ${(e as Error).message})`] = (skipped[`${ent.type} (error: ${(e as Error).message})`] ?? 0) + 1;
    }
  }
  if (!features.length) {
    const kinds = Object.entries(skipped).map(([k, v]) => `${k} x${v}`).join(", ");
    throw new Error(`DXF entities produced zero importable features. Entities seen: ${kinds || entities.map((e) => e.type).join(", ")}. Supported types: LINE, LWPOLYLINE, POLYLINE, POINT, CIRCLE, TEXT, MTEXT`);
  }
  const counts = { point: 0, line: 0, polygon: 0 };
  let bbox: [number, number, number, number] | null = null;
  for (const f of features as { geometry: Geom }[]) {
    bumpType(f.geometry.type, counts);
    bbox = trackBboxLenient(f.geometry.coordinates, bbox);
  }
  const inWgs84 = bbox ? bbox[0] >= -180 && bbox[1] >= -90 && bbox[2] <= 180 && bbox[3] <= 90 : false;
  if (features.length > 50000) throw new Error(`DXF has ${features.length} importable features; the limit is 50000`);
  return {
    geojson: { type: "FeatureCollection", features },
    featureCount: features.length,
    pointCount: counts.point,
    lineCount: counts.line,
    polygonCount: counts.polygon,
    bbox,
    meta: {
      source: "dxf",
      entitiesSeen: entities.length,
      skippedEntities: skipped,
      ...(brokenPolylines ? { brokenPolylines } : {}),
      ...(notes.length ? { entityNotes: notes.slice(0, 10) } : {}),
      crsNote: inWgs84
        ? "DXF files carry no CRS; all coordinates fall inside WGS84 lon/lat range so the layer renders on the basemap as-is"
        : "DXF files carry no CRS and these coordinates fall outside WGS84 lon/lat range (likely a local CAD grid or projected CRS); features are stored for geometry and attribute work but the map layer would sit off-view; reproject the drawing to WGS84 for map use",
    },
  };
}
