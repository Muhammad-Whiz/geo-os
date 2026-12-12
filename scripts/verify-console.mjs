// GEO OS console verification. Exercises the /api/geoos/console route on the
// live dev server and cross-checks every number against independent
// computations performed here in the script (own haversine, the mgrs package,
// proj4, and turf). Exit code 0 only when every check passes.
//
// Usage: node scripts/verify-console.mjs   (dev server on :3000)
// Env:   BASE_URL=http://localhost:3000
import areaTurf from "@turf/area";
import bufferTurf from "@turf/buffer";
import lengthTurf from "@turf/length";
import { createRequire } from "node:module";

const require_ = createRequire(import.meta.url);
const mgrs = require_("mgrs");
const proj4 = require_("proj4");

const BASE = process.env.BASE_URL ?? "http://localhost:3000";

let passed = 0;
let failed = 0;
const numbers = {};

function check(name, cond, detail = "") {
  if (cond) {
    passed++;
    console.log(`PASS ${name}${detail ? ` | ${detail}` : ""}`);
  } else {
    failed++;
    console.error(`FAIL ${name}${detail ? ` | ${detail}` : ""}`);
  }
}

function relClose(a, b, tolPct) {
  if (b === 0) return Math.abs(a) <= 1e-9;
  return Math.abs(a - b) <= (tolPct / 100) * Math.abs(b);
}

function approx(a, b, tol) {
  return Math.abs(a - b) <= tol;
}

async function api(path, init) {
  const res = await fetch(BASE + path, init);
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { res, body };
}

async function runCommand(command, label) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const { res, body } = await api("/api/geoos/console", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command }),
    });
    if (res.status === 429) {
      const sec = parseInt(String(body?.error ?? "").match(/retry after (\d+)s/)?.[1] ?? "3", 10);
      console.log(`${label}: rate limited, waiting ${sec}s (attempt ${attempt})`);
      await new Promise((r) => setTimeout(r, (sec + 1) * 1000));
      continue;
    }
    return { res, body };
  }
  return { res: { status: 429, ok: false }, body: { error: "rate limited beyond retry budget" } };
}

