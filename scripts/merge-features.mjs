// GEO-OS feature catalogue merge and validation script.
// Usage: cd /tmp/my-project/geo-os && node scripts/merge-features.mjs
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const depts = JSON.parse(fs.readFileSync(path.join(ROOT, "depts.json"), "utf8"));
const byDept = new Map(depts.map((d) => [d.code, d]));

const featureDir = path.join(ROOT, "features");
const files = fs.readdirSync(featureDir).filter((f) => f.endsWith(".json")).sort();
const all = [];
const errors = [];

for (const f of files) {
  const p = path.join(featureDir, f);
  let arr;
  try {
    arr = JSON.parse(fs.readFileSync(p, "utf8"));
  } catch (e) {
    errors.push(`${f}: JSON parse error: ${e.message}`);
    continue;
  }
  if (!Array.isArray(arr)) {
    errors.push(`${f}: root is not an array`);
    continue;
  }
  const codeGuess = path.basename(f).split("-")[0].toUpperCase();
  for (const x of arr) {
    all.push({ ...x, dept: x.dept || codeGuess, src: f });
  }
}

const REQUIRED = ["id", "dept", "name", "description", "user_problem", "target_user", "dependencies", "components", "provenance", "complexity", "priority", "commercial", "testing"];
const PROV = ["existing-industry", "proposed", "hybrid"];
const COMPLEXITY = ["low", "medium", "high", "very-high"];
const PRIORITY = ["P0", "P1", "P2", "P3"];

const seenIds = new Map();
const seenNames = new Map();
const valid = [];

for (const x of all) {
  const probs = [];
  const missing = REQUIRED.filter((k) => {
    const v = x[k];
    if (v == null) return true;
    if (Array.isArray(v)) return v.length === 0;
    if (typeof v === "string") return !v.trim();
    return false;
  });
  if (missing.length) probs.push(`missing or empty: ${missing.join(", ")}`);
  if (!byDept.has(x.dept)) probs.push(`unknown dept ${x.dept}`);
  if (typeof x.id !== "string" || !/^[A-Z]{1,2}-\d{3}$/.test(x.id)) probs.push("bad id format (expect DEPT-001)");
  if (!PROV.includes(x.provenance)) probs.push(`bad provenance ${x.provenance}`);
  if (!COMPLEXITY.includes(x.complexity)) probs.push(`bad complexity ${x.complexity}`);
  if (!PRIORITY.includes(x.priority)) probs.push(`bad priority ${x.priority}`);
  if (!Array.isArray(x.dependencies) || x.dependencies.some((d) => typeof d !== "string" || !d.trim())) probs.push("dependencies must be an array of non-empty strings");
  if (!Array.isArray(x.components) || x.components.some((d) => typeof d !== "string" || !d.trim())) probs.push("components must be an array of non-empty strings");
  if (probs.length) {
    errors.push(`${x.id || "(no id)"} [${x.src}]: ${probs.join("; ")}`);
    continue;
  }
  if (seenIds.has(x.id)) {
    errors.push(`duplicate id ${x.id} (${seenIds.get(x.id)} vs ${x.src})`);
    continue;
  }
  const nameKey = x.name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (seenNames.has(nameKey)) {
    errors.push(`duplicate name "${x.name}": ${x.id} vs ${seenNames.get(nameKey)}`);
    continue;
  }
  seenIds.set(x.id, x.src);
  seenNames.set(nameKey, x.id);
  valid.push(x);
}

const counts = {};
for (const d of depts) counts[d.code] = { name: d.name, target: d.target, actual: 0 };
const dist = { provenance: {}, complexity: {}, priority: {} };
for (const x of valid) {
  counts[x.dept].actual += 1;
  for (const k of ["provenance", "complexity", "priority"]) dist[k][x[k]] = (dist[k][x[k]] || 0) + 1;
}

fs.mkdirSync(path.join(ROOT, "data"), { recursive: true });
fs.writeFileSync(path.join(ROOT, "data", "counts.json"), JSON.stringify({ generated: new Date().toISOString(), total: valid.length, rejected: errors.length, counts, distributions: dist }, null, 2));

// CSV (fields quoted, newlines flattened)
const esc = (v) => {
  let s = Array.isArray(v) ? v.join("; ") : String(v);
  s = s.replace(/\s*\n\s*/g, " ");
  return `"${s.replace(/"/g, '""')}"`;
};
const header = ["id", "dept", "department", "name", "description", "user_problem", "target_user", "dependencies", "components", "provenance", "complexity", "priority", "commercial_potential", "testing_validation"];
const rows = [header.join(",")];
for (const x of valid) {
  rows.push([
    x.id,
    x.dept,
    esc(byDept.get(x.dept).name),
    esc(x.name),
    esc(x.description),
    esc(x.user_problem),
    esc(x.target_user),
    esc(x.dependencies.join("; ")),
    esc(x.components.join("; ")),
    x.provenance,
    x.complexity,
    x.priority,
    esc(x.commercial),
    esc(x.testing),
  ].join(","));
}
fs.writeFileSync(path.join(ROOT, "data", "geo-os-features-master.csv"), rows.join("\n") + "\n");
fs.writeFileSync(path.join(ROOT, "data", "geo-os-features-master.json"), JSON.stringify(valid, null, 1));

// Readable per-department markdown
fs.mkdirSync(path.join(ROOT, "docs", "features"), { recursive: true });
for (const d of depts) {
  const list = valid.filter((x) => x.dept === d.code);
  let md = `# Department ${d.code}: ${d.name}\n\n${list.length} features (target ${d.target}).\n\n`;
  for (const x of list) {
    md += `### ${x.id} - ${x.name}\n\n- Description: ${x.description}\n- User problem: ${x.user_problem}\n- Target user: ${x.target_user}\n- Dependencies: ${x.dependencies.join("; ")}\n- Required components: ${x.components.join("; ")}\n- Provenance: ${x.provenance}\n- Complexity: ${x.complexity}\n- Priority: ${x.priority}\n- Commercial potential: ${x.commercial}\n- Testing and validation: ${x.testing}\n\n`;
  }
  fs.writeFileSync(path.join(ROOT, "docs", "features", `${d.code}-${d.slug}.md`), md);
}

let idx = `# Deliverable 2: The GEO-OS Feature Master Catalogue\n\nTotal valid features: **${valid.length}** (minimum required: 1000). Rejected rows with validation errors: ${errors.length}.\n\n## Counts by department\n\n| Dept | Name | Target | Actual |\n|---|---|---|---|\n`;
for (const d of depts) idx += `| ${d.code} | ${d.name} | ${d.target} | ${counts[d.code].actual} |\n`;
idx += `\n## Distributions\n\n- Provenance: ${JSON.stringify(dist.provenance)}\n- Complexity: ${JSON.stringify(dist.complexity)}\n- Priority: ${JSON.stringify(dist.priority)}\n\nMachine-readable copies: data/geo-os-features-master.csv and data/geo-os-features-master.json.\nPer-department readable reports: docs/features/<CODE>-<slug>.md\n`;
fs.writeFileSync(path.join(ROOT, "docs", "02_FEATURE_INVENTORY.md"), idx);

console.log(JSON.stringify({ total: valid.length, rejected: errors.length, perDept: Object.fromEntries(depts.map((d) => [d.code, counts[d.code].actual])) }));
if (errors.length) {
  console.log("ERRORS:");
  for (const e of errors.slice(0, 40)) console.log(` - ${e}`);
}
if (valid.length < 1000) {
  console.log("BELOW 1000");
  process.exit(2);
}
