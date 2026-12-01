/**
 * Wspólne części ekranów sesji: nagłówek z licznikami, cofnięcie „już to
 * znam”, przyciski odsłuchu, karta ze słowem.
 */
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { useStore } from '@/app/StoreContext'
import type { View } from '@/app/store'
import { Screen } from '@/components/ui'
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
  footer?: ReactNode
  children: ReactNode
}

/** Rama ekranu zadania: „‹ Menu”, liczniki, podtytuł, treść i przypięty dół. */
export function SessionFrame({ view, subtitle, footer, children }: FrameProps) {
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
              onClick={exit}
              className="min-h-10 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-brand-700"
            >
              ‹ Menu
            </button>
            {view.type !== 'summary' ? (
              <span className="text-right text-sm tabular-nums text-dim">
                Zadanie {view.taskNo} / {view.taskCount} · Wynik {view.correct} / {view.answered}
              </span>
            ) : null}
          </div>
        </div>
      }
      footer={footer}
    >
      <div className="flex min-h-full flex-col gap-3">
        {view.undoWord ? <UndoKnownButton word={view.undoWord} /> : null}
        {subtitle ? (
          <p className="text-[11px] font-medium uppercase tracking-wider text-faint">{subtitle}</p>
        ) : null}
        {children}
      </div>
    </Screen>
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
