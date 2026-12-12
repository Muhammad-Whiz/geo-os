// GEO OS live map generator: reads the feature registry
// (src/lib/geoos/feature-registry.json, the single source of truth) and
// regenerates public/geoos/live-map.json with the published
// { live: {...}, partial: {...} } shape, preserving the tool/gaps/note fields
// carried by each registry entry. Every registry id is validated against the
// 26 department catalogue files in agent-ctx/geo-os/features before writing;
// unknown ids are reported as errors and nothing is written.
// Usage: node scripts/geoos-live-map.mjs
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const REGISTRY_PATH = "src/lib/geoos/feature-registry.json";
const FEATURES_DIR = "agent-ctx/geo-os/features";
const OUT_PATH = "public/geoos/live-map.json";

function fail(msg) {
  console.error(`ERROR: ${msg}`);
  process.exit(1);
}

const registry = JSON.parse(readFileSync(REGISTRY_PATH, "utf8"));
const entries = registry.entries;
if (!Array.isArray(entries) || entries.length === 0) fail(`${REGISTRY_PATH} must contain a non-empty entries array`);
if (!Array.isArray(registry.depts) || registry.depts.length !== 26) {
  fail(`${REGISTRY_PATH} must contain the 26 department meta rows`);
}

// Load the 1,290 feature master catalogue from the department files.
const catalogue = new Map();
for (const name of readdirSync(FEATURES_DIR).sort()) {
  if (!name.endsWith(".json")) continue;
  const arr = JSON.parse(readFileSync(`${FEATURES_DIR}/${name}`, "utf8"));
  if (!Array.isArray(arr)) fail(`${FEATURES_DIR}/${name}: expected an array of features`);
  for (const f of arr) {
    if (!f || typeof f.id !== "string") fail(`${FEATURES_DIR}/${name}: feature without a string id`);
    if (catalogue.has(f.id)) fail(`duplicate catalogue id ${f.id} in ${name}`);
    catalogue.set(f.id, f);
  }
}

// Validate the registry against the catalogue before touching the output.
const errors = [];
const seenIds = new Set();
for (const e of entries) {
  if (!e || typeof e.id !== "string") errors.push("entry without a string id");
  if (seenIds.has(e.id)) errors.push(`duplicate registry id ${e.id}`);
  seenIds.add(e.id);
  if (e.status !== "live" && e.status !== "partial") errors.push(`${e.id}: status must be "live" or "partial" (got ${JSON.stringify(e.status)})`);
  if (typeof e.evidence !== "string" || e.evidence.trim().length < 20) errors.push(`${e.id}: evidence must be a non-empty ledger line`);
  if (typeof e.tool !== "string" || !e.tool.trim()) errors.push(`${e.id}: tool label missing`);
  if (!Array.isArray(e.gaps) || e.gaps.some((g) => typeof g !== "string" || !g.trim())) errors.push(`${e.id}: gaps must be an array of non-empty strings`);
  if (e.note !== undefined && typeof e.note !== "string") errors.push(`${e.id}: note must be a string when present`);
  if (e.id.includes("\u2014") || (e.evidence ?? "").includes("\u2014")) errors.push(`${e.id}: em dash forbidden`);
  const cat = catalogue.get(e.id);
  if (!cat) {
    errors.push(`registry id ${e.id} does not exist in the catalogue`);
  } else {
    const prefix = e.id.split("-")[0];
    if (cat.dept !== prefix) errors.push(`registry id ${e.id}: catalogue dept ${cat.dept} does not match the id prefix ${prefix}`);
  }
}
if (errors.length) {
  for (const msg of errors) console.error(`ERROR: ${msg}`);
  process.exit(1);
}

// Regenerate the published mapping in registry order.
const live = {};
const partial = {};
for (const e of entries) {
  const value = { tool: e.tool, gaps: e.gaps };
  if (e.note !== undefined) value.note = e.note;
  const bucket = e.status === "live" ? live : partial;
  bucket[e.id] = value;
}

writeFileSync(OUT_PATH, JSON.stringify({ live, partial }, null, 1));

// Report: overall counts and the per-department split the status app mirrors.
const byDept = {};
for (const d of registry.depts) byDept[d.code] = { name: d.name, target: d.target, live: 0, partial: 0 };
for (const e of entries) {
  const code = e.id.split("-")[0];
  if (!byDept[code]) fail(`registry id ${e.id} references unknown department ${code}`);
  byDept[code][e.status]++;
}
const nLive = Object.keys(live).length;
const nPartial = Object.keys(partial).length;
const nPlanned = catalogue.size - nLive - nPartial;
console.log(`wrote ${OUT_PATH}: ${nLive} live, ${nPartial} partial, ${nPlanned} planned of ${catalogue.size} catalogue features`);
console.log(`coverage: ${((nLive / catalogue.size) * 100).toFixed(1)}% live`);
console.log("dept code  target  live  partial  planned");
for (const d of registry.depts) {
  const r = byDept[d.code];
  console.log(
    `${d.code.padEnd(9)}  ${String(r.target).padStart(6)}  ${String(r.live).padStart(4)}  ${String(r.partial).padStart(7)}  ${String(r.target - r.live - r.partial).padStart(7)}`,
  );
}
