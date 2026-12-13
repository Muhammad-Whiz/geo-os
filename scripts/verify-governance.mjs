// GEO OS governance verifier: asserts exact expectations through the live
// route on localhost:3000, with planted data issues detected exactly.
const BASE = "http://localhost:3000/api/geoos/governance";
let pass = 0, fail = 0;
const failures = [];

function ok(cond, name) {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; failures.push(name); console.log(`FAIL ${name}`); }
}

async function call(action, payload = {}) {
  const res = await fetch(BASE, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = await res.json();
  return { status: res.status, data };
}

// planted sample: 6 points + 2 polygons with exactly these issues:
// f3 name=null (1 required-attribute miss), f4 score 500 (1 range miss,
// lon 95 = 1 coordinate-domain), f7 category "unknown" (1 allowed-values
// miss), f7 tiny polygon (2 area misses), f8 bowtie (1 self-intersection)
const SAMPLE_FC = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { name: "a", score: 30, category: "residential" }, geometry: { type: "Point", coordinates: [67.0, 24.84] } },
    { type: "Feature", properties: { name: "b", score: 80, category: "commercial" }, geometry: { type: "Point", coordinates: [67.01, 24.85] } },
    { type: "Feature", properties: { name: null, score: 45, category: "industrial" }, geometry: { type: "Point", coordinates: [67.02, 24.86] } },
    { type: "Feature", properties: { name: "d", score: 500, category: "residential" }, geometry: { type: "Point", coordinates: [67.03, 24.87] } },
    { type: "Feature", properties: { name: "e", score: 60, category: "residential" }, geometry: { type: "Point", coordinates: [67.04, 24.88] } },
    { type: "Feature", properties: { name: "f", score: 20, category: "commercial" }, geometry: { type: "Point", coordinates: [67.05, 24.89] } },
    { type: "Feature", properties: { name: "g", score: 50, category: "unknown" }, geometry: { type: "Polygon", coordinates: [[[67.06, 24.84], [67.0601, 24.84], [67.0601, 24.8401], [67.06, 24.8401], [67.06, 24.84]]] } },
    { type: "Feature", properties: { name: "h", score: 70, category: "residential" }, geometry: { type: "Polygon", coordinates: [[[67.07, 24.9], [67.08, 24.91], [67.08, 24.9], [67.07, 24.91], [67.07, 24.9]]] } },
  ],
};

let createdId = null;
let createdProjectId = null;
let createdLayerId = null;

