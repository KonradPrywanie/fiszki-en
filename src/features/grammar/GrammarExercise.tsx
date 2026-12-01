/**
 * Zadanie gramatyczne: „wybierz formę”, „wpisz formę” albo „popraw błąd
 * w zdaniu” — odpowiednik `show_exercise` / `_exercise_answer` z `app.py`.
 *
 * Ten sam ekran służy w dwóch miejscach: w sesji słówek (tryb „Wszystko +
 * gramatyka”) i w sesji z jednego tematu (moduł „Gramatyka”). Różnią się ramą
 * — dokąd prowadzi wyjście i czyje liczniki widać — więc ramę podaje wywołujący.
 *
 * Po KAŻDEJ odpowiedzi pokazujemy pełne poprawne zdanie i wyjaśnienie po polsku,
 * dlaczego ta forma jest właściwa — to najważniejsza część nauki gramatyki.
 * Ocena jest tylko dobrze / źle (bez „trudne” i „łatwe”).
 */
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { useStore } from '@/app/StoreContext'
import { Button } from '@/components/ui'
import {
  DIFF_LABELS,
  EXERCISE_KINDS,
  exDiff,
  fullSentence,
  type Difficulty,
  type Exercise,
} from '@/domain/grammar'
import { ANSWER_FIELD, NextButton, OptionList, SpeakButtons, fieldTone } from '@/features/session/parts'
import { speak } from '@/lib/speech'
import { useKeys } from '@/lib/useKeys'

const DIFF_TONE: Record<Difficulty, string> = {
  easy: 'border-ok-600 text-ok-600',
  medium: 'border-brand-500 text-brand-500',
  hard: 'border-bad-500 text-bad-500',
}

/** Plakietka trudności zadania: łatwe / średnie / trudne. */
export function DifficultyBadge({ diff }: { diff: Difficulty }) {
  return (
    <span className={`rounded-full border bg-surface px-2 py-0.5 text-[11px] font-bold ${DIFF_TONE[diff]}`}>
      {DIFF_LABELS[diff]}
    </span>
  )
}

export interface ExerciseSlots {
  /** „Wybierz formę” / „Wpisz formę” / „Popraw błąd w zdaniu”. */
  kind: string
  badge: ReactNode
  footer: ReactNode
  body: ReactNode
}

interface Props {
  ex: Exercise
  /** Opcje „wybierz formę” w kolejności do pokazania (już przetasowane). */
  options: readonly string[]
  /** Zapisuje odpowiedź i mówi, czy była poprawna; `null` — nie przyjęto (ekran ma już odpowiedź). */
  onAnswer: (given: string) => boolean | null
  onNext: () => void
  /** Rama ekranu: wyjście, liczniki i miejsce na treść. */
  frame: (slots: ExerciseSlots) => ReactElement
}

export function GrammarExercise({ ex, options, onAnswer, onNext, frame }: Props) {
  const store = useStore()
  const isChoice = ex.type === 'choice'
  const isFix = ex.type === 'fix'
  const full = fullSentence(ex)
  const [typed, setTyped] = useState('')
  const [given, setGiven] = useState<string | null>(null)
  const [correct, setCorrect] = useState<boolean | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const areaRef = useRef<HTMLTextAreaElement>(null)
  const focusField = () => (isFix ? areaRef.current : inputRef.current)?.focus()

  useEffect(() => {
    if (!isChoice) focusField()
    // Raz, przy pokazaniu zadania.
  }, [])

  const answer = (value: string) => {
    if (correct !== null) return
    const ok = onAnswer(value)
    if (ok === null) return
    setGiven(value)
    setCorrect(ok)
    if (store.settings.auto_speak) speak(full, store.settings)
  }
  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    answer(typed)
  }
  // W polu wielowierszowym Enter sprawdza odpowiedź, zamiast łamać linię.
  const onAreaKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      submit()
    }
  }

  const optionKeys = Object.fromEntries(
    (isChoice ? options : []).map((option, i) => [
      String(i + 1),
      correct === null ? () => answer(option) : null,
    ]),
  )
  useKeys({
    ...optionKeys,
    'ctrl+s': correct !== null ? () => speak(full, store.settings) : null,
  })

  const fieldClass = `w-full rounded-xl border-2 px-3 py-3 text-lg text-ink outline-none ${fieldTone(correct)}`

  return frame({
    kind: ex.type === 'choice' || ex.type === 'type' || ex.type === 'fix' ? EXERCISE_KINDS[ex.type] : '',
    badge: <DifficultyBadge diff={exDiff(ex)} />,
    footer:
      correct !== null ? (
        <NextButton onNext={onNext} />
      ) : isChoice ? undefined : (
        <Button className="w-full" onClick={() => submit()}>
          Sprawdź
        </Button>
      ),
    body: (
      <>
        <section className="rounded-2xl border border-line-soft bg-surface px-5 py-5">
          <p className="text-lg leading-relaxed text-ink">{ex.q}</p>
          {isFix ? (
            <p className="mt-2 text-sm text-faint">To zdanie zawiera błąd — wpisz je poprawnie.</p>
          ) : null}
        </section>

        {isChoice ? (
          <OptionList options={options} answer={ex.answer ?? ''} chosen={given} onChoose={answer} />
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-2">
            <label htmlFor="forma" className="sr-only">
              {isFix ? 'Poprawne zdanie' : 'Brakująca forma'}
            </label>
            {isFix ? (
              <textarea
                id="forma"
                ref={areaRef}
                rows={3}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={onAreaKey}
                disabled={correct !== null}
                lang="en"
                {...ANSWER_FIELD}
                className={fieldClass}
              />
            ) : (
              <input
                id="forma"
                ref={inputRef}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                disabled={correct !== null}
                lang="en"
                type="text"
                inputMode="text"
                {...ANSWER_FIELD}
                className={fieldClass}
              />
            )}
            {isFix && correct === null && typed === '' ? (
              // Na telefonie przepisywanie całego zdania to głównie walka
              // z klawiaturą. Zdanie do poprawienia można wstawić jednym
              // dotknięciem — niepoprawione i tak nie przejdzie.
              <button
                type="button"
                onClick={() => {
                  setTyped(ex.q ?? '')
                  focusField()
                }}
                className="min-h-10 self-start rounded-full border border-line bg-surface px-4 text-sm font-semibold text-brand-700"
              >
                Wstaw zdanie do poprawienia
              </button>
            ) : null}
          </form>
        )}

        {correct !== null ? (
          <>
            <p role="status" className={`px-1 font-semibold ${correct ? 'text-ok-600' : 'text-bad-500'}`}>
              {correct ? 'Dobrze!' : `Poprawnie: ${ex.answer}`}
            </p>
            <section className="flex flex-col gap-3 rounded-2xl border border-line-soft bg-surface px-5 py-4">
              <p className="text-[17px] font-semibold text-ink">{full}</p>
              {ex.why ? <p className="text-[15px] leading-relaxed text-dim">{ex.why}</p> : null}
              <div className="flex">
                <SpeakButtons text={full} label="Zdanie" />
              </div>
            </section>
          </>
        ) : null}
      </>
    ),
  })
}
