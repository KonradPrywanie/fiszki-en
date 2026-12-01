/**
 * Ekrany zadań: karta „Nowe słowo”, fiszka, luka i wpisywanie — odpowiedniki
 * `show_intro`, `show_flashcard`, `show_gap` i `show_type_screen` z `app.py`.
 * Napisy i kolejność zdarzeń są takie same jak w wersji okienkowej; układ jest
 * pod wąski ekran i palec (przyciski decyzji przypięte na dole).
 */
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useStore } from '@/app/StoreContext'
import type { View } from '@/app/store'
import { Button } from '@/components/ui'
import { checkTyped, synonymAnswer } from '@/domain/answers'
import { nextIntervals } from '@/domain/sm2'
import type { Grade } from '@/domain/types'
import { ivlShort, ivlWhen } from '@/lib/format'
import { speak } from '@/lib/speech'
import { useKeys } from '@/lib/useKeys'
import {
  BigWord,
  Divider,
  Example,
  PosLabel,
  SessionFrame,
  SpeakButtons,
  TaskCard,
  taskSubtitle,
} from './parts'

type ViewOf<T extends View['type']> = Extract<View, { type: T }>

// ---------------------------------------------------------------------------
// Nowe słowo
// ---------------------------------------------------------------------------
/**
 * Pierwsze spotkanie ze słowem: wszystko odkryte, bez oceniania.
 *
 * Nie da się „pamiętać” słowa, którego się nigdy nie widziało, więc sprawdzian
 * na dzień dobry kończyłby się błędem i od razu obniżał słowu współczynnik
 * łatwości. Tu słowo jest tylko pokazywane; do sprawdzenia wraca po trzech
 * innych zadaniach w tej samej sesji.
 */
export function IntroTask({ view }: { view: ViewOf<'intro'> }) {
  const store = useStore()
  const { word } = view
  const next = () => store.introNext()
  const known = () => store.introKnown()

  useEffect(() => {
    if (store.settings.auto_speak) speak(word.en, store.settings)
    // Raz, przy pokazaniu karty — stąd pusta lista zależności.
  }, [])

  useKeys({
    enter: next,
    ' ': next,
    z: known,
    p: () => speak(word.en, store.settings),
    s: () => speak(word.example, store.settings),
  })

  return (
    <SessionFrame
      view={view}
      subtitle={taskSubtitle('Nowe słowo', word)}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button kind="ghost" onClick={known} className="px-3">
            Już to znam — pomiń
          </Button>
          <Button onClick={next} className="px-3">
            Uczę się — wróci za chwilę
          </Button>
        </div>
      }
    >
      <TaskCard>
        <div className="text-[11px] font-semibold tracking-wider text-ok-600">NOWE SŁOWO</div>
        <BigWord text={word.en} />
        <PosLabel pos={word.pos} />
        <div className="mt-2">
          <SpeakButtons text={word.en} label="Wymowa" />
        </div>
        <Divider />
        <div className="break-words text-2xl font-semibold text-brand-500">{word.pl.join(', ')}</div>
        <Example word={word} />
        <div className="mt-2">
          <SpeakButtons text={word.example} label="Zdanie" />
        </div>
      </TaskCard>
    </SessionFrame>
  )
}

// ---------------------------------------------------------------------------
// Fiszka
// ---------------------------------------------------------------------------
const GRADE_BUTTONS: ReadonlyArray<readonly [Grade, string, 'bad' | 'ghost' | 'primary']> = [
  ['again', 'Nie znam', 'bad'],
  ['hard', 'Trudne', 'ghost'],
  ['good', 'Dobrze', 'primary'],
  ['easy', 'Łatwe', 'ghost'],
]

