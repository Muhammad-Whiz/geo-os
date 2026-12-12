import { readFileSync } from "fs";
import path from "path";

// Feature catalogue access (read-only). The catalogue of record lives in
// data/geo-os-features-master.json, machine-validated by
// scripts/merge-features.mjs (0 rejected rows). This module never mutates it.

export interface CatalogFeature {
  id: string;
  dept: string;
  department?: string;
  name: string;
  description: string;
  user_problem: string;
  target_user: string;
  dependencies: string[];
  components: string[];
  provenance: "existing-industry" | "hybrid" | "proposed";
  complexity: "low" | "medium" | "high" | "very-high";
  priority: "P0" | "P1" | "P2" | "P3";
  commercial?: string;
  testing?: string;
}

let cache: CatalogFeature[] | null = null;

function loadCatalog(): CatalogFeature[] {
  if (cache) return cache;
  const file = path.join(process.cwd(), "data", "geo-os-features-master.json");
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const features: CatalogFeature[] = Array.isArray(raw) ? raw : raw.features;
  if (!Array.isArray(features) || features.length === 0) {
    throw new Error(
      "feature catalogue could not be loaded: data/geo-os-features-master.json did not contain a non-empty feature array",
    );
  }
  cache = features;
  return features;
}

export interface CatalogStats {
  total: number;
  departments: number;
  provenance: Record<string, number>;
  complexity: Record<string, number>;
  priority: Record<string, number>;
}

export function catalogStats(): CatalogStats {
  const features = loadCatalog();
  const tally = (pick: (f: CatalogFeature) => string): Record<string, number> => {
    const out: Record<string, number> = {};
    for (const f of features) {
      const key = pick(f);
      out[key] = (out[key] ?? 0) + 1;
    }
    return out;
  };
  const departments = new Set(features.map((f) => f.dept));
  return {
    total: features.length,
    departments: departments.size,
    provenance: tally((f) => f.provenance),
    complexity: tally((f) => f.complexity),
    priority: tally((f) => f.priority),
  };
}

export interface CatalogQuery {
  dept?: string;
  priority?: string;
  provenance?: string;
  q?: string;
  limit?: number;
}

export interface CatalogResult {
  total: number;
  matched: number;
  returned: number;
  truncated: boolean;
  features: CatalogFeature[];
}

export function queryCatalog(query: CatalogQuery): CatalogResult {
  const features = loadCatalog();
  const needle = query.q?.trim().toLowerCase();
  const matched = features.filter((f) => {
    if (query.dept && f.dept.toUpperCase() !== query.dept.toUpperCase()) return false;
    if (query.priority && f.priority.toUpperCase() !== query.priority.toUpperCase()) return false;
    if (query.provenance && f.provenance !== query.provenance) return false;
    if (needle) {
      const haystack = `${f.id} ${f.name} ${f.description} ${f.user_problem} ${f.target_user}`.toLowerCase();
      if (!haystack.includes(needle)) return false;
    }
    return true;
  });
  const limit = Math.min(Math.max(query.limit ?? 50, 1), 1300);
  const sliced = matched.slice(0, limit);
  return {
    total: features.length,
    matched: matched.length,
    returned: sliced.length,
    truncated: matched.length > sliced.length,
    features: sliced,
  };
}

export function catalogFeatures(): CatalogFeature[] {
  return loadCatalog();
}
