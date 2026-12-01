import { NextResponse } from 'next/server'

export async function GET() {
  let db: { ok: boolean; error?: string; cameras?: number; users?: number } = { ok: false }
  try {
    const { db: prisma } = await import('@/lib/db')
    const [cameras, users] = await Promise.all([prisma.camera.count(), prisma.user.count()])
    db = { ok: true, cameras, users }
  } catch (e) {
    db = { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
  return NextResponse.json({
    status: 'ok',
    app: 'caught-on-camera',
    dbConfigured: Boolean(process.env.DATABASE_URL),
    encryptionConfigured: Boolean(process.env.APP_ENCRYPTION_KEY?.match(/^[0-9a-fA-F]{64}$/)),
    authConfigured: Boolean(process.env.NEXTAUTH_SECRET),
    db,
  })
}
