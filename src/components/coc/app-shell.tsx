'use client'

import { useEffect, useMemo } from 'react'
import { signOut, useSession } from 'next-auth/react'
import dynamic from 'next/dynamic'
import { Menu, MonitorPlay, Cable, Scissors, Map as MapIcon, LogOut } from 'lucide-react'
import { useUI, SECTIONS, type SectionId } from '@/lib/store'
import { cn } from '@/lib/utils'
import { BrandLockup } from './brand'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { CameraTheater } from './camera-theater'
import { LiveWall } from './live-wall'

const SECTION_VIEW: Record<SectionId, React.ComponentType> = {
  live: LiveWall,
  map: dynamic(() => import('./site-map').then((m) => m.SiteMap), { ssr: false }),
  studio: dynamic(() => import('./studio').then((m) => m.Studio), { ssr: false }),
  connector: dynamic(() => import('./connector-view').then((m) => m.ConnectorView), { ssr: false }),
}

const SECTION_ICONS: Record<SectionId, typeof MonitorPlay> = {
  live: MonitorPlay,
  map: MapIcon,
  studio: Scissors,
  connector: Cable,
}

export function AppShell() {
  const { data: session } = useSession()
  const { section, setSection, theaterCameraId, openTheater, wallData, renameCamera } = useUI()

  useEffect(() => {
    const label = SECTIONS.find((s) => s.id === section)?.label ?? 'Live Wall'
    document.title = `${label} | Caught on Camera`
  }, [section])

  const Active = useMemo(() => SECTION_VIEW[section], [section])
  const userName = session?.user?.name ?? session?.user?.email ?? ''

  return (
    <div className="flex min-h-screen flex-col bg-[#070b11] text-slate-200">
      <Header section={section} setSection={setSection} userName={userName} />

      <main className="mx-auto w-full max-w-[1600px] flex-1 px-3 py-4 sm:px-5">
        <Active />
      </main>

      <footer className="mt-auto border-t border-slate-900 bg-[#070b11]">
        <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-2 px-3 py-3 pb-[max(12px,env(safe-area-inset-bottom))] sm:px-5">
          <span className="text-[11px] text-slate-600">CAUGHT ON CAMERA - secure campus surveillance</span>
          <span className="text-[11px] text-slate-600">
            Built by{' '}
            <a
              href="https://muhammadwhiz.vercel.app"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-slate-400 underline-offset-2 hover:text-slate-200 hover:underline"
            >
              MuhammadWhiz
            </a>
          </span>
        </div>
      </footer>

      {theaterCameraId && <CameraTheater cameraId={theaterCameraId} data={wallData} onClose={() => openTheater(null)} onRenamed={renameCamera} />}
    </div>
  )
}

function Header({
  section,
  setSection,
  userName,
}: {
  section: SectionId
  setSection: (s: SectionId) => void
  userName: string
}) {
  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/70 bg-[#0a1017]/95 backdrop-blur supports-[backdrop-filter]:bg-[#0a1017]/80">
      <div className="mx-auto flex h-14 w-full max-w-[1600px] items-center gap-3 px-3 sm:px-5">
        <div className="hidden sm:block">
          <BrandLockup size="sm" dark />
        </div>
        <div className="sm:hidden">
          <MobileNav section={section} setSection={setSection} userName={userName} />
        </div>

        <nav className="ml-2 flex items-center gap-1" aria-label="Sections">
          {SECTIONS.map((s) => {
            const IconCmp = SECTION_ICONS[s.id]
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setSection(s.id)}
                className={cn(
                  'flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors',
                  section === s.id ? 'bg-red-950/50 text-red-300' : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200',
                )}
                aria-current={section === s.id ? 'page' : undefined}
              >
                <IconCmp className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{s.label}</span>
                <span className="md:hidden">{s.label.split(' ')[0]}</span>
              </button>
            )
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <span className="hidden text-[11px] text-slate-500 sm:inline">{userName}</span>
          <Button size="sm" variant="ghost" onClick={() => signOut({ callbackUrl: '/' })} className="h-8 px-2 text-slate-400 hover:bg-slate-800 hover:text-slate-200">
            <LogOut className="h-3.5 w-3.5" />
            <span className="sr-only">Sign out</span>
          </Button>
        </div>
      </div>
    </header>
  )
}

function MobileNav({ section, setSection, userName }: { section: SectionId; setSection: (s: SectionId) => void; userName: string }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button size="sm" variant="ghost" className="h-9 px-2 text-slate-300">
          <Menu className="h-4 w-4" />
          <span className="sr-only">Open menu</span>
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-72 border-slate-800 bg-[#0b1118] p-0 text-slate-200">
        <SheetHeader className="border-b border-slate-800 px-4 py-4 text-left">
          <SheetTitle asChild>
            <div>
              <BrandLockup size="sm" dark />
            </div>
          </SheetTitle>
        </SheetHeader>
        <div className="space-y-1 p-3">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              className={cn(
                'block w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium',
                section === s.id ? 'bg-red-950/50 text-red-300' : 'text-slate-300 hover:bg-slate-800/60',
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="border-t border-slate-800 px-4 py-3">
          <div className="text-[11px] text-slate-500">{userName}</div>
          <Button size="sm" variant="ghost" className="mt-2 text-slate-400" onClick={() => signOut({ callbackUrl: '/' })}>
            <LogOut className="mr-1.5 h-3.5 w-3.5" /> Sign out
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
