// GEO OS server-side ingestion: parse and validate GeoJSON, CSV (lat/lon
// columns or WKT geometry column), KML, KMZ, and zipped Shapefile into a
// normalized GeoJSON FeatureCollection. Every failure is returned verbatim,
// never silently blanked.
import Papa from "papaparse";
import { DOMParser } from "@xmldom/xmldom";
import { kml as kmlToGeojson } from "@tmcw/togeojson";
import * as fflate from "fflate";

export type IngestResult = {
  geojson: { type: "FeatureCollection"; features: unknown[] };
  featureCount: number;
  pointCount: number;
  lineCount: number;
  polygonCount: number;
  bbox: [number, number, number, number] | null;
  meta: Record<string, unknown>;
};

const MAX_FEATURES = 50000;

export function bumpType(geomType: string, counts: { point: number; line: number; polygon: number }) {
  if (geomType === "Point" || geomType === "MultiPoint") counts.point++;
  else if (geomType === "LineString" || geomType === "MultiLineString") counts.line++;
  else if (geomType === "Polygon" || geomType === "MultiPolygon") counts.polygon++;
}

export function trackBbox(coords: unknown, bbox: [number, number, number, number] | null): [number, number, number, number] | null {
  let b = bbox;
  const walk = (c: unknown) => {
    if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") {
      const [lon, lat] = c as [number, number];
      if (lat < -90 || lat > 90 || lon < -180 || lon > 180) throw new Error(`coordinate out of WGS84 range: lon ${lon}, lat ${lat}`);
      if (!b) b = [lon, lat, lon, lat];
      else {
        b[0] = Math.min(b[0], lon);
        b[1] = Math.min(b[1], lat);
        b[2] = Math.max(b[2], lon);
        b[3] = Math.max(b[3], lat);
      }
    } else if (Array.isArray(c)) c.forEach(walk);
  };
  walk(coords);
  return b;
}

function parseWkt(wkt: string): { type: string; coordinates: unknown } | null {
  const m = wkt.trim().match(/^(POINT|MULTIPOINT|LINESTRING|POLYGON|MULTILINESTRING|MULTIPOLYGON)\s*\(([\s\S]*)\)$/i);
  if (!m) return null;
  const type = m[1].toUpperCase();
  let body = m[2];
  if (type === "POINT") {
    const nums = body.split(",").map((s) => parseFloat(s.trim()));
    if (nums.length < 2 || nums.some((n) => Number.isNaN(n))) return null;
    return { type: "Point", coordinates: nums.slice(0, 2) };
  }
  if (type === "MULTIPOINT") {
    const pts = body.split(",").map((s) => s.trim().replace(/^\(/, "").replace(/\)$/, "")).map((s) => s.split(/\s+/).map(Number));
    return { type: "MultiPoint", coordinates: pts };
  }
  const rings = body.split(/\)\s*,\s*\(/);
  // keep it simple: LINESTRING and single-ring POLYGON
  const clean = (s: string) => s.replace(/[()]/g, "").trim();
  if (type === "LINESTRING" || type === "MULTILINESTRING") {
    const pts = clean(body).split(",").map((s) => s.split(/\s+/).map(Number));
    return { type: "LineString", coordinates: pts };
  }
  if (type === "POLYGON") {
    const ring = clean(body).split(",").map((s) => s.split(/\s+/).map(Number));
    return { type: "Polygon", coordinates: [ring] };
  }
  return null;
}

