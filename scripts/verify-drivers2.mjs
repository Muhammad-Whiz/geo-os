#!/usr/bin/env node
// GEO OS driver verification round 2: the GeoPackage, GML and DXF drivers.
// POSTs real fixtures to /api/geoos/datasets and asserts returned rows, then
// fetches features back and checks geometry and properties exactly.
import { readFileSync } from "fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
let failures = 0;
function check(label, cond, detail) {
  if (cond) console.log(`PASS ${label}`);
  else { failures++; console.log(`FAIL ${label} :: ${detail}`); }
}

async function post(name, format, content) {
  const res = await fetch(`${BASE}/api/geoos/datasets`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, format, content }),
  });
  const body = await res.json();
  return { status: res.status, body };
}

const fixtures = "/home/z/my-project/tests/fixtures";

// 1. GeoPackage (base64 binary): two feature tables, 3 polygons + 4 points
const gpkgB64 = readFileSync(`${fixtures}/karachi-cadastre.gpkg`).toString("base64");
let r = await post("Karachi cadastre (GeoPackage)", "gpkg", gpkgB64);
check("gpkg POST 201", r.status === 201, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 300)}`);
const g = r.body.dataset;
check("gpkg 7 features (3 polygons + 4 points)", g?.featureCount === 7 && g?.polygonCount === 3 && g?.pointCount === 4, JSON.stringify({ fc: g?.featureCount, poly: g?.polygonCount, pt: g?.pointCount }));
check("gpkg format stored", g?.format === "gpkg", g?.format);
check("gpkg bbox in Karachi", g?.bboxMinLon > 67.0 && g?.bboxMaxLon < 67.05 && g?.bboxMinLat > 24.85 && g?.bboxMaxLat < 24.88, JSON.stringify([g?.bboxMinLon, g?.bboxMinLat, g?.bboxMaxLon, g?.bboxMaxLat]));
const meta = typeof g?.metaJson === "string" ? JSON.parse(g.metaJson) : g?.metaJson ?? {};
check("gpkg meta lists both tables", Array.isArray(meta.tables) && meta.tables.some((t) => t.table === "cadastre_parcels") && meta.tables.some((t) => t.table === "survey_points"), JSON.stringify(meta.tables));
const gpkgId = g?.id;

// 2. fetched back: parcel properties and ring coordinates exact
if (gpkgId) {
  const res = await fetch(`${BASE}/api/geoos/datasets/${gpkgId}`);
  const detail = await res.json();
  const feats = detail.dataset?.geojson?.features ?? [];
  check("gpkg fetchback 7 features", feats.length === 7, String(feats.length));
  const parcel = feats.find((f) => f.properties?.parcel_name === "Block A plot 1");
  check("gpkg parcel attribute round trip", !!parcel && parcel.properties.zone === "residential", JSON.stringify(parcel?.properties));
  const ring = parcel?.geometry?.coordinates?.[0] ?? [];
  check("gpkg parcel ring first point exact", ring[0]?.[0] === 67.001 && ring[0]?.[1] === 24.851, JSON.stringify(ring[0]));
  check("gpkg parcel ring closes", ring.length === 5 && ring[4][0] === ring[0][0] && ring[4][1] === ring[0][1], JSON.stringify(ring.length));
  const pt = feats.find((f) => f.properties?.point_name === "BM-100");
  check("gpkg survey point exact + numeric attr", !!pt && pt.geometry.coordinates[0] === 67.030 && pt.geometry.coordinates[1] === 24.871 && pt.properties.elev_m === 10.2, JSON.stringify(pt?.geometry?.coordinates) + " " + JSON.stringify(pt?.properties));
}

// 3. GML (text): 2 polygons (one via MultiSurface, one with a hole), 1 urn-axis-order line, 1 point
const gmlText = readFileSync(`${fixtures}/karachi-survey-gml.gml`, "utf8");
r = await post("Karachi survey (GML)", "gml", gmlText);
check("gml POST 201", r.status === 201, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 300)}`);
const gm = r.body.dataset;
check("gml 4 features (2 polygons, 1 line, 1 point)", gm?.featureCount === 4 && gm?.polygonCount === 2 && gm?.lineCount === 1 && gm?.pointCount === 1, JSON.stringify({ fc: gm?.featureCount, poly: gm?.polygonCount, line: gm?.lineCount, pt: gm?.pointCount }));
const gmlMeta = typeof gm?.metaJson === "string" ? JSON.parse(gm.metaJson) : gm?.metaJson ?? {};
check("gml axis swap note recorded", Array.isArray(gmlMeta.axisOrderNotes) && gmlMeta.axisOrderNotes.length > 0 && gmlMeta.axisOrderNotes.some((n) => String(n).includes("EPSG axis-order")), JSON.stringify(gmlMeta.axisOrderNotes));
const gmlId = gm?.id;

