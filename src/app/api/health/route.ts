import { NextResponse } from "next/server";
import { catalogStats } from "@/lib/geo-os/catalog";
import { CRS_REGISTRY, verifyKnownAnswers } from "@/lib/geo-os/crs";
import { sharedCache } from "@/lib/geo-os/cache";

export const dynamic = "force-dynamic";

// Honest system health: every number is measured at request time from the
// catalogue of record and the CRS fixture suite. Nothing is hardcoded.

export async function GET() {
  try {
    const stats = catalogStats();
    const fixtures = verifyKnownAnswers();
    return NextResponse.json({
      ok: true,
      product: "GEO-OS",
      phase: "Phase 1: shared geospatial core (in progress)",
      catalog: stats,
      crs: {
        registeredCodes: Object.keys(CRS_REGISTRY),
        fixturesPassed: fixtures.passed,
        fixtureChecks: fixtures.checks,
      },
      cache: sharedCache.stats(),
      servedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
