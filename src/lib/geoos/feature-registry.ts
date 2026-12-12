// GEO OS feature registry: the single source of truth for what is live or
// partial in this build, with a ledger evidence line for every entry. The
// data lives in feature-registry.json (plain JSON twin) so Node scripts can
// read it without a TS loader; this module is the typed face for the app.
//
// HOW TO APPEND A NEW ENTRY (orchestrator workflow):
// 1. Append one object to "entries" in src/lib/geoos/feature-registry.json
//    (append at the end; ship order is preserved everywhere). Shape:
//      { "id": "A-000", "status": "live" | "partial",
//        "evidence": "ledger line and verification facts for this state",
//        "app": "Map app", "gap": "the one line that is still missing",
//        "tool": "surface label shown in the UI",
//        "gaps": ["named spec gap", ...], "note": "optional caveat" }
//    Required: id, status, evidence, tool, gaps. Strongly recommended:
//    app, gap. Optional: note. The id must exist in the 26 department
//    catalogue files under agent-ctx/geo-os/features/.
// 2. Regenerate the published mapping: node scripts/geoos-live-map.mjs
// 3. Verify: node scripts/verify-registry.mjs (bump EXPECTED_LIVE and
//    EXPECTED_PARTIAL there once the 15 live / 12 partial baseline moves).
// 4. Keep the tree clean: npx tsc --noEmit.
// Consumers: LIVE_MAP (src/lib/geoos/live-map-data.ts) for the desktop footer
// and the status API, public/geoos/live-map.json for the client loaders, and
// the status, catalogue and departments apps for evidence-backed surfaces.
import registryFile from "./feature-registry.json";

export type RegistryEntry = {
  id: string;
  status: "live" | "partial";
  evidence: string;
  app?: string;
  gap?: string;
};

// Registry records additionally carry the tool surface metadata needed to
// regenerate public/geoos/live-map.json compatibly (tool, gaps, note).
export type RegistryRecord = RegistryEntry & {
  tool: string;
  gaps: string[];
  note?: string;
};

export type DepartmentMeta = { code: string; name: string; target: number };

type RegistryFileShape = { depts: DepartmentMeta[]; entries: RegistryRecord[] };

const file = registryFile as RegistryFileShape;

export const FEATURE_REGISTRY: RegistryRecord[] = file.entries;

// Department codes, names and feature targets sourced from
// agent-ctx/geo-os/depts.json; scripts/verify-registry.mjs asserts the targets
// match both depts.json and the per-department catalogue feature counts, so
// planned-per-department arithmetic done from these targets is real.
export const DEPARTMENTS_META: DepartmentMeta[] = file.depts;

export const CATALOGUE_TOTAL = 1290;

export const DEPT_TARGETS: Record<string, number> = Object.fromEntries(
  DEPARTMENTS_META.map((d) => [d.code, d.target]),
);

export function registryCounts(): { live: number; partial: number; planned: number; entries: number } {
  let live = 0;
  let partial = 0;
  for (const e of FEATURE_REGISTRY) {
    if (e.status === "live") live++;
    else partial++;
  }
  return { live, partial, planned: CATALOGUE_TOTAL - live - partial, entries: FEATURE_REGISTRY.length };
}

export function registryByDept(): Record<string, { live: number; partial: number }> {
  const out: Record<string, { live: number; partial: number }> = {};
  for (const d of DEPARTMENTS_META) out[d.code] = { live: 0, partial: 0 };
  for (const e of FEATURE_REGISTRY) {
    const code = e.id.split("-")[0];
    const bucket = out[code];
    if (!bucket) continue;
    if (e.status === "live") bucket.live++;
    else bucket.partial++;
  }
  return out;
}
