/**
 * Ekrany zadań: karta „Nowe słowo”, fiszka, luka, wpisywanie (także ze słuchu)
 * i zadanie gramatyczne — odpowiedniki `show_intro`, `show_flashcard`,
 * `show_gap`, `show_type_screen` i `show_exercise` z `app.py`.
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
import { GrammarExercise } from '@/features/grammar/GrammarExercise'
import { ivlShort, ivlWhen } from '@/lib/format'
import { speak, speakSlow } from '@/lib/speech'
import { useKeys } from '@/lib/useKeys'
import {
  ANSWER_FIELD,
  BigWord,
  Divider,
  Example,
  OptionList,
  PosLabel,
  SessionFrame,
  SpeakButtons,
  TaskCard,
  fieldTone,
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
 * Bez interwałów (błędna odpowiedź albo zadanie gramatyczne) zostaje samo „Dalej”.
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

      <OptionList options={item.options} answer={item.answer} chosen={chosen} onChoose={choose} />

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
// Wpisywanie / Odsłuch i wpisz
// ---------------------------------------------------------------------------
export function TypingTask({ view }: { view: ViewOf<'typing'> }) {
  const store = useStore()
  const { word, listening } = view
  // Co pokazujemy, czego oczekujemy, w jakim języku wpisujemy.
  const enToPl = !listening && view.direction === 'en_pl'
  const expected = enToPl ? word.pl : [word.en]
  const ask = listening
    ? 'Wpisz usłyszane słowo po angielsku'
    : enToPl
      ? 'Wpisz tłumaczenie (polski)'
      : 'Wpisz słowo po angielsku'
  const [typed, setTyped] = useState('')
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  // Synonim („baggage” przy haśle „luggage”) ma sens tylko wtedy, gdy wpisujemy
  // po angielsku z polskiej podpowiedzi; druga próba jest jedna.
  const [synonymUsed, setSynonymUsed] = useState(false)
  const [synonymNote, setSynonymNote] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
    // W odsłuchu słowo czytamy zawsze — bez tego zadanie nie ma treści —
    // niezależnie od ustawienia „Czytaj słowo automatycznie”.
    if (listening) speak(word.en, store.settings)
    // Raz, przy pokazaniu zadania.
  }, [])

  const submit = (event?: FormEvent) => {
    event?.preventDefault()
    if (outcome) return
    const correct = checkTyped(typed, expected, store.lexicon)

    // Inne poprawne słowo o tym samym polskim znaczeniu (bagaż → „baggage”
    // zamiast „luggage”) to nie błąd. Nic nie zapisujemy w postępie, tylko
    // prosimy o drugą próbę z podpowiedzią pierwszej litery.
    const expectEnglishFromPolish = !listening && !enToPl
    if (
      !correct &&
      expectEnglishFromPolish &&
      !synonymUsed &&
      synonymAnswer(typed, word, store.plIndex)
    ) {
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
  const canSpeakWord = listening || enToPl || outcome !== null
  useKeys({
    'ctrl+p': canSpeakWord ? () => speak(word.en, store.settings) : null,
    'ctrl+s': outcome ? () => speak(word.example, store.settings) : null,
  })

  return (
    <SessionFrame
      view={view}
      subtitle={taskSubtitle(listening ? 'Odsłuchaj i wpisz' : 'Wpisz tłumaczenie', word)}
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
        {listening ? (
          <>
            <button
              type="button"
              onClick={() => speak(word.en, store.settings)}
              aria-label="Odtwórz słowo ponownie"
              className="flex h-24 w-24 items-center justify-center rounded-full bg-brand-50 text-5xl active:bg-brand-100"
            >
              🔊
            </button>
            <p className="text-sm text-faint">Naciśnij, aby odsłuchać ponownie</p>
            <div className="mt-1 flex flex-wrap justify-center gap-2">
              <Button kind="ghost" size="sm" onClick={() => speak(word.en, store.settings)}>
                ▶ Odtwórz
              </Button>
              <Button kind="ghost" size="sm" onClick={() => speakSlow(word.en, store.settings)}>
                🐢 Wolniej
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="text-[11px] font-medium uppercase tracking-wider text-faint">
              {enToPl ? 'Angielski' : 'Polski'}
            </div>
            <BigWord text={enToPl ? word.en : word.pl.join(', ')} />
            <PosLabel pos={word.pos} />
            {enToPl ? (
              <div className="mt-2">
                <SpeakButtons text={word.en} label="Wymowa" />
              </div>
            ) : null}
          </>
        )}

        <form onSubmit={submit} className="mt-4 flex w-full max-w-sm flex-col items-center gap-2">
          <label htmlFor="odpowiedz" className="text-sm text-dim">
            {ask}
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
            {...ANSWER_FIELD}
            className={`w-full rounded-xl border-2 px-3 py-3 text-center text-xl text-ink outline-none ${fieldTone(outcome ? outcome.correct : null)}`}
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
            {listening ? <p className="text-sm text-faint">PL: {word.pl.join(', ')}</p> : null}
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
// Zadanie gramatyczne (tryb „Wszystko + gramatyka”)
// ---------------------------------------------------------------------------
/**
 * Zadanie gramatyczne wplecione w sesję słówek. Sam ekran zadania jest wspólny
 * z modułem „Gramatyka” (`GrammarExercise`); tu dochodzi rama sesji słówek:
 * wyjście do menu, liczniki sesji i zapis wyniku przez `store.answerGrammar`.
 */
export function GrammarTask({ view }: { view: ViewOf<'grammar'> }) {
  const store = useStore()
  return (
    <GrammarExercise
      ex={view.ex}
      options={view.options}
      onAnswer={(given) => store.answerGrammar(given)}
      onNext={() => store.advance()}
      frame={({ kind, badge, footer, body }) => (
        <SessionFrame view={view} subtitle={`${view.topic.title} · ${kind}`} badge={badge} footer={footer}>
          {body}
        </SessionFrame>
      )}
    />
  )
}
