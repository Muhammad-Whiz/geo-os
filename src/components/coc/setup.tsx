'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loader2, ShieldCheck } from 'lucide-react'
import { BrandLockup } from './brand'
import { api } from '@/lib/api-client'

export interface SetupState {
  needed: boolean
  users: number
  sampleInstalled: boolean
  dbConfigured: boolean
  encryptionConfigured: boolean
}

export function SetupScreen({ state, onDone }: { state: SetupState; onDone: () => void }) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [institution, setInstitution] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await api.post('/api/setup', { name, email, password, institution, installSample: false })
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-6 py-16">
      <div className="w-full max-w-md">
        <BrandLockup size="md" />
        <h1 className="mt-8 text-xl font-semibold tracking-tight">First-run setup</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          No accounts exist yet. Create the first Super Administrator. This screen locks itself
          permanently once an account exists.
        </p>

        {!state.dbConfigured ? (
          <div className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs leading-relaxed text-red-900">
            The database is not configured (DATABASE_URL missing). This application requires a
            database before setup can run. On production, set DATABASE_URL to a Postgres connection
            string in the Vercel project environment variables, then reload.
          </div>
        ) : null}

        <form onSubmit={submit} className="mt-8 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="institution">Institution name</Label>
            <Input id="institution" required minLength={2} value={institution} onChange={(e) => setInstitution(e.target.value)} placeholder="Government Degree College" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="name">Administrator full name</Label>
            <Input id="name" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} placeholder="Security lead" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">Administrator email</Label>
            <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@college.edu" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password (minimum 10 characters)</Label>
            <Input id="password" type="password" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="A strong passphrase" />
          </div>
          <p className="rounded-lg border bg-card p-3 text-xs leading-relaxed text-muted-foreground">
            After this step: register your NVRs under the Connector page, download the connector package onto the
            campus PC, and every camera channel is discovered and registered automatically. No demo data is installed.
          </p>
          {error ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>
          ) : null}
          <Button type="submit" className="w-full" disabled={busy || !state.dbConfigured || !state.encryptionConfigured}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            Create administrator account
          </Button>
        </form>
      </div>
    </div>
  )
}
