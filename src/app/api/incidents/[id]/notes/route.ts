import { NextRequest } from 'next/server'
import { z } from 'zod'
import { db } from '@/lib/db'
import { jsonOk, requireUser, route, readJson, clientMeta, AuthError } from '@/lib/api'
import { writeAudit } from '@/lib/audit'

const NoteSchema = z.object({ body: z.string().min(2).max(2000) })

export const POST = route(async (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => {
  const session = await requireUser()
  const { id } = await ctx.params
  const incident = await db.incident.findUnique({ where: { id } })
  if (!incident) throw new AuthError('Incident not found', 404)
  const body = NoteSchema.parse(await readJson(req))
  const note = await db.incidentNote.create({
    data: { incidentId: id, authorId: session.user.id, body: body.body },
    include: { author: { select: { name: true } } },
  })
  const { ip, userAgent } = clientMeta(req)
  await writeAudit({
    userId: session.user.id, actorEmail: session.user.email,
    action: 'incident_note_add', entityType: 'incident', entityId: id,
    detail: { code: incident.code }, ip, userAgent,
  })
  return jsonOk(note, 201)
})
