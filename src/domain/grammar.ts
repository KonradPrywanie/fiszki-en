/**
 * Gramatyka: tematy i ćwiczenia (własny postęp, ten sam SM-2) — port `core.py`.
 *
 * Sprawdzanie jest tu ostrzejsze niż przy słówkach, bo w gramatyce jedna litera
 * to często całe zadanie: przedimki się liczą, końcówka wyrazu to gramatyka,
 * a zdanie z błędem przepisane bez poprawki nigdy nie przechodzi
 * (`grammarMatch`).
 */
import { foldDiacritics, oneTransposition, pyStrip, withinOne } from './answers'
import { opcodes } from './difflib'
import { floorDiv, pyInt } from './pyround'
import { shuffle } from './rng'
import { isDue, isLearned, seen } from './sm2'
import type { Progress, Rng } from './types'

/** Luka w treści zadania. */
export const GAP = '_____'

export type Difficulty = 'easy' | 'medium' | 'hard'

/** Trudność ćwiczenia: kolejność używana do układania sesji (od łatwych). */
export const DIFF_ORDER: Readonly<Record<Difficulty, number>> = { easy: 0, medium: 1, hard: 2 }
export const DIFF_LABELS: Readonly<Record<Difficulty, string>> = {
  easy: 'łatwe',
  medium: 'średnie',
  hard: 'trudne',
}
export const DEFAULT_DIFF: Difficulty = 'medium'

export type ExerciseType = 'choice' | 'type' | 'fix'

export const EXERCISE_KINDS: Readonly<Record<ExerciseType, string>> = {
  choice: 'Wybierz formę',
  type: 'Wpisz formę',
  fix: 'Popraw błąd w zdaniu',
}

/** Ćwiczenie w takim kształcie, w jakim leży w `data/grammar.json`. */
export interface RawExercise {
  type?: string
  q?: string
  answer?: string
  why?: string
  options?: string[]
  accept?: string[]
  diff?: string
}

/** Ćwiczenie w pamięci: z własnym identyfikatorem i tematem (`prepGrammar`). */
export interface Exercise extends RawExercise {
  /** `temat#numer` — klucz postępu gramatyki. */
  id: string
  topic: string
}

export interface RawTopic {
  id?: string
  title?: string
  group?: string
  level?: string
  summary?: string
  forms?: string[][]
  pitfalls?: string[]
  exercises?: RawExercise[]
}

export interface Topic extends Omit<RawTopic, 'exercises'> {
  id: string
  title: string
  exercises: Exercise[]
}

export function exDiff(ex: { diff?: unknown }): Difficulty {
  const d = String(ex.diff ?? DEFAULT_DIFF).toLowerCase()
  return d === 'easy' || d === 'medium' || d === 'hard' ? d : DEFAULT_DIFF
}

/** Lista tematów gramatycznych; każde ćwiczenie dostaje własne `id` (jak `core.load_grammar`). */
export function prepGrammar(raw: readonly RawTopic[]): Topic[] {
  return raw.map((t) => {
    const topicId = t.id ?? '?'
    return {
      ...t,
      id: topicId,
      title: t.title ?? topicId,
      exercises: (t.exercises ?? []).map((ex, i) => ({
        ...ex,
        id: `${topicId}#${i}`,
        topic: topicId,
      })),
    }
  })
}

interface HasExercises<E> {
  exercises?: readonly E[]
}

export interface TopicStats {
  total: number
  done: number
  learned: number
  due: number
  correct: number
  wrong: number
  accuracy: number
}

