// GEO OS feature registry verifier. Loads the registry JSON twin, the 26
// department catalogue files, depts.json and the generated public mapping,
// then asserts the whole chain is consistent:
//   - registry ids unique, every id exists in the catalogue, dept prefixes match
//   - baseline counts (15 live / 12 partial) hold; bump EXPECTED_* below when
//     the orchestrator appends new registry entries and reruns
//   - department targets match agent-ctx/geo-os/depts.json AND the real
//     per-department catalogue counts (so planned = target - live - partial
//     arithmetic in the status app is honest)
//   - public/geoos/live-map.json matches an in-memory regeneration from the
//     registry exactly (shape, keys, tool/gaps/note values, order)
//   - no em dash anywhere in the registry or the generated file
// Prints the per-department table the status app mirrors and exits non-zero on
// any failure. Usage: node scripts/verify-registry.mjs
import { readdirSync, readFileSync } from "node:fs";

const REGISTRY_PATH = "src/lib/geoos/feature-registry.json";
const FEATURES_DIR = "agent-ctx/geo-os/features";
const DEPTS_PATH = "agent-ctx/geo-os/depts.json";
const LIVE_MAP_PATH = "public/geoos/live-map.json";

// Baseline from the v1.2.0 ledger (15 live / 12 partial / 1,263 planned).
const EXPECTED_LIVE = 34;
const EXPECTED_PARTIAL = 62;
const EXPECTED_CATALOGUE = 1290;
const EXPECTED_DEPTS = 26;

let pass = 0;
let failCount = 0;
function check(label, ok, detail = "") {
  if (ok) {
    pass++;
    console.log(`  ok  ${label}`);
  } else {
    failCount++;
    console.error(`FAIL  ${label}${detail ? ` :: ${detail}` : ""}`);
  }
}

function hasEmDash(value) {
  return typeof value === "string" && value.includes("\u2014");
}

// ---- load inputs -----------------------------------------------------------
const registry = JSON.parse(readFileSync(REGISTRY_PATH, "utf8"));
const entries = registry.entries;
const depts = registry.depts;
const catalogue = new Map();
for (const name of readdirSync(FEATURES_DIR).sort()) {
  if (!name.endsWith(".json")) continue;
  for (const f of JSON.parse(readFileSync(`${FEATURES_DIR}/${name}`, "utf8"))) catalogue.set(f.id, f);
}
const deptsFile = JSON.parse(readFileSync(DEPTS_PATH, "utf8"));
const liveMapFile = JSON.parse(readFileSync(LIVE_MAP_PATH, "utf8"));

console.log("1. registry structure");
check("entries is a non-empty array", Array.isArray(entries) && entries.length > 0);
check("depts is a 26 row array", Array.isArray(depts) && depts.length === EXPECTED_DEPTS, `got ${depts?.length}`);

console.log("2. registry ids against the 1,290 feature catalogue");
const ids = entries.map((e) => e?.id);
check("registry ids unique", new Set(ids).size === ids.length);
const unknown = ids.filter((id) => !catalogue.has(id));
check("every registry id exists in the catalogue", unknown.length === 0, unknown.join(", "));
const prefixMismatch = entries.filter((e) => catalogue.has(e.id) && catalogue.get(e.id).dept !== e.id.split("-")[0]);
check("id prefix matches catalogue dept", prefixMismatch.length === 0, prefixMismatch.map((e) => e.id).join(", "));

console.log("3. entry fields and honesty guards");
const badStatus = entries.filter((e) => e.status !== "live" && e.status !== "partial");
check("status is live or partial for every entry", badStatus.length === 0, badStatus.map((e) => e?.id).join(", "));
const noEvidence = entries.filter((e) => typeof e.evidence !== "string" || e.evidence.trim().length < 20);
check("every entry carries a ledger evidence line", noEvidence.length === 0, noEvidence.map((e) => e?.id).join(", "));
const noTool = entries.filter((e) => typeof e.tool !== "string" || !e.tool.trim());
check("every entry carries a tool surface label", noTool.length === 0, noTool.map((e) => e?.id).join(", "));
const badGaps = entries.filter((e) => !Array.isArray(e.gaps) || e.gaps.length === 0 || e.gaps.some((g) => typeof g !== "string" || !g.trim()));
check("every entry lists named gaps", badGaps.length === 0, badGaps.map((e) => e?.id).join(", "));

