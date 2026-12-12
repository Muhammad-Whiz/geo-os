#!/usr/bin/env node
// GEO OS export suite verification against the live dev server plus
// in-process independent parsers. Real fixture: tests/fixtures/karachi-survey.kml
// parsed with @tmcw/togeojson, extended with constructed Karachi features
// (polygon with hole, multipolygon, CSV-hostile strings, a GeometryCollection,
// a clockwise parcel for RFC 7946 winding). Checks:
//   KML  : round trip through @xmldom/xmldom + @tmcw/togeojson, coordinate
//          arrays must be identical feature by feature
//   KMZ  : field-by-field zip parse (local header, central directory, EOCD)
//          with CRC-32 recomputed over stored bytes, then a full ingest round
//          trip through POST /api/geoos/datasets (fflate + togeojson)
//   CSV  : RFC 4180 parser written here; row counts, header union, quoted
//          commas, quotes and newlines must survive
//   GPX  : @xmldom/xmldom element counts for wpt/rte/trk
//   WKT  : exact POINT(30 10) form, hole syntax, skip header
//   SHP  : shpjs reads the zip buffer; feature counts, geometry types, ring
//          starts, DBF attributes and computed area/length must match, plus
//          .shp/.shx header field checks against the ESRI spec
//   SVG  : viewBox math, element counts, projected points inside the viewBox
// plus the datasetId path, precision option and verbatim 400 error paths.

import { readFileSync } from "node:fs";
import zlib from "node:zlib";
import { unzipSync } from "fflate";
import { DOMParser } from "@xmldom/xmldom";
import { kml as kmlToGeojson } from "@tmcw/togeojson";
import shpMod from "shpjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const shp = typeof shpMod === "function" ? shpMod : shpMod.default;

let pass = 0;
let fail = 0;
function check(label, cond, detail) {
  if (cond) {
    pass++;
    console.log(`PASS ${label}`);
  } else {
    fail++;
    console.log(`FAIL ${label} :: ${String(detail).slice(0, 400)}`);
  }
}

// CRC-32: prefer node's own implementation as the independent reference;
// fall back to a local table if this node lacks zlib.crc32.
const crc32fn =
  typeof zlib.crc32 === "function"
    ? (buf) => zlib.crc32(buf)
    : (buf) => {
        const table = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
          let c = n;
          for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
          table[n] = c >>> 0;
        }
        let crc = 0xffffffff;
        for (let i = 0; i < buf.length; i++) crc = table[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
        return (crc ^ 0xffffffff) >>> 0;
      };

// ---------------------------------------------------------------------------
// fixture: real KML data plus constructed edge cases
// ---------------------------------------------------------------------------

const fixturesDir = "/home/z/my-project/tests/fixtures";
const kmlText = readFileSync(`${fixturesDir}/karachi-survey.kml`, "utf8");
const kmlDoc = new DOMParser().parseFromString(kmlText, "text/xml");
const baseFc = kmlToGeojson(kmlDoc);
const baseFeatures = baseFc.features.map((f) => ({
  type: "Feature",
  properties: { ...(f.properties ?? {}) },
  geometry: JSON.parse(JSON.stringify(f.geometry)),
}));

const holePoly = {
  type: "Feature",
  properties: { name: "Frere Hall courtyard", category: "park", note: 'mixed use, "high value"\nsecond line' },
  geometry: {
    type: "Polygon",
    coordinates: [
      [[67.028, 24.813], [67.036, 24.813], [67.036, 24.82], [67.028, 24.82], [67.028, 24.813]],
      [[67.03, 24.815], [67.03, 24.818], [67.034, 24.818], [67.034, 24.815], [67.03, 24.815]],
    ],
  },
};
const multiPoly = {
  type: "Feature",
  properties: { name: "Twin plots Kemari" },
  geometry: {
    type: "MultiPolygon",
    coordinates: [
      [[[67.01, 24.79], [67.014, 24.79], [67.014, 24.794], [67.01, 24.794], [67.01, 24.79]]],
      [[[67.016, 24.79], [67.02, 24.79], [67.02, 24.794], [67.016, 24.794], [67.016, 24.79]]],
    ],
  },
};
const nastyPoint = {
  type: "Feature",
  properties: { name: 'Operator, "HQ" station', remark: "line1,line2\nline3" },
  geometry: { type: "Point", coordinates: [67.0095, 24.8221] },
};
const geometryCollection = {
  type: "Feature",
  properties: { name: "Survey aux set" },
  geometry: {
    type: "GeometryCollection",
    geometries: [
      { type: "Point", coordinates: [67.05, 24.83] },
      { type: "LineString", coordinates: [[67.05, 24.83], [67.06, 24.84]] },
    ],
  },
};
const clockwiseParcel = {
  type: "Feature",
  properties: { name: "Clockwise parcel" },
  geometry: {
    type: "Polygon",
    coordinates: [
      [[67.04, 24.845], [67.04, 24.851], [67.048, 24.851], [67.048, 24.845], [67.04, 24.845]],
    ],
  },
};
const features = [...baseFeatures, holePoly, multiPoly, nastyPoint, geometryCollection, clockwiseParcel];
const fixtureFc = { type: "FeatureCollection", features };
const EXPORT_NAME = "Export Suite Fixture";
const SLUG = "Export_Suite_Fixture";