export function parseCsvToGeojson(text: string): IngestResult {
  const parsed = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true });
  if (parsed.errors.length) {
    const first = parsed.errors[0];
    throw new Error(`CSV parse error at row ${first.row ?? "?"}: ${first.message}`);
  }
  const rows = parsed.data;
  if (!rows.length) throw new Error("CSV has no data rows");
  const cols = Object.keys(rows[0]);
  const latCol = cols.find((c) => c.toLowerCase() === "lat" || c.toLowerCase() === "latitude" || c.toLowerCase() === "y");
  const lonCol = cols.find((c) => c.toLowerCase() === "lon" || c.toLowerCase() === "lng" || c.toLowerCase() === "longitude" || c.toLowerCase() === "x");
  const wktCol = cols.find((c) => c.toLowerCase() === "wkt" || c.toLowerCase() === "geometry" || c.toLowerCase() === "geom" || c.toLowerCase() === "the_geom");
  if (!wktCol && (!latCol || !lonCol)) {
    throw new Error(`CSV needs latitude/longitude columns (lat, lat/lon, lng, longitude, latitude, x, y) or a WKT/geometry column; found columns: ${cols.join(", ")}`);
  }
  const counts = { point: 0, line: 0, polygon: 0 };
  let bbox: [number, number, number, number] | null = null;
  const features: unknown[] = [];
  rows.forEach((row, i) => {
    let geom: { type: string; coordinates: unknown } | null = null;
    if (wktCol) {
      const raw = row[wktCol];
      if (raw) {
        geom = parseWkt(raw);
        if (!geom) throw new Error(`row ${i + 2}: unsupported WKT value: ${String(raw).slice(0, 80)}`);
      }
    } else {
      const lat = parseFloat(row[latCol as string]);
      const lon = parseFloat(row[lonCol as string]);
      if (Number.isNaN(lat) || Number.isNaN(lon)) {
        if (Object.values(row).every((v) => !v || !v.trim())) return; // skip fully blank rows
        throw new Error(`row ${i + 2}: cannot parse lat/lon from "${row[latCol as string]}", "${row[lonCol as string]}"`);
      }
      geom = { type: "Point", coordinates: [lon, lat] };
    }
    if (!geom) return;
    bbox = trackBbox(geom.coordinates, bbox);
    bumpType(geom.type, counts);
    const props: Record<string, string> = {};
    for (const c of cols) if (c !== wktCol && c !== latCol && c !== lonCol) props[c] = row[c] ?? "";
    features.push({ type: "Feature", geometry: geom, properties: props });
  });
  if (!features.length) throw new Error("CSV produced zero usable features");
  if (features.length > MAX_FEATURES) throw new Error(`CSV has ${features.length} features; the limit is ${MAX_FEATURES}`);
  return {
    geojson: { type: "FeatureCollection", features },
    featureCount: features.length,
    pointCount: counts.point,
    lineCount: counts.line,
    polygonCount: counts.polygon,
    bbox,
    meta: { columns: cols, latCol, lonCol, wktCol, rows: rows.length },
  };
}

export function parseGeojson(text: string): IngestResult {
  let doc: unknown;
  try {
    doc = JSON.parse(text);
  } catch (e) {
    throw new Error(`invalid JSON: ${(e as Error).message}`);
  }
  // tolerate a bare Feature or geometry by wrapping it
  let fc = doc as { type?: string; features?: unknown[]; geometry?: unknown; coordinates?: unknown };
  if (fc.type === "FeatureCollection" && Array.isArray(fc.features)) {
    // ok
  } else if (fc.type === "Feature") {
    fc = { type: "FeatureCollection", features: [doc] };
  } else if (fc.type && fc.coordinates) {
    fc = { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: doc }] };
  } else {
    throw new Error("JSON is not a GeoJSON FeatureCollection, Feature, or geometry (missing type/features)");
  }
  const feats = fc.features ?? [];
  if (!feats.length && fc.type === "FeatureCollection") {
    throw new Error("GeoJSON contains zero features");
  }
  const counts = { point: 0, line: 0, polygon: 0 };
  let bbox: [number, number, number, number] | null = null;
  const features: unknown[] = [];
  for (let i = 0; i < feats.length; i++) {
    const f = feats[i] as { type?: string; geometry?: { type?: string; coordinates?: unknown } | null; properties?: unknown };
    if (!f || f.type !== "Feature") throw new Error(`feature ${i}: not a GeoJSON Feature object`);
    if (!f.geometry || !f.geometry.type || f.geometry.coordinates === undefined) {
      throw new Error(`feature ${i}: missing geometry (null geometry features are not imported)`);
    }
    bbox = trackBbox(f.geometry.coordinates, bbox);
    bumpType(f.geometry.type, counts);
    features.push(f);
  }
  if (!features.length) throw new Error("GeoJSON contains zero features");
  if (features.length > MAX_FEATURES) throw new Error(`GeoJSON has ${features.length} features; the limit is ${MAX_FEATURES}`);
  return {
    geojson: { type: "FeatureCollection", features },
    featureCount: features.length,
    pointCount: counts.point,
    lineCount: counts.line,
    polygonCount: counts.polygon,
    bbox,
    meta: { source: "geojson", declaredType: (doc as { type?: string }).type },
  };
}