console.log("4. counts against the v1.2.0 baseline");
const nLive = entries.filter((e) => e.status === "live").length;
const nPartial = entries.filter((e) => e.status === "partial").length;
check(`live count matches baseline (${EXPECTED_LIVE})`, nLive === EXPECTED_LIVE, `got ${nLive}; update EXPECTED_LIVE in scripts/verify-registry.mjs when you append entries`);
check(`partial count matches baseline (${EXPECTED_PARTIAL})`, nPartial === EXPECTED_PARTIAL, `got ${nPartial}; update EXPECTED_PARTIAL in scripts/verify-registry.mjs when you append entries`);
check("catalogue size is 1,290", catalogue.size === EXPECTED_CATALOGUE, `got ${catalogue.size}`);

console.log("5. em dash guard (lint parity)");
const emDashHits = [];
const scanValue = (v, path) => {
  if (hasEmDash(v)) emDashHits.push(path);
  else if (Array.isArray(v)) v.forEach((x, i) => scanValue(x, `${path}[${i}]`));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) scanValue(x, `${path}.${k}`);
};
scanValue(registry, "registry");
scanValue(liveMapFile, "live-map.json");
check("no em dash in registry or generated mapping", emDashHits.length === 0, emDashHits.join(", "));

console.log("6. department targets vs depts.json and the catalogue");
const slim = (rows) => JSON.stringify(rows.map((d) => ({ code: d.code, name: d.name, target: d.target })));
check("registry depts match agent-ctx/geo-os/depts.json (code, name, target)", slim(depts) === slim(deptsFile));
const targetSum = depts.reduce((a, d) => a + d.target, 0);
check("targets sum to 1,290", targetSum === EXPECTED_CATALOGUE, `got ${targetSum}`);
const deptCountDrift = depts
  .map((d) => ({ code: d.code, target: d.target, actual: [...catalogue.values()].filter((f) => f.dept === d.code).length }))
  .filter((r) => r.target !== r.actual);
check("per-department target equals the real catalogue count", deptCountDrift.length === 0, deptCountDrift.map((r) => `${r.code}: target ${r.target} vs actual ${r.actual}`).join(", "));

console.log("7. generated public/geoos/live-map.json matches the registry");
const regenLive = {};
const regenPartial = {};
for (const e of entries) {
  const value = { tool: e.tool, gaps: e.gaps };
  if (e.note !== undefined) value.note = e.note;
  (e.status === "live" ? regenLive : regenPartial)[e.id] = value;
}
check("file shape is { live, partial }", Object.keys(liveMapFile).length === 2 && "live" in liveMapFile && "partial" in liveMapFile);
check("live keys and values regenerate exactly", JSON.stringify(liveMapFile.live) === JSON.stringify(regenLive));
check("partial keys and values regenerate exactly", JSON.stringify(liveMapFile.partial) === JSON.stringify(regenPartial));
const liveStatusOk = Object.keys(liveMapFile.live).every((id) => entries.find((e) => e.id === id)?.status === "live");
const partialStatusOk = Object.keys(liveMapFile.partial).every((id) => entries.find((e) => e.id === id)?.status === "partial");
check("published live keys are registry live entries (LIVE_MAP compatibility)", liveStatusOk);
check("published partial keys are registry partial entries (LIVE_MAP compatibility)", partialStatusOk);

// ---- report: the table the status app mirrors ------------------------------
console.log("\nper-department table (status app source of truth)");
console.log("code  target  live  partial  planned  delivered");
for (const d of depts) {
  const live = entries.filter((e) => e.status === "live" && e.id.startsWith(`${d.code}-`)).length;
  const partial = entries.filter((e) => e.status === "partial" && e.id.startsWith(`${d.code}-`)).length;
  const planned = d.target - live - partial;
  const pct = ((live + partial) / d.target) * 100;
  console.log(
    `${d.code.padEnd(4)}  ${String(d.target).padStart(6)}  ${String(live).padStart(4)}  ${String(partial).padStart(7)}  ${String(planned).padStart(7)}  ${pct.toFixed(1)}%`,
  );
}
const pctLive = ((nLive / catalogue.size) * 100).toFixed(1);
console.log(`\noverall: ${nLive} live, ${nPartial} partial, ${catalogue.size - nLive - nPartial} planned of ${catalogue.size}; live coverage ${pctLive}%`);
console.log(`registry health: ${entries.length} entries, all with evidence lines`);

const total = pass + failCount;
if (failCount > 0) {
  console.error(`\nVERIFY FAIL (${pass}/${total} checks passed)`);
  process.exit(1);
}
console.log(`\nVERIFY PASS (${pass}/${total} checks)`);
