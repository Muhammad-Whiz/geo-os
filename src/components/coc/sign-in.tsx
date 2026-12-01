'use client'

import { useState } from 'react'
import { signIn } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Loader2, Lock, ShieldCheck } from 'lucide-react'
import { BrandLockup } from './brand'

export function SignInScreen({ institution }: { institution: string | null }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const res = await signIn('credentials', { email, password, redirect: false })
      if (!res || res.error) {
        setError('Invalid email or password, or the account is suspended.')
        setBusy(false)
        return
      }
      // Hard navigation on success: the session cookie is set at this point, so
      // a full load deterministically lands in the app without depending on the
      // SessionProvider refetch timing (which visibly stalled once in practice).
      window.location.replace('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.2fr_1fr]">
      <div className="relative hidden overflow-hidden bg-[#0d131b] lg:block">
        <div className="absolute inset-0 opacity-[0.16]" style={{ backgroundImage: 'repeating-linear-gradient(0deg, transparent, transparent 47px, #2a3a4d 47px, #2a3a4d 48px), repeating-linear-gradient(90deg, transparent, transparent 47px, #2a3a4d 47px, #2a3a4d 48px)' }} />
        <div className="relative flex h-full flex-col justify-between p-10">
          <BrandLockup size="md" dark />
          <div className="max-w-lg space-y-6">
            <h2 className="text-3xl font-semibold leading-tight text-slate-100">
              The campus surveillance command center.
            </h2>
            <p className="text-sm leading-relaxed text-slate-400">
              One secure portal for every camera, building and floor. Register the infrastructure,
              monitor the live grid, manage incidents and control footage access with full audit
              accountability. Video integration connects when the college hardware is linked through
              the secure gateway: nothing here pretends to be connected before it is.
            </p>
            <div className="grid grid-cols-3 gap-3">
              {[
                { k: 'Role-based', v: 'six controlled roles' },
                { k: 'Audited', v: 'every sensitive action logged' },
                { k: 'Sealed', v: 'device secrets AES-256-GCM' },
              ].map((x) => (
                <div key={x.k} className="rounded-lg border border-slate-800 bg-slate-900/60 p-3">
                  <div className="text-xs font-semibold text-slate-200">{x.k}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{x.v}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-slate-600">
            <ShieldCheck className="h-3.5 w-3.5" />
            Authorized personnel only. All access is recorded.
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-sm">
          <div className="lg:hidden">
            <BrandLockup size="md" />
          </div>
          <div className="mt-8 lg:mt-0">
            <h1 className="text-xl font-semibold tracking-tight">Sign in</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {institution ? `${institution} surveillance portal.` : 'Campus surveillance portal.'}
            </p>
          </div>
          <form onSubmit={submit} className="mt-8 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Work email</Label>
              <Input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="officer@college.edu" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Your password" />
            </div>
            {error ? (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">{error}</div>
            ) : null}
            <Button type="submit" className="w-full" disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
              Sign in securely
            </Button>
          </form>
          <p className="mt-6 text-[11px] leading-relaxed text-muted-foreground">
            Accounts are created by administrators. If you need access, contact the security office.
            Failed sign-in attempts are rate limited and logged.
          </p>
        </div>
      </div>
    </div>
  )
}