// Shared normalization for drivers that already produce GeoJSON features
// (KML, KMZ, Shapefile): count geometry types, track the bbox, validate that
// every coordinate is inside WGS84 range, enforce the feature cap.
export function normalizeGeojsonFeatures(features: unknown[], sourceLabel: string): IngestResult {
  const counts = { point: 0, line: 0, polygon: 0 };
  let bbox: [number, number, number, number] | null = null;
  const clean: unknown[] = [];
  for (let i = 0; i < features.length; i++) {
    const f = features[i] as { type?: string; geometry?: { type?: string; coordinates?: unknown } | null; properties?: unknown };
    if (!f || f.type !== "Feature") throw new Error(`${sourceLabel}: feature ${i} is not a GeoJSON Feature object`);
    if (!f.geometry || !f.geometry.type || f.geometry.coordinates === undefined) {
      // KML commonly holds geometry-less placemarks (folders, pure metadata):
      // skip them honestly instead of failing the whole import, but count them
      continue;
    }
    bbox = trackBbox(f.geometry.coordinates, bbox);
    bumpType(f.geometry.type, counts);
    clean.push(f);
  }
  if (!clean.length) throw new Error(`${sourceLabel}: zero usable features with geometry`);
  if (clean.length > MAX_FEATURES) throw new Error(`${sourceLabel}: ${clean.length} features; the limit is ${MAX_FEATURES}`);
  return {
    geojson: { type: "FeatureCollection", features: clean },
    featureCount: clean.length,
    pointCount: counts.point,
    lineCount: counts.line,
    polygonCount: counts.polygon,
    bbox,
    meta: { source: sourceLabel, geometrylessSkipped: features.length - clean.length },
  };
}

export function parseKml(text: string): IngestResult {
  if (!text.trim().startsWith("<")) throw new Error("KML content does not look like XML (expected it to start with <)");
  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(text, "text/xml") as unknown as Document;
  } catch (e) {
    throw new Error(`KML XML parse error: ${(e as Error).message}`);
  }
  const root = doc.documentElement?.nodeName ?? "";
  if (!root.toLowerCase().endsWith("kml")) {
    throw new Error(`XML root element is <${root}>; expected <kml>. GML or other XML formats are not supported by this driver`);
  }
  const fc = kmlToGeojson(doc as unknown as Document);
  if (!fc.features.length) {
    throw new Error("KML parsed but contains no Placemark with geometry (folders and network links carry no shapes)");
  }
  return normalizeGeojsonFeatures(fc.features, "kml");
}

function unzipToEntries(buf: Buffer): Record<string, Buffer> {
  let entries: Record<string, Uint8Array>;
  try {
    entries = fflate.unzipSync(new Uint8Array(buf));
  } catch (e) {
    throw new Error(`not a valid zip archive: ${(e as Error).message}`);
  }
  return Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, Buffer.from(v)]));
}

export function parseKmz(buf: Buffer): IngestResult {
  const entries = unzipToEntries(buf);
  const names = Object.keys(entries);
  const kmlNames = names.filter((n) => n.toLowerCase().endsWith(".kml"));
  if (!kmlNames.length) {
    throw new Error(`KMZ archive holds no .kml document; entries found: ${names.slice(0, 12).join(", ")}`);
  }
  // KML spec: doc.kml is the root document; fall back to the first .kml found
  const chosen = kmlNames.find((n) => n.toLowerCase().endsWith("doc.kml")) ?? kmlNames[0];
  return parseKml(entries[chosen].toString("utf8"));
}

export async function parseShapefileZip(buf: Buffer): Promise<IngestResult> {
  const { default: shp } = await import("shpjs");
  const entries = Object.keys(unzipToEntries(buf));
  const hasSHP = entries.some((n) => n.toLowerCase().endsWith(".shp"));
  if (!hasSHP) {
    throw new Error(`zip archive holds no .shp file; entries found: ${entries.slice(0, 12).join(", ")}. A zipped shapefile needs .shp (plus .dbf and .shx, and a .prj for non-WGS84 data)`);
  }
  const out = await shp(buf);
  // shpjs returns a FeatureCollection, or an array of them for multi-layer zips
  const collections = Array.isArray(out) ? out : [out];
  const allFeatures: unknown[] = [];
  const layerNames: string[] = [];
  for (const c of collections as { features?: unknown[]; fileName?: string }[]) {
    layerNames.push(c.fileName ?? "layer");
    allFeatures.push(...(c.features ?? []));
  }
  if (!allFeatures.length) throw new Error("Shapefile parsed but produced zero features");
  const result = normalizeGeojsonFeatures(allFeatures, "shapefile");
  return {
    ...result,
    meta: { ...result.meta, layers: layerNames, zipEntries: entries.length },
  };
}
