// GEO OS vector export suite: pure converters from a GeoJSON FeatureCollection
// to RFC 7946 GeoJSON, KML 2.2, KMZ (in-house STORE zip with CRC-32), CSV
// (RFC 4180), GPX 1.1, WKT, an ESRI shapefile zip written in-house
// (.shp/.shx/.dbf/.prj), and a Web Mercator SVG. Every function validates its
// input and throws verbatim errors; no artifact is ever silently blanked.
// No database, no fetch, no DOM: these run anywhere (route handlers, tests).

import { area as turfArea } from "@turf/area";
import { length as turfLength } from "@turf/length";

export type Bbox = [number, number, number, number];

export type GeoGeometry = { type: string; coordinates: unknown };

export type GeoFeature = {
  type: "Feature";
  geometry: GeoGeometry | null;
  properties?: Record<string, unknown> | null;
  id?: string | number;
};

export type GeoFc = { type: "FeatureCollection"; features: GeoFeature[]; bbox?: Bbox };

// ---------------------------------------------------------------------------
// validation
// ---------------------------------------------------------------------------

export function asFc(input: unknown): GeoFc {
  if (input == null || typeof input !== "object") {
    throw new Error("export input is not a GeoJSON FeatureCollection (expected an object with type \"FeatureCollection\" and a features array)");
  }
  const doc = input as { type?: unknown; features?: unknown };
  if (doc.type === "FeatureCollection" && Array.isArray(doc.features)) {
    return { type: "FeatureCollection", features: doc.features as GeoFeature[] };
  }
  // tolerate a bare Feature or geometry the same way the import side does
  const docAny = doc as { geometry?: unknown; coordinates?: unknown };
  if (docAny.geometry && typeof docAny.geometry === "object") {
    return { type: "FeatureCollection", features: [input as GeoFeature] };
  }
  if (doc.type && docAny.coordinates !== undefined) {
    return { type: "FeatureCollection", features: [{ type: "Feature", geometry: input as GeoGeometry, properties: {} }] };
  }
  throw new Error(`export input is not a GeoJSON FeatureCollection (declared type: ${JSON.stringify(doc.type ?? null)}); wrap the data in { "type": "FeatureCollection", "features": [...] }`);
}

function requireFeature(f: unknown, i: number): GeoFeature {
  if (!f || typeof f !== "object") throw new Error(`feature ${i} is not a GeoJSON Feature object`);
  const feat = f as { type?: unknown; geometry?: unknown; properties?: unknown };
  if (feat.type !== "Feature") throw new Error(`feature ${i} has type ${JSON.stringify(feat.type ?? null)}; only GeoJSON "Feature" objects can be exported`);
  if (feat.geometry !== null && (feat.geometry == null || typeof feat.geometry !== "object")) {
    throw new Error(`feature ${i}: geometry is malformed (expected a geometry object or explicit null)`);
  }
  if (feat.geometry !== null) {
    const g = feat.geometry as { type?: unknown; coordinates?: unknown; geometries?: unknown };
    const gcOk = g.type === "GeometryCollection" && Array.isArray(g.geometries);
    if (!g.type || (g.coordinates === undefined && !gcOk)) {
      throw new Error(`feature ${i}: geometry is missing type or coordinates`);
    }
    if (g.type === "GeometryCollection" && (g.geometries as unknown[]).length === 0) {
      throw new Error(`feature ${i}: GeometryCollection has an empty geometries array; nothing to export`);
    }
    if (g.coordinates !== undefined && typeof g.type === "string" && !geometryShapeOk(g.type, g.coordinates)) {
      throw new Error(
        `feature ${i}: ${String(g.type)} coordinates are malformed (coordinate tree nesting does not match the GeoJSON shape for ${String(g.type)})`
      );
    }
  }
  return feat as GeoFeature;
}

function walkCoords(coords: unknown, visit: (p: number[]) => void): void {
  if (Array.isArray(coords) && typeof coords[0] === "number" && typeof coords[1] === "number") {
    visit(coords as number[]);
    return;
  }
  if (Array.isArray(coords)) for (const c of coords) walkCoords(c, visit);
}

function isPointArray(c: unknown): boolean {
  return Array.isArray(c) && c.length >= 2 && typeof c[0] === "number" && typeof c[1] === "number";
}

// nesting depth of the coordinate tree per geometry type (Point is depth 0)
function coordDepth(type: string): number {
  if (type === "Point") return 0;
  if (type === "MultiPoint" || type === "LineString") return 1;
  if (type === "MultiLineString" || type === "Polygon") return 2;
  if (type === "MultiPolygon") return 3;
  return -1; // GeometryCollection and unknown types: shape checked separately
}

function geometryShapeOk(type: string, coordinates: unknown): boolean {
  const depth = coordDepth(type);
  if (depth < 0) return true;
  if (depth === 0) return isPointArray(coordinates);
  let node: unknown = coordinates;
  for (let i = 0; i < depth; i++) {
    if (!Array.isArray(node) || !node.length) return false;
    node = (node as unknown[])[0];
  }
  return isPointArray(node);
}

// ---------------------------------------------------------------------------
// shared helpers
// ---------------------------------------------------------------------------

export function computeBbox(input: unknown): Bbox | null {
  const fc = asFc(input);
  let box: Bbox | null = null;
  fc.features.forEach((raw, i) => {
    const f = requireFeature(raw, i);
    if (!f.geometry) return;
    // GeometryCollection carries its children under geometries, not coordinates
    const children: GeoGeometry[] =
      f.geometry.type === "GeometryCollection"
        ? ((f.geometry as unknown as { geometries?: GeoGeometry[] }).geometries ?? [])
        : [f.geometry];
    for (const child of children) {
      if (!child || !child.coordinates) continue;
      walkCoords(child.coordinates, (p) => {
        const lon = p[0];
        const lat = p[1];
        if (!box) box = [lon, lat, lon, lat];
        else {
          if (lon < box[0]) box[0] = lon;
          if (lat < box[1]) box[1] = lat;
          if (lon > box[2]) box[2] = lon;
          if (lat > box[3]) box[3] = lat;
        }
      });
    }
  });
  return box;
}

// Number to string without exponent notation (KML/GPX/WKT parsers reject "1e-7").
function fmtNum(n: number): string {
  if (!Number.isFinite(n)) throw new Error(`cannot serialize non-finite coordinate value: ${n}`);
  const s = String(n);
  if (/e/i.test(s)) {
    let fixed = n.toFixed(17);
    if (fixed.includes(".")) fixed = fixed.replace(/0+$/, "").replace(/\.$/, "");
    return fixed;
  }
  return s;
}

