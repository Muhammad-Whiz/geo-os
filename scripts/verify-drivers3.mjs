#!/usr/bin/env node
// GEO OS driver verification round 3: the GeoTIFF/COG raster driver.
// POSTs real GDAL-generated fixtures to /api/geoos/datasets, asserts dataset
// rows and meta exactly, decodes the preview PNG, checks the fetched-back
// footprint, and exercises the verbatim 400 paths. Cleans up after itself.
import { readFileSync } from "fs";
import { PNG } from "pngjs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
let failures = 0;
const created = [];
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

// 1. single-band GeoTIFF (gdal-generated, WGS84, nodata 0, tiled 64x64)
const lcB64 = readFileSync(`${fixtures}/geo-karachi-lc.tif`).toString("base64");
let r = await post("Karachi land cover (GeoTIFF)", "geotiff", lcB64);
check("geotiff POST 201", r.status === 201, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
const lc = r.body.dataset;
if (lc?.id) created.push(lc.id);
check("geotiff format stored", lc?.format === "geotiff", lc?.format);
check("geotiff footprint 1 feature (1 polygon)", lc?.featureCount === 1 && lc?.polygonCount === 1, JSON.stringify({ fc: lc?.featureCount, poly: lc?.polygonCount }));
check("geotiff bbox exact [67.0, 24.9, 67.1, 25.0]", lc?.bboxMinLon === 67 && lc?.bboxMinLat === 24.9 && lc?.bboxMaxLon === 67.1 && lc?.bboxMaxLat === 25, JSON.stringify([lc?.bboxMinLon, lc?.bboxMinLat, lc?.bboxMaxLon, lc?.bboxMaxLat]));
const lcMeta = typeof lc?.metaJson === "string" ? JSON.parse(lc.metaJson) : {};
check("geotiff meta dims 96x96 1 band 8 bit", lcMeta.width === 96 && lcMeta.height === 96 && lcMeta.samplesPerPixel === 1 && lcMeta.bitsPerSample === 8, JSON.stringify({ w: lcMeta.width, h: lcMeta.height, sps: lcMeta.samplesPerPixel, bits: lcMeta.bitsPerSample }));
check("geotiff meta epsg 4326 + nodata 0 + tiled", lcMeta.crs?.epsg === 4326 && lcMeta.nodata === 0 && lcMeta.tiled === true, JSON.stringify({ epsg: lcMeta.crs?.epsg, nodata: lcMeta.nodata, tiled: lcMeta.tiled }));
check("geotiff stats band1 min 2 max 255 mean 128.41 nodata 352", lcMeta.stats?.[0]?.min === 2 && lcMeta.stats?.[0]?.max === 255 && Math.abs(lcMeta.stats?.[0]?.mean - 128.41) < 0.01 && lcMeta.stats?.[0]?.nodataCount === 352, JSON.stringify(lcMeta.stats));
check("geotiff preview is a PNG data URL", typeof lcMeta.preview?.bytes === "number" && lcMeta.preview.bytes > 300, JSON.stringify(lcMeta.preview));

// 2. preview decodes as a real PNG with the right dimensions
let detail = null;
if (lc?.id) {
  const res = await fetch(`${BASE}/api/geoos/datasets/${lc.id}`);
  detail = (await res.json()).dataset;
  const url = detail?.previewDataUrl ?? "";
  check("geotiff detail returns previewDataUrl", url.startsWith("data:image/png;base64,"), url.slice(0, 40));
  try {
    const b64 = url.slice(url.indexOf(",") + 1);
    const png = PNG.sync.read(Buffer.from(b64, "base64"));
    check("geotiff preview decodes 96x96 RGBA", png.width === 96 && png.height === 96 && png.data.length === 96 * 96 * 4, `got ${png.width}x${png.height} len ${png.data.length}`);
    // the gradient left edge must be transparent (nodata), a data pixel outside the nodata block opaque
    const left = png.data[(48 * 96 + 0) * 4 + 3];
    const mid = png.data[(48 * 96 + 60) * 4 + 3];
    check("geotiff nodata pixels transparent, data pixels opaque", left === 0 && mid === 255, `alpha left ${left} mid ${mid}`);
    const redTopRight = png.data[(0 * 96 + 95) * 4];
    check("geotiff gradient right edge near 255 red", redTopRight > 240, String(redTopRight));
  } catch (e) {
    check("geotiff preview decodes as PNG", false, e.message);
  }
  const feats = detail?.geojson?.features ?? [];
  check("geotiff fetchback footprint 1 polygon", feats.length === 1 && feats[0]?.geometry?.type === "Polygon", JSON.stringify(feats.map((f) => f?.geometry?.type)));
  const ring = feats[0]?.geometry?.coordinates?.[0] ?? [];
  check("geotiff footprint ring starts at south-west corner and closes", ring[0]?.[0] === 67 && ring[0]?.[1] === 24.9 && ring.length === 5 && ring[4][0] === 67 && ring[4][1] === 24.9, JSON.stringify(ring));
  check("geotiff footprint properties carry dims and epsg", feats[0]?.properties?.width === 96 && feats[0]?.properties?.epsg === 4326, JSON.stringify(feats[0]?.properties));
}

// 3. 3-band COG with overview
const cogB64 = readFileSync(`${fixtures}/geo-karachi-ortho-cog.tif`).toString("base64");
r = await post("Karachi ortho (COG)", "geotiff", cogB64);
check("cog POST 201", r.status === 201, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
const cog = r.body.dataset;
if (cog?.id) created.push(cog.id);
check("cog detected", JSON.parse(cog?.metaJson ?? "{}").cogDetected === true, cog?.metaJson?.slice(0, 120));
const cogMeta = typeof cog?.metaJson === "string" ? JSON.parse(cog.metaJson) : {};
check("cog dims 128x64 3 bands + 1 overview", cogMeta.width === 128 && cogMeta.height === 64 && cogMeta.samplesPerPixel === 3 && cogMeta.overviewCount === 1 && cogMeta.imageCount === 2, JSON.stringify({ w: cogMeta.width, h: cogMeta.height, sps: cogMeta.samplesPerPixel, ov: cogMeta.overviewCount, imgs: cogMeta.imageCount }));
check("cog bbox exact [67.2, 24.8, 67.4, 24.95]", cog?.bboxMinLon === 67.2 && cog?.bboxMinLat === 24.8 && cog?.bboxMaxLon === 67.4 && cog?.bboxMaxLat === 24.95, JSON.stringify([cog?.bboxMinLon, cog?.bboxMinLat, cog?.bboxMaxLon, cog?.bboxMaxLat]));
check("cog citation WGS 84", cogMeta.crs?.citation === "WGS 84", JSON.stringify(cogMeta.crs));
check("cog stats cover 3 bands", Array.isArray(cogMeta.stats) && cogMeta.stats.length === 3 && cogMeta.stats.every((s) => s.min === 0 && s.max === 255), JSON.stringify(cogMeta.stats));

// 4. verbatim 400 paths
r = await post("not a tiff", "geotiff", Buffer.from("this is definitely not a TIFF file, just some text bytes").toString("base64"));
check("non-TIFF bytes 400 with verbatim reason", r.status === 400 && String(r.body.error).includes("not a TIFF"), `status ${r.status} err ${String(r.body.error).slice(0, 120)}`);

const trunc = readFileSync(`${fixtures}/geo-karachi-lc.tif`).subarray(0, 3000);
r = await post("truncated tiff", "geotiff", Buffer.from(trunc).toString("base64"));
check("truncated TIFF 400", r.status === 400, `status ${r.status} err ${String(r.body.error).slice(0, 120)}`);

r = await post("unknown format", "tif", lcB64);
check("unknown format name 400", r.status === 400 && String(r.body.error).includes("format must be"), `status ${r.status} err ${String(r.body.error).slice(0, 120)}`);

// 5. cleanup: delete everything created here so the db returns to its prior state
let deleted = 0;
for (const id of created) {
  const res = await fetch(`${BASE}/api/geoos/datasets/${id}`, { method: "DELETE" });
  if (res.ok) deleted++;
}
check("test datasets deleted", deleted === created.length, `${deleted}/${created.length}`);

console.log(failures === 0 ? "\nALL CHECKS PASS" : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