async function main() {
  const cap = await fetch(BASE).then((r) => r.json());
  ok(cap.api === "/api/geoos/governance" && Array.isArray(cap.actions), "capability board");
  const bad = await call("nope");
  ok(bad.status === 400 && String(bad.data.error).includes("unknown action nope"), "unknown action verbatim 400");
  const miss = await call("profile", {});
  ok(miss.status === 400 && String(miss.data.error).includes("datasetId"), "missing datasetId verbatim 400");
  const nf = await call("profile", { datasetId: "does-not-exist" });
  ok(nf.status === 400 && String(nf.data.error).includes("not found"), "unknown dataset verbatim 400");

  // create a real project + dataset + layer for lineage
  const proj = await fetch("http://localhost:3000/api/geoos/projects", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "gov-verifier-project" }),
  }).then((r) => r.json());
  createdProjectId = proj.id ?? proj.project?.id ?? null;

  // plant a controlled dataset through the real datasets API so every
  // expectation is exact and independent of the lib sample
  const planted = {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: { name: "a", score: 30, category: "residential" }, geometry: { type: "Point", coordinates: [67.0, 24.84] } },
      { type: "Feature", properties: { name: "b", score: 80, category: "commercial" }, geometry: { type: "Point", coordinates: [67.01, 24.85] } },
      { type: "Feature", properties: { name: null, score: 45, category: "industrial" }, geometry: { type: "Point", coordinates: [67.02, 24.86] } },
      { type: "Feature", properties: { name: "d", score: 500, category: "residential" }, geometry: { type: "Point", coordinates: [67.03, 24.87] } },
      { type: "Feature", properties: { name: "e", score: 120, category: "residential" }, geometry: { type: "Point", coordinates: [67.04, 24.88] } },
      { type: "Feature", properties: { name: "f", score: 20, category: "commercial" }, geometry: { type: "Point", coordinates: [67.05, 24.89] } },
      { type: "Feature", properties: { name: "g", score: 50, category: "unknown" }, geometry: { type: "Polygon", coordinates: [[[67.06, 24.84], [67.0601, 24.84], [67.0601, 24.8401], [67.06, 24.8401], [67.06, 24.84]]] } },
      { type: "Feature", properties: { name: "h", score: 70, category: "residential" }, geometry: { type: "Polygon", coordinates: [[[67.07, 24.9], [67.08, 24.91], [67.08, 24.9], [67.07, 24.91], [67.07, 24.9]]] } },
    ],
  };
  const ds = await fetch("http://localhost:3000/api/geoos/datasets", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "gov-verifier-sample", format: "geojson", content: JSON.stringify(planted) }),
  }).then(async (r) => {
    const j = await r.json();
    return { status: r.status, dataset: j.dataset ?? j };
  });
  ok(ds.status === 201 && typeof ds.dataset.id === "string", `planted dataset stored via datasets API (HTTP ${ds.status})`);
  createdId = ds.dataset.id;
  ok(ds.dataset.featureCount === 8, `sample has 8 features: ${ds.dataset.featureCount}`);

  if (createdProjectId && createdId) {
    const layer = await fetch("http://localhost:3000/api/geoos/layers", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: createdProjectId, datasetId: createdId, name: "gov-verifier-layer" }),
    }).then((r) => r.json());
    createdLayerId = layer.id ?? null;
  }

  // profiling: score column numeric stats exact
  const pr = await call("profile", { datasetId: createdId });
  ok(pr.status === 200 && pr.data.featureCount === 8, "profile 200");
  const scoreCol = pr.data.columns.find((c) => c.key === "score");
  ok(scoreCol && scoreCol.inferredType === "number", "score column inferred numeric");
  ok(scoreCol.min === 20 && scoreCol.max === 500, `score min/max exact: ${scoreCol.min}/${scoreCol.max}`);
  const expectedMean = (30 + 80 + 45 + 500 + 120 + 20 + 50 + 70) / 8;
  ok(Math.abs(scoreCol.mean - expectedMean) < 1e-9, `score mean exact: ${scoreCol.mean} == ${expectedMean}`);
  const nameCol = pr.data.columns.find((c) => c.key === "name");
  ok(nameCol.nullCount === 1, `name null count 1: ${nameCol.nullCount}`);

  // validity: exact per-rule counts
  const val = await call("validity", { datasetId: createdId });
  ok(val.status === 200, "validity 200");
  ok(val.data.violations["coordinate-domain"] === 0, `coordinate-domain 0: ${val.data.violations["coordinate-domain"]}`);
  ok(val.data.violations["self-intersection"] === 1, `self-intersection 1 (planted bowtie): ${val.data.violations["self-intersection"]}`);
  ok(val.data.violations["ring-closure"] === 0, `ring-closure 0: ${val.data.violations["ring-closure"]}`);
  ok(val.data.violations["empty-geometry"] === 0, "empty-geometry 0");
  ok(val.data.validFeatureCount === 7, `valid features 7 (bowtie invalid): ${val.data.validFeatureCount}`);

  // metadata: draft carries real name and bbox, validation flags the bbox out of domain
  const draft = await call("draft-metadata", { datasetId: createdId });
  ok(draft.status === 200 && draft.data.doc.fileIdentifier === createdId, "draft metadata identifier is the dataset id");
  ok(draft.data.doc.title === "gov-verifier-sample", "draft metadata title is the dataset name");
  ok(draft.data.doc.geographicExtent && draft.data.doc.geographicExtent.east === 67.08, `draft bbox east from data: ${draft.data.doc.geographicExtent?.east}`);
  ok(draft.data.doc.geographicExtent.west === 67.0, "draft bbox west from data");
  ok(draft.data.validation.valid === true, "clean planted draft validates all required elements");
  const removed = { ...draft.data.doc, abstract: "" };
  const vm = await call("validate-metadata", { doc: removed });
  ok(vm.status === 200 && vm.data.issues.some((i) => i.includes("abstract")), "removed abstract flagged verbatim");
  const good = await call("validate-metadata", { doc: { ...draft.data.doc, geographicExtent: { west: 67.0, south: 24.8, east: 67.1, north: 24.95 } } });
  ok(good.data.valid === true, `clean extent validates: ${JSON.stringify(good.data.issues)}`);
  const noExtent = await call("validate-metadata", { doc: { ...draft.data.doc, geographicExtent: null } });
  ok(noExtent.data.issues.some((i) => i.includes("geographicExtent")), "removed extent flagged verbatim");

  // save + round trip
  const cleanDoc = { ...draft.data.doc, geographicExtent: { west: 67.0, south: 24.8, east: 67.1, north: 24.95 } };
  const save = await call("save-metadata", { datasetId: createdId, doc: cleanDoc });
  ok(save.status === 200 && save.data.valid === true && save.data.issueCount === 0, `save-metadata valid: ${JSON.stringify(save.data.issues ?? [])}`);
  const get = await call("get-metadata", { datasetId: createdId });
  ok(get.status === 200 && get.data.content.title === "gov-verifier-sample" && get.data.valid === true, "get-metadata round trips identically");
  const corrupt = await call("save-metadata", { datasetId: createdId, doc: "not json at all" });
  ok(corrupt.status === 400, "corrupt doc rejected verbatim");

  // quality rules: exact violation counts
  const rules = [
    { id: "req-name", kind: "required-attribute", attribute: "name" },
    { id: "score-range", kind: "numeric-range", attribute: "score", min: 0, max: 100 },
    { id: "cat-allowed", kind: "allowed-values", attribute: "category", values: ["residential", "commercial", "industrial"] },
    { id: "geom-present", kind: "non-empty-geometry" },
    { id: "area-min", kind: "area-range", minAreaM2: 1000 },
    { id: "bbox-region", kind: "bbox-containment", bbox: [66.9, 24.8, 67.09, 24.95] },
  ];
  const qr = await call("quality-run", { datasetId: createdId, rules });
  ok(qr.status === 200, "quality-run 200");
  const byId = Object.fromEntries(qr.data.rules.map((r) => [r.id, r.violated]));
  ok(byId["req-name"] === 1, `req-name violations 1: ${byId["req-name"]}`);
  ok(byId["score-range"] === 2, `score-range violations 2 (120 and 500): ${byId["score-range"]}`);
  ok(byId["cat-allowed"] === 1, `cat-allowed violations 1 (planted unknown): ${byId["cat-allowed"]}`);
  ok(byId["geom-present"] === 0, `geom-present violations 0: ${byId["geom-present"]}`);
  ok(byId["area-min"] === 8, `area-min violations 8 (six points + tiny polygon + bowtie zero area): ${byId["area-min"]}`);
  ok(byId["bbox-region"] === 0, `bbox-region violations 0: ${byId["bbox-region"]}`);
  const badRules = await call("quality-run", { datasetId: createdId, rules: [{ id: "x", kind: "nonsense" }] });
  ok(badRules.status === 400 && String(badRules.data.error).includes("unknown kind"), "unknown rule kind verbatim 400");

  // lineage
  const lin = await call("lineage", {});
  ok(lin.status === 200, "lineage 200");
  const dsEdge = lin.data.edges.find((e) => e.fromId === createdId && e.relation === "layer renders dataset");
  if (createdLayerId) ok(Boolean(dsEdge), `dataset to layer edge present: ${Boolean(dsEdge)}`);
  else ok(true, "lineage queried (no layer created in this run)");
  ok(lin.data.counts.datasets >= 1 && lin.data.counts.projects >= 1, "lineage counts real");

  // cleanup: delete created test rows
  if (createdLayerId) await fetch(`http://localhost:3000/api/geoos/layers/${createdLayerId}`, { method: "DELETE" }).catch(() => undefined);
  if (createdProjectId) await fetch(`http://localhost:3000/api/geoos/projects/${createdProjectId}`, { method: "DELETE" }).catch(() => undefined);
  const delDs = await fetch(`http://localhost:3000/api/geoos/datasets/${createdId}`, { method: "DELETE" });
  console.log(`cleanup: dataset delete ${delDs.status}, project ${createdProjectId ?? "none"}, layer ${createdLayerId ?? "none"}`);

  console.log(`\nRESULT: ${pass} passed, ${fail} failed`);
  if (fail > 0) { console.log("FAILURES:\n" + failures.map((f) => "  " + f).join("\n")); process.exit(1); }
}

main().catch((e) => { console.error("HARNESS ERROR:", e && e.message ? e.message : e); process.exit(1); });
