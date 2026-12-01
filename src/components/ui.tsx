/**
 * Klocki interfejsu: przyciski-pigułki, karty i chipy — odpowiedniki
 * `PillButton`, `Card` i `Chip` z `widgets.py`, ale pod palec: każdy cel
 * dotyku ma co najmniej 44–48 px wysokości.
 */
import type { ButtonHTMLAttributes, ReactNode } from 'react'

type ButtonKind = 'primary' | 'ghost' | 'bad'

const BUTTON_BASE =
  'inline-flex items-center justify-center gap-2 rounded-full font-semibold leading-tight ' +
  'select-none transition-colors disabled:opacity-50'

const BUTTON_KIND: Record<ButtonKind, string> = {
  primary: 'bg-brand-500 text-white active:bg-brand-700',
  ghost: 'border border-line bg-surface text-brand-700 active:bg-brand-50',
  bad: 'border border-bad-400 bg-bad-50 text-bad-600 active:bg-bad-50',
}

const BUTTON_SIZE = {
  md: 'min-h-12 px-5 text-[15px]',
  sm: 'min-h-10 px-4 text-sm',
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  kind?: ButtonKind
  size?: keyof typeof BUTTON_SIZE
}

export function Button({ kind = 'primary', size = 'md', className = '', ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      className={`${BUTTON_BASE} ${BUTTON_KIND[kind]} ${BUTTON_SIZE[size]} ${className}`}
    />
  )
}

export function Card({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <section className={`rounded-2xl border border-line-soft bg-surface ${className}`}>
      {children}
    </section>
  )
}

interface ChipGroupProps<T extends string | number> {
  label: string
  value: T
  options: ReadonlyArray<readonly [value: T, label: string]>
  onChange: (value: T) => void
}

/** Wiersz ustawień: etykieta + grupa chipów (wybór jednej wartości). */
export function ChipGroup<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: ChipGroupProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="py-3">
      <div className="mb-2 text-sm font-semibold text-ink">{label}</div>
      <div className="flex flex-wrap gap-2">
        {options.map(([optionValue, optionLabel]) => {
          const selected = optionValue === value
          return (
            <button
              key={String(optionValue)}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(optionValue)}
              className={
                'min-h-11 rounded-full border px-4 text-sm font-medium transition-colors ' +
                (selected
                  ? 'border-brand-500 bg-brand-500 text-white'
                  : 'border-line bg-surface text-ink active:bg-brand-50')
              }
            >
              {optionLabel}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Granatowy pasek tytułu; pod notchem ma własne tło. */
export function TopBar({ left, title, right }: { left?: ReactNode; title: ReactNode; right?: ReactNode }) {
  return (
    <header className="bg-brand-900 pt-[env(safe-area-inset-top)] text-white">
      <div className="flex h-14 items-center gap-3 px-4">
        {left}
        <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
        {right}
      </div>
    </header>
  )
}

interface ScreenProps {
  top: ReactNode
  /** Pasek akcji przypięty do dołu, POZA obszarem przewijania — główny
   *  przycisk ekranu jest zawsze pod kciukiem i nigdy nie ucieka pod krawędź. */
  footer?: ReactNode
  children: ReactNode
}

/** Układ ekranu: góra, przewijana treść, przypięty dół. Na szerokim ekranie kolumna. */
export function Screen({ top, footer, children }: ScreenProps) {
  return (
    <div className="mx-auto flex h-dvh w-full max-w-xl flex-col bg-bg">
      {top}
      <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">{children}</main>
      {footer ? (
        <div className="border-t border-line bg-bg px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {footer}
        </div>
      ) : (
        <div className="pb-[env(safe-area-inset-bottom)]" />
      )}
    </div>
  )
}

/** Komunikat w treści ekranu (zamiast okienka dialogowego z wersji okienkowej). */
export function Notice({
  tone = 'info',
  children,
  onClose,
}: {
  tone?: 'info' | 'warn' | 'ok'
  children: ReactNode
  onClose?: () => void
}) {
  const tones = {
    info: 'border-brand-200 bg-brand-50 text-ink',
    warn: 'border-bad-400 bg-bad-50 text-ink',
    ok: 'border-ok-500 bg-ok-50 text-ink',
  }
  return (
    <div role="status" className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${tones[tone]}`}>
      <div className="min-w-0 flex-1 whitespace-pre-line">{children}</div>
      {onClose ? (
        <button
          type="button"
          onClick={onClose}
          aria-label="Zamknij komunikat"
          className="-my-1 -mr-2 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg text-dim"
        >
          ×
        </button>
      ) : null}
    </div>
  )
}