// expected counts derived from the fixture itself
const countKind = { point: 0, line: 0, polygon: 0, gc: 0 };
let gcPoints = 0;
let gcLines = 0;
for (const f of features) {
  const t = f.geometry.type;
  if (t === "Point") countKind.point++;
  else if (t === "LineString") countKind.line++;
  else if (t === "Polygon" || t === "MultiPolygon") countKind.polygon++;
  else if (t === "GeometryCollection") {
    countKind.gc++;
    for (const child of f.geometry.geometries) {
      if (child.type === "Point") gcPoints++;
      if (child.type === "LineString") gcLines++;
    }
  }
}
const totalFeatures = features.length; // 9

function walkPoints(coords, visit) {
  if (Array.isArray(coords) && typeof coords[0] === "number" && typeof coords[1] === "number") return visit(coords);
  if (Array.isArray(coords)) for (const c of coords) walkPoints(c, visit);
}
function expectedBbox() {
  let box = null;
  for (const f of features) {
    const src = f.geometry.type === "GeometryCollection" ? f.geometry.geometries : [f.geometry];
    for (const g of src) {
      walkPoints(g.coordinates, (p) => {
        if (!box) box = [p[0], p[1], p[0], p[1]];
        else box = [Math.min(box[0], p[0]), Math.min(box[1], p[1]), Math.max(box[2], p[0]), Math.max(box[3], p[1])];
      });
    }
  }
  return box;
}
function ringSignedArea(ring) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return sum / 2;
}
function coordTree(geometry) {
  if (!geometry) return null;
  if (geometry.type === "GeometryCollection") return geometry.geometries.map(coordTree);
  return geometry.coordinates;
}
function treeEq(a, b) {
  if (a === b) return true; // primitives (numbers, strings, booleans, null)
  if (typeof a === "number" && typeof b === "number") return a === b;
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  return a.every((v, i) => treeEq(v, b[i]));
}
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      i++;
      continue;
    }
    if (c === ",") {
      row.push(field);
      field = "";
      i++;
      continue;
    }
    if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
      i++;
      continue;
    }
    if (c === "\r") {
      i++;
      continue;
    }
    field += c;
    i++;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

// structural zip parse used for both kmz and shapefile artifacts
function parseZipStructure(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= 0 && i >= buf.length - 65557; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return { ok: false, reason: "EOCD signature not found" };
  const entryCount = dv.getUint16(eocd + 10, true);
  const cdSize = dv.getUint32(eocd + 12, true);
  const cdOffset = dv.getUint32(eocd + 16, true);
  const entries = [];
  let p = cdOffset;
  for (let n = 0; n < entryCount; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) return { ok: false, reason: `central directory entry ${n} signature wrong at ${p}` };
    const crc = dv.getUint32(p + 16, true);
    const compSize = dv.getUint32(p + 20, true);
    const uncompSize = dv.getUint32(p + 24, true);
    const nameLen = dv.getUint16(p + 28, true);
    const localOffset = dv.getUint32(p + 42, true);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    // local header check
    if (dv.getUint32(localOffset, true) !== 0x04034b50) return { ok: false, reason: `${name}: local header signature wrong` };
    const localMethod = dv.getUint16(localOffset + 8, true);
    const localCrc = dv.getUint32(localOffset + 14, true);
    const localComp = dv.getUint32(localOffset + 18, true);
    const localUncomp = dv.getUint32(localOffset + 22, true);
    const localNameLen = dv.getUint16(localOffset + 26, true);
    const localName = buf.subarray(localOffset + 30, localOffset + 30 + localNameLen).toString("utf8");
    const dataStart = localOffset + 30 + localNameLen;
    const data = buf.subarray(dataStart, dataStart + localUncomp);
    const recomputed = crc32fn(data);
    entries.push({ name, method: localMethod, crc: localCrc, compSize: localComp, uncompSize: localUncomp, size: data.length, recomputedCrc: recomputed, data });
    if (localCrc !== recomputed) return { ok: false, reason: `${name}: header CRC ${localCrc} != recomputed ${recomputed}` };
    if (localComp !== localUncomp) return { ok: false, reason: `${name}: STORE zip must have equal sizes` };
    if (crc !== localCrc) return { ok: false, reason: `${name}: central CRC differs from local CRC` };
    if (compSize !== uncompSize) return { ok: false, reason: `${name}: central sizes differ` };
    if (name !== localName) return { ok: false, reason: `${name}: local/central name mismatch` };
    p += 46 + nameLen + dv.getUint16(p + 30, true) + dv.getUint16(p + 32, true);
  }
  if (p !== cdOffset + cdSize) return { ok: false, reason: `central directory size mismatch: walked ${p - cdOffset}, declared ${cdSize}` };
  return { ok: true, entryCount, entries, cdOffset, cdSize };
}

