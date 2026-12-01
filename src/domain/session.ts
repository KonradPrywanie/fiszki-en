/**
 * Silnik sesji — port przepływów z `app.py` (`start_plan`, `_begin`,
 * `next_item`, `_intro_next`, `_intro_known`, `_undo_known`, `_flash_answer`,
 * `_gap_answer`, `_type_answer`), bez interfejsu.
 *
 * Sesja to kolejka zadań i wskaźnik `pos`. Tak jak w wersji okienkowej:
 *  - nowe słowo najpierw dostaje kartę wprowadzającą (`intro`), a do
 *    sprawdzenia wraca po `INTRO_GAP` innych zadaniach,
 *  - słowo ocenione „nie znam” wraca na koniec kolejki,
 *  - `pos` przesuwa się w chwili ODPOWIEDZI (nie przy przejściu dalej) — ekran
 *    z wynikiem pokazuje jeszcze stare zadanie, a `currentItem` wskazuje już
 *    następne.
 */
import { markKnown, nextNewWords } from './plan'
import { choice, shuffle } from './rng'
import { GRADE_AGAIN, asGrade, isDue, recordAnswer, restoreState, seen, snapshotState } from './sm2'
import type { GradeInput, Progress, Rng, WordState } from './types'

/** Po ilu innych zadaniach nowe słowo wraca do sprawdzenia. */
export const INTRO_GAP = 3

export type SessionKind = 'plan' | 'free'

export type SessionItem<W> = { kind: 'word'; word: W } | { kind: 'intro'; word: W }

export interface LastKnown<W> {
  word: W
  /** Stan słowa sprzed „już to znam” (`null` — było nowe). */
  prev: WordState | null
  /** Pozycja w sesji zaraz po oznaczeniu — cofnięcie widać tylko na tym ekranie. */
  pos: number
  /** Słowo zastępcze dołożone do sesji; przy cofnięciu z niej wypada. */
  added: SessionItem<W>[]
}

export interface Session<W> {
  kind: SessionKind
  items: SessionItem<W>[]
  pos: number
  correctCount: number
  answeredCount: number
  /** Słowa z błędem w tej sesji — do „Przećwicz błędy”. */
  missed: W[]
  lastKnown: LastKnown<W> | null
}

interface HasId {
  id: string
}

/** Rozpoczyna sesję z podanej listy zadań (odpowiednik `App._begin`). */
export function beginSession<W>(items: SessionItem<W>[], kind: SessionKind = 'free'): Session<W> {
  return {
    kind,
    items: [...items],
    pos: 0,
    correctCount: 0,
    answeredCount: 0,
    missed: [],
    lastKnown: null,
  }
}

/** Zwykłe zadania ze słów (bez kart wprowadzających). */
export function wordItems<W>(words: readonly W[]): SessionItem<W>[] {
  return words.map((word) => ({ kind: 'word', word }))
}

/**
 * Zadania sesji z planu dnia: słowo już ćwiczone idzie od razu do sprawdzenia,
 * nowe — najpierw na kartę „Nowe słowo”.
 */
export function planItems<W extends HasId>(words: readonly W[], progress: Progress): SessionItem<W>[] {
  return words.map((word) =>
    seen(progress, word.id) ? { kind: 'word', word } : { kind: 'intro', word },
  )
}

/** Bieżące zadanie albo `null`, gdy sesja się skończyła (pora na podsumowanie). */
export function currentItem<W>(session: Session<W>): SessionItem<W> | null {
  return session.items[session.pos] ?? null
}

/** Po karcie wprowadzającej: słowo trafia do sprawdzenia kilka zadań dalej. */
export function introNext<W>(session: Session<W>, word: W): void {
  const at = Math.min(session.items.length, session.pos + 1 + INTRO_GAP)
  session.items.splice(at, 0, { kind: 'word', word })
  session.pos += 1
}

/**
 * „Już to znam”: słowo pomija cały cykl i dostaje od razu długi interwał.
 *
 * Nie zużywa dziennego limitu nowych słów, a na jego miejsce do sesji dochodzi
 * kolejne nowe słowo z puli — liczba słów faktycznie nowych w sesji zostaje
 * taka, jak zaplanowano. Dzięki temu znane słowa można szybko „przeklikać”,
 * aż trafi się na te, których naprawdę trzeba się nauczyć.
 */
export function introKnown<W extends HasId & { level?: string }>(
  session: Session<W>,
  word: W,
  pool: readonly W[],
  progress: Progress,
  options: { today: string; rng: Rng },
): void {
  const prev = markKnown(progress, word.id, options)
  const inSession = new Set(session.items.map((item) => item.word.id))
  const added: SessionItem<W>[] = nextNewWords(pool, progress, {
    count: 1,
    exclude: inSession,
    rng: options.rng,
  }).map((w) => ({ kind: 'intro', word: w }))
  session.items.push(...added)
  session.pos += 1
  session.lastKnown = { word, prev, pos: session.pos, added }
}

