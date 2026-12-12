#!/usr/bin/env node
// GEO OS report builder verification (task 3-e): creates 2 REAL datasets and
// 1 REAL project through the live API, then drives the full reports pipeline:
// compose (stored vs recomputed counts + match flag), render (standalone HTML
// with balanced tags and real numbers), save (SystemSetting geoos-report:<id>),
// list, fetch-back identity, and honest verbatim error paths.
const BASE = process.env.BASE_URL ?? "http://localhost:3000";
let failures = 0;
let passes = 0;
function check(label, cond, detail) {
  if (cond) { passes++; console.log(`PASS ${label}`); }
  else { failures++; console.log(`FAIL ${label} :: ${detail}`); }
}

async function postJson(path, payload) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  let body;
  try { body = await res.json(); } catch { body = { raw: "(non-json body)" }; }
  return { status: res.status, body };
}

// ---- balanced tag parser (basic): stack-based, void elements ignored ----
const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
function checkBalanced(html, label) {
  const stack = [];
  const counts = {};
  const re = /<\/?([a-zA-Z][a-zA-Z0-9]*)((?:[^>"']|"[^"]*"|'[^']*')*?)>/g;
  let m;
  let ok = true;
  let detail = "";
  while ((m = re.exec(html)) !== null) {
    const name = m[1].toLowerCase();
    const closing = m[0][1] === "/";
    const selfClosing = /\/\s*$/.test(m[2]);
    counts[name] = (counts[name] ?? 0) + 1;
    if (VOID_TAGS.has(name) || selfClosing) continue;
    if (!closing) stack.push(name);
    else {
      const top = stack.pop();
      if (top !== name) {
        ok = false;
        detail = `close </${name}> while stack top is <${top ?? "nothing"}> (offset ${m.index})`;
        break;
      }
    }
  }
  if (ok && stack.length) { ok = false; detail = `unclosed tags remain: ${stack.join(", ")}`; }
  check(`${label}: balanced tags`, ok, detail || "stack not empty");
  check(`${label}: <table> opened equals closed`, (counts.table ?? 0) % 2 === 0 && (counts.table ?? 0) > 0, `table count ${counts.table ?? 0}`);
  check(`${label}: <html> opened equals closed`, counts.html === 2, `html count ${counts.html ?? 0}`);
  return counts;
}

console.log("== verify-reports: creating 2 real datasets and 1 real project ==");

// 1. real dataset A: 3 points around Karachi
const pointsFc = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", geometry: { type: "Point", coordinates: [67.0101, 24.8501] }, properties: { name: "CP-1", kind: "control" } },
    { type: "Feature", geometry: { type: "Point", coordinates: [67.0202, 24.8602] }, properties: { name: "CP-2", kind: "control" } },
    { type: "Feature", geometry: { type: "Point", coordinates: [67.0303, 24.8703] }, properties: { name: "BM-9", kind: "benchmark" } },
  ],
};
let r = await postJson("/api/geoos/datasets", { name: "Verify Report Control Points", format: "geojson", content: JSON.stringify(pointsFc) });
check("dataset A POST 201", r.status === 201, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
const dsA = r.body.dataset;
check("dataset A stored counts 3/3/0/0", dsA?.featureCount === 3 && dsA?.pointCount === 3 && dsA?.lineCount === 0 && dsA?.polygonCount === 0, JSON.stringify(dsA));

// 2. real dataset B: 2 polygons + 2 lines
const mixedFc = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", geometry: { type: "Polygon", coordinates: [[[67.05, 24.85], [67.06, 24.85], [67.06, 24.86], [67.05, 24.86], [67.05, 24.85]]] }, properties: { parcel: "P-11" } },
    { type: "Feature", geometry: { type: "Polygon", coordinates: [[[67.07, 24.87], [67.08, 24.87], [67.08, 24.88], [67.07, 24.88], [67.07, 24.87]]] }, properties: { parcel: "P-12" } },
    { type: "Feature", geometry: { type: "LineString", coordinates: [[67.05, 24.85], [67.07, 24.87], [67.08, 24.88]] }, properties: { road: "access" } },
    { type: "Feature", geometry: { type: "LineString", coordinates: [[67.06, 24.86], [67.07, 24.87]] }, properties: { road: "drain" } },
  ],
};
r = await postJson("/api/geoos/datasets", { name: "Verify Report Parcels And Roads", format: "geojson", content: JSON.stringify(mixedFc) });
check("dataset B POST 201", r.status === 201, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
const dsB = r.body.dataset;
check("dataset B stored counts 4/0/2/2", dsB?.featureCount === 4 && dsB?.pointCount === 0 && dsB?.lineCount === 2 && dsB?.polygonCount === 2, JSON.stringify(dsB));

// 3. real project
r = await postJson("/api/geoos/projects", { name: "Verify Report Project", description: "project container created by verify-reports.mjs", centerLat: 24.86, centerLon: 67.06, zoom: 13 });
check("project POST 201", r.status === 201, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
const projectId = r.body.project?.id;
check("project id returned", typeof projectId === "string" && projectId.length > 5, JSON.stringify(r.body.project?.id));

console.log("== compose ==");

const input = {
  header: { title: "Verify Report Run 3e", subtitle: "automated composition check", author: "verify-reports.mjs", date: new Date().toISOString().slice(0, 10) },
  project: { projectId, datasetIds: [dsA.id, dsB.id] },
  sections: { project: true, analysis: true, notes: true, mapSnapshot: false },
  analysisBlocks: [{ label: "Client metadata", json: JSON.stringify({ crs: "EPSG:4326", reviewed: true, sheets: 2 }) }],
  notes: "First paragraph of verification notes.\n\nSecond paragraph with exact token ZXQ-7788.",
};
r = await postJson("/api/geoos/reports", { action: "compose", doc: input });
check("compose POST 200", r.status === 200, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 300)}`);
const doc = r.body.doc;
check("compose returns geoos-report doc", doc?.kind === "geoos-report" && doc?.version === 1, JSON.stringify({ kind: doc?.kind, version: doc?.version }));
check("compose 2 dataset rows", Array.isArray(doc?.datasets) && doc.datasets.length === 2, JSON.stringify(doc?.datasets?.length));
const rowA = doc?.datasets?.[0];
const rowB = doc?.datasets?.[1];
check("dataset A row name/format from DB", rowA?.name === "Verify Report Control Points" && rowA?.format === "geojson", JSON.stringify({ name: rowA?.name, format: rowA?.format }));
check("dataset A stored counts present", rowA?.stored?.featureCount === 3 && rowA?.stored?.pointCount === 3, JSON.stringify(rowA?.stored));
check("dataset A recomputed counts present", rowA?.recomputed?.featureCount === 3 && rowA?.recomputed?.pointCount === 3 && rowA?.recomputed?.bbox !== null, JSON.stringify(rowA?.recomputed));
check("dataset A match flag true", rowA?.match === true, `match ${rowA?.match}`);
check("dataset B stored counts present", rowB?.stored?.featureCount === 4 && rowB?.stored?.lineCount === 2 && rowB?.stored?.polygonCount === 2, JSON.stringify(rowB?.stored));
check("dataset B recomputed counts present", rowB?.recomputed?.featureCount === 4 && rowB?.recomputed?.polygonCount === 2, JSON.stringify(rowB?.recomputed));
check("dataset B match flag true", rowB?.match === true, `match ${rowB?.match}`);
check("dataset A bbox recomputed equals stored", JSON.stringify(rowA?.recomputed?.bbox) === JSON.stringify([67.0101, 24.8501, 67.0303, 24.8703]), JSON.stringify(rowA?.recomputed?.bbox));
check("project row fetched from DB", doc?.project?.name === "Verify Report Project" && doc?.project?.id === projectId, JSON.stringify(doc?.project));
check("analysis aggregate real", doc?.analysis?.aggregate?.datasetCount === 2 && doc?.analysis?.aggregate?.featureCount === 7 && doc?.analysis?.aggregate?.pointCount === 3 && doc?.analysis?.aggregate?.lineCount === 2 && doc?.analysis?.aggregate?.polygonCount === 2, JSON.stringify(doc?.analysis?.aggregate));
check("analysis block parsed", doc?.analysis?.blocks?.[0]?.parseError === null && doc?.analysis?.blocks?.[0]?.data?.crs === "EPSG:4326", JSON.stringify(doc?.analysis?.blocks?.[0]));
check("notes carried verbatim", doc?.notes?.includes("ZXQ-7788") === true, JSON.stringify(doc?.notes));
check("doc has no warnings for clean run", Array.isArray(doc?.warnings) && doc.warnings.length === 0, JSON.stringify(doc?.warnings));

console.log("== render ==");
r = await postJson("/api/geoos/reports", { action: "render", doc });
check("render POST 200", r.status === 200, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
const html = r.body.html ?? "";
check("render returns non-empty html string", typeof html === "string" && html.length > 1000, `length ${html.length}`);
check("html contains report title", html.includes("Verify Report Run 3e"), "title missing");
check("html contains dataset A name", html.includes("Verify Report Control Points"), "dataset A name missing");
check("html contains dataset B name", html.includes("Verify Report Parcels And Roads"), "dataset B name missing");
check("html contains exact stored feature count 3", html.includes(">3<"), "no bare 3 cell found");
check("html contains exact stored feature count 4", html.includes(">4<"), "no bare 4 cell found");
check("html contains recomputed tuple 3 / 3 / 0 / 0", html.includes("3 / 3 / 0 / 0"), "dataset A recomputed tuple missing");
check("html contains recomputed tuple 4 / 0 / 2 / 2", html.includes("4 / 0 / 2 / 2"), "dataset B recomputed tuple missing");
check("html contains match flags", html.includes("match"), "no match label");
check("html contains project name", html.includes("Verify Report Project"), "project name missing");
check("html contains analysis block value", html.includes("EPSG:4326"), "analysis block value missing");
check("html contains notes token", html.includes("ZXQ-7788"), "notes token missing");
check("html contains footer Generated by GEO OS", html.includes("Generated by GEO OS"), "footer missing");
check("html contains Built by MuhammadWhiz verbatim", html.includes("Built by ") && html.includes(">MuhammadWhiz</a>"), "attribution text missing");
check("html links muhammadwhiz.vercel.app", html.includes('href="https://muhammadwhiz.vercel.app"'), "attribution link missing");
const counts = checkBalanced(html, "render");

console.log("== save / list / fetch-back ==");
r = await postJson("/api/geoos/reports", { action: "save", doc });
check("save POST 201", r.status === 201, `status ${r.status} body ${JSON.stringify(r.body).slice(0, 200)}`);
const savedId = r.body.id;
check("save returns id + geoos-report key", typeof savedId === "string" && r.body.key === `geoos-report:${savedId}`, JSON.stringify(r.body));

let res = await fetch(`${BASE}/api/geoos/reports?list=1`);
let body = await res.json();
check("list GET 200", res.status === 200, `status ${res.status}`);
const listed = (body.reports ?? []).find((x) => x.id === savedId);
check("list contains saved report", !!listed, JSON.stringify((body.reports ?? []).slice(0, 3)));
check("list title parsed from doc", listed?.title === "Verify Report Run 3e", JSON.stringify(listed));
check("list createdAt parsed from doc", typeof listed?.createdAt === "string" && listed.createdAt.startsWith(new Date(doc.createdAt).toISOString().slice(0, 10)), JSON.stringify(listed?.createdAt));

res = await fetch(`${BASE}/api/geoos/reports?id=${encodeURIComponent(savedId)}`);
body = await res.json();
check("fetch-back GET 200", res.status === 200, `status ${res.status} body ${JSON.stringify(body).slice(0, 200)}`);
check("fetch-back doc identical to composed doc", JSON.stringify(body.doc) === JSON.stringify(doc), "doc JSON differs after save round trip");

// render straight from the saved doc (fetch-back path)
r = await postJson("/api/geoos/reports", { action: "render", doc: body.doc });
check("render of fetched-back doc 200", r.status === 200 && r.body.html?.includes("Verify Report Run 3e"), `status ${r.status}`);

console.log("== honest verbatim error paths ==");
r = await postJson("/api/geoos/reports", { action: "compose", doc: { header: { title: "Error path check" }, project: { datasetIds: ["nonexistent-dataset-id"] } } });
check("compose with unknown dataset id 200", r.status === 200, `status ${r.status}`);
const errRow = r.body.doc?.datasets?.[0];
check("unknown dataset row carries verbatim error", errRow?.error === "dataset nonexistent-dataset-id not found in the database", JSON.stringify(errRow));
check("unknown dataset row match null", errRow?.match === null, `match ${errRow?.match}`);
check("warning listed for unknown dataset", (r.body.doc?.warnings ?? []).some((w) => w.includes("not found")), JSON.stringify(r.body.doc?.warnings));

r = await postJson("/api/geoos/reports", { action: "compose", doc: { header: { title: "Bad block check" }, analysisBlocks: [{ label: "broken", json: "{not json" }], sections: { analysis: true, project: false, notes: false, mapSnapshot: false } } });
check("bad analysis block recorded verbatim", r.body.doc?.analysis?.blocks?.[0]?.parseError?.includes("JSON parse failed verbatim"), JSON.stringify(r.body.doc?.analysis?.blocks?.[0]));
r = await postJson("/api/geoos/reports", { action: "compose", doc: { header: { title: "" } } });
check("blank title -> 400", r.status === 400 && typeof r.body.error === "string", `status ${r.status}`);

console.log("== summary ==");
console.log(`table tags in rendered html: ${counts.table ?? 0} (open+close), html tags: ${counts.html ?? 0}`);
console.log(`verify-reports: ${passes}/${passes + failures} checks passed`);
process.exit(failures === 0 ? 0 : 1);