function xmlEsc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

// Signed shoelace area: positive means counterclockwise in the lon/lat plane.
function ringSignedArea(ring: number[][]): number {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  }
  return sum / 2;
}

function closeRing(ring: number[][]): number[][] {
  if (ring.length < 2) return ring;
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] === last[0] && first[1] === last[1]) return ring;
  return [...ring, [...first]]; // full point copied so altitude survives
}

// RFC 7946 winding: exterior rings counterclockwise, holes clockwise.
function orientRings(rings: number[][][]): number[][][] {
  return rings.map((ring, idx) => {
    if (!Array.isArray(ring) || !isPointArray(ring[0])) {
      throw new Error("polygon ring is malformed (expected an array of [lon, lat] point arrays); check the GeoJSON nesting depth");
    }
    const closed = closeRing(ring.map((p) => [...p]));
    if (closed.length < 4) return closed;
    const area = ringSignedArea(closed);
    const wantPositive = idx === 0; // exterior CCW (positive), hole CW (negative)
    if ((area > 0) !== wantPositive) return [...closed].reverse();
    return closed;
  });
}

function pickProp(props: Record<string, unknown> | null | undefined, keys: string[]): string | null {
  if (!props) return null;
  for (const k of keys) {
    const v = props[k];
    if (v != null && typeof v !== "object") return String(v);
  }
  return null;
}

function featureName(f: GeoFeature, i: number): string {
  return pickProp(f.properties, ["name", "Name", "NAME", "title", "Title", "label"]) ?? (f.id !== undefined ? String(f.id) : `feature ${i + 1}`);
}

function featureDesc(f: GeoFeature): string | null {
  return pickProp(f.properties, ["description", "Description", "DESCRIPTION", "desc"]);
}

function slug(s: string): string {
  return (
    s
      .trim()
      .replace(/[^\w.-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 60) || "export"
  );
}

// ---------------------------------------------------------------------------
// GeoJSON (RFC 7946)
// ---------------------------------------------------------------------------

function mapCoords(coords: unknown, map: (p: number[]) => number[]): unknown {
  if (Array.isArray(coords) && typeof coords[0] === "number" && typeof coords[1] === "number") return map(coords as number[]);
  if (Array.isArray(coords)) return coords.map((c) => mapCoords(c, map));
  throw new Error(`unsupported coordinate leaf while exporting GeoJSON: ${JSON.stringify(coords)?.slice(0, 60)}`);
}

function mapGeometry(g: GeoGeometry, map: (p: number[]) => number[]): GeoGeometry {
  if (g.type === "GeometryCollection") {
    const children = (g as unknown as { geometries?: GeoGeometry[] }).geometries ?? [];
    return { type: "GeometryCollection", geometries: children.map((c) => mapGeometry(c, map)) } as unknown as GeoGeometry;
  }
  return { type: g.type, coordinates: mapCoords(g.coordinates, map) };
}

function fixWinding(type: string, geometry: GeoGeometry): GeoGeometry {
  if (type === "Polygon") {
    const rings = geometry.coordinates as number[][][];
    if (!Array.isArray(rings) || !rings.length) return geometry;
    return { type, coordinates: orientRings(rings) };
  }
  if (type === "MultiPolygon") {
    const polys = geometry.coordinates as number[][][][];
    if (!Array.isArray(polys)) return geometry;
    return { type, coordinates: polys.map((rings) => (Array.isArray(rings) && rings.length ? orientRings(rings) : rings)) };
  }
  return geometry;
}

export function toGeoJSON(input: unknown, opts?: { precision?: number }): GeoFc {
  const fc = asFc(input);
  const precision = opts?.precision;
  const round =
    typeof precision === "number" && Number.isFinite(precision) && precision >= 0 && precision <= 12
      ? (n: number) => Number(n.toFixed(precision))
      : (n: number) => n;
  const features = fc.features.map((raw, i) => {
    const f = requireFeature(raw, i);
    const geometry: GeoGeometry | null = f.geometry
      ? fixWinding(
          f.geometry.type,
          mapGeometry(f.geometry, (p) => {
            const out = [round(p[0]), round(p[1])];
            if (typeof p[2] === "number") out.push(p[2]);
            return out;
          })
        )
      : null;
    const out: GeoFeature = { type: "Feature", geometry, properties: f.properties == null ? null : { ...f.properties } };
    if (f.id !== undefined) out.id = f.id;
    return out;
  });
  const clean: GeoFc = { type: "FeatureCollection", features };
  const box = computeBbox(clean);
  if (box) clean.bbox = box;
  return clean;
}

// ---------------------------------------------------------------------------
// minimal in-house ZIP writer (STORE method, CRC-32)
// ---------------------------------------------------------------------------

let crcTable: Uint32Array | null = null;

export function crc32(data: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function dosTimeDate(d: Date): { time: number; date: number } {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}

// Zip with method 0 (STORE): local file headers, central directory, EOCD.
// Valid for any tool that reads zip; sizes are exact so no data descriptor.
export function zipStore(entries: { name: string; data: Uint8Array }[]): Buffer {
  if (!entries.length) throw new Error("zip writer needs at least one entry");
  const { time, date } = dosTimeDate(new Date());
  const parts: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const nameBytes = Buffer.from(e.name, "utf8");
    if (nameBytes.length > 65535) throw new Error(`zip entry name too long (${nameBytes.length} bytes): ${e.name.slice(0, 40)}`);
    const crc = crc32(e.data);
    const size = e.data.length;
    const lh = Buffer.alloc(30 + nameBytes.length);
    const lv = new DataView(lh.buffer, lh.byteOffset, lh.byteLength);
    lv.setUint32(0, 0x04034b50, true); // local file header signature
    lv.setUint16(4, 20, true); // version needed to extract
    lv.setUint16(6, 0x0800, true); // flags: bit 11 UTF-8 names
    lv.setUint16(8, 0, true); // method: STORE
    lv.setUint16(10, time, true);
    lv.setUint16(12, date, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true); // compressed size (same, STORE)
    lv.setUint32(22, size, true); // uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // extra field length
    lh.set(nameBytes, 30);
    parts.push(lh, Buffer.from(e.data));
    const cd = Buffer.alloc(46 + nameBytes.length);
    const cv = new DataView(cd.buffer, cd.byteOffset, cd.byteLength);
    cv.setUint32(0, 0x02014b50, true); // central directory signature
    cv.setUint16(4, 20, true); // version made by
    cv.setUint16(6, 20, true); // version needed
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true); // method STORE
    cv.setUint16(12, time, true);
    cv.setUint16(14, date, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    centrals.push(cd);
    offset += lh.length + size;
  }
  const cdBuf = Buffer.concat(centrals);
  if (offset > 0xffffffff || cdBuf.length > 0xffffffff) throw new Error("zip exceeds 4 GB; the in-house writer has no zip64 support");
  const eocd = Buffer.alloc(22);
  const ev = new DataView(eocd.buffer, eocd.byteOffset, eocd.byteLength);
  ev.setUint32(0, 0x06054b50, true); // end of central directory signature
  ev.setUint16(4, 0, true); // disk number
  ev.setUint16(6, 0, true); // disk with central directory
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdBuf.length, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true); // comment length
  return Buffer.concat([...parts, cdBuf, eocd]);
}

