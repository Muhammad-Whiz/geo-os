#!/usr/bin/env node
// GEO OS layout composer verification (task 5-e): mostly in-process checks
// against the real src/lib/geoos/layout-templates.ts module (node strip-types),
// plus live API calls only where data must be real: one dataset is created
// through POST /api/geoos/datasets and fetched back, so legend derivation,
// projection shapes and counts are proven against actual stored geometry.
// Covers: exact paper dims, preset coverage (100 percent, no overlaps), title
// block auto-date format, legend derivation, layout JSON round trip, page 2
// continuation row counts, scale math known answers and source wiring.
import { readFileSync } from "node:fs";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
let failures = 0;
let passes = 0;
function check(label, cond, detail) {
  if (cond) { passes++; console.log(`PASS ${label}`); }
  else { failures++; console.log(`FAIL ${label} :: ${detail}`); }
}

const lt = await import(new URL("../src/lib/geoos/layout-templates.ts", import.meta.url).href);

// ---- 0. dev server reachable (only network precondition) ----
try {
  const res = await fetch(`${BASE}/api/geoos/health`);
  const body = await res.json();
  check("dev server health 200", res.status === 200 && body.status === "ok", `status ${res.status}`);
} catch (e) {
  check("dev server health 200", false, e.message);
}

// ---- 1. paper template dims math (exact at 96 dpi) ----
console.log("== paper template dims ==");
const expect = {
  "a4-portrait": { pxW: 794, pxH: 1123, mmW: 210, mmH: 297 },
  "a4-landscape": { pxW: 1123, pxH: 794, mmW: 297, mmH: 210 },
  "a3-landscape": { pxW: 1587, pxH: 1123, mmW: 420, mmH: 297 },
  "letter-portrait": { pxW: 816, pxH: 1056, mmW: 215.9, mmH: 279.4 },
};
check("paper template list has exactly 4 entries", lt.PAPER_TEMPLATES.length === 4, `got ${lt.PAPER_TEMPLATES.length}`);
for (const t of lt.PAPER_TEMPLATES) {
  const e = expect[t.id];
  check(`${t.id} px dims exact ${e.pxW}x${e.pxH}`, t.pxW === e.pxW && t.pxH === e.pxH, `got ${t.pxW}x${t.pxH}`);
  check(`${t.id} mm dims exact ${e.mmW}x${e.mmH}`, t.mmW === e.mmW && t.mmH === e.mmH, `got ${t.mmW}x${t.mmH}`);
  check(`${t.id} px equals round(mm at 96 dpi)`, t.pxW === Math.round(lt.mmToPx(t.mmW)) && t.pxH === Math.round(lt.mmToPx(t.mmH)), `computed ${Math.round(lt.mmToPx(t.mmW))}x${Math.round(lt.mmToPx(t.mmH))}`);
}
check("mmToPx exact known answer 210mm = 793.7007874", Math.abs(lt.mmToPx(210) - 793.7007874015749) < 1e-9, `got ${lt.mmToPx(210)}`);
check("paperById unknown id throws verbatim", (() => { try { lt.paperById("bogus"); return false; } catch (e) { return String(e.message).includes("unknown paper template id"); } })(), "no verbatim throw");

