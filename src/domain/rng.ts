/**
 * Losowość wstrzykiwana.
 *
 * `core.py` woła `random.shuffle` / `random.randint` / `random.choice` wprost.
 * Tutaj każda funkcja, która losuje, dostaje źródło losowości (`Rng`) od
 * wywołującego: aplikacja podaje `Math.random`, testy — generator z ziarnem,
 * więc wynik jest powtarzalny. W `domain/` nie ma ani jednego `Math.random()`.
 */
import type { Rng } from './types'

/** FNV-1a, 32-bitowy. Zamienia ziarno tekstowe na liczbę. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

/** Mulberry32 — mały, szybki PRNG o dobrym rozkładzie. Zwraca [0, 1). */
export function mulberry32(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function rngFromSeed(seed: string): Rng {
  return mulberry32(hashString(seed))
}

/** Losowa liczba całkowita z [0, max). */
export function randBelow(rng: Rng, max: number): number {
  return Math.floor(rng() * max)
}

/** Odpowiednik `random.randint(lo, hi)` — oba końce WŁĄCZNIE. */
export function randInt(rng: Rng, lo: number, hi: number): number {
  return lo + randBelow(rng, hi - lo + 1)
}

/** Odpowiednik `random.choice`. */
export function choice<T>(rng: Rng, items: readonly T[]): T {
  if (items.length === 0) throw new Error('choice: pusta lista')
  return items[randBelow(rng, items.length)] as T
}

/**
 * Odpowiednik `random.shuffle`: tasuje listę W MIEJSCU (Fisher–Yates, od końca —
 * ta sama pętla co w bibliotece standardowej Pythona).
 */
export function shuffle<T>(rng: Rng, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randBelow(rng, i + 1)
    const tmp = items[i] as T
    items[i] = items[j] as T
    items[j] = tmp
  }
  return items
}
