/**
 * Moduł „Czytanie” — odpowiedniki `show_reading`, `show_text_exercise`,
 * `show_find_exercise` i `show_paste_text` z `app.py`:
 *
 *   /czytanie                 lista tekstów w grupach + wybór rodzaju ćwiczenia
 *   /czytanie/nowy            wklejenie własnego tekstu
 *   /czytanie/tekst/:textId   tekst z lukami albo „znajdź słowa w tekście”
 *
 * Wbudowane teksty są pobierane dopiero przy pierwszym wejściu tutaj; potem
 * działają bez sieci. Własne teksty zostają wyłącznie w tej przeglądarce.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useStore } from '@/app/StoreContext'
import type { ReadingRun } from '@/app/store'
import { Button, Card, ChipGroup, Notice, Screen, TopBar } from '@/components/ui'
import {
  MIN_PASTED_WORDS,
  PASS_PCT,
  USER_SOURCE,
  gapHint,
  groupTexts,
  plainText,
  sourceLabel,
  textStats,
  wordBank,
  wordCount,
  type ReadingText,
  type TextPart,
} from '@/domain/reading'
import { READ_MODE_CHOICES } from '@/domain/settings'
import { DEFAULT_LEVEL, LEVELS } from '@/domain/words'
import { ANSWER_FIELD, fieldTone } from '@/features/session/parts'
import { plural, short } from '@/lib/format'
import { isSpeaking, speakText, speechAvailable, stopSpeaking } from '@/lib/speech'
import { useKeys } from '@/lib/useKeys'

const BACK_LINK =
  'flex min-h-10 shrink-0 items-center rounded-full border border-white/25 px-4 text-sm font-semibold'
const SMALL_BUTTON =
  'min-h-10 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-brand-700 active:bg-brand-50'

// Po sprawdzeniu pola są wyłączone; iOS wyszarza wtedy wpisany tekst prawie
// do nieczytelności, a to właśnie wtedy chce się go porównać z odpowiedzią.
const DISABLED_READABLE = 'disabled:opacity-100 disabled:[-webkit-text-fill-color:currentColor]'

const wordsLabel = (n: number) => `${n} ${plural(n, 'słowo', 'słowa', 'słów')}`

/** Zleca pobranie wbudowanych tekstów przy pierwszym wejściu w czytanki. */
function useTexts(): void {
  const store = useStore()
  useEffect(() => {
    void store.ensureTexts()
  }, [store])
}

