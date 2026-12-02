/**
 * Statystyki i agregaty — port `core.py` oraz liczników z `app.py`
 * (`App._stats`, `App._sm2_chart`).
 */
import { floorDiv, pyInt } from './pyround'
import { reviewedToday } from './plan'
import { isDue, isLearned, seen } from './sm2'
import type { Progress, WordState } from './types'

function isState(value: unknown): value is WordState {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export interface Totals {
  answered: number
  correct: number
  wrong: number
  /** Skuteczność w procentach (dzielenie całkowite, jak w wersji okienkowej). */
  accuracy: number
  seen: number
}

/** Sumy globalne: odpowiedzi, poprawne, błędne, skuteczność w procentach. */
export function totals(progress: Progress): Totals {
  let correct = 0
  let wrong = 0
  for (const st of progress.values()) {
    if (!isState(st)) continue
    correct += pyInt(st.correct, 0)
    wrong += pyInt(st.wrong, 0)
  }
  const answered = correct + wrong
  return {
    answered,
    correct,
    wrong,
    accuracy: answered ? floorDiv(100 * correct, answered) : 0,
    seen: progress.size,
  }
}

export interface HardWord<W> {
  word: W
  wrong: number
  correct: number
  acc: number
}

/** Słowa najczęściej mylone — sortowane po liczbie błędów, potem skuteczności. */
export function hardWords<W extends { id: string; en: string }>(
  words: readonly W[],
  progress: Progress,
  options: { limit?: number; minWrong?: number } = {},
): HardWord<W>[] {
  const { limit = 25, minWrong = 1 } = options
  const out: HardWord<W>[] = []
  for (const w of words) {
    const st = progress.get(w.id)
    if (!isState(st)) continue
    const wrong = pyInt(st.wrong, 0)
    if (wrong < minWrong) continue
    const correct = pyInt(st.correct, 0)
    const total = wrong + correct
    out.push({ word: w, wrong, correct, acc: total ? floorDiv(100 * correct, total) : 0 })
  }
  // Klucz jak w Pythonie: (-błędy, skuteczność, słowo małymi literami).
  // Napisy porównujemy operatorem `<` (po kodach znaków), NIE `localeCompare` —
  // kolejność ma być ta sama co w wersji okienkowej.
  out.sort((a, b) => {
    if (a.wrong !== b.wrong) return b.wrong - a.wrong
    if (a.acc !== b.acc) return a.acc - b.acc
    const ea = a.word.en.toLowerCase()
    const eb = b.word.en.toLowerCase()
    return ea < eb ? -1 : ea > eb ? 1 : 0
  })
  return out.slice(0, limit)
}

export interface CategoryStat {
  cat: string
  total: number
  seen: number
  learned: number
  due: number
}

/** Statystyki per kategoria: liczba słów, poznane, opanowane, do powtórki. */
export function categoryStats(
  words: ReadonlyArray<{ id: string; cat: string }>,
  progress: Progress,
  today: string,
): CategoryStat[] {
  const agg = new Map<string, CategoryStat>()
  for (const w of words) {
    let row = agg.get(w.cat)
    if (!row) {
      row = { cat: w.cat, total: 0, seen: 0, learned: 0, due: 0 }
      agg.set(w.cat, row)
    }
    row.total += 1
    if (progress.has(w.id)) row.seen += 1
    if (isLearned(progress, w.id)) row.learned += 1
    if (isDue(progress, w.id, today)) row.due += 1
  }
  return [...agg.values()].sort((a, b) => b.total - a.total)
}

/** Ile kategorii mieści się na ekranie Statystyk (reszta na osobnym ekranie). */
export const CATS_ON_STATS = 10

/**
 * Kategorie pokazywane na ekranie Statystyk: tylko rozpoczęte, najpierw te
 * z największą liczbą powtórek, potem najbardziej poznane. Dopóki nic nie jest
 * rozpoczęte — największe kategorie.
 */
export function shownCategories(
  cstats: readonly CategoryStat[],
  limit = CATS_ON_STATS,
): CategoryStat[] {
  const started = cstats.filter((r) => r.seen > 0)
  // Sortowanie stabilne, jak `list.sort(key=lambda r: (-r["due"], -r["seen"]))`.
  started.sort((a, b) => b.due - a.due || b.seen - a.seen)
  return (started.length > 0 ? started : [...cstats]).slice(0, limit)
}

/** Ile trudnych słów zbiera pełna lista, ile pokazuje jedna „strona”, ile bierze sesja. */
export const HARD_LIST_LIMIT = 200
export const HARD_PAGE = 40
export const HARD_SESSION = 25

/** Podsumowanie listy trudnych słów: najczęściej mylone i średni wynik (w dół). */
export function hardSummary<W>(
  hard: ReadonlyArray<HardWord<W>>,
): { worst: HardWord<W>; avgAcc: number } | null {
  const worst = hard[0]
  if (!worst) return null
  return { worst, avgAcc: floorDiv(hard.reduce((sum, r) => sum + r.acc, 0), hard.length) }
}

export interface PoolStats {
  total: number
  /** Do powtórki dziś, RAZEM z nowymi (nigdy nie widzianymi). */
  due: number
  learned: number
  /** Do opanowania: wszystkie minus opanowane. */
  todo: number
  /** Powtórzone dzisiaj. */
  today: number
  /** Zaległe powtórki: tylko słowa JUŻ ćwiczone, których termin minął. */
  review: number
}

/** Liczniki ekranu głównego dla bieżącego wyboru (odpowiednik `App._stats`). */
export function poolStats(
  pool: ReadonlyArray<{ id: string }>,
  progress: Progress,
  today: string,
): PoolStats {
  const ids = new Set(pool.map((w) => w.id))
  let due = 0
  let learned = 0
  let review = 0
  for (const w of pool) {
    const isDueNow = isDue(progress, w.id, today)
    if (isDueNow) due++
    if (isLearned(progress, w.id)) learned++
    // Do powtórki bierzemy tylko słowa JUŻ ćwiczone — nowe są materiałem
    // na zwykłą sesję, nie na powtórkę.
    if (isDueNow && seen(progress, w.id)) review++
  }
  return {
    total: pool.length,
    due,
    learned,
    todo: pool.length - learned,
    today: reviewedToday(progress, today, ids),
    review,
  }
}

export const INTERVAL_BUCKETS: ReadonlyArray<readonly [label: string, lo: number, hi: number]> = [
  ['nowe', 0, 0],
  ['1 dzień', 1, 1],
  ['2-6 dni', 2, 6],
  ['1-3 tyg.', 7, 21],
  ['3-12 tyg.', 22, 84],
  ['> 12 tyg.', 85, 10 ** 6],
]

/** Rozkład słów według długości interwału SM-2 (odpowiednik `App._sm2_chart`). */
export function intervalBuckets(
  pool: ReadonlyArray<{ id: string }>,
  progress: Progress,
): Array<{ label: string; count: number }> {
  const counts = INTERVAL_BUCKETS.map(() => 0)
  for (const w of pool) {
    const st = progress.get(w.id)
    if (!isState(st)) {
      counts[0] = (counts[0] ?? 0) + 1
      continue
    }
    const ivl = pyInt(st.ivl, 0)
    for (let i = 0; i < INTERVAL_BUCKETS.length; i++) {
      const [, lo, hi] = INTERVAL_BUCKETS[i] as readonly [string, number, number]
      if (lo <= ivl && ivl <= hi) {
        counts[i] = (counts[i] ?? 0) + 1
        break
      }
    }
  }
  return INTERVAL_BUCKETS.map(([label], i) => ({ label, count: counts[i] ?? 0 }))
}