export function FlashcardTask({ view }: { view: ViewOf<'flashcard'> }) {
  const store = useStore()
  const { word } = view
  const [revealed, setRevealed] = useState(false)
  const enToPl = view.direction === 'en_pl'
  const question = enToPl ? word.en : word.pl.join(', ')
  const answer = enToPl ? word.pl.join(', ') : word.en
  // Cztery oceny zamiast „znam / nie znam”. Na przycisku widać, kiedy słowo
  // wróci — to od razu tłumaczy, czym „trudne” różni się od „łatwe”.
  const intervals = useMemo(() => nextIntervals(store.progress, word.id), [store, word.id])

  const reveal = () => setRevealed(true)
  const grade = (g: Grade) => {
    if (revealed) store.gradeFlashcard(g)
  }
  // Wymowa przed odsłonięciem tylko wtedy, gdy pytaniem jest angielskie słowo —
  // przy kierunku PL→EN odczytanie go na głos zdradzałoby odpowiedź.
  const canSpeakWord = enToPl || revealed

  useKeys({
    ' ': reveal,
    enter: reveal,
    arrowleft: () => grade('again'),
    arrowdown: () => grade('hard'),
    t: () => grade('hard'),
    arrowright: () => grade('good'),
    arrowup: () => grade('easy'),
    l: () => grade('easy'),
    p: canSpeakWord ? () => speak(word.en, store.settings) : null,
    s: revealed ? () => speak(word.example, store.settings) : null,
  })

  return (
    <SessionFrame
      view={view}
      subtitle={taskSubtitle('Fiszka', word)}
      footer={
        revealed ? (
          <div className="grid grid-cols-4 gap-1.5">
            {GRADE_BUTTONS.map(([g, label, kind]) => (
              <Button
                key={g}
                kind={kind}
                onClick={() => grade(g)}
                className="min-h-14! flex-col gap-0! px-1!"
              >
                <span className="text-sm">{label}</span>
                <span className="text-[11px] font-normal opacity-80">{ivlShort(intervals[g])}</span>
              </Button>
            ))}
          </div>
        ) : (
          <Button className="w-full" onClick={reveal}>
            Pokaż odpowiedź
          </Button>
        )
      }
    >
      <TaskCard>
        <div className="text-[11px] font-medium uppercase tracking-wider text-faint">
          {enToPl ? 'Angielski' : 'Polski'}
        </div>
        <BigWord text={question} />
        <PosLabel pos={word.pos} />
        {canSpeakWord ? (
          <div className="mt-2">
            <SpeakButtons text={word.en} label="Wymowa" />
          </div>
        ) : null}
        {revealed ? (
          <>
            <Divider />
            <div className="break-words text-2xl font-semibold text-brand-500">{answer}</div>
            <Example word={word} />
            <div className="mt-2">
              <SpeakButtons text={word.example} label="Zdanie" />
            </div>
          </>
        ) : null}
      </TaskCard>
    </SessionFrame>
  )
}

// ---------------------------------------------------------------------------
// Przyciski po odpowiedzi w trybach sprawdzanych automatycznie
// ---------------------------------------------------------------------------
/**
 * Po poprawnej odpowiedzi: „Trudne” | „Dalej” (= dobrze) | „Łatwe”.
 *
 * Odpowiedź jest już zapisana jako „dobrze” — „Dalej” niczego nie zmienia.
 * „Trudne” i „Łatwe” zamieniają ocenę i od razu przechodzą do kolejnego zadania.
 */
function AfterAnswerButtons({ intervals }: { intervals: Record<Grade, number> | null }) {
  const store = useStore()
  const next = () => store.advance()
  useKeys({
    enter: next,
    ' ': next,
    t: intervals ? () => store.regradeNext('hard') : null,
    l: intervals ? () => store.regradeNext('easy') : null,
  })
  if (!intervals) {
    return (
      <Button className="w-full" onClick={next}>
        Dalej
      </Button>
    )
  }
  return (
    <div className="grid grid-cols-[1fr_1.2fr_1fr] gap-2">
      <Button kind="ghost" onClick={() => store.regradeNext('hard')} className="min-h-14! flex-col gap-0! px-2!">
        <span className="text-sm">Trudne</span>
        <span className="text-[11px] font-normal opacity-80">{ivlShort(intervals.hard)}</span>
      </Button>
      <Button onClick={next} className="min-h-14!">
        Dalej
      </Button>
      <Button kind="ghost" onClick={() => store.regradeNext('easy')} className="min-h-14! flex-col gap-0! px-2!">
        <span className="text-sm">Łatwe</span>
        <span className="text-[11px] font-normal opacity-80">{ivlShort(intervals.easy)}</span>
      </Button>
    </div>
  )
}