/**
 * Czy na ekranie, który właśnie powstaje, pokazać cofnięcie „już to znam”.
 *
 * Widoczne tylko na ekranie następującym bezpośrednio po oznaczeniu —
 * pomyłkowe kliknięcie schowałoby nieznane słowo na 1–3 miesiące.
 */
export function canUndoKnown<W>(session: Session<W>): boolean {
  return session.lastKnown !== null && session.lastKnown.pos === session.pos
}

/**
 * Cofa „już to znam”: słowo znów jest nowe, a jego karta wraca od razu.
 * Zwraca cofnięte słowo albo `null`, gdy nie było czego cofać.
 */
export function undoKnown<W extends HasId>(session: Session<W>, progress: Progress): W | null {
  const last = session.lastKnown
  if (!last) return null
  session.lastKnown = null
  restoreState(progress, last.word.id, last.prev)
  // Słowo zastępcze, które doszło po „już to znam”, wychodzi z sesji — inaczej
  // nowych słów byłoby o jedno więcej, niż pozwala dzienny limit.
  session.items = session.items.filter((item) => !last.added.includes(item))
  session.items.splice(session.pos, 0, { kind: 'intro', word: last.word })
  return last.word
}

function markMissed<W extends HasId>(session: Session<W>, word: W): void {
  if (session.missed.every((m) => m.id !== word.id)) session.missed.push(word)
}

/**
 * Zapisuje odpowiedź na bieżące zadanie i przesuwa sesję.
 *
 * `grade` — ocena z fiszki albo prawda/fałsz z trybów sprawdzanych
 * automatycznie (luka, wpisywanie). Błędna odpowiedź odsyła słowo na koniec
 * kolejki. Zwraca stan słowa SPRZED odpowiedzi — potrzebny, gdy użytkownik
 * zmieni jeszcze ocenę na „trudne” albo „łatwe” (`regrade`).
 */
export function answerItem<W extends HasId>(
  session: Session<W>,
  word: W,
  progress: Progress,
  grade: GradeInput,
  today: string,
): { prev: WordState | null; correct: boolean } {
  const g = asGrade(grade)
  const prev = snapshotState(progress, word.id)
  recordAnswer(progress, word.id, g, today)
  session.answeredCount += 1
  const correct = g !== GRADE_AGAIN
  if (correct) {
    session.correctCount += 1
  } else {
    session.items.push({ kind: 'word', word })
    markMissed(session, word)
  }
  session.pos += 1
  return { prev, correct }
}

/** Skuteczność sesji w procentach (dzielenie całkowite, jak w wersji okienkowej). */
export function sessionAccuracy<W>(session: Session<W>): number {
  return session.answeredCount
    ? Math.floor((100 * session.correctCount) / session.answeredCount)
    : 0
}

export type TaskMode = 'flashcards' | 'gap' | 'typing'
export type SessionMode = TaskMode | 'mixed'

/** Rodzaj zadania dla kolejnego słowa: w trybie mieszanym losowy. */
export function pickMode(mode: SessionMode, rng: Rng): TaskMode {
  if (mode === 'mixed') return choice(rng, ['flashcards', 'gap', 'typing'] as const)
  return mode
}

/**
 * Sesja dowolna: losowe hasła z wyboru, bez dziennego limitu nowych
 * (odpowiednik `App.start_session`). Najpierw te, których termin minął
 * (razem z nigdy nie widzianymi), potem reszta.
 */
export function freeSessionWords<W extends HasId>(
  pool: readonly W[],
  progress: Progress,
  options: { sessionLen: number; today: string; rng: Rng },
): W[] {
  const due = pool.filter((w) => isDue(progress, w.id, options.today))
  const rest = pool.filter((w) => !isDue(progress, w.id, options.today))
  shuffle(options.rng, due)
  shuffle(options.rng, rest)
  const ordered = [...due, ...rest]
  return ordered.slice(0, Math.min(options.sessionLen, ordered.length))
}

/**
 * Powtórka: tylko słowa JUŻ ćwiczone, których termin wypada dziś
 * (odpowiednik `App.start_review`). Nowych słów tu nie ma i pula nie jest
 * dopełniana słowami, których termin jeszcze nie nadszedł.
 */
export function reviewWords<W extends HasId>(
  pool: readonly W[],
  progress: Progress,
  options: { sessionLen: number; today: string; rng: Rng },
): W[] {
  const due = pool.filter((w) => seen(progress, w.id) && isDue(progress, w.id, options.today))
  shuffle(options.rng, due)
  return due.slice(0, options.sessionLen)
}