if (gmlId) {
  const res = await fetch(`${BASE}/api/geoos/datasets/${gmlId}`);
  const detail = await res.json();
  const feats = detail.dataset?.geojson?.features ?? [];
  const parcel1 = feats.find((f) => f.properties?.name === "Clifton block survey parcel 1");
  check("gml parcel with hole: 2 rings", parcel1?.geometry?.coordinates?.length === 2, String(parcel1?.geometry?.coordinates?.length));
  check("gml parcel lon/lat correct", parcel1?.geometry?.coordinates?.[0]?.[0]?.[0] === 67.001, JSON.stringify(parcel1?.geometry?.coordinates?.[0]?.[0]));
  const route = feats.find((f) => f.properties?.name === "Access traverse line");
  check("gml urn axis-order line swapped to lon/lat", route?.geometry?.coordinates?.[0]?.[0] === 67.010 && route?.geometry?.coordinates?.[0]?.[1] === 24.851, JSON.stringify(route?.geometry?.coordinates?.[0]));
  check("gml property extraction", parcel1?.properties?.zone === "residential" && parcel1?.properties?.areaHa === "6.8", JSON.stringify(parcel1?.properties));
}

// 4. DXF (text): 2 lines, closed LWPOLYLINE polygon, open LWPOLYLINE line, 2 points, circle-as-point, 2 text labels
const dxfText = readFileSync(`${fixtures}/karachi-plan.dxf`, "utf8");
r = await post("Karachi plan (DXF)", "dxf", dxfText);
check("dxf POST 201", r.status === 201, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 300)}`);
const dx = r.body.dataset;
check("dxf 9 features (5 points, 3 lines, 1 polygon)", dx?.featureCount === 9 && dx?.pointCount === 5 && dx?.lineCount === 3 && dx?.polygonCount === 1, JSON.stringify({ fc: dx?.featureCount, pt: dx?.pointCount, line: dx?.lineCount, poly: dx?.polygonCount }));
const dxfMeta = typeof dx?.metaJson === "string" ? JSON.parse(dx.metaJson) : dx?.metaJson ?? {};
check("dxf crs note honest", typeof dxfMeta.crsNote === "string" && dxfMeta.crsNote.includes("no CRS"), dxfMeta.crsNote);
check("dxf skipped ARC/other zero here", Object.keys(dxfMeta.skippedEntities ?? {}).length === 0, JSON.stringify(dxfMeta.skippedEntities));
const dxfId = dx?.id;

if (dxfId) {
  const res = await fetch(`${BASE}/api/geoos/datasets/${dxfId}`);
  const detail = await res.json();
  const feats = detail.dataset?.geojson?.features ?? [];
  const closed = feats.find((f) => f.geometry?.type === "Polygon");
  check("dxf closed LWPOLYLINE became polygon ring of 4", closed?.geometry?.coordinates?.[0]?.length === 4, JSON.stringify(closed?.geometry?.coordinates?.[0]?.length));
  check("dxf layer attribute captured", feats.some((f) => f.properties?.layer === "Control"), JSON.stringify(feats.map((f) => f.properties?.layer)));
  const label = feats.find((f) => f.properties?.text === "GCP-01");
  check("dxf TEXT label with position", !!label && label.geometry.coordinates[0] === 67.002 && label.geometry.coordinates[1] === 24.860, JSON.stringify(label?.geometry?.coordinates));
  const circ = feats.find((f) => f.properties?.radius !== undefined);
  check("dxf circle stored as center point with radius", !!circ && circ.geometry.coordinates[0] === 67.024 && circ.properties.radius === 0.002, JSON.stringify(circ?.geometry?.coordinates) + " r=" + circ?.properties?.radius);
  check("dxf bbox in Karachi lon/lat", dx?.bboxMinLon > 67.0 && dx?.bboxMaxLon < 67.05 && dx?.bboxMinLat > 24.84 && dx?.bboxMaxLat < 24.88, JSON.stringify([dx?.bboxMinLon, dx?.bboxMinLat, dx?.bboxMaxLon, dx?.bboxMaxLat]));
}

// 5. verbatim error paths
r = await post("not sqlite", "gpkg", Buffer.from("this is not a sqlite database at all, sorry").toString("base64"));
check("gpkg garbage bytes -> 400 verbatim", r.status === 400 && r.body.error.includes("SQLite format 3"), `status ${r.status} error ${r.body.error}`);
r = await post("empty gml", "gml", "<root><thing/></root>");
check("gml without gml geometry -> 400 verbatim", r.status === 400 && r.body.error.includes("zero features"), `status ${r.status} error ${r.body.error}`);
r = await post("dxf no entities", "dxf", "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1027\n0\nENDSEC\n0\nEOF\n");
check("dxf without entities -> 400 verbatim", r.status === 400 && r.body.error.includes("no entities"), `status ${r.status} error ${r.body.error}`);
r = await post("bad format", "gpkgx", "x");
check("unknown format -> 400 lists formats", r.status === 400 && r.body.error.includes("gpkg"), `status ${r.status} error ${r.body.error}`);

console.log(failures === 0 ? `\nALL CHECKS PASS` : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
