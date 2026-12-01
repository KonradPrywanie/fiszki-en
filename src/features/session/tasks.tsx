/**
 * Ekrany zadań: karta „Nowe słowo”, fiszka, luka, wpisywanie (także ze słuchu)
 * i zadanie gramatyczne — odpowiedniki `show_intro`, `show_flashcard`,
 * `show_gap`, `show_type_screen` i `show_exercise` z `app.py`.
 * Napisy i kolejność zdarzeń są takie same jak w wersji okienkowej; układ jest
 * pod wąski ekran i palec (przyciski decyzji przypięte na dole).
 */
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { useStore } from '@/app/StoreContext'
import type { View } from '@/app/store'
import { Button } from '@/components/ui'
import { checkTyped, synonymAnswer } from '@/domain/answers'
import { DIFF_LABELS, EXERCISE_KINDS, exDiff, fullSentence, type Difficulty } from '@/domain/grammar'
import { nextIntervals } from '@/domain/sm2'
import type { Grade } from '@/domain/types'
import { ivlShort, ivlWhen } from '@/lib/format'
import { speak, speakSlow } from '@/lib/speech'
import { useKeys } from '@/lib/useKeys'
import {
  BigWord,
  Divider,
  Example,
  OptionList,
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
/** Wspólne cechy pól, w które wpisuje się odpowiedź: bez podpowiedzi klawiatury. */
const ANSWER_FIELD = {
  enterKeyHint: 'done',
  autoCapitalize: 'none',
  autoCorrect: 'off',
  autoComplete: 'off',
  spellCheck: false,
} as const

function fieldTone(correct: boolean | null): string {
  if (correct === null) return 'border-line bg-bg focus:border-brand-500'
  return correct ? 'border-ok-500 bg-ok-50' : 'border-bad-500 bg-bad-50'
}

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
const DIFF_TONE: Record<Difficulty, string> = {
  easy: 'border-ok-600 text-ok-600',
  medium: 'border-brand-500 text-brand-500',
  hard: 'border-bad-500 text-bad-500',
}

/**
 * Zadanie gramatyczne wplecione w sesję słówek: „wybierz formę”, „wpisz formę”
 * albo „popraw błąd w zdaniu”.
 *
 * Po KAŻDEJ odpowiedzi pokazujemy pełne poprawne zdanie i wyjaśnienie po polsku,
 * dlaczego ta forma jest właściwa — to najważniejsza część nauki gramatyki.
 * Ocena jest tylko dobrze / źle (bez „trudne” i „łatwe”) i trafia do osobnego
 * harmonogramu powtórek gramatyki.
 */
export function GrammarTask({ view }: { view: ViewOf<'grammar'> }) {
  const store = useStore()
  const { ex, topic, options } = view
  const isChoice = ex.type === 'choice'
  const isFix = ex.type === 'fix'
  const diff = exDiff(ex)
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
    const ok = store.answerGrammar(value)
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

  const kind =
    ex.type === 'choice' || ex.type === 'type' || ex.type === 'fix' ? EXERCISE_KINDS[ex.type] : ''
  const fieldClass = `w-full rounded-xl border-2 px-3 py-3 text-lg text-ink outline-none ${fieldTone(correct)}`

  return (
    <SessionFrame
      view={view}
      subtitle={`${topic.title} · ${kind}`}
      badge={
        <span className={`rounded-full border bg-surface px-2 py-0.5 text-[11px] font-bold ${DIFF_TONE[diff]}`}>
          {DIFF_LABELS[diff]}
        </span>
      }
      footer={
        correct !== null ? (
          <AfterAnswerButtons intervals={null} />
        ) : isChoice ? undefined : (
          <Button className="w-full" onClick={() => submit()}>
            Sprawdź
          </Button>
        )
      }
    >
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
    </SessionFrame>
  )
}
