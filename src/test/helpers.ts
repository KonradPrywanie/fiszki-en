/**
 * Pomocnicy testów przeniesionych z `tests/test_core.py`.
 *
 * W Pythonie testy brały datę z zegara (`datetime.date.today()`); tu „dziś”
 * jest stałą — logika dostaje datę jako parametr, więc testy są powtarzalne.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { addDays } from '@/domain/dates'
import { mulberry32 } from '@/domain/rng'
import type { Progress, RawWord, Rng, WordState } from '@/domain/types'

/** Stałe „dziś” testów (poniedziałek). */
export const TODAY = '2026-03-16'

/** Data sprzed `daysAgo` dni — odpowiednik `iso()` z testów Pythona. */
export function iso(daysAgo: number): string {
  return addDays(TODAY, -daysAgo)
}

/** Postęp z literału obiektu (w Pythonie zwykły słownik). */
export function prog(entries: Record<string, unknown> = {}): Progress {
  return new Map(Object.entries(entries)) as Progress
}

/** Postęp jako zwykły obiekt — do porównań `toEqual`. */
export function plain(progress: Progress): Record<string, WordState> {
  return Object.fromEntries(progress)
}

/** Stan słowa, o którym wiadomo, że istnieje. */
export function st(progress: Progress, wid: string): WordState {
  const state = progress.get(wid)
  if (!state) throw new Error(`Brak wpisu postępu: ${wid}`)
  return state
}

/** Powtarzalne źródło losowości. */
export function seeded(seed = 1): Rng {
  return mulberry32(seed)
}

function dataPath(name: string): string {
  return fileURLToPath(new URL(`../../public/data/${name}`, import.meta.url))
}

/** Wygenerowany plik danych aplikacji (`public/data/…`). */
export function readData<T>(name: string): T {
  return JSON.parse(readFileSync(dataPath(name), 'utf8')) as T
}

export function readWords(): RawWord[] {
  return readData<RawWord[]>('words.json')
}

export interface GrammarExercise {
  type: string
  q: string
  answer: string
  accept?: string[]
  options?: string[]
}

export interface GrammarTopic {
  id: string
  exercises: GrammarExercise[]
}

export function readGrammar(): GrammarTopic[] {
  return readData<GrammarTopic[]>('grammar.json')
}
