import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { jsonOk, requirePerm, route } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { randomToken } from '@/lib/crypto-vault'
import { hashToken } from '@/lib/connector-auth'
import { CONNECTOR_FILES, CONNECTOR_VERSION } from '@/lib/connector-package'

// Connector package: issues (or rotates) the connector token and returns every
// file of the connector bundle with the .env prefilled. The browser zips it
// client-side, so the token plaintext touches only the admin session and the
// campus machine, never a server-side archive.

export const POST = route(async (req: NextRequest) => {
  const session = await requirePerm('nvr.manage')

  const origin = req.nextUrl.origin
  const name = 'pinehills-main'

  const token = await issueToken(session.user.id, session.user.email ?? session.user.id, req, name)

  const env = [
    '# CAUGHT ON CAMERA campus connector configuration',
    '# This file contains a secret: keep the folder private on the campus PC.',
    `COC_API_BASE=${origin}`,
    `COC_TOKEN=${token}`,
    'COC_NAME=' + name,
    '# Optional overrides:',
    '# COC_MAX_CHANNEL=16        (probe channels 1..N; default 16)',
    '# COC_RETENTION_HOURS=2400  (keep recordings for 100 days - the default)',
    '# COC_SEGMENT_SECONDS=60    (recording segment length)',
  ].join('\n')

  const files: Record<string, string> = {}
  for (const [filename, content] of Object.entries(CONNECTOR_FILES)) {
    if (typeof content === 'string') files[filename] = content
  }
  files['.env'] = env

  return jsonOk({
    name,
    token,
    version: CONNECTOR_VERSION,
    files,
    instructions: [
      '1. Download this package and unzip it in a folder on the campus PC (the one that stays on 24/7).',
      '2. Install Node.js from nodejs.org if the PC does not have it (any version 18 or newer).',
      '3. Double-click start.bat (Windows) or run ./start.sh (Linux/Mac).',
      '4. Leave the window open. Every camera is discovered and registered automatically.',
      '5. Watch this page: cameras come online as the connector discovers them.',
    ],
  })
})

async function issueToken(userId: string, email: string, req: NextRequest, name: string): Promise<string> {
  const token = randomToken(24)
  const existing = await db.connector.findUnique({ where: { name } })
  if (existing) {
    await db.connector.update({
      where: { name },
      data: { tokenHash: hashToken(token), status: 'pending', lastError: null },
    })
  } else {
    await db.connector.create({
      data: { name, tokenHash: hashToken(token), status: 'pending' },
    })
  }
  await writeAudit({
    userId,
    actorEmail: email,
    action: 'connector_package_download',
    entityType: 'Connector',
    entityId: name,
    result: 'ok',
    detail: { rotate: Boolean(existing) },
    ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null,
    userAgent: req.headers.get('user-agent'),
  })
  return token
}
