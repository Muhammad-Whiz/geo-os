import { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'
import { requirePerm } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { randomToken } from '@/lib/crypto-vault'
import { hashToken } from '@/lib/connector-auth'
import { db } from '@/lib/db'
import { CONNECTOR_FILES, CONNECTOR_VERSION } from '@/lib/connector-package'

// Direct connector bundle download: same contract as POST /api/connector/package
// (rotate the token, prefill .env) but returns the finished zip as a file, so
// the owner can download the connector from any browser with one link:
//   /api/connector/bundle
// Admin session required. Anonymous callers get 401; the token plaintext never
// touches a public file host. Exported raw (not through the `route` wrapper)
// because the response body is binary zip, not JSON.

export async function GET(req: NextRequest) {
  try {
    const session = await requirePerm('nvr.manage')
    const origin = req.nextUrl.origin
    const name = 'pinehills-main'

    const token = randomToken(24)
    const tokenHash = hashToken(token)
    const existing = await db.connector.findUnique({ where: { name } })
    if (existing && existing.status === 'online' && existing.lastSeenAt && Date.now() - existing.lastSeenAt.getTime() < 90000) {
      // A campus PC is LIVE on this token right now. Issuing a fresh token
      // would brick it silently. Refuse honestly: rotation must be a
      // deliberate act from the Connector page.
      return NextResponse.json(
        {
          error: 'connector_is_online',
          detail: 'The campus connector is connected with the current token. Rotate the token from the Connector page first if you really want to replace it.',
        },
        { status: 409 },
      )
    }
    if (existing) {
      await db.connector.update({
        where: { name },
        data: { tokenHash, status: 'pending', lastSeenAt: null, tunnelUrl: null, mediaKey: null },
      })
    } else {
      await db.connector.create({ data: { name, tokenHash } })
    }

    const env = [
      '# CAUGHT ON CAMERA campus connector configuration',
      '# This file contains a secret: keep the folder private on the campus PC.',
      `COC_API_BASE=${origin}`,
      `COC_TOKEN=${token}`,
      `COC_NAME=${name}`,
      '# Optional overrides:',
      '# COC_MAX_CHANNEL=16        (probe channels 1..N; default 16)',
      '# COC_RETENTION_HOURS=2400  (keep recordings for 100 days)',
      '# COC_SEGMENT_SECONDS=60    (recording segment length)',
    ].join('\n')

    await writeAudit({
      userId: session.user.id,
      actorEmail: session.user.email,
      action: 'connector_bundle_download',
      entityType: 'connector',
      entityId: existing?.id ?? name,
      detail: { version: CONNECTOR_VERSION, origin },
    })

    const JSZip = (await import('jszip')).default
    const zip = new JSZip()
    const folder = zip.folder('caught-on-camera-connector')
    if (!folder) throw new Error('zip folder failed')
    for (const [filename, content] of Object.entries(CONNECTOR_FILES)) {
      if (typeof content === 'string') folder.file(filename, content)
    }
    folder.file('.env', env)
    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' })

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="caught-on-camera-connector-v${CONNECTOR_VERSION}.zip"`,
        'Cache-Control': 'no-store',
        'X-Connector-Version': CONNECTOR_VERSION,
      },
    })
  } catch (e) {
    const status = e instanceof Error && 'status' in e ? (e as { status: number }).status : 500
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: status || 500 })
  }
}
