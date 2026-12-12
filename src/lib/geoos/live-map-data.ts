// Derived LIVE_MAP: built from the feature registry (feature-registry.json via
// feature-registry.ts), the single source of truth for shipped capability
// state. scripts/geoos-live-map.mjs regenerates public/geoos/live-map.json
// from the same registry. Do not hand edit here: append registry entries and
// rerun the generator and verify scripts instead.
// Exported shape is unchanged for consumers (desktop footer counts, status API):
// { live: Record<string, { tool, gaps, note? }>, partial: Record<string, ...> }.
import { FEATURE_REGISTRY, type RegistryRecord } from "./feature-registry";

export type LiveMapEntry = { tool: string; gaps: string[]; note?: string };
export type LiveMapShape = {
  live: Record<string, LiveMapEntry>;
  partial: Record<string, LiveMapEntry>;
};

function buildLiveMap(): LiveMapShape {
  const live: Record<string, LiveMapEntry> = {};
  const partial: Record<string, LiveMapEntry> = {};
  const push = (e: RegistryRecord) => {
    const value: LiveMapEntry = { tool: e.tool, gaps: e.gaps };
    if (e.note) value.note = e.note;
    const bucket = e.status === "live" ? live : partial;
    bucket[e.id] = value;
  };
  for (const e of FEATURE_REGISTRY) push(e);
  return { live, partial };
}

export const LIVE_MAP: LiveMapShape = buildLiveMap();