/** Postęp tematu: ile ćwiczeń zrobionych, opanowanych, do powtórki. */
export function topicStats(
  topic: HasExercises<{ id: string }>,
  progress: Progress,
  today: string,
): TopicStats {
  const exs = topic.exercises ?? []
  let done = 0
  let learned = 0
  let due = 0
  let correct = 0
  let wrong = 0
  for (const e of exs) {
    const wasSeen = seen(progress, e.id)
    if (wasSeen) done++
    if (isLearned(progress, e.id)) learned++
    if (wasSeen && isDue(progress, e.id, today)) due++
    const st = progress.get(e.id)
    correct += pyInt(st?.correct, 0)
    wrong += pyInt(st?.wrong, 0)
  }
  const answered = correct + wrong
  return {
    total: exs.length,
    done,
    learned,
    due,
    correct,
    wrong,
    accuracy: answered ? floorDiv(100 * correct, answered) : 0,
  }
}

/** Układa zadania od łatwych do trudnych (w obrębie wybranego zestawu). */
function byDifficulty<E extends { diff?: unknown }>(items: E[]): E[] {
  // Sortowanie stabilne, jak pythonowe `sorted` — kolejność w obrębie jednej
  // trudności zostaje taka, jaką dało tasowanie.
  return [...items].sort((a, b) => DIFF_ORDER[exDiff(a)] - DIFF_ORDER[exDiff(b)])
}

/**
 * Zestaw ćwiczeń na sesję.
 *
 * `onlyDue: true`  → tylko ćwiczenia już robione, których termin wypada dziś
 *                    (powtórka tematu).
 * `onlyDue: false` → najpierw nowe, potem zaległe, na końcu reszta.
 */
export function grammarSession<E extends { id: string; diff?: unknown }>(
  topic: HasExercises<E>,
  progress: Progress,
  options: { today: string; rng: Rng; limit?: number; onlyDue?: boolean },
): E[] {
  const { today, rng, limit = 15, onlyDue = false } = options
  const exs = [...(topic.exercises ?? [])]
  const due = exs.filter((e) => seen(progress, e.id) && isDue(progress, e.id, today))
  if (onlyDue) {
    shuffle(rng, due)
    return byDifficulty(due.slice(0, limit))
  }
  const fresh = exs.filter((e) => !seen(progress, e.id))
  const used = new Set([...fresh, ...due].map((e) => e.id))
  const rest = exs.filter((e) => !used.has(e.id))
  for (const part of [fresh, due, rest]) shuffle(rng, part)
  return byDifficulty([...fresh, ...due, ...rest].slice(0, limit))
}

/** Ile ćwiczeń w temacie na każdym poziomie trudności. */
export function diffCounts(topic: HasExercises<{ diff?: unknown }>): Record<Difficulty, number> {
  const out: Record<Difficulty, number> = { easy: 0, medium: 0, hard: 0 }
  for (const e of topic.exercises ?? []) out[exDiff(e)]++
  return out
}

/** Wstawia odpowiedź w miejsce luki (do pokazania pełnego zdania). */
export function gapFilled(question: string, text: unknown): string {
  const fill = pyStrip(text === null || text === undefined ? '' : String(text))
  // Funkcja zamiast napisu: w napisie zastępującym `$` ma w JS specjalne znaczenie.
  return question.replace(GAP, () => fill)
}

/**
 * Opcje zadania „wybierz formę” w losowej kolejności.
 *
 * W danych poprawna odpowiedź stoi prawie zawsze na pierwszym miejscu, więc
 * wyświetlanie opcji w kolejności z pliku zdradzałoby rozwiązanie.
 */
export function shuffledOptions(ex: { options?: readonly string[] }, rng: Rng): string[] {
  return shuffle(rng, [...(ex.options ?? [])])
}

