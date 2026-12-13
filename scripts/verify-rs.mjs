// GEO OS rs verifier: exact index and zonal expectations on planted band
// grids through the live route on localhost:3000. Exit nonzero on failure.
const BASE = "http://localhost:3000/api/geoos/rs";
let pass = 0, fail = 0;
const failures = [];

function ok(cond, name) {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; failures.push(name); console.log(`FAIL ${name}`); }
}

async function call(action, payload = {}) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(BASE, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, ...payload }),
    });
    const data = await res.json();
    if (res.status === 429) {
      const retryAfter = Number(data.retryAfterSec ?? 10);
      console.log(`  rate limited on ${action}, honest backoff ${retryAfter}s`);
      await new Promise((r) => setTimeout(r, (retryAfter + 1) * 1000));
      continue;
    }
    return { status: res.status, data };
  }
  return { status: 429, data: { error: "rate limited after retries" } };
}

const cell = 0.001;
const gridMeta = { rows: 8, cols: 8, cellDeg: cell, minLon: 67.0, minLat: 24.8 };

// planted bands: rows 0-2 vegetation (nir 3500, red 800), rows 3-5 bare soil
// (nir 1800, red 1500), rows 6-7 water (nir 400, red 300); green 900/1600/900
function bands(before) {
  const mk = () => Array.from({ length: 8 }, () => new Array(8).fill(0));
  const nir = mk(), red = mk(), green = mk();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      let n, rd, g;
      if (r < 3) { n = 3500; rd = 800; g = 900; }
      else if (r < 6) { n = 1800; rd = 1500; g = 1600; }
      else { n = 400; rd = 300; g = 900; }
      if (before && r >= 3 && r < 6) {
        // after date: bare soil converted to vegetation on rows 3-5
        n = 3200; rd = 900; g = 950;
      }
      nir[r][c] = n; red[r][c] = rd; green[r][c] = g;
    }
  }
  const band = (name, values) => ({ name, rows: 8, cols: 8, cellDeg: cell, minLon: 67.0, minLat: 24.8, values });
  return { nir: band("nir", nir), red: band("red", red), green: band("green", green) };
}

// exact NDVI values: veg (3500-800)/(3500+800) = 2700/4300 = 0.62790697674...
// soil (1800-1500)/3300 = 300/3300 = 0.09090909090...
// water (400-300)/700 = 100/700 = 0.14285714285...
const NDVI_VEG = 2700 / 4300;
const NDVI_SOIL = 300 / 3300;
const NDVI_WATER = 100 / 700;

const zones = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { label: "veg rows" }, geometry: { type: "Polygon", coordinates: [[[67.0, 24.8], [67.0 + 8 * cell, 24.8], [67.0 + 8 * cell, 24.8 + 3 * cell], [67.0, 24.8 + 3 * cell], [67.0, 24.8]]] } },
    { type: "Feature", properties: { label: "soil rows" }, geometry: { type: "Polygon", coordinates: [[[67.0, 24.8 + 3 * cell], [67.0 + 8 * cell, 24.8 + 3 * cell], [67.0 + 8 * cell, 24.8 + 6 * cell], [67.0, 24.8 + 6 * cell], [67.0, 24.8 + 3 * cell]]] } },
    { type: "Feature", properties: { label: "water rows" }, geometry: { type: "Polygon", coordinates: [[[67.0, 24.8 + 6 * cell], [67.0 + 8 * cell, 24.8 + 6 * cell], [67.0 + 8 * cell, 24.8 + 8 * cell], [67.0, 24.8 + 8 * cell], [67.0, 24.8 + 6 * cell]]] } },
  ],
};

