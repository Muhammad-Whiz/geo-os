#!/usr/bin/env node
// GEO OS Phase 3 driver verification: POST real fixtures to /api/geoos/datasets
// and assert the returned dataset rows (counts, bbox, format).
import { readFileSync } from "fs";
import { deflateSync } from "node:zlib";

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

// 1. zipped shapefile (base64)
const zipB64 = readFileSync(`${fixtures}/karachi-parcels.zip`).toString("base64");
let r = await post("Karachi parcels (shapefile zip)", "shapefile", zipB64);
check("shapefile POST 201", r.status === 201, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
check("shapefile 3 polygon features", r.body.dataset?.featureCount === 3 && r.body.dataset?.polygonCount === 3, JSON.stringify(r.body.dataset?.featureCount));
check("shapefile format stored", r.body.dataset?.format === "shapefile", r.body.dataset?.format);
check("shapefile bbox in Karachi", r.body.dataset?.bboxMinLon > 67.0 && r.body.dataset?.bboxMaxLon < 67.2 && r.body.dataset?.bboxMinLat > 24.8 && r.body.dataset?.bboxMaxLat < 24.86, JSON.stringify([r.body.dataset?.bboxMinLon, r.body.dataset?.bboxMinLat, r.body.dataset?.bboxMaxLon, r.body.dataset?.bboxMaxLat]));
const shapefileId = r.body.dataset?.id;

// 2. KML (text)
const kmlText = readFileSync(`${fixtures}/karachi-survey.kml`, "utf8");
r = await post("Karachi survey run 42 (KML)", "kml", kmlText);
check("kml POST 201", r.status === 201, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
check("kml 4 features (2 polygons, 1 line, 1 point)", r.body.dataset?.featureCount === 4 && r.body.dataset?.polygonCount === 2 && r.body.dataset?.lineCount === 1 && r.body.dataset?.pointCount === 1, JSON.stringify(r.body.dataset));
const kmlId = r.body.dataset?.id;

// 3. KMZ (base64 zip)
const kmzB64 = readFileSync(`${fixtures}/karachi-survey.kmz`).toString("base64");
r = await post("Karachi survey run 42 (KMZ)", "kmz", kmzB64);
check("kmz POST 201", r.status === 201, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
check("kmz 4 features", r.body.dataset?.featureCount === 4, JSON.stringify(r.body.dataset?.featureCount));
const kmzId = r.body.dataset?.id;

// 4. verbatim error paths
r = await post("not a shapefile", "shapefile", Buffer.from("this is not a zip").toString("base64"));
check("garbage zip -> 400 verbatim", r.status === 400 && typeof r.body.error === "string" && r.body.error.length > 5, `status ${r.status} error ${r.body.error}`);
r = await post("kml with bad root", "kml", "<gml:FeatureCollection xmlns:gml='x'></gml:FeatureCollection>");
check("non-kml root -> 400 verbatim", r.status === 400 && r.body.error.includes("kml"), `status ${r.status} error ${r.body.error}`);
r = await post("zip without shp", "shapefile", deflateSync(Buffer.from("dummy")).toString("base64"));
check("zip without .shp -> 400 verbatim", r.status === 400, `status ${r.status} error ${r.body.error}`);

// 5. fetched back: shapefile content identical through the API round trip
const res = await fetch(`${BASE}/api/geoos/datasets/${shapefileId}`);
const detail = await res.json();
const first = detail.dataset.geojson.features[0];
check("shapefile round trip props", first.properties.parcel_nam === "Clifton Block A", JSON.stringify(first.properties).slice(0, 140));
check("shapefile round trip ring", Math.abs(first.geometry.coordinates[0][0][0] - 67.023) < 1e-9, JSON.stringify(first.geometry.coordinates[0][0][0]));

// cleanup: delete the three verification datasets so the list stays clean
for (const id of [shapefileId, kmlId, kmzId]) {
  const dres = await fetch(`${BASE}/api/geoos/datasets/${id}`, { method: "DELETE" });
  if (dres.status !== 200) console.log(`NOTE cleanup ${id} -> HTTP ${dres.status}`);
}

console.log(failures ? `\n${failures} FAILURES` : "\nALL DRIVER CHECKS PASS");
process.exit(failures ? 1 : 0);
