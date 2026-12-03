'use client'

import { useEffect, useMemo, useState } from 'react'
import { signOut, useSession } from 'next-auth/react'
import dynamic from 'next/dynamic'
import {
  Archive,
  Bell,
  Cable,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  Menu,
  MonitorPlay,
  ScanFace,
  Scissors,
  Settings,
  Sparkles,
  type LucideIcon,
} from 'lucide-react'
import { useUI, SECTIONS, type SectionId } from '@/lib/store'
import { hasPerm, type Perm } from '@/lib/rbac'
import { cn } from '@/lib/utils'
import { BrandLockup } from './brand'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { CameraTheater } from './camera-theater'
import { LiveWall } from './live-wall'

const SECTION_VIEW: Record<SectionId, React.ComponentType> = {
  command: dynamic(() => import('./command-centre').then((m) => m.CommandCentre), { ssr: false }),
  live: LiveWall,
  map: dynamic(() => import('./site-map').then((m) => m.SiteMap), { ssr: false }),
  recordings: dynamic(() => import('./recording-explorer').then((m) => m.RecordingExplorer), { ssr: false }),
  events: dynamic(() => import('./events-view').then((m) => m.EventsView), { ssr: false }),
  faces: dynamic(() => import('./face-intelligence').then((m) => m.FaceIntelligence), { ssr: false }),
  ai: dynamic(() => import('./ai-intelligence').then((m) => m.AiIntelligence), { ssr: false }),
  studio: dynamic(() => import('./studio').then((m) => m.Studio), { ssr: false }),
  connector: dynamic(() => import('./connector-view').then((m) => m.ConnectorView), { ssr: false }),
  admin: dynamic(() => import('./admin-console').then((m) => m.AdminConsole), { ssr: false }),
}

const SECTION_ICONS: Record<SectionId, LucideIcon> = {
  command: LayoutDashboard,
  live: MonitorPlay,
  map: MapIcon,
  recordings: Archive,
  events: Bell,
  faces: ScanFace,
  ai: Sparkles,
  studio: Scissors,
  connector: Cable,
  admin: Settings,
}

// Workspaces a role can enter. The server is still the authority for every API;
// this only keeps the navigation honest (no dead buttons for missing perms).
const SECTION_PERMS: Record<SectionId, Perm> = {
  command: 'dashboard.view',
  live: 'live.view',
  map: 'map.view',
  recordings: 'archive.view',
  events: 'camera.view',
  faces: 'camera.view',
  ai: 'ai.use',
  studio: 'archive.request',
  connector: 'nvr.view',
  admin: 'dashboard.view',
}

export function AppShell() {
  const { data: session } = useSession()
  const { section, setSection, theaterCameraId, openTheater, wallData, renameCamera } = useUI()
  const role = session?.user?.role ?? wallData?.user.role
  const visible = useMemo(() => SECTIONS.filter((s) => hasPerm(role, SECTION_PERMS[s.id])), [role])

  useEffect(() => {
    const label = SECTIONS.find((s) => s.id === section)?.label ?? 'Command Centre'
    document.title = `${label} | Caught on Camera`
  }, [section])

  // If the active role cannot enter the stored section (role changed, stale
  // localStorage-less SPA state), fall back to the first permitted workspace.
  useEffect(() => {
    if (role && visible.length > 0 && !visible.some((s) => s.id === section)) {
      setSection(visible[0].id)
    }
  }, [role, visible, section, setSection])

  const Active = useMemo(() => SECTION_VIEW[section], [section])
  const userName = session?.user?.name ?? session?.user?.email ?? ''

  return (
    <div className="flex min-h-screen bg-[#070b11] text-slate-200">
      <SidebarNav section={section} setSection={setSection} visible={visible} userName={userName} />

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <MobileHeader section={section} setSection={setSection} visible={visible} userName={userName} />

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
      </div>

      {theaterCameraId && <CameraTheater cameraId={theaterCameraId} data={wallData} onClose={() => openTheater(null)} onRenamed={renameCamera} />}
    </div>
  )
}