// ---- 2. preset region coverage: sums to 100 percent, zero overlaps ----
console.log("== preset region coverage ==");
check("preset list has exactly 4 presets", lt.LAYOUT_PRESETS.length === 4, `got ${lt.LAYOUT_PRESETS.length}`);
for (const p of lt.LAYOUT_PRESETS) {
  const cov = lt.presetCoverage(p);
  check(`${p.id} region areas sum to exactly 100`, Math.abs(cov.areaSum - 100) < 1e-9, `sum ${cov.areaSum}`);
  check(`${p.id} no overlapping region boxes`, cov.overlaps.length === 0, JSON.stringify(cov.overlaps));
  const b = lt.regionsBounds(p);
  check(`${p.id} regions tile the full page (bounds 0..100)`, b.minX === 0 && b.minY === 0 && Math.abs(b.maxX - 100) < 1e-9 && Math.abs(b.maxY - 100) < 1e-9, JSON.stringify(b));
  const areaNums = p.regions.map((r) => lt.regionArea(r));
  check(`${p.id} region areas are ${areaNums.map((a) => a.toFixed(2)).join(" + ")} = 100`, Math.abs(areaNums.reduce((a, c) => a + c, 0) - 100) < 1e-9, JSON.stringify(areaNums));
}
const full = lt.presetById("full-sheet");
const fullRegions = full.regions.map((r) => `${r.key}:${r.x},${r.y},${r.w},${r.h}`).join(" | ");
check("full-sheet region boxes match the documented tiling", fullRegions === "title:0,0,100,10 | map:0,10,68,62 | legend:68,10,32,44 | notes:68,54,32,18 | meta:0,72,100,28", fullRegions);
check("map-notes preset carries 6 notes rows on page 1", lt.presetById("map-notes").notesRowsOnPage === 6, `got ${lt.presetById("map-notes").notesRowsOnPage}`);
check("full-sheet preset carries 3 notes rows on page 1", full.notesRowsOnPage === 3, `got ${full.notesRowsOnPage}`);
check("rectsIntersect true for real overlap, false for shared edge", lt.rectsIntersect({ key: "a", x: 0, y: 0, w: 50, h: 50, label: "" }, { key: "b", x: 25, y: 25, w: 50, h: 50, label: "" }) === true && lt.rectsIntersect({ key: "a", x: 0, y: 0, w: 50, h: 50, label: "" }, { key: "b", x: 50, y: 0, w: 50, h: 50, label: "" }) === false, "overlap detection wrong");

// ---- 3. title block auto-date format ----
console.log("== title block ==");
const today = new Date().toISOString().slice(0, 10);
const tbDefault = lt.defaultTitleBlock();
check("auto date format YYYY-MM-DD", lt.isIsoDate(tbDefault.date), `got ${tbDefault.date}`);
check("auto date equals real current UTC date", tbDefault.date === today, `got ${tbDefault.date} expected ${today}`);
check("default title used when blank", lt.defaultTitleBlock({ title: "   " }).title === "Untitled map view", `got ${lt.defaultTitleBlock({ title: "   " }).title}`);
check("provided ISO date preserved", lt.defaultTitleBlock({ date: "2026-01-31" }).date === "2026-01-31", `got ${lt.defaultTitleBlock({ date: "2026-01-31" }).date}`);
check("non-ISO date replaced with today", lt.defaultTitleBlock({ date: "31/01/2026" }).date === today, `got ${lt.defaultTitleBlock({ date: "31/01/2026" }).date}`);
check("title block has 7 fields", ["title", "subtitle", "author", "org", "date", "crs", "scaleText"].every((k) => k in tbDefault), JSON.stringify(Object.keys(tbDefault)));