async function main() {
  const cap = await fetch(BASE).then((r) => r.json());
  ok(cap.api === "/api/geoos/rs" && Array.isArray(cap.actions), "capability board");
  const bad = await call("nope");
  ok(bad.status === 400 && String(bad.data.error).includes("unknown action nope"), "unknown action verbatim 400");
  const badIdx = await call("index", { index: "NDSI", bands: bands(false) });
  ok(badIdx.status === 400 && String(badIdx.data.error).includes("index must be one of"), "unknown index verbatim 400");
  // misaligned bands must be rejected verbatim
  const shortNir = { ...bands(false).nir, rows: 7, values: bands(false).nir.values.slice(0, 7) };
  const misaligned = { ...bands(false), nir: shortNir };
  const mis = await call("index", { index: "NDVI", bands: misaligned });
  ok(mis.status === 400 && String(mis.data.error).includes("must be aligned"), "misaligned bands verbatim 400");

  // NDVI exact stats
  const idx = await call("index", { index: "NDVI", bands: bands(false) });
  ok(idx.status === 200 && idx.data.index === "NDVI", "NDVI computed");
  ok(Math.abs(idx.data.stats.min - NDVI_SOIL) < 1e-9, `min = soil NDVI ${NDVI_SOIL}: ${idx.data.stats.min}`);
  ok(Math.abs(idx.data.stats.max - NDVI_VEG) < 1e-9, `max = vegetation NDVI ${NDVI_VEG}: ${idx.data.stats.max}`);
  const expectedMean = (24 * NDVI_VEG + 24 * NDVI_SOIL + 16 * NDVI_WATER) / 64;
  ok(Math.abs(idx.data.stats.mean - expectedMean) < 1e-9, `mean exact over 24+24+16 pixels: ${idx.data.stats.mean} vs ${expectedMean}`);
  ok(idx.data.stats.validCount === 64 && idx.data.stats.nodataCount === 0, "64 valid pixels, no nodata");
  // histogram: 24 pixels in the NDVI bin between 0.5 and 0.6? veg 0.6279 lands
  // in bin floor((0.6279+1)/2*10)=8; soil 0.0909 -> bin 5; water 0.1429 -> bin 5
  ok(idx.data.histogram[8] === 24, `bin 8 (0.6..0.7) has 24 veg pixels: ${idx.data.histogram[8]}`);
  ok(idx.data.histogram[5] === 40, `bin 5 (0.0..0.1) has 40 soil+water pixels: ${idx.data.histogram[5]}`);

  // zonal: three horizontal bands, means exact
  const z = await call("zonal", { index: "NDVI", bands: bands(false), zones });
  ok(z.status === 200 && z.data.polygons === 3, "3 zones evaluated");
  const byIdx = z.data.results;
  ok(Math.abs(byIdx[0].mean - NDVI_VEG) < 1e-9, `veg zone mean exact: ${byIdx[0].mean}`);
  ok(Math.abs(byIdx[1].mean - NDVI_SOIL) < 1e-9, `soil zone mean exact: ${byIdx[1].mean}`);
  ok(Math.abs(byIdx[2].mean - NDVI_WATER) < 1e-9, `water zone mean exact: ${byIdx[2].mean}`);
  ok(byIdx[0].validCount === 24 && byIdx[1].validCount === 24 && byIdx[2].validCount === 16, `zone pixel counts 24/24/16: ${byIdx[0].validCount}/${byIdx[1].validCount}/${byIdx[2].validCount}`);
  // polygon area: full-width 3-row band = 8*3 cells of cell^2 degrees
  const expectedArea = (8 * cell * 111320) * (3 * cell * 111320 * Math.cos((24.815 * Math.PI) / 180));
  ok(Math.abs(byIdx[0].areaM2 - expectedArea) / expectedArea < 0.001, `veg zone area within 0.1 percent of planar estimate: ${byIdx[0].areaM2.toFixed(0)}`);
  const nonPoly = await call("zonal", { index: "NDVI", bands: bands(false), zones: { type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "Point", coordinates: [67, 24] } }] } });
  ok(nonPoly.status === 400 && String(nonPoly.data.error).includes("must be a Polygon"), "non-polygon zone verbatim 400");

  // change: soil rows converted to vegetation on the after date
  const ch = await call("change", { index: "NDVI", bandsBefore: bands(false), bandsAfter: bands(true), threshold: 0.2 });
  ok(ch.status === 200, "change 200");
  ok(ch.data.changedCount === 24, `24 changed pixels (soil rows): ${ch.data.changedCount}`);
  ok(ch.data.stats.validCount === 64, "64 valid change pixels");
  // the changed mean equals 24*delta + 40*0 over 64
  const delta = (3200 - 900) / (3200 + 900) - NDVI_SOIL;
  ok(Math.abs(ch.data.stats.mean - (24 * delta) / 64) < 1e-9, `mean delta exact: ${ch.data.stats.mean}`);

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (fail > 0) { console.log("FAILURES:\n" + failures.map((f) => "  " + f).join("\n")); process.exit(1); }
}

main().catch((e) => { console.error("HARNESS ERROR:", e && e.message ? e.message : e); process.exit(1); });