async function exportPost(payload) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`${BASE}/api/geoos/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.status !== 429) return res;
    const errJson = await res.json().catch(() => ({}));
    const wait = Number((errJson.error ?? "").match(/retry after (\d+)s/)?.[1] ?? 5);
    console.log(`NOTE export rate limited (shared dev-server bucket), waiting ${wait + 1}s`);
    await new Promise((r) => setTimeout(r, (wait + 1) * 1000));
  }
  return new Response(JSON.stringify({ error: "rate limited after 5 retries" }), { status: 429, headers: {} });
}

async function postDataset(name, format, content) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`${BASE}/api/geoos/datasets`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, format, content }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.status !== 429) return { status: res.status, body };
    const wait = Number((body.error ?? "").match(/retry after (\d+)s/)?.[1] ?? 5);
    console.log(`NOTE dataset import rate limited, waiting ${wait + 1}s`);
    await new Promise((r) => setTimeout(r, (wait + 1) * 1000));
  }
  return { status: 429, body: { error: "rate limited after 5 retries" } };
}

// ---------------------------------------------------------------------------
// 0. capability list
// ---------------------------------------------------------------------------

const capRes = await fetch(`${BASE}/api/geoos/export`);
const capBody = await capRes.json().catch(() => ({}));
check("GET capabilities 200", capRes.status === 200, `status ${capRes.status}`);
check("capabilities list has 8 formats", Array.isArray(capBody.formats) && capBody.formats.length === 8, JSON.stringify(capBody.formats?.map?.((f) => f.format)));
check("capabilities include shapefile and svg", JSON.stringify(capBody.formats ?? []).includes("shapefile") && JSON.stringify(capBody.formats ?? []).includes("svg"), "missing keys");

// ---------------------------------------------------------------------------
// 1. GeoJSON (RFC 7946)
// ---------------------------------------------------------------------------

let res = await exportPost({ format: "geojson", name: EXPORT_NAME, features });
const geoText = await res.text();
check("geojson 200", res.status === 200, `status ${res.status} ${geoText.slice(0, 200)}`);
check("geojson content type", (res.headers.get("content-type") ?? "").includes("application/geo+json"), res.headers.get("content-type"));
check("geojson content disposition", (res.headers.get("content-disposition") ?? "").includes(`${SLUG}.geojson`), res.headers.get("content-disposition"));
let geo = null;
try {
  geo = JSON.parse(geoText);
} catch (e) {
  check("geojson parses", false, e.message);
}
if (geo) {
  check("geojson feature count 9", geo.features.length === totalFeatures, geo.features.length);
  const eb = expectedBbox();
  check(
    "geojson bbox matches expected",
    geo.bbox && treeEq(geo.bbox, eb),
    `got ${JSON.stringify(geo.bbox)} expected ${JSON.stringify(eb)}`
  );
  const cwOut = geo.features[8];
  check("clockwise parcel normalized to CCW exterior", ringSignedArea(cwOut.geometry.coordinates[0]) > 0, ringSignedArea(cwOut.geometry.coordinates[0]));
  const holeOut = geo.features[4];
  check(
    "hole polygon: exterior CCW and hole CW",
    ringSignedArea(holeOut.geometry.coordinates[0]) > 0 && ringSignedArea(holeOut.geometry.coordinates[1]) < 0,
    `${ringSignedArea(holeOut.geometry.coordinates[0])}, ${ringSignedArea(holeOut.geometry.coordinates[1])}`
  );
  let windingOk = true;
  let windingDetail = "";
  for (const f of geo.features) {
    const g = f.geometry;
    if (!g || (g.type !== "Polygon" && g.type !== "MultiPolygon")) continue;
    const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
    for (const rings of polys) {
      if (ringSignedArea(rings[0]) <= 0) {
        windingOk = false;
        windingDetail = `exterior area ${ringSignedArea(rings[0])} in ${f.properties?.name}`;
      }
      for (let i = 1; i < rings.length; i++) {
        if (ringSignedArea(rings[i]) >= 0) {
          windingOk = false;
          windingDetail = `hole area ${ringSignedArea(rings[i])} in ${f.properties?.name}`;
        }
      }
    }
  }
  check("all exported polygons RFC 7946 winding", windingOk, windingDetail);
  check("geojson nasty property preserved", geo.features[6].properties.name === nastyPoint.properties.name, JSON.stringify(geo.features[6].properties));
  check("geojson GeometryCollection passthrough", geo.features[7].geometry.type === "GeometryCollection" && geo.features[7].geometry.geometries.length === 2, JSON.stringify(geo.features[7].geometry).slice(0, 120));
  check("geojson ring closure", holeOut.geometry.coordinates[0][4][0] === 67.028 && holeOut.geometry.coordinates[0].length === 5, JSON.stringify(holeOut.geometry.coordinates[0]));
}

// precision option
res = await exportPost({ format: "geojson", features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [67.0123456789, 24.9876543219] } }], precision: 3 });
const precText = await res.text();
check("precision 3 rounds coordinates", res.status === 200 && precText.includes("[67.012,24.988]"), precText.slice(0, 200));

// ---------------------------------------------------------------------------
// 2. KML round trip through togeojson
// ---------------------------------------------------------------------------

res = await exportPost({ format: "kml", name: EXPORT_NAME, features });
check("kml 200", res.status === 200, `status ${res.status}`);
check("kml content type", (res.headers.get("content-type") ?? "").includes("application/vnd.google-earth.kml+xml"), res.headers.get("content-type"));
check("kml content disposition", (res.headers.get("content-disposition") ?? "").includes(`${SLUG}.kml`), res.headers.get("content-disposition"));
const kmlOut = await res.text();
check("kml declares 2.2 namespace", kmlOut.includes('<kml xmlns="http://www.opengis.net/kml/2.2">'), kmlOut.slice(0, 120));
check("kml has Document and Folder", kmlOut.includes("<Document>") && kmlOut.includes("<Folder>"), "missing Document/Folder");
check("kml has one innerBoundaryIs (the hole)", (kmlOut.match(/<innerBoundaryIs>/g) ?? []).length === 1, (kmlOut.match(/<innerBoundaryIs>/g) ?? []).length);
check("kml ExtendedData carries category", kmlOut.includes('<Data name="category">') && kmlOut.includes(">park<"), "missing extended data");
check("kml styles per kind", kmlOut.includes('id="geoosPoint"') && kmlOut.includes('id="geoosLine"') && kmlOut.includes('id="geoosPolygon"'), "missing styles");
const kmlDocOut = new DOMParser().parseFromString(kmlOut, "text/xml");
const kmlBack = kmlToGeojson(kmlDocOut);
check("kml round trip feature count 9", kmlBack.features.length === totalFeatures, kmlBack.features.length);
let kmlCoordOk = true;
let kmlCoordDetail = "";
for (let i = 0; i < totalFeatures; i++) {
  if (!treeEq(coordTree(features[i].geometry), coordTree(kmlBack.features[i].geometry))) {
    kmlCoordOk = false;
    kmlCoordDetail = `feature ${i}: ${JSON.stringify(coordTree(features[i].geometry)).slice(0, 80)} vs ${JSON.stringify(coordTree(kmlBack.features[i].geometry)).slice(0, 80)}`;
    break;
  }
}
check("kml round trip coordinates identical", kmlCoordOk, kmlCoordDetail);
check("kml round trip keeps GeometryCollection", kmlBack.features[7].geometry.type === "GeometryCollection", kmlBack.features[7].geometry.type);
check("kml extended data round trips value", JSON.stringify(kmlBack.features[4].properties).includes("park"), JSON.stringify(kmlBack.features[4].properties).slice(0, 160));

// ---------------------------------------------------------------------------
// 3. KMZ: structural zip parse + togeojson + ingest pipeline round trip
// ---------------------------------------------------------------------------

res = await exportPost({ format: "kmz", name: EXPORT_NAME, features });
check("kmz 200", res.status === 200, `status ${res.status}`);
check("kmz content type octet-stream", (res.headers.get("content-type") ?? "").includes("application/octet-stream"), res.headers.get("content-type"));
check("kmz content disposition", (res.headers.get("content-disposition") ?? "").includes(`${SLUG}.kmz`), res.headers.get("content-disposition"));
const kmzBuf = Buffer.from(await res.arrayBuffer());
check("kmz starts with PK local header", kmzBuf.subarray(0, 4).toString("latin1") === "PK\x03\x04", kmzBuf.subarray(0, 4).toString("hex"));
const zipInfo = parseZipStructure(kmzBuf);
check("kmz zip structure valid (EOCD, central dir, local headers, CRC)", zipInfo.ok === true, zipInfo.reason ?? "ok");
check("kmz zip has exactly one entry doc.kml", zipInfo.ok && zipInfo.entryCount === 1 && zipInfo.entries[0].name === "doc.kml", JSON.stringify(zipInfo.entries?.map((e) => e.name)));
const kmzUnzipped = unzipSync(new Uint8Array(kmzBuf));
const kmzKmlText = Buffer.from(kmzUnzipped["doc.kml"]).toString("utf8");
const kmzDoc = new DOMParser().parseFromString(kmzKmlText, "text/xml");
const kmzBack = kmlToGeojson(kmzDoc);
check("kmz doc.kml round trip feature count 9", kmzBack.features.length === totalFeatures, kmzBack.features.length);
let kmzCoordOk = true;
for (let i = 0; i < totalFeatures; i++) {
  if (!treeEq(coordTree(features[i].geometry), coordTree(kmzBack.features[i].geometry))) {
    kmzCoordOk = false;
    break;
  }
}
check("kmz round trip coordinates identical", kmzCoordOk, "coordinate mismatch");
const kmzIngest = await postDataset("Export verify KMZ", "kmz", kmzBuf.toString("base64"));
check("kmz accepted by ingest pipeline (201)", kmzIngest.status === 201, `status ${kmzIngest.status} ${JSON.stringify(kmzIngest.body).slice(0, 200)}`);
// togeojson renders every multi-child MultiGeometry as a GeometryCollection
// (source: togeojson le(): 1 child -> the child, n children -> GeometryCollection),
// and the ingest pipeline skips geometry collections: 9 features -> 7 kept
check("ingest of own kmz keeps 7 geometry-bearing features", kmzIngest.body?.dataset?.featureCount === totalFeatures - 2, kmzIngest.body?.dataset?.featureCount);

// ---------------------------------------------------------------------------
// 4. CSV
// ---------------------------------------------------------------------------

res = await exportPost({ format: "csv", name: EXPORT_NAME, features });
check("csv 200", res.status === 200, `status ${res.status}`);
check("csv content type", (res.headers.get("content-type") ?? "").includes("text/csv"), res.headers.get("content-type"));
const csvText = await res.text();
check("csv uses CRLF line endings", csvText.includes("\r\n"), "no CRLF");
const csvRows = parseCsv(csvText);
check("csv row count is header + 9", csvRows.length === totalFeatures + 1, csvRows.length);
const csvHeader = csvRows[0];
check("csv header is union of keys plus wkt", treeEq(csvHeader, ["name", "description", "category", "note", "remark", "wkt"]), JSON.stringify(csvHeader));
const nastyRow = csvRows.find((r) => r[0] === nastyPoint.properties.name);
check("csv quoted comma and quotes survive", nastyRow && nastyRow[4] === nastyPoint.properties.remark, JSON.stringify(nastyRow));
const holeRow = csvRows.find((r) => r[0] === "Frere Hall courtyard");
check("csv embedded newline survives", holeRow && holeRow[3] === holePoly.properties.note, JSON.stringify(holeRow));
check("csv polygon row has WKT", holeRow && holeRow[5].startsWith("POLYGON((") && holeRow[5].includes("),("), holeRow?.[5]?.slice(0, 80));
const gcRow = csvRows.find((r) => r[0] === "Survey aux set");
check("csv GeometryCollection wkt cell empty", gcRow && gcRow[5] === "", JSON.stringify(gcRow));

// ---------------------------------------------------------------------------
// 5. GPX
// ---------------------------------------------------------------------------

res = await exportPost({ format: "gpx", name: EXPORT_NAME, features });
check("gpx 200", res.status === 200, `status ${res.status}`);
check("gpx content type", (res.headers.get("content-type") ?? "").includes("application/gpx+xml"), res.headers.get("content-type"));
const gpxText = await res.text();
const gpxDoc = new DOMParser().parseFromString(gpxText, "text/xml");
check("gpx root version 1.1", gpxDoc.documentElement.getAttribute("version") === "1.1", gpxDoc.documentElement.getAttribute("version"));
check("gpx creator GEO OS", gpxDoc.documentElement.getAttribute("creator") === "GEO OS", gpxDoc.documentElement.getAttribute("creator"));
check("gpx wpt count 2", gpxDoc.getElementsByTagName("wpt").length === countKind.point, gpxDoc.getElementsByTagName("wpt").length);
check("gpx rte count 1", gpxDoc.getElementsByTagName("rte").length === countKind.line, gpxDoc.getElementsByTagName("rte").length);
check("gpx trk count 6 (multipolygon per part)", gpxDoc.getElementsByTagName("trk").length === 6, gpxDoc.getElementsByTagName("trk").length);
check("gpx metadata name", gpxText.includes(`<name>${EXPORT_NAME}</name>`), gpxText.slice(0, 300));
const firstWpt = gpxDoc.getElementsByTagName("wpt")[0];
const fixturePoint = features.find((f) => f.geometry.type === "Point").geometry.coordinates;
check(
  "gpx first wpt lat/lon match fixture point",
  Math.abs(parseFloat(firstWpt.getAttribute("lat")) - fixturePoint[1]) < 1e-12 && Math.abs(parseFloat(firstWpt.getAttribute("lon")) - fixturePoint[0]) < 1e-12,
  `${firstWpt.getAttribute("lat")},${firstWpt.getAttribute("lon")} vs ${fixturePoint}`
);
check("gpx skips GeometryCollection with comment", gpxText.includes("1 feature(s) skipped"), "missing skip comment");

// ---------------------------------------------------------------------------
// 6. WKT
// ---------------------------------------------------------------------------

res = await exportPost({ format: "wkt", features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [30, 10] } }] });
const wktMinimal = await res.text();
check("wkt exact POINT(30 10) form", res.status === 200 && wktMinimal === "POINT(30 10)", JSON.stringify(wktMinimal));

res = await exportPost({ format: "wkt", name: EXPORT_NAME, features });
const wktText = await res.text();
check("wkt 200", res.status === 200, `status ${res.status}`);
check("wkt line count 8 (one per exportable feature)", wktText.split("\n").length === 8, wktText.split("\n").length);
check("wkt skip header says 1", res.headers.get("x-geoos-skipped") === "1", res.headers.get("x-geoos-skipped"));
const wktLines = wktText.split("\n");
check("wkt has POLYGON with hole syntax", wktLines.some((l) => /^POLYGON\(\(/.test(l) && l.includes("),(")), "no hole polygon");
check("wkt has MULTIPOLYGON", wktLines.some((l) => l.startsWith("MULTIPOLYGON((")), "no multipolygon");
check("wkt has LINESTRING", wktLines.some((l) => l.startsWith("LINESTRING(")), "no linestring");
check("wkt has POINT", wktLines.some((l) => l.startsWith("POINT(")), "no point");
check("wkt multipolygon has 2 parts", /MULTIPOLYGON\(\(\(.+\)\),\(\(.+\)\)\)$/.test(wktLines.find((l) => l.startsWith("MULTIPOLYGON")) ?? ""), "multipolygon body malformed");

// ---------------------------------------------------------------------------
// 7. Shapefile zip through shpjs
// ---------------------------------------------------------------------------

res = await exportPost({ format: "shapefile", name: EXPORT_NAME, features });
check("shapefile 200", res.status === 200, `status ${res.status}`);
check("shapefile content type octet-stream", (res.headers.get("content-type") ?? "").includes("application/octet-stream"), res.headers.get("content-type"));
check("shapefile content disposition zip", (res.headers.get("content-disposition") ?? "").includes(`${SLUG}.zip`), res.headers.get("content-disposition"));
const shpBuf = Buffer.from(await res.arrayBuffer());
const shpZip = parseZipStructure(shpBuf);
check("shapefile zip structure valid with CRC", shpZip.ok === true, shpZip.reason ?? "ok");
const shpEntryNames = shpZip.ok ? shpZip.entries.map((e) => e.name) : [];
check("shapefile zip has 12 entries (3 layers x 4 files)", shpEntryNames.length === 12, JSON.stringify(shpEntryNames));
for (const suffix of ["point", "line", "polygon"]) {
  for (const ext of ["shp", "shx", "dbf", "prj"]) {
    check(`shapefile zip has ${SLUG}_${suffix}.${ext}`, shpEntryNames.includes(`${SLUG}_${suffix}.${ext}`), "missing");
  }
}
// ESRI header fields on each .shp and .shx
for (const suffix of ["point", "line", "polygon"]) {
  const shpBytes = Buffer.from(unzipSync(new Uint8Array(shpBuf))[`${SLUG}_${suffix}.shp`]);
  const dv = new DataView(shpBytes.buffer, shpBytes.byteOffset, shpBytes.byteLength);
  const expectedType = suffix === "point" ? 1 : suffix === "line" ? 3 : 5;
  check(`${suffix}.shp file code 9994 big endian`, dv.getInt32(0, false) === 9994, dv.getInt32(0, false));
  check(`${suffix}.shp version 1000`, dv.getInt32(28, true) === 1000, dv.getInt32(28, true));
  check(`${suffix}.shp shape type ${expectedType}`, dv.getInt32(32, true) === expectedType, dv.getInt32(32, true));
  check(`${suffix}.shp file length matches byte count`, dv.getInt32(24, false) === Math.round(shpBytes.length / 2), `${dv.getInt32(24, false)} words vs ${shpBytes.length} bytes`);
  // shx index: first entry must point at the first record header (100 bytes in)
  const shxBytes = Buffer.from(unzipSync(new Uint8Array(shpBuf))[`${SLUG}_${suffix}.shx`]);
  const xv = new DataView(shxBytes.buffer, shxBytes.byteOffset, shxBytes.byteLength);
  check(`${suffix}.shx length matches byte count`, xv.getInt32(24, false) === Math.round(shxBytes.length / 2), `${xv.getInt32(24, false)} vs ${shxBytes.length}`);
  const firstOffset = xv.getInt32(100, false);
  const firstLen = xv.getInt32(104, false);
  check(`${suffix}.shx first offset is 50 words (after 100 byte header)`, firstOffset === 50, firstOffset);
  const firstRecWords = new DataView(shpBytes.buffer, shpBytes.byteOffset, shpBytes.byteLength).getInt32(104, false);
  check(`${suffix}.shx first length matches first record header`, firstLen === firstRecWords, `${firstLen} vs ${firstRecWords}`);
  // walk every shx entry: offsets must land on record headers inside the .shp
  const shpDv = new DataView(shpBytes.buffer, shpBytes.byteOffset, shpBytes.byteLength);
  const recCount = Math.floor((shxBytes.length - 100) / 8);
  let shxWalkOk = true;
  let shxWalkDetail = "";
  let expectedOffsetWords = 50;
  for (let r = 0; r < recCount; r++) {
    const off = xv.getInt32(100 + r * 8, false);
    const len = xv.getInt32(104 + r * 8, false);
    const recNum = shpDv.getInt32(off * 2, false);
    const recLen = shpDv.getInt32(off * 2 + 4, false);
    if (recNum !== r + 1 || recLen !== len || off !== expectedOffsetWords) {
      shxWalkOk = false;
      shxWalkDetail = `entry ${r}: off ${off} (expected ${expectedOffsetWords}), recNum ${recNum}, len ${len} vs recLen ${recLen}`;
      break;
    }
    expectedOffsetWords += 4 + len;
  }
  check(`${suffix}.shx every index entry walks the .shp records`, shxWalkOk, shxWalkDetail);
}

let shpOut = null;
let shpErr = null;
try {
  shpOut = await shp(new Uint8Array(shpBuf));
} catch (e) {
  shpErr = e;
}
check("shpjs parses the in-house shapefile zip", shpOut !== null && shpErr === null, shpErr ? String(shpErr).slice(0, 300) : "parsed");
if (shpOut) {
  const layers = Array.isArray(shpOut) ? shpOut : [shpOut];
  check("shpjs sees 3 layers (point, line, polygon)", layers.length === 3, layers.length);
  const all = layers.flatMap((l) => l.features ?? []);
  const points = all.filter((f) => f.geometry?.type === "Point");
  const polys = all.filter((f) => f.geometry?.type === "Polygon" || f.geometry?.type === "MultiPolygon");
  const lines = all.filter((f) => f.geometry?.type === "LineString" || f.geometry?.type === "MultiLineString");
  check("shpjs point features 2", points.length === countKind.point, points.length);
  check("shpjs polygon features 5", polys.length === countKind.polygon, polys.length);
  check("shpjs line features 1", lines.length === countKind.line, lines.length);
  const multiPolys = polys.filter((f) => f.geometry.type === "MultiPolygon");
  check("shpjs multipolygon kept as MultiPolygon", multiPolys.length === 1 && multiPolys[0].geometry.coordinates.length === 2, JSON.stringify(multiPolys.map((f) => f.geometry.coordinates.length)));
  const clifton = polys.find((f) => (f.properties?.NAME ?? "").includes("Clifton"));
  check("shpjs DBF NAME attribute round trips", clifton !== undefined, JSON.stringify(all.map((f) => f.properties?.NAME)));
  // ring start multiset: orientation reversal keeps the start of a closed ring;
  // shapefile output is 2D so input Z is dropped by design
  const start2d = (p) => JSON.stringify([p[0], p[1]]);
  const inStarts = [];
  for (const f of features) {
    if (f.geometry.type === "Polygon") for (const ring of f.geometry.coordinates) inStarts.push(start2d(ring[0]));
    if (f.geometry.type === "MultiPolygon") for (const poly of f.geometry.coordinates) for (const ring of poly) inStarts.push(start2d(ring[0]));
  }
  const outStarts = [];
  for (const f of polys) {
    const polysOf = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const rings of polysOf) {
      for (const ring of rings) outStarts.push(start2d(ring[0]));
    }
  }
  const sort = (a) => [...a].sort();
  check("shpjs ring start coordinates match input (holes survive)", treeEq(sort(inStarts), sort(outStarts)), `${JSON.stringify(sort(inStarts))} vs ${JSON.stringify(sort(outStarts))}`);
  const cliftonHole = polys.find((f) => (f.properties?.NAME ?? "").includes("Frere Hall"));
  check("shpjs keeps the hole as second ring", cliftonHole && cliftonHole.geometry.type === "Polygon" && cliftonHole.geometry.coordinates.length === 2, JSON.stringify(cliftonHole?.geometry?.coordinates?.length));
  // numeric attributes computed with turf
  const areasOk = polys.every((f) => parseFloat(String(f.properties?.AREA_M2 ?? "0")) > 0 && parseFloat(String(f.properties?.PERIM_M ?? "0")) > 0);
  check("shpjs AREA_M2 and PERIM_M positive for polygons", areasOk, JSON.stringify(polys.map((f) => [f.properties?.AREA_M2, f.properties?.PERIM_M])));
  const lineAttrsOk = lines.every((f) => parseFloat(String(f.properties?.LENGTH_M ?? "0")) > 0);
  check("shpjs LENGTH_M positive for lines", lineAttrsOk, JSON.stringify(lines.map((f) => f.properties?.LENGTH_M)));
  // point coordinates round trip through the DBF numeric fields
  const p0 = points[0];
  const inputPoint = features.find((f) => f.geometry.type === "Point").geometry.coordinates;
  check(
    "shpjs point geometry matches input",
    Math.abs(p0.geometry.coordinates[0] - inputPoint[0]) < 1e-12 && Math.abs(p0.geometry.coordinates[1] - inputPoint[1]) < 1e-12,
    JSON.stringify(p0.geometry.coordinates)
  );
  check(
    "shpjs LONGITUDE/LATITUDE DBF fields match input within 7 decimals",
    Math.abs(parseFloat(String(p0.properties?.LONGITUDE)) - inputPoint[0]) < 5e-8 && Math.abs(parseFloat(String(p0.properties?.LATITUDE)) - inputPoint[1]) < 5e-8,
    `${p0.properties?.LONGITUDE},${p0.properties?.LATITUDE}`
  );
  const lineGeom = lines[0].geometry;
  const lineParts = lineGeom.type === "LineString" ? [lineGeom.coordinates] : lineGeom.coordinates;
  const inLine = features.find((f) => f.geometry.type === "LineString").geometry.coordinates.map((p) => [p[0], p[1]]); // 2D: shapefile drops Z
  check("shpjs line coordinates identical (2D)", lineParts.length === 1 && treeEq(lineParts[0], inLine), JSON.stringify(lineParts).slice(0, 160));
}

// ---------------------------------------------------------------------------
// 8. SVG
// ---------------------------------------------------------------------------

res = await exportPost({ format: "svg", name: EXPORT_NAME, features, widthPx: 640 });
check("svg 200", res.status === 200, `status ${res.status}`);
check("svg content type", (res.headers.get("content-type") ?? "").includes("image/svg+xml"), res.headers.get("content-type"));
check("svg content disposition", (res.headers.get("content-disposition") ?? "").includes(`${SLUG}.svg`), res.headers.get("content-disposition"));
const svgText = await res.text();
const vbMatch = svgText.match(/viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/);
check("svg viewBox present and positive", vbMatch && parseFloat(vbMatch[3]) > 0 && parseFloat(vbMatch[4]) > 0, svgText.slice(0, 200));
check("svg honors widthPx 640", svgText.includes('width="640"'), svgText.slice(0, 200));
check("svg circle count matches points plus GeometryCollection children", (svgText.match(/<circle /g) ?? []).length === countKind.point + gcPoints, (svgText.match(/<circle /g) ?? []).length);
check("svg polyline count matches lines plus GeometryCollection children", (svgText.match(/<polyline /g) ?? []).length === countKind.line + gcLines, (svgText.match(/<polyline /g) ?? []).length);
check("svg polygon path count 7 (rings incl hole and multipolygon parts)", (svgText.match(/<path /g) ?? []).length === 7, (svgText.match(/<path /g) ?? []).length);
if (vbMatch) {
  const minX = parseFloat(vbMatch[1]);
  const minY = parseFloat(vbMatch[2]);
  const w = parseFloat(vbMatch[3]);
  const h = parseFloat(vbMatch[4]);
  const circles = [...svgText.matchAll(/<circle cx="([-\d.]+)" cy="([-\d.]+)"/g)].map((m) => [parseFloat(m[1]), parseFloat(m[2])]);
  const inside = circles.every(([cx, cy]) => cx >= minX && cx <= minX + w && cy >= minY && cy <= minY + h);
  check("svg projected points inside viewBox", inside && circles.length > 0, JSON.stringify(circles));
}

// ---------------------------------------------------------------------------
// 9. datasetId path
// ---------------------------------------------------------------------------

const dsPost = await postDataset("Karachi survey run 42 (verify)", "kml", kmlText);
check("dataset created for datasetId path", dsPost.status === 201, `status ${dsPost.status}`);
const datasetId = dsPost.body?.dataset?.id;
if (datasetId) {
  res = await exportPost({ format: "geojson", datasetId });
  const dsBody = await res.json().catch(() => null);
  check("export via datasetId 200", res.status === 200, `status ${res.status}`);
  check("datasetId export feature count 4", dsBody?.features?.length === baseFeatures.length, dsBody?.features?.length);
  check("datasetId export filename from dataset name", (res.headers.get("content-disposition") ?? "").includes("Karachi_survey_run_42_verify.geojson"), res.headers.get("content-disposition"));
  const del = await fetch(`${BASE}/api/geoos/datasets/${datasetId}`, { method: "DELETE" });
  check("verify dataset cleaned up", del.status === 200, `status ${del.status}`);
}

// ---------------------------------------------------------------------------
// 10. verbatim error paths
// ---------------------------------------------------------------------------

res = await exportPost({ format: "docx", features });
let errBody = await res.json().catch(() => ({}));
check("unknown format 400 verbatim", res.status === 400 && (errBody.error ?? "").includes("format must be one of"), `status ${res.status} error ${errBody.error}`);

res = await exportPost({ format: "geojson" });
errBody = await res.json().catch(() => ({}));
check("missing source 400 verbatim", res.status === 400 && (errBody.error ?? "").includes("provide datasetId"), `status ${res.status} error ${errBody.error}`);

res = await exportPost({ format: "geojson", datasetId: "does-not-exist" });
errBody = await res.json().catch(() => ({}));
check("missing dataset 400 verbatim", res.status === 400 && (errBody.error ?? "").includes("not found"), `status ${res.status} error ${errBody.error}`);

res = await exportPost({ format: "geojson", features: [{ type: "Feature", properties: {}, geometry: { type: "Polygon" } }] });
errBody = await res.json().catch(() => ({}));
check("malformed geometry 400 verbatim", res.status === 400 && (errBody.error ?? "").includes("geometry is missing type or coordinates"), `status ${res.status} error ${errBody.error}`);

res = await exportPost({ format: "svg", features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [30, 10] } }], widthPx: 5000 });
errBody = await res.json().catch(() => ({}));
check("widthPx out of range 400 verbatim", res.status === 400 && (errBody.error ?? "").includes("widthPx"), `status ${res.status} error ${errBody.error}`);

res = await exportPost({ format: "geojson", features: [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [30, 10] } }], precision: 13 });
errBody = await res.json().catch(() => ({}));
check("precision out of range 400 verbatim", res.status === 400 && (errBody.error ?? "").includes("precision"), `status ${res.status} error ${errBody.error}`);

res = await exportPost({ format: "geojson", features: [{ type: "Feature", properties: {}, geometry: { type: "MultiPolygon", coordinates: [[[67.02, 24.81], [67.03, 24.81], [67.03, 24.82], [67.02, 24.81]]] } }] });
errBody = await res.json().catch(() => ({}));
check("malformed coordinate nesting 400 verbatim", res.status === 400 && (errBody.error ?? "").includes("coordinates are malformed"), `status ${res.status} error ${errBody.error}`);

res = await exportPost({ format: "shapefile", features: [{ type: "Feature", properties: {}, geometry: { type: "GeometryCollection", geometries: [{ type: "Point", coordinates: [30, 10] }] } }] });
errBody = await res.json().catch(() => ({}));
check("shapefile with no exportable geometry 400 verbatim", res.status === 400 && (errBody.error ?? "").includes("shapefile export needs"), `status ${res.status} error ${errBody.error}`);

// cleanup the kmz verification dataset
if (kmzIngest.body?.dataset?.id) {
  const del = await fetch(`${BASE}/api/geoos/datasets/${kmzIngest.body.dataset.id}`, { method: "DELETE" });
  check("kmz verify dataset cleaned up", del.status === 200, `status ${del.status}`);
}

console.log(fail ? `\n${fail} FAILURES (${pass} passed)` : `\nALL EXPORT CHECKS PASS (${pass}/${pass})`);
process.exit(fail ? 1 : 0);