// ---- 4. real dataset through the API, legend derivation, projection shapes ----
console.log("== real dataset legend derivation ==");
const stamp = new Date().toISOString().replace(/[^a-zA-Z0-9]/g, "").slice(0, 14);
const fc = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", geometry: { type: "Point", coordinates: [67.0101, 24.8501] }, properties: { name: "CP-1" } },
    { type: "Feature", geometry: { type: "Point", coordinates: [67.0202, 24.8602] }, properties: { name: "CP-2" } },
    { type: "Feature", geometry: { type: "Point", coordinates: [67.0303, 24.8703] }, properties: { name: "CP-3" } },
    { type: "Feature", geometry: { type: "LineString", coordinates: [[67.05, 24.85], [67.07, 24.87]] }, properties: { road: "access" } },
    { type: "Feature", geometry: { type: "LineString", coordinates: [[67.06, 24.86], [67.08, 24.88]] }, properties: { road: "drain" } },
    { type: "Feature", geometry: { type: "Polygon", coordinates: [[[67.10, 24.90], [67.11, 24.90], [67.11, 24.91], [67.10, 24.91], [67.10, 24.90]]] }, properties: { parcel: "P-11" } },
  ],
};
const postRes = await fetch(`${BASE}/api/geoos/datasets`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ name: `Verify Layout Composer ${stamp}`, format: "geojson", content: JSON.stringify(fc) }),
});
const postBody = await postRes.json().catch(() => ({}));
check("dataset POST 201", postRes.status === 201, `status ${postRes.status} ${JSON.stringify(postBody).slice(0, 200)}`);
const ds = postBody.dataset;
check("dataset stored counts 6 features, 3/2/1 kinds", ds?.featureCount === 6 && ds?.pointCount === 3 && ds?.lineCount === 2 && ds?.polygonCount === 1, JSON.stringify({ featureCount: ds?.featureCount, pointCount: ds?.pointCount, lineCount: ds?.lineCount, polygonCount: ds?.polygonCount }));
check("dataset stored bbox 67.0101,24.85 to 67.11,24.91", ds?.bboxMinLon === 67.0101 && ds?.bboxMinLat === 24.85 && ds?.bboxMaxLon === 67.11 && ds?.bboxMaxLat === 24.91, JSON.stringify([ds?.bboxMinLon, ds?.bboxMinLat, ds?.bboxMaxLon, ds?.bboxMaxLat]));

const listRes = await fetch(`${BASE}/api/geoos/datasets`);
const listBody = await listRes.json().catch(() => ({}));
check("datasets GET 200", listRes.status === 200, `status ${listRes.status}`);
const listed = (listBody.datasets ?? []).find((d) => d.id === ds.id);
check("created dataset listed by GET /api/geoos/datasets", !!listed, `total ${listBody.datasets?.length ?? 0}`);