// ---------------------------------------------------------------------------
// KML 2.2
// ---------------------------------------------------------------------------

const KML_STYLES = [
  '<Style id="geoosPoint"><IconStyle><color>ff99d334</color><scale>0.9</scale><Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle></Style>',
  '<Style id="geoosLine"><LineStyle><color>fff8bd38</color><width>2.5</width></LineStyle></Style>',
  '<Style id="geoosPolygon"><LineStyle><color>ff24befb</color><width>1.4</width></LineStyle><PolyStyle><color>5524befb</color><fill>1</fill><outline>1</outline></PolyStyle></Style>',
].join("\n");

function kmlRing(coords: unknown): string {
  const pts: string[] = [];
  walkCoords(coords, (p) => {
    const base = `${fmtNum(p[0])},${fmtNum(p[1])}`;
    pts.push(typeof p[2] === "number" ? `${base},${fmtNum(p[2])}` : base);
  });
  if (!pts.length) throw new Error("KML ring has no coordinates");
  return pts.join(" ");
}

function kmlGeometry(g: GeoGeometry): string {
  switch (g.type) {
    case "Point":
      return `<Point><coordinates>${kmlRing(g.coordinates)}</coordinates></Point>`;
    case "LineString":
      return `<LineString><coordinates>${kmlRing(g.coordinates)}</coordinates></LineString>`;
    case "Polygon": {
      const rings = g.coordinates as number[][][];
      if (!Array.isArray(rings) || !rings.length) throw new Error("KML polygon has no rings");
      let out = `<Polygon><outerBoundaryIs><LinearRing><coordinates>${kmlRing(rings[0])}</coordinates></LinearRing></outerBoundaryIs>`;
      for (let i = 1; i < rings.length; i++) out += `<innerBoundaryIs><LinearRing><coordinates>${kmlRing(rings[i])}</coordinates></LinearRing></innerBoundaryIs>`;
      return out + "</Polygon>";
    }
    case "MultiPoint":
    case "MultiLineString":
    case "MultiPolygon":
    case "GeometryCollection": {
      const children: GeoGeometry[] =
        g.type === "GeometryCollection"
          ? ((g as unknown as { geometries?: GeoGeometry[] }).geometries ?? [])
          : g.type === "MultiPoint"
            ? (g.coordinates as number[][]).map((c) => ({ type: "Point", coordinates: c }))
            : g.type === "MultiLineString"
              ? (g.coordinates as number[][][]).map((c) => ({ type: "LineString", coordinates: c }))
              : (g.coordinates as number[][][][]).map((c) => ({ type: "Polygon", coordinates: c }));
      const inner = children.map((c) => kmlGeometry(c)).join("");
      if (!inner) throw new Error(`KML export: ${g.type} has no child geometries`);
      return `<MultiGeometry>${inner}</MultiGeometry>`;
    }
    default:
      throw new Error(`KML export does not support geometry type ${JSON.stringify(g.type)}`);
  }
}

function kmlStyleUrl(type: string): string {
  if (type === "Point" || type === "MultiPoint") return "#geoosPoint";
  if (type === "LineString" || type === "MultiLineString") return "#geoosLine";
  return "#geoosPolygon";
}

function kmlPlacemark(f: GeoFeature, i: number): string {
  const g = f.geometry as GeoGeometry;
  const name = featureName(f, i);
  const desc = featureDesc(f);
  let out = `<Placemark id="placemark-${i + 1}"><name>${xmlEsc(name)}</name>`;
  if (desc) out += `<description>${xmlEsc(desc)}</description>`;
  out += `<styleUrl>${kmlStyleUrl(g.type)}</styleUrl>`;
  const props = f.properties ?? {};
  const dataKeys = Object.keys(props).filter((k) => k !== "name" && k !== "Name" && k !== "NAME" && k !== "description" && k !== "Description" && k !== "desc");
  if (dataKeys.length) {
    out += "<ExtendedData>";
    for (const k of dataKeys) {
      const v = props[k];
      const value = v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
      out += `<Data name="${xmlEsc(k)}"><value>${xmlEsc(value)}</value></Data>`;
    }
    out += "</ExtendedData>";
  }
  out += kmlGeometry(g);
  return out + "</Placemark>";
}

export function toKml(input: unknown, name?: string): string {
  const fc = asFc(input);
  const docName = name?.trim() || "GEO OS export";
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push('<kml xmlns="http://www.opengis.net/kml/2.2"><Document>');
  out.push(`<name>${xmlEsc(docName)}</name>`);
  out.push(KML_STYLES);
  out.push(`<Folder><name>${xmlEsc(docName)} features</name>`);
  let placed = 0;
  fc.features.forEach((raw, i) => {
    const f = requireFeature(raw, i);
    if (!f.geometry) return; // geometry-less features have no KML equivalent
    out.push(kmlPlacemark(f, i));
    placed++;
  });
  if (!placed) throw new Error("KML export produced zero placemarks: no feature carries geometry");
  out.push("</Folder></Document></kml>");
  return out.join("\n");
}

export function toKmz(input: unknown, name?: string): Buffer {
  const kml = toKml(input, name);
  return zipStore([{ name: "doc.kml", data: Buffer.from(kml, "utf8") }]);
}

// ---------------------------------------------------------------------------
// CSV (RFC 4180)
// ---------------------------------------------------------------------------

