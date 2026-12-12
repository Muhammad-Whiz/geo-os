import { NextResponse } from 'next/server'

// GEO OS root health: same facts as /api/geoos/health, kept at /api/health so
// restore scripts and monitors have a stable endpoint.
export async function GET() {
  let db: { ok: boolean; error?: string; counts?: { projects: number; datasets: number; layers: number } } = { ok: false }
  try {
    const { db: prisma } = await import('@/lib/db')
    const [projects, datasets, layers] = await Promise.all([
      prisma.geoOsProject.count(),
      prisma.geoOsDataset.count(),
      prisma.geoOsLayer.count(),
    ])
    db = { ok: true, counts: { projects, datasets, layers } }
  } catch (e) {
    db = { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
  return NextResponse.json({
    status: 'ok',
    app: 'geo-os',
    version: '1.5.0',
    dbConfigured: Boolean(process.env.DATABASE_URL),
    db,
  })
}