const entries = lt.legendFromDatasetSummary(listed ?? ds);
check("legend derived exactly 3 entries (3 kinds present)", entries.length === 3, `got ${entries.length}`);
check("legend point entry count 3", entries.some((e) => e.kind === "point" && e.count === 3), JSON.stringify(entries));
check("legend line entry count 2", entries.some((e) => e.kind === "line" && e.count === 2), JSON.stringify(entries));
check("legend polygon entry count 1", entries.some((e) => e.kind === "polygon" && e.count === 1), JSON.stringify(entries));
check("legend entry labels carry the dataset name", entries.every((e) => e.label.includes(ds.name)), JSON.stringify(entries.map((e) => e.label)));
check("legend entries default enabled and carry swatch colors", entries.every((e) => e.enabled === true && /^#[0-9a-f]{6}$/i.test(e.color)), JSON.stringify(entries.map((e) => [e.color, e.enabled])));
check("legend swatch colors match the exporter palette", entries.find((e) => e.kind === "point").color === "#dc2626" && entries.find((e) => e.kind === "line").color === "#2563eb" && entries.find((e) => e.kind === "polygon").color === "#16a34a", JSON.stringify(entries.map((e) => e.color)));

const detailRes = await fetch(`${BASE}/api/geoos/datasets/${encodeURIComponent(ds.id)}`);
const detailBody = await detailRes.json().catch(() => ({}));
check("dataset detail GET 200 with geojson", detailRes.status === 200 && detailBody.dataset?.geojson?.type === "FeatureCollection", `status ${detailRes.status}`);
const proj = lt.projectFcToSvgShapes(detailBody.dataset.geojson, 800);
check("projection: exactly 6 usable shapes", proj.shapes.length === 6, `got ${proj.shapes.length}`);
const kinds = { point: 0, line: 0, polygon: 0 };
for (const s of proj.shapes) kinds[s.kind]++;
check("projection kind split 3 point / 2 line / 1 polygon", kinds.point === 3 && kinds.line === 2 && kinds.polygon === 1, JSON.stringify(kinds));
check("projection viewBox present with positive extent", !!proj.viewBox && proj.viewBox[2] > 0 && proj.viewBox[3] > 0, JSON.stringify(proj.viewBox));
const p0 = proj.shapes.find((s) => s.kind === "point").points[0];
check("projection first point matches Web Mercator normalization", Math.abs(p0[0] - lt.mercatorNormX(67.0101)) < 1e-12 && Math.abs(p0[1] - lt.mercatorNormY(24.8501)) < 1e-12, JSON.stringify(p0));
check("mercatorNormX(0)=0.5, (-180)=0, (180)=1", lt.mercatorNormX(0) === 0.5 && lt.mercatorNormX(-180) === 0 && lt.mercatorNormX(180) === 1, `${lt.mercatorNormX(0)}, ${lt.mercatorNormX(-180)}, ${lt.mercatorNormX(180)}`);
check("mercatorNormY(0)=0.5 and clamp at 85.051129", lt.mercatorNormY(0) === 0.5 && Math.abs(lt.mercatorNormY(85.051129)) < 0.001 && Math.abs(lt.mercatorNormY(-85.051129) - 1) < 0.001, `${lt.mercatorNormY(0)}, ${lt.mercatorNormY(85.051129)}`);
const emptyProj = lt.projectFcToSvgShapes({ type: "FeatureCollection", features: [] });
check("empty collection projects to honest null viewBox", emptyProj.viewBox === null && emptyProj.shapes.length === 0, JSON.stringify(emptyProj.viewBox));

// ---- 5. layout JSON round trip ----
console.log("== layout JSON round trip ==");
const doc = {
  kind: "geoos-layout",
  version: 1,
  paper: "a3-landscape",
  preset: "full-sheet",
  titleBlock: { title: "Round trip sheet", subtitle: "verify-layout", author: "verify-layout.mjs", org: "GEO OS", date: today, crs: "EPSG:4326 (WGS84) source data", scaleText: "1:530,093" },
  legend: [
    { id: `${ds.id}-point`, label: `${ds.name} (points)`, kind: "point", color: "#dc2626", count: 3, enabled: true },
    { id: `${ds.id}-polygon`, label: `${ds.name} (polygons)`, kind: "polygon", color: "#16a34a", count: 1, enabled: false },
  ],
  notes: "first line\nsecond line",
  generatedAt: new Date().toISOString(),
};
const json = lt.serializeLayout(doc);
const back = lt.parseLayout(json);
check("parseLayout round trip deep-equals the original doc", lt.layoutDocsEqual(doc, back), JSON.stringify(back).slice(0, 300));
check("round trip preserves disabled legend entries", back.legend[1].enabled === false, JSON.stringify(back.legend[1]));
check("round trip preserves notes text", back.notes === "first line\nsecond line", JSON.stringify(back.notes));
check("round trip preserves paper and preset", back.paper === "a3-landscape" && back.preset === "full-sheet", `${back.paper} ${back.preset}`);
const mutated = { ...back, paper: "a4-portrait" };
check("layoutDocsEqual detects mutation", lt.layoutDocsEqual(doc, mutated) === false, "mutation not detected");
const badJson = (() => { try { lt.parseLayout("{not json"); return null; } catch (e) { return e; } })();
check("parseLayout bad json fails verbatim", badJson !== null && String(badJson.message).includes("layout JSON parse failed verbatim"), String(badJson));
const badKind = (() => { try { lt.parseLayout(JSON.stringify({ kind: "other" })); return null; } catch (e) { return e; } })();
check("parseLayout wrong kind fails verbatim", badKind !== null && String(badKind.message).includes("not a geoos-layout"), String(badKind));
const badPaper = (() => { try { lt.parseLayout(JSON.stringify({ kind: "geoos-layout", version: 1, paper: "bogus" })); return null; } catch (e) { return e; } })();
check("parseLayout unknown paper fails verbatim", badPaper !== null && String(badPaper.message).includes("unknown paper"), String(badPaper));

// ---- 6. page 2 continuation row counts ----
console.log("== page 2 continuation ==");
const seven = [1, 2, 3, 4, 5, 6, 7];
const planA = lt.planNotePages(seven, 6, 40);
check("7 rows with page 1 limit 6: page1 6, page2 1, overflow 0", planA.page1.length === 6 && planA.page2.length === 1 && planA.overflow === 0, JSON.stringify({ p1: planA.page1.length, p2: planA.page2.length, ov: planA.overflow }));
check("page 2 continues with row 7 only", planA.page2[0] === 7, JSON.stringify(planA.page2));
const fifty = Array.from({ length: 50 }, (_, i) => i + 1);
const planB = lt.planNotePages(fifty, 6, 40);
check("50 rows with page 1 limit 6: page1 6, page2 40, overflow 4", planB.page1.length === 6 && planB.page2.length === 40 && planB.overflow === 4, JSON.stringify({ p1: planB.page1.length, p2: planB.page2.length, ov: planB.overflow }));
const none = lt.planNotePages([], 6, 40);
check("0 rows: honest empty pages", none.page1.length === 0 && none.page2.length === 0 && none.overflow === 0, JSON.stringify({ p1: none.page1.length, p2: none.page2.length, ov: none.overflow }));
const noNotesRegion = lt.planNotePages(seven, 0, 40);
check("preset without notes region sends all 7 rows to page 2", noNotesRegion.page1.length === 0 && noNotesRegion.page2.length === 7, JSON.stringify({ p1: noNotesRegion.page1.length, p2: noNotesRegion.page2.length }));

// ---- 7. scale math known answers ----
console.log("== scale math ==");
check("metersPerPixel(0,0) = 156543.03392", lt.metersPerPixel(0, 0) === 156543.03392, `got ${lt.metersPerPixel(0, 0)}`);
check("metersPerPixel halves per zoom level", Math.abs(lt.metersPerPixel(0, 1) - 78271.51696) < 1e-9, `got ${lt.metersPerPixel(0, 1)}`);
check("paperMetersPerPixel = 0.00026458333 m/px at 96 dpi", Math.abs(lt.paperMetersPerPixel() - 0.0002645833333333333) < 1e-15, `got ${lt.paperMetersPerPixel()}`);
check("RF from mpp at equator zoom 0 = 591,658,266", lt.representativeFractionFromMpp(156543.03392) === Math.round((156543.03392 * 96) / 0.0254), `got ${lt.representativeFractionFromMpp(156543.03392)}`);
check("RF known answer 1000 m over 500 mm = 2000", lt.representativeFraction(1000, 500) === 2000, `got ${lt.representativeFraction(1000, 500)}`);
check("RF zero-safe for empty inputs", lt.representativeFraction(0, 500) === 0 && lt.representativeFraction(1000, 0) === 0, "zero not handled");
check("metersPerDegreeLon(0) = 111319.49079327358", lt.metersPerDegreeLon(0) === 111319.49079327358, `got ${lt.metersPerDegreeLon(0)}`);
check("bbox ground width of 1 degree at equator = 111319.49079327358 m", lt.bboxGroundWidthMeters([0, 0, 1, 0]) === 111319.49079327358, `got ${lt.bboxGroundWidthMeters([0, 0, 1, 0])}`);
check("1 degree bbox across A4 portrait full width = 1:530,093", lt.representativeFraction(lt.bboxGroundWidthMeters([0, 0, 1, 0]), 210) === 530093, `got ${lt.representativeFraction(lt.bboxGroundWidthMeters([0, 0, 1, 0]), 210)}`);
check("scaleTextFromRf(2000) = 1:2,000", lt.scaleTextFromRf(2000) === "1:2,000", `got ${lt.scaleTextFromRf(2000)}`);
check("scaleTextFromRf(0) honest unavailable", lt.scaleTextFromRf(0) === "scale unavailable", `got ${lt.scaleTextFromRf(0)}`);
const bar = lt.niceScaleFromMpp(156543.03392);
check("nice scale bar at zoom 0 equator: 50,000 km at 319 px", bar.label === "50,000 km" && bar.px === 319 && bar.meters === 50000000, JSON.stringify(bar));
const bar2 = lt.niceScaleFromMpp(lt.metersPerPixel(24.85, 13));
check("nice scale bar at lat 24.85 zoom 13 picks a 1-2-5 nice value", [2000000, 1000000, 500000, 200000, 100000, 50000, 20000, 10000, 5000, 2000, 1000].includes(bar2.meters), JSON.stringify(bar2));

// ---- 8. source wiring of both components ----
console.log("== source wiring ==");
const sheetSrc = readFileSync(new URL("../src/components/geoos/print-sheet.tsx", import.meta.url), "utf8");
check("print-sheet imports the shared template module", sheetSrc.includes("@/lib/geoos/layout-templates"), "import missing");
check("print-sheet wires planNotePages for the continuation", sheetSrc.includes("planNotePages(notes, preset.notesRowsOnPage"), "planNotePages not wired");
check("print-sheet prints Page 1 of 2 label", sheetSrc.includes("Page 1 of 2"), "label missing");
check("print-sheet prints Page 2 of 2 label", sheetSrc.includes("Page 2 of 2"), "label missing");
check("print-sheet preserves the Built by MuhammadWhiz attribution", sheetSrc.includes("Built by MuhammadWhiz"), "attribution missing");
check("print-sheet keeps html2canvas-pro PNG capture", sheetSrc.includes("html2canvas"), "capture missing");
check("print-sheet keeps backward compatible props", sheetSrc.includes("open: boolean") && sheetSrc.includes("onClose: () => void") && sheetSrc.includes("mapEl: HTMLDivElement | null"), "props contract changed");
check("print-sheet accepts optional initialLayout", sheetSrc.includes("initialLayout?: LayoutDoc"), "optional prop missing");
check("print-sheet renders template picker with all 4 papers", sheetSrc.includes("PAPER_TEMPLATES.map"), "picker missing");
check("print-sheet renders preset picker with all 4 presets", sheetSrc.includes("LAYOUT_PRESETS.map"), "picker missing");
check("print-sheet renders composition preview before capture", sheetSrc.includes("layout composition preview"), "preview missing");
check("print-sheet legend builder toggles entries", sheetSrc.includes("toggle legend entry"), "toggle missing");
check("print-sheet print CSS sets @page size from template", sheetSrc.includes("@page { size:"), "@page missing");
check("print-sheet has no em dash", !sheetSrc.includes("\u2014"), "em dash found");
const appSrc = readFileSync(new URL("../src/components/geoos/layout-app.tsx", import.meta.url), "utf8");
check("layout-app exports named LayoutApp", appSrc.includes("export function LayoutApp"), "export missing");
check("layout-app does not import the map store", !appSrc.includes("./store"), "unexpected store import");
check("layout-app fetches dataset list", appSrc.includes("/api/geoos/datasets"), "fetch missing");
check("layout-app prints through a print-scoped container", appSrc.includes("layout-print-app") && appSrc.includes("window.print()"), "print scoping missing");
check("layout-app shows honest no-geometry placeholder", appSrc.includes("no geometry preview"), "placeholder missing");
check("layout-app copies layout JSON", appSrc.includes("Copy layout JSON") && appSrc.includes("serializeLayout"), "copy missing");
check("layout-app preserves the Built by MuhammadWhiz attribution", appSrc.includes("Built by MuhammadWhiz"), "attribution missing");
check("layout-app has no em dash", !appSrc.includes("\u2014"), "em dash found");
const libSrc = readFileSync(new URL("../src/lib/geoos/layout-templates.ts", import.meta.url), "utf8");
check("layout-templates has no em dash", !libSrc.includes("\u2014"), "em dash found");
check("layout-templates has zero external imports", !/^import\s/m.test(libSrc), "unexpected import found");

// ---- summary ----
console.log("== summary ==");
console.log(`dataset used: ${ds.name} (id ${ds.id}), counts ${ds.featureCount}/${ds.pointCount}/${ds.lineCount}/${ds.polygonCount}`);
console.log(`verify-layout: ${passes}/${passes + failures} checks passed`);
process.exit(failures === 0 ? 0 : 1);
