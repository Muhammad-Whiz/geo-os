'use client'

import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { api } from '@/lib/api-client'
import { AppShell } from '@/components/coc/app-shell'
import { SignInScreen } from '@/components/coc/sign-in'
import { SetupScreen, type SetupState } from '@/components/coc/setup'
import { BrandLockup } from '@/components/coc/brand'

type Gate = 'loading' | 'signin' | 'setup' | 'app' | 'dbsetup'

export default function Home() {
  const { status: sessionStatus } = useSession()
  const [setup, setSetup] = useState<SetupState | null>(null)
  const [institution, setInstitution] = useState<string | null>(null)
  const [dbUnconfigured, setDbUnconfigured] = useState(false)

  useEffect(() => {
    let cancelled = false
    api.get<SetupState & { institution: string | null }>('/api/setup')
      .then((s) => {
        if (cancelled) return
        setSetup(s)
        setInstitution(s.institution ?? null)
      })
      .catch(() => {
        if (cancelled) return
        // probe can fail when the database is not configured yet: detect that
        // honestly so the page can state the exact missing requirement
        setSetup(null)
        api.get<{ dbConfigured: boolean; db: { ok: boolean } }>('/api/health')
          .then((h) => { if (!cancelled) setDbUnconfigured(!h.dbConfigured || !h.db.ok) })
          .catch(() => { if (!cancelled) setDbUnconfigured(true) })
      })
    return () => { cancelled = true }
  }, [])

  // gate is derived, not stored: no effect needed, no cascading renders
  const gate: Gate =
    sessionStatus === 'loading'
      ? 'loading'
      : sessionStatus === 'authenticated'
        ? 'app'
        : dbUnconfigured
          ? 'dbsetup'
          : setup && setup.needed
          ? 'setup'
          : 'signin'

  if (gate === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-6">
          <BrandLockup size="lg" />
          <div className="h-1 w-40 overflow-hidden rounded-full bg-muted">
            <div className="h-full w-1/3 animate-pulse rounded-full bg-primary/60" />
          </div>
        </div>
      </div>
    )
  }

  if (gate === 'setup' && setup) {
    return <SetupScreen state={setup} onDone={() => setSetup((s) => (s ? { ...s, needed: false } : s))} />
  }

  if (gate === 'dbsetup') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-6">
        <div className="w-full max-w-md">
          <BrandLockup size="md" />
          <h1 className="mt-8 text-xl font-semibold tracking-tight">Database connection required</h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            The portal is deployed but its database is not configured yet, so no accounts or
            cameras can exist. Nothing is simulated in this state.
          </p>
          <div className="mt-6 rounded-lg border bg-card p-4 text-xs leading-relaxed text-muted-foreground">
            <div className="mb-2 font-semibold text-foreground">Exact next step</div>
            Create a Postgres database (for example a Supabase project), then set its connection
            string as <span className="font-mono">DATABASE_URL</span> in the Vercel project
            environment variables (Production) and redeploy. The schema provisions itself on the
            first request through the runtime DDL guard, then the first-run setup screen creates
            the initial Super Administrator.
          </div>
          <a href="/api/health" className="mt-4 inline-block text-xs underline underline-offset-2">
            View the live system health report
          </a>
        </div>
      </div>
    )
  }

  if (gate === 'signin') {
    return <SignInScreen institution={institution} />
  }

  return <AppShell />
}
