import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const checks: Record<string, unknown> = { app: "geo-os", version: "1.5.0" };
  let dbOk = false;
  let dbError: string | null = null;
  let counts: { projects: number; datasets: number; layers: number } | null = null;
  try {
    const [projects, datasets, layers] = await Promise.all([
      db.geoOsProject.count(),
      db.geoOsDataset.count(),
      db.geoOsLayer.count(),
    ]);
    dbOk = true;
    counts = { projects, datasets, layers };
  } catch (e) {
    dbError = e instanceof Error ? e.message : String(e);
  }
  return Response.json({
    status: "ok",
    app: "geo-os",
    version: "1.5.0",
    db: { ok: dbOk, error: dbError, counts },
    catalogue: { features: 1290, departments: 26, source: "geo-os research package v1" },
    time: new Date().toISOString(),
    checks,
  });
}