const GRAM_TOKEN_RE = /[a-z0-9]+(?:['-][a-z0-9]+)*/g
const GRAM_PUNCT_RE = /[a-z0-9]+(?:['-][a-z0-9]+)*|[,;:]/g

/**
 * Wyrazy zdania do porównania gramatycznego: małe litery, apostrofy i łączniki
 * w środku wyrazu zachowane, interpunkcja pominięta (albo — przy `punct` —
 * przecinki, średniki i dwukropki jako osobne elementy).
 */
function gramTokens(s: unknown, punct = false): string[] {
  const text = foldDiacritics(s === null || s === undefined ? '' : String(s).toLowerCase())
  return text.match(punct ? GRAM_PUNCT_RE : GRAM_TOKEN_RE) ?? []
}

function sameTokens(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((t, i) => t === b[i])
}

/**
 * Czy odpowiedź gramatyczna `given` odpowiada wzorcowi `expected`.
 *
 * Inaczej niż przy słówkach przedimki NIE są pomijane (a/an/the to często
 * właśnie sedno zadania), a jedną literówkę wybaczamy tylko wtedy, gdy nie
 * dotyczy gramatyki. Nie wybaczamy więc odstępstwa:
 *   - na ostatniej literze wyrazu — końcówka to zwykle sama gramatyka
 *     (walk / walks, live / lived, though / thought),
 *   - gdy wpisany wyraz istnieje (went / want) — patrz `buildLexicon`,
 *   - w wyrazie, którym poprawne zdanie różni się od błędnego (`wrong`,
 *     zadania „popraw błąd”) — inaczej przepisanie zdania bez poprawki
 *     przechodziłoby jako dobra odpowiedź.
 */
export function grammarMatch(
  given: unknown,
  expected: unknown,
  wrong: unknown = null,
  lexicon?: ReadonlySet<string> | null,
): boolean {
  const g = gramTokens(given)
  const e = gramTokens(expected)
  if (!g.length || !e.length) return false
  const w = wrong !== null && wrong !== undefined ? gramTokens(wrong) : null
  if (w !== null && sameTokens(w, e)) {
    // Poprawka polega na samej interpunkcji — wtedy ona się liczy.
    return sameTokens(gramTokens(given, true), gramTokens(expected, true))
  }
  if (sameTokens(g, e)) return true
  if (g.length !== e.length) return false
  const diff: number[] = []
  for (let i = 0; i < e.length; i++) if (g[i] !== e[i]) diff.push(i)
  if (diff.length !== 1) return false
  const i = diff[0] as number
  const a = g[i] as string
  const b = e[i] as string
  if (b.length < 4 || !(withinOne(a, b) || oneTransposition(a, b))) return false
  if (a.slice(0, -1) === b.slice(0, -1) || a === b.slice(0, -1) || b === a.slice(0, -1)) {
    return false // różnica na ostatniej literze
  }
  if (lexicon && lexicon.size > 0 && lexicon.has(a)) {
    return false // wpisano inny, istniejący wyraz
  }
  if (w !== null) {
    for (const [tag, , , j1, j2] of opcodes(w, e)) {
      if (tag !== 'equal' && j1 <= i && i < j2) {
        return false // literówka w wyrazie, który trzeba było poprawić
      }
    }
  }
  return true
}

/**
 * Czy odpowiedź na ćwiczenie jest poprawna.
 *
 * choice — dokładny wybór; type / fix — porównanie gramatyczne z listą
 * `accept` (patrz `grammarMatch`: literówka poza końcówką jest wybaczana,
 * inna forma gramatyczna — nie).
 */
export function checkExercise(
  ex: RawExercise,
  given: unknown,
  lexicon?: ReadonlySet<string> | null,
): boolean {
  if (ex.type === 'choice') return pyStrip(String(given)) === pyStrip(String(ex.answer ?? ''))
  const expected = [ex.answer ?? '', ...(ex.accept ?? [])]
  const wrong = ex.type === 'fix' ? (ex.q ?? '') : null
  return expected.some((e) => grammarMatch(given, e, wrong, lexicon))
}

/** Pełne poprawne zdanie — do pokazania i odczytania po odpowiedzi. */
export function fullSentence(ex: RawExercise): string {
  return ex.type === 'fix' ? (ex.answer ?? '') : gapFilled(ex.q ?? '', ex.answer ?? '')
}