// ---------------------------------------------------------------------------
// Lista tekstów
// ---------------------------------------------------------------------------
export function ReadingListScreen() {
  const store = useStore()
  const navigate = useNavigate()
  const [notice, setNotice] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const version = store.getVersion()
  useTexts()

  // Powrót na listę (także przyciskiem „wstecz”) zamyka otwarty tekst.
  useEffect(() => {
    stopSpeaking()
    if (store.reading) store.endReading()
  }, [store])

  const groups = useMemo(
    () => groupTexts(store.texts),
    // `version` zmienia się po pobraniu tekstów, dodaniu i usunięciu własnego.
    [store, version],
  )

  const open = (text: ReadingText) => {
    const problem = store.startText(text.id)
    if (problem) setNotice(problem)
    else navigate(`/czytanie/tekst/${encodeURIComponent(text.id)}`)
  }

  const loading = store.textsStatus === 'loading' || store.textsStatus === 'idle'
  const failed = store.textsStatus === 'error'

  return (
    <Screen
      top={
        <TopBar
          left={
            <Link to="/" className={BACK_LINK}>
              ‹ Menu
            </Link>
          }
          title="Czytanie"
        />
      }
    >
      <div className="flex flex-col gap-3">
        <p className="px-1 text-sm text-dim">
          Dłuższe teksty ze słówkami z Twojej bazy — poprawna odpowiedź zalicza się do ich powtórek.
        </p>
        {notice ? <Notice onClose={() => setNotice(null)}>{notice}</Notice> : null}

        <Card className="px-4">
          <ChipGroup
            label="Rodzaj ćwiczenia"
            value={store.settings.read_mode}
            options={READ_MODE_CHOICES}
            onChange={(read_mode) => store.setSettings({ read_mode })}
          />
        </Card>

        <Link
          to="/czytanie/nowy"
          className="flex min-h-12 items-center justify-center rounded-full border border-line bg-surface px-5 text-[15px] font-semibold text-brand-700 active:bg-brand-50"
        >
          + Wklej własny tekst
        </Link>

        {failed ? (
          <Notice tone="warn">
            Nie udało się pobrać wbudowanych tekstów. Przy pierwszym wejściu potrzebne jest
            połączenie z siecią — potem czytanki działają także bez niego.
            <button
              type="button"
              onClick={() => void store.ensureTexts()}
              className={`mt-2 block ${SMALL_BUTTON}`}
            >
              Spróbuj ponownie
            </button>
          </Notice>
        ) : null}
        {loading ? <p className="py-4 text-center text-sm text-dim">Pobieram teksty…</p> : null}
        {!loading && !failed && groups.length === 0 ? (
          <p className="py-4 text-sm text-dim">
            Brak tekstów. Użyj „Wklej własny tekst”, aby dodać pierwszy.
          </p>
        ) : null}

        {groups.map(([source, list]) => (
          <Card key={source} className="px-4 py-3">
            <h2 className="mb-1 font-semibold text-brand-900">{sourceLabel(source)}</h2>
            <ul className="divide-y divide-line-soft">
              {list.map((text) => {
                const st = textStats(text, store.textResults)
                const info = [wordsLabel(wordCount(text.body))]
                if (st.done) info.push(`przeczytany ${st.done}×, najlepszy wynik ${st.best}%`)
                const own = source === USER_SOURCE
                return (
                  <li key={text.id}>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => open(text)}
                        className="flex min-h-14 min-w-0 flex-1 items-center gap-3 py-2 text-left active:bg-brand-50"
                      >
                        <span className="w-9 shrink-0 rounded-full bg-brand-100 py-0.5 text-center text-[11px] font-bold text-brand-800">
                          {text.level ?? DEFAULT_LEVEL}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block break-words font-semibold leading-snug text-ink">
                            {text.title}
                          </span>
                          <span className="mt-0.5 block text-xs text-dim">{info.join(' · ')}</span>
                        </span>
                        {own ? null : (
                          <span aria-hidden className="shrink-0 text-xl text-faint">
                            ›
                          </span>
                        )}
                      </button>
                      {own ? (
                        <button
                          type="button"
                          onClick={() => setDeleting(deleting === text.id ? null : text.id)}
                          aria-label={`Usuń tekst: ${text.title}`}
                          className="min-h-10 shrink-0 rounded-full border border-bad-400 bg-bad-50 px-3 text-sm font-semibold text-bad-600"
                        >
                          Usuń
                        </button>
                      ) : null}
                    </div>
                    {deleting === text.id ? (
                      <div className="mb-3 flex flex-col gap-2 rounded-xl border border-bad-400 bg-bad-50 px-3 py-2 text-sm text-ink">
                        <p className="break-words">
                          Usunąć tekst „{short(text.title, 50)}”? Zniknie też jego wynik.
                        </p>
                        <div className="flex gap-2">
                          <Button
                            kind="bad"
                            size="sm"
                            onClick={() => {
                              store.removeUserText(text.id)
                              setDeleting(null)
                            }}
                          >
                            Usuń tekst
                          </Button>
                          <Button kind="ghost" size="sm" onClick={() => setDeleting(null)}>
                            Anuluj
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          </Card>
        ))}
      </div>
    </Screen>
  )
}

// ---------------------------------------------------------------------------
// Wklejanie własnego tekstu
// ---------------------------------------------------------------------------
export function PasteTextScreen() {
  const store = useStore()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [level, setLevel] = useState<string>(DEFAULT_LEVEL)
  const [body, setBody] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const count = wordCount(body)

  const save = () => {
    const added = store.addUserText({ title, body, level })
    if (!added.ok) {
      setProblem(added.message)
      return
    }
    // Tekst jest już zapisany; gdyby ćwiczenia nie dało się zbudować, zostaje na liście.
    const blocked = store.startText(added.text.id)
    navigate(blocked ? '/czytanie' : `/czytanie/tekst/${encodeURIComponent(added.text.id)}`, {
      replace: true,
    })
  }

  return (
    <Screen
      top={
        <TopBar
          left={
            <Link to="/czytanie" className={BACK_LINK}>
              ‹ Czytanie
            </Link>
          }
          title="Własny tekst"
        />
      }
      footer={
        <Button className="w-full" onClick={save}>
          Zapisz i czytaj
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="px-1 text-sm text-dim">
          Wklej dowolny angielski artykuł (np. z gazety, którą czytasz). Aplikacja sama znajdzie
          w nim słówka z Twojej bazy i zrobi z nich luki. Tekst zostaje tylko na tym urządzeniu —
          nie jest dołączany do aplikacji ani nikomu wysyłany.
        </p>
        {problem ? (
          <Notice tone="warn" onClose={() => setProblem(null)}>
            {problem}
          </Notice>
        ) : null}

        <Card className="flex flex-col gap-1 px-4 py-3">
          <label htmlFor="tytul" className="text-sm font-semibold text-ink">
            Tytuł
          </label>
          <input
            id="tytul"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            type="text"
            maxLength={200}
            placeholder="Mój tekst"
            className="w-full rounded-xl border border-line bg-bg px-3 py-2 text-base text-ink outline-none focus:border-brand-500"
          />
          <ChipGroup
            label="Poziom"
            value={level}
            options={LEVELS.map((lv) => [lv, lv] as const)}
            onChange={setLevel}
          />
          <label htmlFor="tresc" className="text-sm font-semibold text-ink">
            Treść
          </label>
          <textarea
            id="tresc"
            value={body}
            onChange={(e) => {
              setBody(e.target.value)
              setProblem(null)
            }}
            lang="en"
            rows={10}
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            className="w-full rounded-xl border border-line bg-bg px-3 py-2 text-base leading-relaxed text-ink outline-none focus:border-brand-500"
          />
          <p className={`text-xs ${count >= MIN_PASTED_WORDS ? 'text-dim' : 'text-faint'}`}>
            {wordsLabel(count)} (potrzeba co najmniej {MIN_PASTED_WORDS})
          </p>
        </Card>
      </div>
    </Screen>
  )
}

// ---------------------------------------------------------------------------
// Tekst z ćwiczeniem
// ---------------------------------------------------------------------------
export function ReadingTextScreen() {
  const store = useStore()
  const { textId = '' } = useParams()
  const run = store.reading
  // Bez otwartego tekstu (np. po odświeżeniu strony) wracamy na listę.
  if (!run || run.text.id !== textId) return <Navigate to="/czytanie" replace />
  return run.mode === 'gaps' ? (
    <GapsExercise key={run.seq} run={run} />
  ) : (
    <FindExercise key={run.seq} run={run} />
  )
}

/** Odpowiedzi wpisywane w pola; po sprawdzeniu nie da się ich już zmienić. */
function useAnswers(run: ReadingRun, count: number) {
  const store = useStore()
  const [values, setValues] = useState<string[]>(() => Array.from({ length: count }, () => ''))
  // Pusta luka liczy się jako błąd i trafia do powtórek — przypadkowe „Sprawdź”
  // przy pustych polach wymaga więc potwierdzenia drugim dotknięciem.
  const [confirmEmpty, setConfirmEmpty] = useState(false)
  const fields = useRef<Array<HTMLInputElement | null>>([])
  const checked = run.score !== null
  const empty = values.filter((v) => v.trim() === '').length

  const set = (i: number, value: string) => {
    setValues((old) => old.map((v, n) => (n === i ? value : v)))
    setConfirmEmpty(false)
  }
  const focus = (i: number) => {
    const field = fields.current[i]
    if (field) field.focus()
    else (document.activeElement as HTMLElement | null)?.blur?.() // za ostatnim polem chowamy klawiaturę
  }
  const check = () => {
    if (checked) return
    if (empty > 0 && !confirmEmpty) {
      setConfirmEmpty(true)
      return
    }
    stopSpeaking()
    store.checkReading(values)
  }
  return { values, set, focus, check, checked, empty, confirmEmpty, fields }
}

interface FrameProps {
  run: ReadingRun
  /** „B2 · 10 luk” */
  subtitle: string
  answers: ReturnType<typeof useAnswers>
  /** Jak nazywa się trafienie w wyniku: „poprawnych” / „znalezionych”. */
  hitsLabel: string
  emptyLabel: (n: number) => string
  children: ReactNode
}

/** Rama ekranu tekstu: tytuł, treść, atrybucja i przypięty dół z „Sprawdź” albo wynikiem. */
function TextFrame({ run, subtitle, answers, hitsLabel, emptyLabel, children }: FrameProps) {
  const store = useStore()
  const navigate = useNavigate()
  const { text, score } = run
  const toList = () => {
    stopSpeaking()
    store.endReading()
    navigate('/czytanie')
  }
  const again = () => {
    stopSpeaking()
    const problem = store.startText(text.id)
    if (problem) toList()
  }
  useEffect(() => () => stopSpeaking(), [])
  // Enter poza polem: przed sprawdzeniem — „Sprawdź”, po nim — powrót na listę.
  useKeys({ enter: score ? toList : answers.check })

  return (
    <Screen
      top={
        <TopBar
          left={
            <button type="button" onClick={toList} className={BACK_LINK}>
              ‹ Czytanie
            </button>
          }
          title={run.mode === 'gaps' ? 'Uzupełnij luki' : 'Znajdź słowa'}
        />
      }
      footer={
        score ? (
          <div className="flex flex-col gap-2">
            <p
              role="status"
              className={`text-center font-semibold ${score.pct >= PASS_PCT ? 'text-ok-600' : 'text-bad-500'}`}
            >
              {score.correct} / {score.total} {hitsLabel} ({score.pct}%)
            </p>
            <div className="flex gap-2">
              <Button kind="ghost" className="flex-1" onClick={again}>
                Jeszcze raz
              </Button>
              <Button className="flex-1" onClick={toList}>
                Lista tekstów
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {answers.confirmEmpty ? (
              <p role="status" className="text-sm text-ink">
                {emptyLabel(answers.empty)} Puste pole liczy się jako błąd i słowo wróci do
                powtórek.
              </p>
            ) : null}
            <Button className="w-full" onClick={answers.check}>
              {answers.confirmEmpty ? 'Sprawdź mimo to' : 'Sprawdź'}
            </Button>
          </div>
        )
      }
    >
      <div className="flex flex-col gap-3">
        <div className="px-1">
          <h1 className="break-words text-xl font-semibold leading-snug text-brand-900">{text.title}</h1>
          <p className="mt-1 text-sm text-dim">{subtitle}</p>
        </div>
        {children}
        <Credit text={text} />
      </div>
    </Screen>
  )
}

/** Źródło i licencja tekstu — wymagane przy tekstach na licencji OGL. */
function Credit({ text }: { text: ReadingText }) {
  if (!text.credit && !text.url) return null
  const href = text.url && /^https?:\/\//.test(text.url) ? text.url : null
  return (
    <p className="px-1 text-xs leading-relaxed text-faint">
      {text.credit}
      {href ? (
        <>
          {text.credit ? ' · ' : ''}
          <a href={href} target="_blank" rel="noopener noreferrer" className="underline">
            tekst źródłowy
          </a>
        </>
      ) : null}
    </p>
  )
}

/** „Przeczytaj tekst” / „Wolniej”; w trakcie czytania — „Zatrzymaj”. Bez głosu — nic. */
function ReadAloud({ text }: { text: string }) {
  const store = useStore()
  const [playing, setPlaying] = useState(false)

  // Zdarzenie końca odczytu nie zawsze przychodzi (np. gdy coś go przerwie),
  // więc dodatkowo pytamy przeglądarkę, czy jeszcze mówi.
  useEffect(() => {
    if (!playing) return
    let quiet = 0
    const timer = setInterval(() => {
      quiet = isSpeaking() ? 0 : quiet + 1
      if (quiet >= 3) setPlaying(false)
    }, 700)
    return () => clearInterval(timer)
  }, [playing])

  if (!speechAvailable() || !text) return null
  const play = (slow: boolean) => {
    if (speakText(text, store.settings, { slow, onEnd: () => setPlaying(false) })) setPlaying(true)
  }
  return (
    <div className="flex flex-wrap gap-2">
      {playing ? (
        <button
          type="button"
          className={SMALL_BUTTON}
          onClick={() => {
            stopSpeaking()
            setPlaying(false)
          }}
        >
          ⏹ Zatrzymaj czytanie
        </button>
      ) : (
        <>
          <button type="button" className={SMALL_BUTTON} onClick={() => play(false)}>
            🔊 Przeczytaj tekst
          </button>
          <button type="button" className={SMALL_BUTTON} onClick={() => play(true)}>
            🐢 Wolniej
          </button>
        </>
      )}
    </div>
  )
}

/** Fragmenty tekstu pocięte na akapity (tekst ma nowe linie między akapitami). */
function paragraphs(parts: readonly TextPart[]): TextPart[][] {
  const out: TextPart[][] = [[]]
  for (const part of parts) {
    if (part.kind === 'gap') {
      out[out.length - 1]?.push(part)
      continue
    }
    part.text.split('\n').forEach((line, n) => {
      if (n > 0) out.push([])
      if (line) out[out.length - 1]?.push({ kind: 'text', text: line })
    })
  }
  return out.filter((p) => p.length > 0)
}

// ---- tekst z lukami ---------------------------------------------------------
function GapsExercise({ run }: { run: Extract<ReadingRun, { mode: 'gaps' }> }) {
  const { ex, text } = run
  const answers = useAnswers(run, ex.gaps.length)
  const [hints, setHints] = useState<ReadonlySet<number>>(new Set())
  const [bank, setBank] = useState(false)
  const blocks = useMemo(() => paragraphs(ex.parts), [ex])
  const plain = useMemo(() => plainText(ex), [ex])
  const bankWords = useMemo(() => wordBank(ex), [ex])
  const n = ex.gaps.length
  // Litera „H” pokazuje bank słów, jak w wersji okienkowej (poza polami tekstowymi).
  useKeys({ h: () => setBank(true) })

  return (
    <TextFrame
      run={run}
      subtitle={`${text.level ?? DEFAULT_LEVEL} · ${n} ${plural(n, 'luka', 'luki', 'luk')}`}
      answers={answers}
      hitsLabel="poprawnych"
      emptyLabel={(k) => `Puste luki: ${k}.`}
    >
      <Card className="px-4 py-3">
        {/* Wysoka interlinia: w wierszu musi zmieścić się pole do wpisania. */}
        <div lang="en" className="flex flex-col gap-3 text-[17px] leading-[2.3rem] text-ink">
          {blocks.map((block, b) => (
            <p key={b}>
              {block.map((part, k) => {
                if (part.kind === 'text') return <span key={k}>{part.text}</span>
                const i = part.index
                const gap = ex.gaps[i]
                if (!gap) return null
                const correct = answers.checked ? gap.correct : null
                return (
                  <span key={k}>
                    <span className="inline-flex items-center gap-1 whitespace-nowrap align-baseline">
                      <span className="text-[11px] font-semibold text-brand-500">{i + 1}.</span>
                      <input
                        ref={(el) => {
                          answers.fields.current[i] = el
                        }}
                        value={answers.values[i] ?? ''}
                        onChange={(e) => answers.set(i, e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault()
                            answers.focus(i + 1)
                          }
                        }}
                        disabled={answers.checked}
                        aria-label={`Luka ${i + 1}`}
                        lang="en"
                        type="text"
                        inputMode="text"
                        {...ANSWER_FIELD}
                        enterKeyHint={i + 1 < n ? 'next' : 'done'}
                        style={{ width: `${Math.max(7, gap.answer.length + 2)}ch` }}
                        className={`h-8 max-w-[60vw] rounded-lg border-2 px-1 text-center text-base text-ink outline-none ${DISABLED_READABLE} ${fieldTone(correct)}`}
                      />
                      {!answers.checked && !hints.has(i) ? (
                        <button
                          type="button"
                          onClick={() => setHints((old) => new Set(old).add(i))}
                          aria-label={`Podpowiedź do luki ${i + 1}`}
                          className="flex h-8 w-8 items-center justify-center rounded-full border border-line text-sm font-semibold text-brand-500 active:bg-brand-50"
                        >
                          ?
                        </button>
                      ) : null}
                    </span>
                    {answers.checked ? (
                      <span
                        className={`ml-1 text-sm font-semibold ${gap.correct ? 'text-ok-600' : 'text-bad-500'}`}
                      >
                        {gap.correct ? '✓' : `✗ ${gap.answer}`}
                      </span>
                    ) : hints.has(i) ? (
                      <span lang="pl" className="ml-1 text-sm text-dim">
                        ({short(gapHint(gap), 40)})
                      </span>
                    ) : null}
                  </span>
                )
              })}
            </p>
          ))}
        </div>
        <div className="mt-3">
          <ReadAloud text={plain} />
        </div>
      </Card>

      {answers.checked ? null : bank ? (
        <Card className="px-4 py-3">
          <h2 className="text-sm font-semibold text-ink">Bank słów</h2>
          <p lang="en" className="mt-1 text-[15px] leading-relaxed text-dim">
            {bankWords.join(' · ')}
          </p>
        </Card>
      ) : (
        <button type="button" onClick={() => setBank(true)} className={`self-start ${SMALL_BUTTON}`}>
          Pokaż bank słów
        </button>
      )}
      {answers.checked ? null : (
        <p className="px-1 text-sm text-dim">
          Wpisuj odpowiedzi wprost w tekście. „?” obok luki daje podpowiedź.
        </p>
      )}
    </TextFrame>
  )
}

// ---- znajdź słowa w tekście ---------------------------------------------------
function FindExercise({ run }: { run: Extract<ReadingRun, { mode: 'find' }> }) {
  const { ex, text } = run
  const answers = useAnswers(run, ex.targets.length)
  const n = ex.targets.length
  const lines = useMemo(() => ex.body.split('\n').filter((line) => line.trim() !== ''), [ex])

  return (
    <TextFrame
      run={run}
      subtitle={`${text.level ?? DEFAULT_LEVEL} · znajdź ${n} ${plural(n, 'słowo', 'słowa', 'słów')}`}
      answers={answers}
      hitsLabel="znalezionych"
      emptyLabel={(k) => `Puste pola: ${k}.`}
    >
      <p className="px-1 text-sm text-dim">
        Przeczytaj tekst i wpisz angielskie słowo o podanym znaczeniu. Szukaj w tekście — forma
        może być odmieniona.
      </p>
      <Card className="px-4 py-3">
        <div lang="en" className="flex flex-col gap-3 text-[17px] leading-relaxed text-ink">
          {lines.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
        <div className="mt-3">
          <ReadAloud text={ex.body} />
        </div>
      </Card>

      <Card className="px-4 py-3">
        <h2 className="font-semibold text-ink">Znajdź w tekście słowo, które znaczy:</h2>
        <ol className="mt-2 flex flex-col gap-3">
          {ex.targets.map((target, i) => {
            const correct = answers.checked ? target.correct : null
            return (
              <li key={i} className="flex flex-col gap-1">
                <label htmlFor={`cel-${i}`} className="font-semibold leading-snug text-brand-700">
                  <span className="font-normal text-faint">{i + 1}. </span>
                  {target.pl}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id={`cel-${i}`}
                    ref={(el) => {
                      answers.fields.current[i] = el
                    }}
                    value={answers.values[i] ?? ''}
                    onChange={(e) => answers.set(i, e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        answers.focus(i + 1)
                      }
                    }}
                    disabled={answers.checked}
                    lang="en"
                    type="text"
                    inputMode="text"
                    {...ANSWER_FIELD}
                    enterKeyHint={i + 1 < n ? 'next' : 'done'}
                    className={`h-11 min-w-0 flex-1 rounded-xl border-2 px-3 text-base text-ink outline-none ${DISABLED_READABLE} ${fieldTone(correct)}`}
                  />
                  {answers.checked ? (
                    <span
                      lang="en"
                      className={`shrink-0 text-sm font-semibold ${target.correct ? 'text-ok-600' : 'text-bad-500'}`}
                    >
                      {target.correct ? '✓' : '✗'} {target.answer}
                    </span>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ol>
      </Card>
    </TextFrame>
  )
}
