import { NextResponse } from "next/server";
import { catalogStats, queryCatalog } from "@/lib/geo-os/catalog";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const dept = url.searchParams.get("dept") ?? undefined;
    const priority = url.searchParams.get("priority") ?? undefined;
    const provenance = url.searchParams.get("provenance") ?? undefined;
    const q = url.searchParams.get("q") ?? undefined;
    const limitParam = url.searchParams.get("limit");

    if (limitParam !== null && (!/^\d+$/.test(limitParam) || Number(limitParam) > 5000)) {
      return NextResponse.json(
        { ok: false, error: "limit must be a non-negative integer up to 5000" },
        { status: 400 },
      );
    }

    const result = queryCatalog({
      dept,
      priority,
      provenance,
      q,
      limit: limitParam === null ? undefined : Number(limitParam),
    });

    return NextResponse.json({ ok: true, stats: catalogStats(), ...result });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