// independent haversine (the same documented mean Earth radius the engine states)
const R = 6371008.8;
function hav(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

function feat(geometry) {
  return { type: "Feature", geometry, properties: null };
}

function square(lonMin, latMin, lonMax, latMax) {
  return [
    [lonMin, latMin],
    [lonMax, latMin],
    [lonMax, latMax],
    [lonMin, latMax],
    [lonMin, latMin],
  ];
}

function countRingsAndVertices(fc) {
  let rings = 0;
  let vertices = 0;
  const walk = (c) => {
    if (Array.isArray(c) && typeof c[0] === "number") vertices++;
    else if (Array.isArray(c)) c.forEach(walk);
  };
  const geom = fc.features[0].geometry;
  if (geom.type === "Polygon") {
    rings = geom.coordinates.length;
    geom.coordinates.forEach(walk);
  } else {
    rings = geom.coordinates.reduce((s, p) => s + p.length, 0);
    geom.coordinates.forEach(walk);
  }
  return { rings, vertices };
}

const EQUATOR_SQUARE = "POLYGON((0 0, 0.01 0, 0.01 0.01, 0 0.01, 0 0))";

async function main() {
  console.log(`verifying console against ${BASE}`);

  // 0. preflight
  const { res: hRes, body: hBody } = await api("/api/geoos/health");
  check("preflight: health reachable", hRes.status === 200 && Boolean(hBody?.version), `version ${hBody?.version}`);

  // 1. catalogue GET
  const { res: cRes, body: cBody } = await api("/api/geoos/console");
  const expectedNames = ["help", "ll", "dms2dd", "mgrs", "mgrsfwd", "dist", "area", "buffer", "bbox", "crs", "units", "basemap", "mode", "time", "ver"];
  const listed = (cBody?.commands ?? []).map((c) => c.name);
  check("catalogue: GET 200", cRes.status === 200);
  check(
    "catalogue: all 15 commands listed with usage and help",
    expectedNames.every((n) => listed.includes(n)) &&
      (cBody?.commands ?? []).every((c) => typeof c.usage === "string" && c.usage.length > 0 && typeof c.help === "string" && c.help.length > 0),
    listed.join(","),
  );

  // 2. dms2dd known answer: S 24 51 00 E 67 00 30 -> -24.85, 67.008333...
  const dms = await runCommand("dms2dd S 24 51 00 E 67 00 30", "dms2dd");
  check("dms2dd: HTTP 200 with computed result", dms.res.status === 200 && dms.body?.kind === "table");
  check("dms2dd: latitude exact within 1e-6", approx(dms.body?.payload?.lat ?? 1e9, -(24 + 51 / 60 + 0 / 3600), 1e-6), String(dms.body?.payload?.lat));
  check("dms2dd: longitude exact within 1e-6", approx(dms.body?.payload?.lon ?? 1e9, 67 + 30 / 3600, 1e-6), String(dms.body?.payload?.lon));
  numbers.dms2dd = { lat: dms.body?.payload?.lat, lon: dms.body?.payload?.lon };

  // 3. dms2dd validation: latitude magnitude 91 is rejected verbatim
  const dmsBad = await runCommand("dms2dd S 91 0 0 E 67 0 30", "dms2dd invalid");
  check("dms2dd: out-of-range latitude rejected with verbatim error", dmsBad.body?.kind === "error" && String(dmsBad.body?.message ?? "").includes("90"), dmsBad.body?.message);

  // 4. mgrs inverse against the mgrs package and the documented Karachi reference
  const mgrsRes = await runCommand("mgrs 42R TN 98038 51004", "mgrs");
  const point = mgrs.toPoint("42RTN9803851004");
  check("mgrs: HTTP 200 with computed result", mgrsRes.res.status === 200 && mgrsRes.body?.kind === "table");
  check("mgrs: matches independent mgrs.toPoint within 1e-6 deg", approx(mgrsRes.body?.payload?.lon ?? 1e9, point[0], 1e-6) && approx(mgrsRes.body?.payload?.lat ?? 1e9, point[1], 1e-6), `api ${mgrsRes.body?.payload?.lon}, ${mgrsRes.body?.payload?.lat}`);
  const karachiDelta = hav(24.8607, 67.0011, mgrsRes.body?.payload?.lat ?? 0, mgrsRes.body?.payload?.lon ?? 0);
  check("mgrs: lands within 2 m of documented Karachi reference 24.8607 67.0011", karachiDelta < 2, `${karachiDelta.toFixed(3)} m`);
  numbers.mgrs = { lon: mgrsRes.body?.payload?.lon, lat: mgrsRes.body?.payload?.lat, karachiDeltaM: karachiDelta };

  // 5. mgrs invalid reference is rejected verbatim
  const mgrsBad = await runCommand("mgrs ZZZZ", "mgrs invalid");
  check("mgrs: invalid reference rejected with verbatim mgrs error", mgrsBad.body?.kind === "error" && String(mgrsBad.body?.message ?? "").includes("MGRSPoint bad conversion"), mgrsBad.body?.message);

  // 6. mgrsfwd against the mgrs package
  const fwd = await runCommand("mgrsfwd 24.8607 67.0011 5", "mgrsfwd");
  const expectedFwd = mgrs.forward([67.0011, 24.8607], 5);
  check("mgrsfwd: string equals independent mgrs.forward", fwd.body?.kind === "text" && fwd.body?.payload?.mgrs === expectedFwd, `${fwd.body?.payload?.mgrs} vs ${expectedFwd}`);
  numbers.mgrsfwd = fwd.body?.payload?.mgrs;

  // 7. mgrsfwd polar rejection is verbatim
  const fwdBad = await runCommand("mgrsfwd 89.5 0 5", "mgrsfwd polar");
  check("mgrsfwd: polar point rejected with verbatim mgrs error", fwdBad.body?.kind === "error" && String(fwdBad.body?.message ?? "").includes("polar regions"), fwdBad.body?.message);

  // 8. dist Berlin -> Paris: 0.5% of independent haversine and of published ~878 km
  const dist = await runCommand("dist 52.52 13.405 48.8566 2.3522", "dist");
  const expectedDist = hav(52.52, 13.405, 48.8566, 2.3522);
  check("dist: HTTP 200 with computed result", dist.res.status === 200 && dist.body?.kind === "table");
  check("dist: within 0.5% of independent haversine", relClose(dist.body?.payload?.meters ?? 0, expectedDist, 0.5), `api ${dist.body?.payload?.meters}, expected ${expectedDist.toFixed(1)}`);
  check("dist: within 0.5% of published ~878 km Berlin-Paris", relClose(dist.body?.payload?.meters ?? 0, 878_000, 0.5), `${((dist.body?.payload?.meters ?? 0) / 1000).toFixed(2)} km`);
  numbers.dist = { meters: dist.body?.payload?.meters, bearingDeg: dist.body?.payload?.bearingDeg, independent: expectedDist };

  // 9. area of a documented 0.01 x 0.01 deg square at the equator
  const areaRes = await runCommand(`area "${EQUATOR_SQUARE}"`, "area");
  const sqFeature = feat({ type: "Polygon", coordinates: [square(0, 0, 0.01, 0.01)] });
  const expectedArea = areaTurf(sqFeature);
  const expectedPerim = lengthTurf(sqFeature, { units: "meters" });
  check("area: HTTP 200 with computed result", areaRes.res.status === 200 && areaRes.body?.kind === "table");
  check("area: within 1% of independent turf area", relClose(areaRes.body?.payload?.areaM2 ?? 0, expectedArea, 1), `api ${areaRes.body?.payload?.areaM2}, expected ${expectedArea.toFixed(1)}`);
  check("area: within 1% of documented ~1,231,914 m2", relClose(areaRes.body?.payload?.areaM2 ?? 0, 1_231_914, 1), `${areaRes.body?.payload?.areaM2}`);
  check("area: perimeter within 1% of independent turf length", relClose(areaRes.body?.payload?.perimeterM ?? 0, expectedPerim, 1), `api ${areaRes.body?.payload?.perimeterM}, expected ${expectedPerim.toFixed(1)}`);
  numbers.area = { areaM2: areaRes.body?.payload?.areaM2, perimeterM: areaRes.body?.payload?.perimeterM, independent: expectedArea };

  // 10. area of a polygon with a hole and a multipolygon both match turf exactly
  const holeWkt = "POLYGON((0 0, 0.01 0, 0.01 0.01, 0 0.01, 0 0),(0.002 0.002, 0.008 0.002, 0.008 0.008, 0.002 0.008, 0.002 0.002))";
  const holeRes = await runCommand(`area "${holeWkt}"`, "area hole");
  const holeExpected = areaTurf(feat({ type: "Polygon", coordinates: [
    square(0, 0, 0.01, 0.01),
    square(0.002, 0.002, 0.008, 0.008),
  ] }));
  check("area: polygon with hole within 0.001% of independent turf area", holeRes.body?.kind === "table" && relClose(holeRes.body?.payload?.areaM2 ?? 0, holeExpected, 0.001), `api ${holeRes.body?.payload?.areaM2}, expected ${holeExpected.toFixed(1)}`);
  const multiWkt = "MULTIPOLYGON(((0 0, 0.01 0, 0.01 0.01, 0 0.01, 0 0)),((10 10, 10.01 10, 10.01 10.01, 10 10.01, 10 10)))";
  const multiRes = await runCommand(`area "${multiWkt}"`, "area multi");
  const multiExpected = areaTurf(feat({ type: "MultiPolygon", coordinates: [
    [square(0, 0, 0.01, 0.01)],
    [square(10, 10, 10.01, 10.01)],
  ] }));
  check("area: multipolygon within 0.001% of independent turf area", multiRes.body?.kind === "table" && relClose(multiRes.body?.payload?.areaM2 ?? 0, multiExpected, 0.001), `api ${multiRes.body?.payload?.areaM2}, expected ${multiExpected.toFixed(1)}`);

  // 11. buffer: valid FeatureCollection, ring and vertex sanity, area matches independent turf buffer
  const buf = await runCommand(`buffer "${EQUATOR_SQUARE}" 500`, "buffer");
  const bufExpected = bufferTurf(sqFeature, 500, { units: "meters" });
  const bufAreaExpected = bufExpected ? areaTurf(bufExpected) : NaN;
  const bufFc = buf.body?.fc;
  const counts = bufFc && bufFc.features?.length ? countRingsAndVertices(bufFc) : { rings: 0, vertices: 0 };
  check("buffer: HTTP 200 with fc result", buf.res.status === 200 && buf.body?.kind === "fc");
  check("buffer: returns a valid FeatureCollection with one polygon feature", bufFc?.type === "FeatureCollection" && bufFc?.features?.length === 1 && bufFc?.features?.[0]?.geometry?.type === "Polygon", JSON.stringify(bufFc?.features?.[0]?.geometry?.type ?? "none"));
  check("buffer: polygon has rings and plenty of vertices", counts.rings >= 1 && counts.vertices > 20, `rings ${counts.rings}, vertices ${counts.vertices}`);
  check("buffer: area within 1% of independent turf buffer", relClose(buf.body?.payload?.areaM2 ?? 0, bufAreaExpected, 1), `api ${buf.body?.payload?.areaM2}, expected ${bufAreaExpected.toFixed(1)}`);
  numbers.buffer = { areaM2: buf.body?.payload?.areaM2, independent: bufAreaExpected, rings: counts.rings, vertices: counts.vertices };

  // 12. bbox exact on a known WKT
  const bboxRes = await runCommand('bbox "POLYGON((2 49, 3 49, 3 50, 2 50, 2 49))"', "bbox");
  const bb = bboxRes.body?.payload?.bbox ?? [];
  check("bbox: exact [2, 49, 3, 50] within 1e-9", bboxRes.body?.kind === "fit" && bb.length === 4 && approx(bb[0], 2, 1e-9) && approx(bb[1], 49, 1e-9) && approx(bb[2], 3, 1e-9) && approx(bb[3], 50, 1e-9), JSON.stringify(bb));
  numbers.bbox = bb;

  // 13. unknown command is verbatim
  const unknown = await runCommand("frobnicate", "unknown");
  check("unknown command: verbatim error naming the command", unknown.body?.kind === "error" && String(unknown.body?.message ?? "").includes('unknown command: "frobnicate"'), unknown.body?.message);
  numbers.unknown_message = unknown.body?.message;

  // 14. near-miss gets suggestions
  const near = await runCommand("dists 52.52 13.405 48.8566 2.3522", "near miss");
  check("near miss: suggestions include dist", near.body?.kind === "error" && Array.isArray(near.body?.suggestions) && near.body.suggestions.includes("dist"), JSON.stringify(near.body?.suggestions));

  // 15. invalid WKT names the exact defect
  const wktBad = await runCommand('area "POLYGON((0 0, 1 1))"', "invalid wkt");
  check("invalid WKT: verbatim ring error", wktBad.body?.kind === "error" && String(wktBad.body?.message ?? "").includes("ring 1 has 2 positions"), wktBad.body?.message);
  const wktUnclosed = await runCommand("area POLYGON((0 0, 1 0, 1 1", "unclosed wkt");
  check("unclosed WKT: verbatim unbalanced-parens error", wktUnclosed.body?.kind === "error" && String(wktUnclosed.body?.message ?? "").includes("unclosed WKT"), wktUnclosed.body?.message);

  // 16. crs UTM zone 34 against independent proj4
  const crs = await runCommand("crs epsg:32634 59.3294 18.0687", "crs");
  const crsExpected = proj4("+proj=longlat +datum=WGS84 +no_defs", "+proj=utm +zone=34 +datum=WGS84 +units=m +no_defs", [18.0687, 59.3294]);
  check("crs: HTTP 200 with computed result", crs.res.status === 200 && crs.body?.kind === "table");
  check("crs: easting within 1e-3 m of independent proj4", approx(crs.body?.payload?.x ?? 0, crsExpected[0], 1e-3), `api ${crs.body?.payload?.x}, expected ${crsExpected[0].toFixed(6)}`);
  check("crs: northing within 1e-3 m of independent proj4", approx(crs.body?.payload?.y ?? 0, crsExpected[1], 1e-3), `api ${crs.body?.payload?.y}, expected ${crsExpected[1].toFixed(6)}`);
  numbers.crs = { easting: crs.body?.payload?.x, northing: crs.body?.payload?.y, independent: crsExpected };

  // 17. crs unsupported code is verbatim
  const crsBad = await runCommand("crs epsg:1234 59.3 18.06", "crs unsupported");
  check("crs: unsupported EPSG rejected verbatim with supported list", crsBad.body?.kind === "error" && String(crsBad.body?.message ?? "").includes("unsupported EPSG:1234"), crsBad.body?.message);

  // 18. client-only commands return client action descriptors
  const units = await runCommand("units km", "units");
  check("units: returns client action setUnits km", units.body?.kind === "client" && units.body?.action?.type === "setUnits" && units.body?.action?.value === "km", JSON.stringify(units.body?.action));
  const basemap = await runCommand("basemap satellite", "basemap");
  check("basemap: returns client action setBasemap satellite", basemap.body?.kind === "client" && basemap.body?.action?.type === "setBasemap" && basemap.body?.action?.value === "satellite", JSON.stringify(basemap.body?.action));
  const ver = await runCommand("ver", "ver");
  check("ver: returns client action ver", ver.body?.kind === "client" && ver.body?.action?.type === "ver", JSON.stringify(ver.body?.action));

  // 19. missing command field is an honest 400
  const { res: bareRes, body: bareBody } = await api("/api/geoos/console", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  check("bare POST: honest 400 with usage", bareRes.status === 400 && String(bareBody?.error ?? "").includes("missing command"), bareBody?.error);

  console.log("");
  console.log("exact numbers for the report:");
  console.log(JSON.stringify(numbers, null, 2));
  console.log("");
  console.log(`${passed}/${passed + failed} checks passed`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(`verify crashed: ${e instanceof Error ? e.stack : String(e)}`);
  process.exit(1);
});
