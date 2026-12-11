import { NextResponse } from "next/server";
import { ingestGeoJson } from "@/lib/geo-os/ingest";

export const dynamic = "force-dynamic";

// Small in-memory per-IP limiter for ingestion. Phase 2 moves this to the
// shared security baseline; Phase 1 keeps the honest 429 behavior.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 30;
const hits = new Map<string, { count: number; resetAt: number }>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = hits.get(ip);
  if (!entry || now > entry.resetAt) {
    hits.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_PER_WINDOW;
}

export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (rateLimited(ip)) {
    return NextResponse.json(
      {
        ok: false,
        error: `rate limited: ingestion allows ${MAX_PER_WINDOW} requests per minute per client, retry after the window resets`,
      },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "request body must be valid JSON (RFC 7946 GeoJSON)" },
      { status: 400 },
    );
  }

  const result = ingestGeoJson(body);
  if (!result.valid) {
    return NextResponse.json(
      { ok: false, error: "GeoJSON failed structural validation", ...result },
      { status: 400 },
    );
  }
  return NextResponse.json({ ok: true, ...result });
}