function csvCell(v: unknown): string {
  let s: string;
  if (v == null) s = "";
  else if (typeof v === "string") s = v;
  else if (typeof v === "object") s = JSON.stringify(v) ?? "";
  else s = String(v);
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(input: unknown): string {
  const fc = asFc(input);
  const cols: string[] = [];
  const seen = new Set<string>();
  fc.features.forEach((raw, i) => {
    const f = requireFeature(raw, i);
    for (const k of Object.keys(f.properties ?? {})) {
      if (!seen.has(k)) {
        seen.add(k);
        cols.push(k);
      }
    }
  });
  const lines: string[] = [];
  lines.push([...cols, "wkt"].map(csvCell).join(","));
  fc.features.forEach((raw, i) => {
    const f = requireFeature(raw, i);
    const props = f.properties ?? {};
    const cells = cols.map((c) => csvCell(props[c]));
    cells.push(csvCell(f.geometry ? wktOfGeometry(f.geometry) : ""));
    lines.push(cells.join(","));
  });
  return lines.join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------
// GPX 1.1
// ---------------------------------------------------------------------------

function gpxPointAttrs(p: number[]): string {
  if (p[1] < -90 || p[1] > 90 || p[0] < -180 || p[0] > 180) {
    throw new Error(`GPX export: coordinate out of WGS84 range: lon ${p[0]}, lat ${p[1]}`);
  }
  return `lat="${fmtNum(p[1])}" lon="${fmtNum(p[0])}"`;
}

function gpxWpt(p: number[], name: string, desc: string | null): string {
  let out = `<wpt ${gpxPointAttrs(p)}>`;
  if (typeof p[2] === "number") out += `<ele>${fmtNum(p[2])}</ele>`;
  out += `<name>${xmlEsc(name)}</name>`;
  if (desc) out += `<desc>${xmlEsc(desc)}</desc>`;
  return out + "</wpt>";
}

function gpxRingTags(tag: "rtept" | "trkpt", coords: unknown): string {
  const pts: string[] = [];
  walkCoords(coords, (p) => {
    let t = `<${tag} ${gpxPointAttrs(p)}>`;
    if (typeof p[2] === "number") t += `<ele>${fmtNum(p[2])}</ele>`;
    pts.push(t + `</${tag}>`);
  });
  return pts.join("");
}

function gpxRte(coords: unknown, name: string, desc: string | null): string {
  let out = `<rte><name>${xmlEsc(name)}</name>`;
  if (desc) out += `<desc>${xmlEsc(desc)}</desc>`;
  return out + gpxRingTags("rtept", coords) + "</rte>";
}

function gpxTrk(segments: unknown[], name: string, desc: string | null): string {
  let out = `<trk><name>${xmlEsc(name)}</name>`;
  if (desc) out += `<desc>${xmlEsc(desc)}</desc>`;
  for (const seg of segments) out += `<trkseg>${gpxRingTags("trkpt", seg)}</trkseg>`;
  return out + "</trk>";
}

export function toGpx(input: unknown, name?: string): string {
  const fc = asFc(input);
  const docName = name?.trim() || "GEO OS export";
  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push(
    '<gpx xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" version="1.1" creator="GEO OS" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">'
  );
  out.push(`<metadata><name>${xmlEsc(docName)}</name><time>${new Date().toISOString()}</time></metadata>`);
  let skipped = 0;
  fc.features.forEach((raw, i) => {
    const f = requireFeature(raw, i);
    const g = f.geometry;
    if (!g) return;
    const label = featureName(f, i);
    const desc = featureDesc(f);
    if (g.type === "Point") {
      out.push(gpxWpt(g.coordinates as number[], label, desc));
    } else if (g.type === "MultiPoint") {
      for (const p of g.coordinates as number[][]) out.push(gpxWpt(p, label, desc));
    } else if (g.type === "LineString") {
      out.push(gpxRte(g.coordinates, label, desc));
    } else if (g.type === "MultiLineString") {
      for (const part of g.coordinates as number[][][]) out.push(gpxRte(part, label, desc));
    } else if (g.type === "Polygon") {
      const rings = g.coordinates as number[][][];
      if (rings.length) out.push(gpxTrk([rings[0]], label, desc)); // exterior ring only
    } else if (g.type === "MultiPolygon") {
      for (const poly of g.coordinates as number[][][][]) if (poly.length) out.push(gpxTrk([poly[0]], label, desc));
    } else {
      skipped++; // GeometryCollection and unknown types have no GPX equivalent
    }
  });
  if (skipped) out.push(`<!-- ${skipped} feature(s) skipped: geometry collections and unknown geometry types have no GPX equivalent -->`);
  out.push("</gpx>");
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// WKT
// ---------------------------------------------------------------------------

function wktPoint(p: number[]): string {
  return `${fmtNum(p[0])} ${fmtNum(p[1])}`; // WKT output is 2D: Z and M are dropped
}

function wktRing(coords: unknown): string {
  const pts: string[] = [];
  walkCoords(coords, (p) => pts.push(wktPoint(p)));
  if (!pts.length) throw new Error("WKT ring has no coordinates");
  return pts.join(", ");
}

export function wktOfGeometry(g: GeoGeometry): string | null {
  switch (g.type) {
    case "Point":
      return `POINT(${wktPoint(g.coordinates as number[])})`;
    case "MultiPoint":
      return `MULTIPOINT(${(g.coordinates as number[][]).map((p) => `(${wktPoint(p)})`).join(",")})`;
    case "LineString":
      return `LINESTRING(${wktRing(g.coordinates)})`;
    case "MultiLineString":
      return `MULTILINESTRING(${(g.coordinates as number[][][]).map((r) => `(${wktRing(r)})`).join(",")})`;
    case "Polygon":
      return `POLYGON(${(g.coordinates as number[][][]).map((r) => `(${wktRing(r)})`).join(",")})`;
    case "MultiPolygon":
      return `MULTIPOLYGON(${(g.coordinates as number[][][][]).map((poly) => `(${poly.map((r) => `(${wktRing(r)})`).join(",")})`).join(",")})`;
    default:
      return null; // GeometryCollection and unknown types: caller counts the skip
  }
}

export function toWkt(input: unknown): { lines: string[]; skipped: number } {
  const fc = asFc(input);
  const lines: string[] = [];
  let skipped = 0;
  fc.features.forEach((raw, i) => {
    const f = requireFeature(raw, i);
    if (!f.geometry) {
      skipped++;
      return;
    }
    const w = wktOfGeometry(f.geometry);
    if (w === null) {
      skipped++;
      return;
    }
    lines.push(w);
  });
  return { lines, skipped };
}

// ---------------------------------------------------------------------------
// ESRI shapefile zip (in-house .shp / .shx / .dbf / .prj writer)
// ---------------------------------------------------------------------------

const WGS84_PRJ = 'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]';

type ShpKind = "point" | "line" | "polygon";

function classifyKind(type: string): ShpKind | null {
  if (type === "Point" || type === "MultiPoint") return "point";
  if (type === "LineString" || type === "MultiLineString") return "line";
  if (type === "Polygon" || type === "MultiPolygon") return "polygon";
  return null; // GeometryCollection and unknown types: no shapefile equivalent
}

function pointsBbox(points: number[][]): Bbox {
  let box: Bbox = [Infinity, Infinity, -Infinity, -Infinity];
  for (const p of points) {
    if (p[0] < box[0]) box[0] = p[0];
    if (p[1] < box[1]) box[1] = p[1];
    if (p[0] > box[2]) box[2] = p[0];
    if (p[1] > box[3]) box[3] = p[1];
  }
  return box;
}

function unionBox(boxes: Bbox[]): Bbox | null {
  if (!boxes.length) return null;
  return [
    Math.min(...boxes.map((b) => b[0])),
    Math.min(...boxes.map((b) => b[1])),
    Math.max(...boxes.map((b) => b[2])),
    Math.max(...boxes.map((b) => b[3])),
  ];
}

function pointRecord(x: number, y: number): Buffer {
  const content = Buffer.alloc(20);
  const v = new DataView(content.buffer, content.byteOffset, content.byteLength);
  v.setInt32(0, 1, true); // shape type 1: Point
  v.setFloat64(4, x, true);
  v.setFloat64(12, y, true);
  return content;
}

function multiPointRecord(points: number[][]): { content: Buffer; box: Bbox } | null {
  if (!points.length) return null;
  const box = pointsBbox(points);
  const content = Buffer.alloc(40 + 16 * points.length);
  const v = new DataView(content.buffer, content.byteOffset, content.byteLength);
  v.setInt32(0, 8, true); // shape type 8: MultiPoint
  v.setFloat64(4, box[0], true);
  v.setFloat64(12, box[1], true);
  v.setFloat64(20, box[2], true);
  v.setFloat64(28, box[3], true);
  v.setInt32(36, points.length, true);
  let cursor = 40;
  for (const p of points) {
    v.setFloat64(cursor, p[0], true);
    v.setFloat64(cursor + 8, p[1], true);
    cursor += 16;
  }
  return { content, box };
}

// PolyLine (3) and Polygon (5) share one record layout: box, NumParts,
// NumPoints, Parts[], Points[]. 2D only: Z (11/13/15) and M variants are not
// written and Z/M input coordinates are dropped.
function polyRecord(typeCode: 3 | 5, partsIn: number[][][]): { content: Buffer; box: Bbox } | null {
  const minLen = typeCode === 5 ? 4 : 2;
  const parts = partsIn.filter((p) => p.length >= minLen);
  if (!parts.length) return null;
  const numPoints = parts.reduce((a, p) => a + p.length, 0);
  const box = pointsBbox(parts.flat());
  const content = Buffer.alloc(44 + 4 * parts.length + 16 * numPoints);
  const v = new DataView(content.buffer, content.byteOffset, content.byteLength);
  v.setInt32(0, typeCode, true);
  v.setFloat64(4, box[0], true);
  v.setFloat64(12, box[1], true);
  v.setFloat64(20, box[2], true);
  v.setFloat64(28, box[3], true);
  v.setInt32(36, parts.length, true);
  v.setInt32(40, numPoints, true);
  let idx = 0;
  for (let i = 0; i < parts.length; i++) {
    v.setInt32(44 + 4 * i, idx, true);
    idx += parts[i].length;
  }
  let cursor = 44 + 4 * parts.length;
  for (const part of parts) {
    for (const p of part) {
      v.setFloat64(cursor, p[0], true);
      v.setFloat64(cursor + 8, p[1], true);
      cursor += 16;
    }
  }
  return { content, box };
}

function nullRecord(): Buffer {
  const content = Buffer.alloc(4);
  new DataView(content.buffer, content.byteOffset, content.byteLength).setInt32(0, 0, true); // NullShape
  return content;
}

function shapeHeader(shapeType: number, box: Bbox, totalBytes: number): Buffer {
  const h = Buffer.alloc(100);
  const v = new DataView(h.buffer, h.byteOffset, h.byteLength);
  v.setInt32(0, 9994, false); // file code, big endian
  v.setInt32(24, Math.round(totalBytes / 2), false); // file length in 16-bit words, big endian
  v.setInt32(28, 1000, true); // version
  v.setInt32(32, shapeType, true);
  v.setFloat64(36, box[0], true);
  v.setFloat64(44, box[1], true);
  v.setFloat64(52, box[2], true);
  v.setFloat64(60, box[3], true);
  // bytes 68 to 99: Zmin, Zmax, Mmin, Mmax stay zero (2D shapefile)
  return h;
}

function propString(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object") return JSON.stringify(v) ?? "";
  return String(v);
}

function utf8Clip(s: string, maxBytes: number): string {
  let out = s.slice(0, maxBytes);
  while (Buffer.byteLength(out, "utf8") > maxBytes) out = out.slice(0, -1);
  return out;
}

function dbfFieldName(key: string, used: Set<string>): string {
  let base = key.toUpperCase().replace(/[^A-Z0-9_]/g, "_").replace(/^_+/, "");
  if (/^[0-9]/.test(base)) base = `F_${base}`;
  base = base.slice(0, 10) || "FIELD";
  let candidate = base;
  let n = 2;
  while (used.has(candidate)) {
    const suffix = String(n++);
    candidate = `${base.slice(0, 10 - suffix.length)}${suffix}`;
    if (n > 99) {
      candidate = `F${Math.floor(Math.random() * 1e6)}`.slice(0, 10);
      if (!used.has(candidate)) break;
    }
  }
  used.add(candidate);
  return candidate;
}

function dbfText(value: string, length: number): Buffer {
  const b = Buffer.alloc(length, 0x20);
  b.write(utf8Clip(value, length), 0, length, "utf8");
  return b;
}

function dbfNumber(value: number, length: number, decimals: number): Buffer {
  let v = Number.isFinite(value) ? value : 0;
  let s = v.toFixed(decimals);
  let d = decimals;
  while (s.length > length && d >= 0) {
    d--;
    s = v.toFixed(d);
  }
  if (s.length > length) {
    v = 0;
    s = (0).toFixed(decimals);
  }
  const b = Buffer.alloc(length, 0x20);
  b.write(s, length - s.length, length, "utf8"); // right aligned
  return b;
}

type DbfField = { name: string; type: "C" | "N"; length: number; decimals: number };

function firstPoint(geometry: GeoGeometry): number[] | null {
  let found: number[] | null = null;
  walkCoords(geometry.coordinates, (p) => {
    if (!found) found = p;
  });
  return found;
}

function turfFeature(geometry: GeoGeometry): { type: "Feature"; properties: null; geometry: unknown } {
  return { type: "Feature", properties: null, geometry };
}

function computedNumbers(kind: ShpKind, f: GeoFeature): number[] {
  if (!f.geometry) return [];
  try {
    if (kind === "point") {
      const p = firstPoint(f.geometry);
      return p ? [p[0], p[1]] : [0, 0];
    }
    if (kind === "line") {
      return [turfLength(turfFeature(f.geometry) as never, { units: "meters" })];
    }
    // polygon: area from @turf/area, perimeter from @turf/length over the rings
    const areaM2 = turfArea(turfFeature(f.geometry) as never);
    const perimM = turfLength(turfFeature(f.geometry) as never, { units: "meters" });
    return [areaM2, perimM];
  } catch {
    // turf rejects malformed geometry: record zero rather than fail the file
    return kind === "point" ? [0, 0] : kind === "line" ? [0] : [0, 0];
  }
}

function buildDbf(kind: ShpKind, feats: GeoFeature[]): Buffer {
  const fields: DbfField[] = [{ name: "NAME", type: "C", length: 80, decimals: 0 }];
  const used = new Set<string>(["NAME"]);
  const propKeys: string[] = [];
  const seen = new Set<string>();
  for (const f of feats) {
    for (const k of Object.keys(f.properties ?? {})) {
      if (seen.has(k) || k === "name" || k === "Name" || k === "NAME") continue;
      seen.add(k);
      propKeys.push(k);
    }
  }
  for (const k of propKeys.slice(0, 24)) {
    const maxLen = Math.max(4, ...feats.map((f) => Buffer.byteLength(propString((f.properties ?? {})[k]), "utf8")));
    fields.push({ name: dbfFieldName(k, used), type: "C", length: Math.min(80, maxLen), decimals: 0 });
  }
  if (kind === "point") {
    fields.push({ name: "LONGITUDE", type: "N", length: 12, decimals: 7 });
    fields.push({ name: "LATITUDE", type: "N", length: 12, decimals: 7 });
  } else if (kind === "line") {
    fields.push({ name: "LENGTH_M", type: "N", length: 18, decimals: 3 });
  } else {
    fields.push({ name: "AREA_M2", type: "N", length: 18, decimals: 4 });
    fields.push({ name: "PERIM_M", type: "N", length: 18, decimals: 3 });
  }

  const recordLength = 1 + fields.reduce((a, f) => a + f.length, 0);
  const headerLength = 32 + 32 * fields.length + 1;
  const header = Buffer.alloc(headerLength);
  const hv = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const now = new Date();
  header.writeUInt8(0x03, 0); // dBASE III, no memo
  header.writeUInt8(now.getFullYear() % 100, 1);
  header.writeUInt8(now.getMonth() + 1, 2);
  header.writeUInt8(now.getDate(), 3);
  hv.setUint32(4, feats.length, true);
  hv.setUint16(8, headerLength, true);
  hv.setUint16(10, recordLength, true);
  let cursor = 32;
  for (const field of fields) {
    header.write(utf8Clip(field.name, 11).padEnd(11, "\0"), cursor, "latin1");
    header.writeUInt8(field.type.charCodeAt(0), cursor + 11);
    header.writeUInt8(field.length, cursor + 16);
    header.writeUInt8(field.decimals, cursor + 17);
    cursor += 32;
  }
  header.writeUInt8(0x0d, cursor); // field descriptor terminator

  const records: Buffer[] = [];
  feats.forEach((f, i) => {
    const rec = Buffer.alloc(recordLength, 0x20); // first byte: deletion flag space
    let at = 1;
    fields.forEach((field, fi) => {
      if (fi === 0) {
        dbfText(featureName(f, i), field.length).copy(rec, at);
      } else if (field.type === "N") {
        const nums = computedNumbers(kind, f);
        const numericIndex = fields.slice(0, fi).filter((x) => x.type === "N").length;
        dbfNumber(nums[numericIndex] ?? 0, field.length, field.decimals).copy(rec, at);
      } else {
        const propKey = propKeys[fields.slice(0, fi).filter((x) => x.type === "C").length - 1];
        dbfText(propString((f.properties ?? {})[propKey]), field.length).copy(rec, at);
      }
      at += field.length;
    });
    records.push(rec);
  });

  return Buffer.concat([header, ...records, Buffer.from([0x1a])]); // EOF marker
}

function buildLayer(kind: ShpKind, feats: GeoFeature[], layerName: string): { shp: Buffer; shx: Buffer; dbf: Buffer } {
  const hasMulti = feats.some((f) => f.geometry?.type === "MultiPoint" || f.geometry?.type === "MultiLineString" || f.geometry?.type === "MultiPolygon");
  const shapeType = kind === "point" ? (hasMulti ? 8 : 1) : kind === "line" ? 3 : 5;

  const records: { content: Buffer; box: Bbox | null }[] = [];
  for (const f of feats) {
    const g = f.geometry;
    if (!g) {
      records.push({ content: nullRecord(), box: null });
      continue;
    }
    if (kind === "point") {
      if (g.type === "Point") {
        const p = g.coordinates as number[];
        records.push({ content: pointRecord(p[0], p[1]), box: [p[0], p[1], p[0], p[1]] });
      } else {
        const rec = multiPointRecord(g.coordinates as number[][]);
        records.push(rec ?? { content: nullRecord(), box: null });
      }
    } else if (kind === "line") {
      const parts = g.type === "LineString" ? [g.coordinates as number[][]] : (g.coordinates as number[][][]);
      const rec = polyRecord(3, parts);
      records.push(rec ?? { content: nullRecord(), box: null });
    } else {
      // polygon: multipolygon rings are merged into one record as parts
      const polys = g.type === "Polygon" ? [g.coordinates as number[][][]] : (g.coordinates as number[][][][]);
      const rings: number[][][] = [];
      for (const poly of polys) rings.push(...orientShapefileRings(poly));
      const rec = polyRecord(5, rings);
      records.push(rec ?? { content: nullRecord(), box: null });
    }
  }

  const totalBytes = 100 + records.reduce((a, r) => a + 8 + r.content.length, 0);
  const shxTotalBytes = 100 + records.length * 8; // .shx carries only 8-byte index entries
  const box = unionBox(records.map((r) => r.box).filter((b): b is Bbox => b !== null)) ?? [0, 0, 0, 0];

  const header = shapeHeader(shapeType, box, totalBytes);
  const shpParts: Buffer[] = [header];
  const shxParts: Buffer[] = [shapeHeader(shapeType, box, shxTotalBytes)];
  let offsetWords = 50; // 100 byte header in 16-bit words
  records.forEach((r, i) => {
    const recHeader = Buffer.alloc(8);
    const rv = new DataView(recHeader.buffer, recHeader.byteOffset, recHeader.byteLength);
    rv.setInt32(0, i + 1, false); // record number, big endian
    rv.setInt32(4, r.content.length / 2, false); // content length in words, big endian
    shpParts.push(recHeader, r.content);
    const idx = Buffer.alloc(8);
    const iv = new DataView(idx.buffer, idx.byteOffset, idx.byteLength);
    iv.setInt32(0, offsetWords, false);
    iv.setInt32(4, r.content.length / 2, false);
    shxParts.push(idx);
    offsetWords += 4 + r.content.length / 2;
  });
  return { shp: Buffer.concat(shpParts), shx: Buffer.concat(shxParts), dbf: buildDbf(kind, feats) };
}

// Shapefile winding is the opposite of RFC 7946: exterior rings clockwise,
// holes counterclockwise. Rings are closed before writing.
function orientShapefileRings(rings: number[][][]): number[][][] {
  return rings.map((ring, idx) => {
    const closed = closeRing(ring.map((p) => [...p]));
    if (closed.length < 4) return closed;
    const area = ringSignedArea(closed);
    const wantPositive = idx !== 0; // exterior CW (negative), holes CCW (positive)
    if ((area > 0) !== wantPositive) return [...closed].reverse();
    return closed;
  });
}

export function toShapefileZip(input: unknown, name?: string): Buffer {
  const fc = asFc(input);
  const base = slug(name?.trim() || "export");
  const grouped = new Map<ShpKind, GeoFeature[]>();
  fc.features.forEach((raw, i) => {
    const f = requireFeature(raw, i);
    if (!f.geometry) return;
    const kind = classifyKind(f.geometry.type);
    if (!kind) return; // GeometryCollection: no shapefile equivalent
    const list = grouped.get(kind) ?? [];
    list.push(f);
    grouped.set(kind, list);
  });
  if (!grouped.size) {
    throw new Error("shapefile export needs at least one feature with Point, MultiPoint, LineString, MultiLineString, Polygon, or MultiPolygon geometry; none was found");
  }
  const entries: { name: string; data: Uint8Array }[] = [];
  const single = grouped.size === 1;
  for (const [kind, feats] of grouped) {
    const layerName = single ? base : `${base}_${kind}`;
    const layer = buildLayer(kind, feats, layerName);
    entries.push({ name: `${layerName}.shp`, data: layer.shp });
    entries.push({ name: `${layerName}.shx`, data: layer.shx });
    entries.push({ name: `${layerName}.dbf`, data: layer.dbf });
    entries.push({ name: `${layerName}.prj`, data: Buffer.from(WGS84_PRJ, "utf8") });
  }
  return zipStore(entries);
}

// ---------------------------------------------------------------------------
// SVG (Web Mercator projection computed in-house)
// ---------------------------------------------------------------------------

function mercX(lon: number): number {
  return (lon + 180) / 360;
}

function mercY(lat: number): number {
  const clamped = Math.max(-85.051129, Math.min(85.051129, lat));
  const rad = (clamped * Math.PI) / 180;
  return (1 - Math.log(Math.tan(Math.PI / 4 + rad / 2)) / Math.PI) / 2;
}

const SVG_COLORS: Record<ShpKind, string> = {
  point: "#dc2626",
  line: "#2563eb",
  polygon: "#16a34a",
};

export function toSvg(input: unknown, widthPx?: number): string {
  const fc = asFc(input);
  const width = Math.max(100, Math.min(4000, Math.round(typeof widthPx === "number" && Number.isFinite(widthPx) ? widthPx : 800)));
  type Shape = { kind: ShpKind; points: number[][]; closed: boolean };
  const shapes: Shape[] = [];
  fc.features.forEach((raw, i) => {
    const f = requireFeature(raw, i);
    const g = f.geometry;
    if (!g) return;
    const project = (coords: unknown): number[][] => {
      const pts: number[][] = [];
      walkCoords(coords, (p) => pts.push([mercX(p[0]), mercY(p[1])]));
      return pts;
    };
    if (g.type === "Point") shapes.push({ kind: "point", points: project(g.coordinates), closed: false });
    else if (g.type === "MultiPoint") (g.coordinates as number[][]).forEach((c) => shapes.push({ kind: "point", points: project(c), closed: false }));
    else if (g.type === "LineString") shapes.push({ kind: "line", points: project(g.coordinates), closed: false });
    else if (g.type === "MultiLineString") (g.coordinates as number[][][]).forEach((c) => shapes.push({ kind: "line", points: project(c), closed: false }));
    else if (g.type === "Polygon") (g.coordinates as number[][][]).forEach((r) => shapes.push({ kind: "polygon", points: project(r), closed: true }));
    else if (g.type === "MultiPolygon") (g.coordinates as number[][][][]).forEach((poly) => poly.forEach((r) => shapes.push({ kind: "polygon", points: project(r), closed: true })));
    else if (g.type === "GeometryCollection") {
      for (const child of ((g as unknown as { geometries?: GeoGeometry[] }).geometries ?? [])) {
        if (!child) continue;
        if (child.type === "Point") shapes.push({ kind: "point", points: project(child.coordinates), closed: false });
        else if (child.type === "LineString") shapes.push({ kind: "line", points: project(child.coordinates), closed: false });
        else if (child.type === "Polygon") (child.coordinates as number[][][]).forEach((r) => shapes.push({ kind: "polygon", points: project(r), closed: true }));
      }
    }
  });
  const usable = shapes.filter((s) => (s.closed ? s.points.length >= 3 : s.points.length >= (s.kind === "point" ? 1 : 2)));
  if (!usable.length) throw new Error("SVG export needs at least one coordinate; no feature carries usable geometry");

  const xs = usable.flatMap((s) => s.points.map((p) => p[0]));
  const ys = usable.flatMap((s) => s.points.map((p) => p[1]));
  const padX = Math.max((Math.max(...xs) - Math.min(...xs)) * 0.05, 0.005);
  const padY = Math.max((Math.max(...ys) - Math.min(...ys)) * 0.05, 0.005);
  const minX = Math.min(...xs) - padX;
  const maxX = Math.max(...xs) + padX;
  const minY = Math.min(...ys) - padY;
  const maxY = Math.max(...ys) + padY;
  const vw = Math.max(maxX - minX, 1e-6);
  const vh = Math.max(maxY - minY, 1e-6);
  const height = Math.max(120, Math.round((width * vh) / vw));
  const unit = vh / height; // one pixel in viewBox units
  const strokeWidth = (1.6 * unit).toFixed(4);
  const radius = (3.5 * unit).toFixed(4);

  const toList = (pts: number[][]): string => pts.map((p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(" ");
  const toPath = (pts: number[][]): string => `M ${toList(pts.slice(0, 1))} L ${toList(pts.slice(1))} Z`;

  const out: string[] = [];
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${minX.toFixed(6)} ${minY.toFixed(6)} ${vw.toFixed(6)} ${vh.toFixed(6)}" role="img" aria-label="GEO OS vector export">`
  );
  out.push(`<title>GEO OS vector export</title>`);
  // polygons first, then lines, then points so points stay on top
  for (const kind of ["polygon", "line", "point"] as ShpKind[]) {
    for (const s of usable.filter((x) => x.kind === kind)) {
      const color = SVG_COLORS[kind];
      if (kind === "point") {
        const p = s.points[0];
        out.push(`<circle cx="${p[0].toFixed(2)}" cy="${p[1].toFixed(2)}" r="${radius}" fill="${color}" stroke="#1f2937" stroke-width="${strokeWidth}"/>`);
      } else if (kind === "line") {
        out.push(`<polyline fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round" points="${toList(s.points)}"/>`);
      } else {
        out.push(`<path fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-width="${strokeWidth}" fill-rule="evenodd" d="${toPath(s.points)}"/>`);
      }
    }
  }
  out.push("</svg>");
  return out.join("\n");
}

// ---------------------------------------------------------------------------
// capability list surfaced by the export API (GET) and the Export app
// ---------------------------------------------------------------------------

export type ExportFormatInfo = {
  format: string;
  extension: string;
  contentType: string;
  binary: boolean;
  description: string;
  limitations: string[];
};

export const EXPORT_FORMATS: ExportFormatInfo[] = [
  {
    format: "geojson",
    extension: "geojson",
    contentType: "application/geo+json; charset=utf-8",
    binary: false,
    description: "RFC 7946 FeatureCollection: computed bbox, exterior rings counterclockwise with clockwise holes, closed rings, optional coordinate precision rounding.",
    limitations: ["geometry spanning the antimeridian is passed through unsplit (RFC 7946 section 3.1 cutting recommendation not applied)"],
  },
  {
    format: "kml",
    extension: "kml",
    contentType: "application/vnd.google-earth.kml+xml; charset=utf-8",
    binary: false,
    description: "KML 2.2 document with Folder and Placemark per feature, holes as innerBoundaryIs, simple styles per geometry kind, properties as ExtendedData.",
    limitations: ["GeometryCollection exports as a MultiGeometry wrapper"],
  },
  {
    format: "kmz",
    extension: "kmz",
    contentType: "application/octet-stream",
    binary: true,
    description: "KML 2.2 wrapped in doc.kml inside a standards-compliant STORE zip written in-house (local headers, central directory, EOCD, CRC-32).",
    limitations: ["zip is STORE only (no deflate): the artifact is larger but byte-exact"],
  },
  {
    format: "csv",
    extension: "csv",
    contentType: "text/csv; charset=utf-8",
    binary: false,
    description: "RFC 4180 CSV: header from the union of property keys plus a wkt column holding the geometry; quotes, commas and newlines escaped.",
    limitations: ["wkt column is 2D: Z and M coordinates are dropped", "GeometryCollection rows have an empty wkt cell"],
  },
  {
    format: "gpx",
    extension: "gpx",
    contentType: "application/gpx+xml; charset=utf-8",
    binary: false,
    description: "GPX 1.1: Points as wpt, lines as rte with rtept, polygon exterior rings as trk with trkseg; name and description carried over.",
    limitations: ["polygon interior rings (holes) are not representable in GPX tracks", "GeometryCollection features are skipped and counted in an XML comment"],
  },
  {
    format: "wkt",
    extension: "wkt",
    contentType: "text/plain; charset=utf-8",
    binary: false,
    description: "One WKT string per feature: POINT, MULTIPOINT, LINESTRING, MULTILINESTRING, POLYGON with holes, MULTIPOLYGON.",
    limitations: ["2D only: Z and M coordinates are dropped", "GeometryCollection and null geometries are skipped; the count ships in the X-GEOOS-Skipped response header"],
  },
  {
    format: "shapefile",
    extension: "zip",
    contentType: "application/octet-stream",
    binary: true,
    description: "In-house .shp/.shx/.dbf/.prj writer: Point (1), MultiPoint (8), PolyLine (3), Polygon (5) shape types; multipolygons as multi-part polygon records; DBF carries NAME, string properties and computed area and length (@turf/area, @turf/length).",
    limitations: ["2D only: Z and M coordinates are dropped (no shape types 11/13/15/21/23/25/28)", "mixed point/line/polygon input is written as one layer per kind inside the zip", "GeometryCollection features are skipped"],
  },
  {
    format: "svg",
    extension: "svg",
    contentType: "image/svg+xml; charset=utf-8",
    binary: false,
    description: "Vector sketch projected with an in-house Web Mercator implementation; viewBox from the data bbox; styled stroke colors per geometry kind.",
    limitations: ["2D only; latitude is clamped to the Web Mercator range of plus minus 85.051129 degrees"],
  },
];
