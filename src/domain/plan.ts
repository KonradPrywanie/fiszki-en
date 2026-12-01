/**
 * Plan dnia: najpierw zaległe powtórki, potem ograniczona porcja nowych słów —
 * port `core.py`.
 *
 * Zwykła sesja losuje hasła z całej puli, w której „do powtórki” są też
 * wszystkie słowa nigdy nie widziane. Przy kilku tysiącach nowych haseł
 * prawdziwe zaległe powtórki praktycznie do niej nie trafiały, a nowe słowa
 * przychodziły bez limitu i w losowej kolejności poziomów. Plan dnia odwraca
 * tę kolejność.
 */
import { addDays } from './dates'
import { floorDiv, pyInt } from './pyround'
import { randInt, shuffle } from './rng'
import { SM2_MATURE_IVL, SM2_MAX_IVL, getState, isDue, seen } from './sm2'
import type { Progress, Rng, WordState } from './types'
import { DEFAULT_LEVEL, LEVELS, LEVEL_ORDER } from './words'

export const DEFAULT_NEW_PER_DAY = 10
export const NEW_PER_DAY_CHOICES = [5, 10, 15, 20] as const
/**
 * Ile odpowiedzi dziennie przypada na jedno nowe słowo dziennie, gdy nauka się
 * rozpędzi: pierwsza odpowiedź + powtórki po 1, 6, 15 i 38 dniach (bez pomyłek).
 */
export const ANSWERS_PER_NEW_WORD = 5

