import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { useStore, streak, todayKey } from '../store'
import { go } from '../router'

type Variant = 'primary' | 'ghost' | 'quiet' | 'danger'

export function Button({
  variant = 'ghost',
  className = '',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  const v = {
    primary: 'bg-spot text-bg hover:brightness-110 font-semibold',
    ghost: 'border border-line bg-surface hover:bg-raised text-ink',
    quiet: 'text-muted hover:text-ink hover:bg-raised',
    danger: 'border border-missed/40 text-missed hover:bg-missed/10',
  }[variant]
  return (
    <button
      {...rest}
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 text-sm transition-colors duration-100 disabled:cursor-not-allowed disabled:opacity-40 ${v} ${className}`}
    />
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded border border-line bg-bg/60 px-1.5 py-px font-sans text-[11px] font-medium text-muted">{children}</kbd>
  )
}

export function TopBar({ back, title, right }: { back?: string; title?: ReactNode; right?: ReactNode }) {
  const theme = useStore((s) => s.theme)
  const toggle = useStore((s) => s.toggleTheme)
  const stats = useStore((s) => s.stats)
  const today = stats.daily[todayKey()] ?? 0
  const st = streak(stats)
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-bg/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-5">
        {back ? (
          <button onClick={() => go(back)} className="rounded-md px-2 py-1 text-muted hover:bg-raised hover:text-ink" aria-label="Back">
            ←
          </button>
        ) : (
          <span className="font-serif text-xl font-semibold tracking-tight text-spot">Cue</span>
        )}
        <div className="min-w-0 flex-1 truncate text-sm font-medium">{title}</div>
        {right}
        <div className="hidden items-center gap-3 text-xs text-muted sm:flex" title="Streak and lines practised today">
          <span>🔥 {st} day{st === 1 ? '' : 's'}</span>
          <span>{today} today</span>
        </div>
        <button
          onClick={toggle}
          className="rounded-md px-2 py-1 text-muted hover:bg-raised hover:text-ink"
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          title="Toggle light/dark"
        >
          {theme === 'dark' ? '☀︎' : '☾'}
        </button>
      </div>
    </header>
  )
}

export function Card({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-xl border border-line bg-surface ${className}`}>{children}</div>
}

export function Bar({ value, className = '' }: { value: number; className?: string }) {
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-raised ${className}`}>
      <div className="h-full rounded-full bg-got transition-[width] duration-300" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  )
}
