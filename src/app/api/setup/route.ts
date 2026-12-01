import { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { hashPassword } from '@/lib/crypto-vault'
import { jsonOk, jsonError, readJson, clientMeta, route } from '@/lib/api'
import { writeAudit } from '@/lib/audit'
import { installSampleCampus } from '@/lib/sample-campus'
import { z } from 'zod'

// First-run setup: available only while zero users exist. Creates the initial
// Super Administrator and optionally installs the sample campus.

async function setupState() {
  const users = await db.user.count()
  const sampleInstalled = await db.systemSetting.findUnique({ where: { key: 'sample_data_installed' } })
  const institution = await db.systemSetting.findUnique({ where: { key: 'institution_name' } })
  return {
    needed: users === 0,
    users,
    sampleInstalled: sampleInstalled?.value === JSON.stringify(true),
    institution: institution ? (JSON.parse(institution.value) as string) : null,
    dbConfigured: Boolean(process.env.DATABASE_URL),
    encryptionConfigured: Boolean(process.env.APP_ENCRYPTION_KEY?.match(/^[0-9a-fA-F]{64}$/)),
  }
}

export const GET = route(async () => jsonOk(await setupState()))

const SetupSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(10).max(128),
  institution: z.string().min(2).max(120),
  installSample: z.boolean().default(true),
})

export const POST = route(async (req: NextRequest) => {
  const users = await db.user.count()
  if (users > 0) return jsonError(403, 'Setup is locked: at least one user already exists. Sign in instead.')
  const body = SetupSchema.parse(await readJson(req))

  const admin = await db.user.create({
    data: {
      email: body.email.toLowerCase(),
      name: body.name,
      passwordHash: hashPassword(body.password),
      role: 'super_admin',
      status: 'active',
    },
  })
  const { ip, userAgent } = clientMeta(req)
  await db.systemSetting.upsert({
    where: { key: 'institution_name' },
    update: { value: JSON.stringify(body.institution), updatedBy: admin.id },
    create: { key: 'institution_name', value: JSON.stringify(body.institution), updatedBy: admin.id },
  })
  if (body.installSample) {
    await installSampleCampus(admin.id)
  }
  await writeAudit({
    userId: admin.id,
    actorEmail: admin.email,
    action: 'setup_complete',
    entityType: 'system',
    detail: { institution: body.institution, sampleInstalled: body.installSample },
    ip,
    userAgent,
  })
  return jsonOk(await setupState())
})