interface Outcome {
  correct: boolean
  /** Interwały dla ocen — tylko po poprawnej odpowiedzi (wtedy ocenę można zmienić). */
  intervals: Record<Grade, number> | null
  /** Kiedy słowo wróci przy ocenie „dobrze”. */
  when: string
}

// ---------------------------------------------------------------------------
// Uzupełnianie luk
// ---------------------------------------------------------------------------
export function GapTask({ view }: { view: ViewOf<'gap'> }) {
  const store = useStore()
  const { word, item } = view
  const [chosen, setChosen] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  // Podpowiedź PL jest ukryta — widoczna od razu czyniłaby zadanie trywialnym.
  const [hint, setHint] = useState(false)

  const choose = (option: string) => {
    if (chosen !== null) return
    const correct = option === item.answer
    const intervals = store.answerAuto(correct)
    setChosen(option)
    setOutcome({
      correct,
      intervals: correct ? intervals : null,
      when: intervals ? ivlWhen(intervals.good) : '',
    })
    if (store.settings.auto_speak) speak(item.answer, store.settings)
  }

  const optionKeys = Object.fromEntries(
    item.options.map((option, i) => [String(i + 1), chosen === null ? () => choose(option) : null]),
  )
  useKeys({
    ...optionKeys,
    h: () => setHint(true),
    s: outcome ? () => speak(word.example, store.settings) : null,
  })

  return (
    <SessionFrame
      view={view}
      subtitle={taskSubtitle('Uzupełnij lukę', word)}
      footer={outcome ? <AfterAnswerButtons intervals={outcome.intervals} /> : undefined}
    >
      <section className="rounded-2xl border border-line-soft bg-surface px-5 py-5">
        <p className="text-lg leading-relaxed text-ink">{item.sentence}</p>
      </section>

      {hint ? (
        <p className="px-1 text-sm text-dim">Podpowiedź (PL): {word.pl.join(', ')}</p>
      ) : (
        <button
          type="button"
          onClick={() => setHint(true)}
          className="min-h-10 self-start rounded-full border border-line bg-surface px-4 text-sm font-semibold text-brand-700"
        >
          Pokaż podpowiedź
        </button>
      )}

      <div className="flex flex-col gap-2">
        {item.options.map((option, i) => {
          const isAnswer = chosen !== null && option === item.answer
          const isWrongPick = chosen !== null && option === chosen && option !== item.answer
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
              key={option}
              type="button"
              disabled={chosen !== null}
              onClick={() => choose(option)}
              className={`flex min-h-14 items-center gap-3 rounded-xl border px-4 text-left text-[17px] text-ink ${tone}`}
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

      {outcome ? (
        <p
          role="status"
          className={`px-1 font-semibold ${outcome.correct ? 'text-ok-600' : 'text-bad-500'}`}
        >
          {outcome.correct ? `Dobrze! Powtórka ${outcome.when}.` : `Poprawnie: ${item.answer}`}
        </p>
      ) : null}
    </SessionFrame>
  )
}

// ---------------------------------------------------------------------------
// Wpisywanie
// ---------------------------------------------------------------------------
export function TypingTask({ view }: { view: ViewOf<'typing'> }) {
  const store = useStore()
  const { word } = view
  const enToPl = view.direction === 'en_pl'
  const prompt = enToPl ? word.en : word.pl.join(', ')
  const expected = enToPl ? word.pl : [word.en]
  const [typed, setTyped] = useState('')
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  // Synonim („baggage” przy haśle „luggage”) ma sens tylko wtedy, gdy wpisujemy
  // po angielsku z polskiej podpowiedzi; druga próba jest jedna.
  const [synonymUsed, setSynonymUsed] = useState(false)
  const [synonymNote, setSynonymNote] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    if (outcome) return
    const correct = checkTyped(typed, expected, store.lexicon)

    // Inne poprawne słowo o tym samym polskim znaczeniu (bagaż → „baggage”
    // zamiast „luggage”) to nie błąd. Nic nie zapisujemy w postępie, tylko
    // prosimy o drugą próbę z podpowiedzią pierwszej litery.
    if (!correct && !enToPl && !synonymUsed && synonymAnswer(typed, word, store.plIndex)) {
      setSynonymUsed(true)
      setSynonymNote(
        `„${typed.trim()}” też pasuje, ale szukam innego słowa — zaczyna się na „${word.en.slice(0, 1)}”.`,
      )
      setTyped('')
      inputRef.current?.focus()
      return
    }

    const intervals = store.answerAuto(correct)
    setSynonymNote(null)
    setOutcome({
      correct,
      intervals: correct ? intervals : null,
      when: intervals ? ivlWhen(intervals.good) : '',
    })
    if (store.settings.auto_speak) speak(word.en, store.settings)
  }

  // W tym ekranie pole tekstowe ma fokus, więc skróty MUSZĄ być z Ctrl —
  // zwykłe „p”/„s” wpisywałyby się do odpowiedzi.
  useKeys({
    'ctrl+p': enToPl || outcome ? () => speak(word.en, store.settings) : null,
    'ctrl+s': outcome ? () => speak(word.example, store.settings) : null,
  })

  return (
    <SessionFrame
      view={view}
      subtitle={taskSubtitle('Wpisz tłumaczenie', word)}
      footer={
        outcome ? (
          <AfterAnswerButtons intervals={outcome.intervals} />
        ) : (
          <Button className="w-full" onClick={() => submit()}>
            Sprawdź
          </Button>
        )
      }
    >
      <TaskCard>
        <div className="text-[11px] font-medium uppercase tracking-wider text-faint">
          {enToPl ? 'Angielski' : 'Polski'}
        </div>
        <BigWord text={prompt} />
        <PosLabel pos={word.pos} />
        {enToPl ? (
          <div className="mt-2">
            <SpeakButtons text={word.en} label="Wymowa" />
          </div>
        ) : null}

        <form onSubmit={submit} className="mt-4 flex w-full max-w-sm flex-col items-center gap-2">
          <label htmlFor="odpowiedz" className="text-sm text-dim">
            {enToPl ? 'Wpisz tłumaczenie (polski)' : 'Wpisz słowo po angielsku'}
          </label>
          <input
            id="odpowiedz"
            ref={inputRef}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            disabled={outcome !== null}
            lang={enToPl ? 'pl' : 'en'}
            type="text"
            inputMode="text"
            enterKeyHint="done"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            className={
              'w-full rounded-xl border-2 px-3 py-3 text-center text-xl text-ink outline-none ' +
              (outcome === null
                ? 'border-line bg-bg focus:border-brand-500'
                : outcome.correct
                  ? 'border-ok-500 bg-ok-50'
                  : 'border-bad-500 bg-bad-50')
            }
          />
        </form>

        {synonymNote ? (
          <p role="status" className="mt-2 font-semibold text-brand-500">
            {synonymNote}
          </p>
        ) : null}

        {outcome ? (
          <>
            <p
              role="status"
              className={`mt-2 font-semibold ${outcome.correct ? 'text-ok-600' : 'text-bad-500'}`}
            >
              {outcome.correct ? `Dobrze! Powtórka ${outcome.when}.` : 'Błąd'}
            </p>
            <div className="break-words text-xl font-semibold text-brand-500">
              {expected.join(' / ')}
            </div>
            {word.example ? <p className="mt-1 text-[15px] italic text-dim">„{word.example}”</p> : null}
            <div className="mt-2">
              <SpeakButtons text={word.example} label="Zdanie" />
            </div>
          </>
        ) : null}
      </TaskCard>
    </SessionFrame>
  )
}