function isState(value: unknown): value is WordState {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Ile słów poznano dziś po raz pierwszy (pole `first` wpisu postępu). */
export function newToday(progress: Progress, today: string): number {
  let n = 0
  for (const st of progress.values()) {
    if (isState(st) && st.first === today) n++
  }
  return n
}

interface PlanWord {
  id: string
  level?: string
}

function levelRank(w: PlanWord): number {
  return LEVEL_ORDER[w.level ?? DEFAULT_LEVEL] ?? LEVELS.length
}

export interface DailyPlan<W> {
  /** Zaległe powtórki: słowa już ćwiczone, których termin minął, od najdawniej zaległych. */
  reviews: W[]
  /** Nowe słowa na dziś (reszta dziennego limitu), od najłatwiejszego poziomu. */
  new: W[]
  /** Ile nowych słów poznano już dziś (w całej bazie). */
  newDone: number
  /** Ile słów w puli nie było jeszcze nigdy ćwiczonych. */
  unseen: number
  /** Najbliższa porcja: powtórki, potem nowe, łącznie do `sessionLen`. */
  session: W[]
  /** `true`, gdy na dziś nie zostało już nic. */
  done: boolean
}

export interface DailyPlanOptions {
  today: string
  rng: Rng
  newPerDay?: number
  sessionLen?: number | null
  /** Dodatkowe nowe słowa ponad limit („dodatkowa porcja”). */
  extraNew?: number
}

/** Plan nauki na dziś dla podanej puli słów. */
export function dailyPlan<W extends PlanWord>(
  words: readonly W[],
  progress: Progress,
  options: DailyPlanOptions,
): DailyPlan<W> {
  const { today, rng, newPerDay = DEFAULT_NEW_PER_DAY, sessionLen = null, extraNew = 0 } = options
  const reviews: W[] = []
  const fresh: W[] = []
  for (const w of words) {
    if (seen(progress, w.id)) {
      if (isDue(progress, w.id, today)) reviews.push(w)
    } else {
      fresh.push(w)
    }
  }

  // Tasowanie przed sortowaniem + sortowanie STABILNE = losowa kolejność wśród
  // równych terminów / poziomów. `Array.prototype.sort` jest stabilne od ES2019
  // (tak jak `list.sort` w Pythonie), więc zachowanie jest to samo.
  const dueOf = (w: W): string => {
    const st = progress.get(w.id)
    return (isState(st) ? st.due : null) || ''
  }
  shuffle(rng, reviews)
  reviews.sort((a, b) => (dueOf(a) < dueOf(b) ? -1 : dueOf(a) > dueOf(b) ? 1 : 0))
  shuffle(rng, fresh)
  fresh.sort((a, b) => levelRank(a) - levelRank(b))

  const doneToday = newToday(progress, today)
  const quota = Math.max(0, pyInt(newPerDay) - doneToday) + Math.max(0, pyInt(extraNew))
  const fresh_ = fresh.slice(0, quota)
  let session = [...reviews, ...fresh_]
  if (sessionLen) session = session.slice(0, Math.max(1, pyInt(sessionLen)))
  return {
    reviews,
    new: fresh_,
    newDone: doneToday,
    unseen: fresh.length,
    session,
    done: reviews.length === 0 && fresh_.length === 0,
  }
}

/**
 * Kolejne nowe słowa (nigdy nie ćwiczone), od najłatwiejszego poziomu.
 *
 * `exclude` — identyfikatory, których nie brać (np. słowa już obecne w sesji).
 */
export function nextNewWords<W extends PlanWord>(
  words: readonly W[],
  progress: Progress,
  options: { count?: number; exclude?: ReadonlySet<string>; rng: Rng },
): W[] {
  const { count = 1, exclude, rng } = options
  const fresh = words.filter((w) => !exclude?.has(w.id) && !seen(progress, w.id))
  shuffle(rng, fresh)
  fresh.sort((a, b) => levelRank(a) - levelRank(b))
  return fresh.slice(0, Math.max(0, pyInt(count)))
}

/**
 * „Już to znam”: słowo znane wcześniej nie musi przechodzić całego cyklu
 * (karta, sprawdzenie, powtórki po 1, 6, 15 i 38 dniach). Dostaje od razu długi
 * interwał — po nim przyjdzie JEDNA powtórka kontrolna i dalej zwykły SM-2.
 * Interwał jest losowany z zakresu, żeby kilkadziesiąt słów oznaczonych jednego
 * dnia nie wróciło do powtórki tego samego dnia.
 */
export const KNOWN_IVL_RANGE = [30, 90] as const
export const KNOWN_REP = 3

/**
 * Oznacza słowo jako już znane, z pominięciem cyklu powtórek.
 *
 * Nie liczy się jako odpowiedź ani jako „nowe słowo dnia” (nie zużywa
 * dziennego limitu). Zwraca poprzedni stan słowa (kopię albo `null`) — do
 * cofnięcia przez `restoreState()`.
 *
 * `ivl` — interwał podany wprost; bez niego jest losowany (`rng`).
 */
export function markKnown(
  progress: Progress,
  wid: string,
  options: { today: string; rng?: Rng; ivl?: number },
): WordState | null {
  const before = progress.get(wid)
  const prev = isState(before) ? { ...before } : null
  let ivl = options.ivl
  if (ivl === undefined || ivl === null) {
    if (!options.rng) throw new Error('markKnown: podaj ivl albo rng')
    ivl = randInt(options.rng, KNOWN_IVL_RANGE[0], KNOWN_IVL_RANGE[1])
  }
  ivl = Math.max(SM2_MATURE_IVL, Math.min(pyInt(ivl), SM2_MAX_IVL))
  const st = getState(progress, wid)
  st.last = options.today
  st.known = options.today
  st.ivl = ivl
  st.rep = Math.max(pyInt(st.rep, 0), KNOWN_REP)
  st.due = addDays(options.today, ivl)
  delete st.box
  return prev
}

/** Ile słów oznaczono jako znane bez nauki (i nie zmieniło się to później). */
export function knownCount(progress: Progress): number {
  let n = 0
  for (const st of progress.values()) {
    if (isState(st) && st.known && !st.correct && !st.wrong) n++
  }
  return n
}

/**
 * Szacunek obciążenia: [odpowiedzi dziennie po rozpędzeniu, dni do poznania
 * wszystkich `unseen` nowych słów].
 */
export function planForecast(unseen: number, newPerDay: number): [perDay: number, days: number] {
  const n = Math.max(1, pyInt(newPerDay))
  return [n * ANSWERS_PER_NEW_WORD, -floorDiv(-pyInt(unseen), n)]
}

/**
 * Ile słów zostało dziś powtórzonych (odpowiedź zapisana z dzisiejszą datą).
 *
 * `ids` — opcjonalny zbiór identyfikatorów, by policzyć tylko wybraną pulę.
 */
export function reviewedToday(
  progress: Progress,
  today: string,
  ids?: ReadonlySet<string>,
): number {
  let n = 0
  for (const [wid, st] of progress) {
    if (!isState(st) || st.last !== today) continue
    if (ids !== undefined && !ids.has(wid)) continue
    if (st.known === today && !st.correct && !st.wrong) {
      continue // oznaczone dziś „już to znam” — to nie powtórka
    }
    n++
  }
  return n
}
