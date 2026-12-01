/**
 * Wspólne części ekranów sesji: nagłówek z licznikami, cofnięcie „już to
 * znam”, przyciski odsłuchu, karta ze słowem.
 */
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useStore } from '@/app/StoreContext'
import type { View } from '@/app/store'
import { Button, Screen } from '@/components/ui'
import type { Word } from '@/domain/types'
import { DEFAULT_LEVEL, catLabel } from '@/domain/words'
import { short } from '@/lib/format'
import { speak, speakSlow, speechAvailable, stopSpeaking } from '@/lib/speech'
import { useKeys } from '@/lib/useKeys'

/** „Fiszka · Biznes · B2” — podtytuł ekranu zadania. */
export function taskSubtitle(kind: string, word: Word): string {
  return `${kind} · ${catLabel(word.cat)} · ${word.level || DEFAULT_LEVEL}`
}

interface FrameProps {
  view: View
  subtitle: string
  /** Plakietka obok podtytułu (np. trudność zadania gramatycznego). */
  badge?: ReactNode
  footer?: ReactNode
  children: ReactNode
}

interface TaskFrameProps {
  /** Napis na przycisku wyjścia („‹ Menu”, „‹ Temat”). */
  exitLabel: string
  onExit: () => void
  /** „Zadanie 3 / 15 · Wynik 2 / 2”; `null` na ekranie podsumowania. */
  counters: string | null
  subtitle: string
  badge?: ReactNode
  /** Coś nad podtytułem (np. cofnięcie „już to znam”). */
  above?: ReactNode
  footer?: ReactNode
  children: ReactNode
}

/**
 * Rama ekranu zadania: przycisk wyjścia, liczniki, podtytuł, treść i przypięty
 * dół. Wspólna dla sesji słówek i sesji z tematu gramatycznego.
 */
export function TaskFrame({
  exitLabel,
  onExit,
  counters,
  subtitle,
  badge,
  above,
  footer,
  children,
}: TaskFrameProps) {
  return (
    <Screen
      top={
        <div>
          {/* Pasek pod notchem: w zainstalowanej PWA na iOS zegar i bateria są
              białe (status bar „black-translucent”), więc tło pod nimi musi być
              ciemne także na jasnych ekranach sesji. Poza iPhonem ma wysokość 0. */}
          <div className="bg-brand-900 pt-[env(safe-area-inset-top)]" />
          <div className="flex items-center justify-between gap-3 px-4 pt-3">
            <button
              type="button"
              onClick={onExit}
              className="min-h-10 shrink-0 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-brand-700"
            >
              {exitLabel}
            </button>
            {counters ? (
              <span className="text-right text-sm tabular-nums text-dim">{counters}</span>
            ) : null}
          </div>
        </div>
      }
      footer={footer}
    >
      <div className="flex min-h-full flex-col gap-3">
        {above}
        {subtitle ? (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-[11px] font-medium uppercase tracking-wider text-faint">{subtitle}</p>
            {badge}
          </div>
        ) : null}
        {children}
      </div>
    </Screen>
  )
}

/** Rama ekranu zadania w sesji słówek: „‹ Menu”, liczniki sesji, cofnięcie „już to znam”. */
export function SessionFrame({ view, subtitle, badge, footer, children }: FrameProps) {
  const store = useStore()
  const navigate = useNavigate()
  const exit = () => {
    stopSpeaking()
    store.endSession()
    navigate('/')
  }
  // Ctrl+Z cofa „już to znam”, gdy przycisk cofnięcia jest na ekranie.
  useKeys({ 'ctrl+z': view.undoWord ? () => store.undoKnown() : null })

  return (
    <TaskFrame
      exitLabel="‹ Menu"
      onExit={exit}
      counters={
        view.type !== 'summary'
          ? `Zadanie ${view.taskNo} / ${view.taskCount} · Wynik ${view.correct} / ${view.answered}`
          : null
      }
      subtitle={subtitle}
      badge={badge}
      above={view.undoWord ? <UndoKnownButton word={view.undoWord} /> : null}
      footer={footer}
    >
      {children}
    </TaskFrame>
  )
}

/**
 * Przycisk cofnięcia ostatniego „już to znam”.
 *
 * Widoczny tylko na ekranie następującym bezpośrednio po oznaczeniu —
 * pomyłkowe dotknięcie schowałoby nieznane słowo na 1–3 miesiące.
 */
export function UndoKnownButton({ word }: { word: Word }) {
  const store = useStore()
  return (
    <button
      type="button"
      onClick={() => store.undoKnown()}
      className="min-h-11 rounded-full border border-line bg-surface px-4 text-left text-sm font-semibold text-brand-700"
    >
      ↶ Cofnij „już to znam”: {short(word.en, 28)}
    </button>
  )
}

