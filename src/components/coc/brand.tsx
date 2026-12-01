'use client'

import { Video } from 'lucide-react'
import { cn } from '@/lib/utils'

export function BrandLockup({ size = 'md', dark = false }: { size?: 'sm' | 'md' | 'lg'; dark?: boolean }) {
  const iconBox = size === 'lg' ? 'h-11 w-11' : size === 'sm' ? 'h-7 w-7' : 'h-9 w-9'
  const icon = size === 'lg' ? 'h-6 w-6' : size === 'sm' ? 'h-4 w-4' : 'h-5 w-5'
  const title = size === 'lg' ? 'text-2xl' : size === 'sm' ? 'text-sm' : 'text-lg'
  return (
    <div className="flex items-center gap-3">
      <div
        className={cn(
          iconBox,
          'flex items-center justify-center rounded-lg',
          dark ? 'bg-slate-100 text-slate-900' : 'bg-primary text-primary-foreground'
        )}
      >
        <Video className={cn(icon, 'stroke-[1.75]')} />
      </div>
      <div className="leading-tight">
        <div className={cn('font-semibold tracking-tight', title)}>CAUGHT ON CAMERA</div>
        <div className={cn('text-[11px] font-medium tracking-wide', dark ? 'text-slate-400' : 'text-muted-foreground')}>
          Every Camera. Every Location. One Secure View.
        </div>
      </div>
    </div>
  )
}