function NavButton({
  section,
  active,
  label,
  Icon,
  onSelect,
}: {
  section: SectionId
  active: boolean
  label: string
  Icon: LucideIcon
  onSelect: (s: SectionId) => void
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(section)}
      className={cn(
        'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-colors',
        active ? 'bg-red-950/50 text-red-300' : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200',
      )}
      aria-current={active ? 'page' : undefined}
    >
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{label}</span>
    </button>
  )
}

function SidebarNav({
  section,
  setSection,
  visible,
  userName,
}: {
  section: SectionId
  setSection: (s: SectionId) => void
  visible: typeof SECTIONS
  userName: string
}) {
  return (
    <aside className="sticky top-0 hidden h-screen w-56 shrink-0 flex-col border-r border-slate-800/70 bg-[#0a1017] md:flex">
      <div className="border-b border-slate-800/70 px-4 py-4">
        <BrandLockup size="sm" dark />
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Workspaces">
        {visible.map((s) => {
          const Icon = SECTION_ICONS[s.id]
          return <NavButton key={s.id} section={s.id} active={section === s.id} label={s.label} Icon={Icon} onSelect={setSection} />
        })}
      </nav>
      <div className="border-t border-slate-800/70 p-3">
        <div className="truncate px-1 text-[11px] text-slate-500" title={userName}>
          {userName}
        </div>
        <Button size="sm" variant="ghost" onClick={() => signOut({ callbackUrl: '/' })} className="mt-1 w-full justify-start text-slate-400 hover:bg-slate-800 hover:text-slate-200">
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </Button>
      </div>
    </aside>
  )
}

function MobileHeader({
  section,
  setSection,
  visible,
  userName,
}: {
  section: SectionId
  setSection: (s: SectionId) => void
  visible: typeof SECTIONS
  userName: string
}) {
  const Icon = SECTION_ICONS[section]
  const [menuOpen, setMenuOpen] = useState(false)
  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/70 bg-[#0a1017]/95 backdrop-blur supports-[backdrop-filter]:bg-[#0a1017]/80 md:hidden">
      <div className="flex h-14 w-full items-center gap-2 px-3">
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetTrigger asChild>
            <Button size="sm" variant="ghost" className="h-9 shrink-0 px-2 text-slate-300">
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
            <div className="space-y-1 overflow-y-auto p-3">
              {visible.map((s) => {
                const ItemIcon = SECTION_ICONS[s.id]
                return (
                  <NavButton
                    key={s.id}
                    section={s.id}
                    active={section === s.id}
                    label={s.label}
                    Icon={ItemIcon}
                    onSelect={(id) => { setSection(id); setMenuOpen(false) }}
                  />
                )
              })}
            </div>
            <div className="border-t border-slate-800 px-4 py-3">
              <div className="text-[11px] text-slate-500">{userName}</div>
              <Button size="sm" variant="ghost" className="mt-2 text-slate-400" onClick={() => signOut({ callbackUrl: '/' })}>
                <LogOut className="mr-1.5 h-3.5 w-3.5" /> Sign out
              </Button>
            </div>
          </SheetContent>
        </Sheet>

        <div className="flex min-w-0 items-center gap-2">
          <Icon className="h-4 w-4 shrink-0 text-red-400" />
          <span className="truncate text-sm font-semibold text-slate-200">{SECTIONS.find((s) => s.id === section)?.label}</span>
        </div>
        <div className="ml-auto hidden sm:block">
          <BrandLockup size="sm" dark />
        </div>
        <Button size="sm" variant="ghost" onClick={() => signOut({ callbackUrl: '/' })} className="h-8 shrink-0 px-2 text-slate-400 hover:bg-slate-800 hover:text-slate-200">
          <LogOut className="h-3.5 w-3.5" />
          <span className="sr-only">Sign out</span>
        </Button>
      </div>
    </header>
  )
}