const SPEAK_BUTTON =
  'min-h-10 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-brand-700 active:bg-brand-50'

/** Dwa przyciski odsłuchu: w normalnym tempie i wyraźnie wolniej. Bez głosu — nic. */
export function SpeakButtons({ text, label }: { text: string; label: string }) {
  const store = useStore()
  if (!speechAvailable() || !text) return null
  return (
    <div className="flex flex-wrap justify-center gap-2">
      <button type="button" className={SPEAK_BUTTON} onClick={() => speak(text, store.settings)}>
        🔊 {label}
      </button>
      <button type="button" className={SPEAK_BUTTON} onClick={() => speakSlow(text, store.settings)}>
        🐢 Wolniej
      </button>
    </div>
  )
}

/** Biała karta zadania; treść wyśrodkowana, a gdy się nie mieści — przewijana z resztą. */
export function TaskCard({ children }: { children: ReactNode }) {
  return (
    <section className="flex flex-1 flex-col items-center justify-center gap-2 rounded-2xl border border-line-soft bg-surface px-4 py-6 text-center">
      {children}
    </section>
  )
}

/** Wielkie słowo na karcie; długie zwroty dostają mniejszą czcionkę zamiast wychodzić poza ekran. */
export function BigWord({ text }: { text: string }) {
  const size = text.length > 28 ? 'text-2xl' : text.length > 16 ? 'text-3xl' : 'text-4xl'
  return <div className={`break-words font-semibold text-brand-900 ${size}`}>{text}</div>
}

export function PosLabel({ pos }: { pos: string }) {
  return <div className="text-sm text-faint">({pos})</div>
}

export function Example({ word }: { word: Word }) {
  return (
    <>
      {word.example ? <p className="mt-2 text-[15px] italic text-dim">„{word.example}”</p> : null}
      {word.example_pl ? <p className="text-sm text-faint">{word.example_pl}</p> : null}
    </>
  )
}

export function Divider() {
  return <div className="my-3 h-px w-16 bg-line" />
}

/** Wspólne cechy pól, w które wpisuje się odpowiedź: bez podpowiedzi klawiatury. */
export const ANSWER_FIELD = {
  enterKeyHint: 'done',
  autoCapitalize: 'none',
  autoCorrect: 'off',
  autoComplete: 'off',
  spellCheck: false,
} as const

/** Kolor pola odpowiedzi: przed sprawdzeniem neutralny, potem zielony albo czerwony. */
export function fieldTone(correct: boolean | null): string {
  if (correct === null) return 'border-line bg-bg focus:border-brand-500'
  return correct ? 'border-ok-500 bg-ok-50' : 'border-bad-500 bg-bad-50'
}

/** „Dalej” po odpowiedzi; działa też z klawiatury (Enter, spacja). */
export function NextButton({ onNext, label = 'Dalej' }: { onNext: () => void; label?: string }) {
  useKeys({ enter: onNext, ' ': onNext })
  return (
    <Button className="w-full" onClick={onNext}>
      {label}
    </Button>
  )
}

interface OptionListProps {
  options: readonly string[]
  /** Poprawna opcja — po wyborze podświetlana na zielono. */
  answer: string
  /** Wybrana opcja albo `null`, dopóki nikt nie wybrał. */
  chosen: string | null
  onChoose: (option: string) => void
}

/**
 * Lista opcji do wyboru (luka w zdaniu, „wybierz formę” w gramatyce): wiersz
 * z numerem i tekstem. Po wyborze poprawna opcja robi się zielona, a błędnie
 * wybrana — czerwona; reszta zostaje bez zmian.
 */
export function OptionList({ options, answer, chosen, onChoose }: OptionListProps) {
  const locked = chosen !== null
  return (
    <div className="flex flex-col gap-2">
      {options.map((option, i) => {
        const isAnswer = locked && option === answer
        const isWrongPick = locked && option === chosen && option !== answer
        const tone = isAnswer
          ? 'border-ok-500 bg-ok-50 font-semibold'
          : isWrongPick
            ? 'border-bad-500 bg-bad-50'
            : 'border-line-soft bg-surface active:bg-brand-50'
        const badge = isAnswer
          ? 'border-ok-600 bg-ok-600 text-white'
          : isWrongPick
            ? 'border-bad-500 bg-bad-500 text-white'
            : 'border-line text-faint'
        return (
          <button
            key={`${i}:${option}`}
            type="button"
            disabled={locked}
            onClick={() => onChoose(option)}
            className={`flex min-h-14 items-center gap-3 rounded-xl border px-4 py-2 text-left text-[17px] text-ink ${tone}`}
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${badge}`}
            >
              {isAnswer ? '✓' : isWrongPick ? '✕' : i + 1}
            </span>
            <span className="min-w-0 break-words">{option}</span>
          </button>
        )
      })}
    </div>
  )
}
