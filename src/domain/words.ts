/**
 * Hasła, poziomy, kategorie i etapy nauki — port odpowiednich części `core.py`.
 */
import { pyRound } from './pyround'
import { isLearned, seen } from './sm2'
import type { Progress, RawWord, Word } from './types'

export const WORD_KEYS = ['en', 'pl', 'pos', 'cat', 'example', 'example_pl', 'level', 'stage'] as const
export const DEFAULT_LEVEL = 'B1'
export const LEVELS = ['A2', 'B1', 'B2', 'C1'] as const
export const POS_CHOICES = ['noun', 'verb', 'adj', 'adv', 'phrase'] as const

/** Kolejność poziomów — nowe słowa idą od najłatwiejszego. */
export const LEVEL_ORDER: Readonly<Record<string, number>> = Object.fromEntries(
  LEVELS.map((lv, i) => [lv, i]),
)

export const CAT_LABELS: Readonly<Record<string, string>> = {
  all: 'Wszystkie',
  business: 'Biznes',
  daily: 'Codzienne życie',
  travel: 'Podróże',
  technology: 'Technologia',
  health: 'Zdrowie',
  food: 'Jedzenie',
  education: 'Edukacja',
  nature: 'Przyroda',
  environment: 'Środowisko',
  weather: 'Pogoda',
  animals: 'Zwierzęta',
  sports: 'Sport',
  music: 'Muzyka',
  art: 'Sztuka',
  film: 'Film i teatr',
  literature: 'Literatura',
  science: 'Nauka',
  space: 'Kosmos',
  geography: 'Geografia',
  politics: 'Polityka',
  law: 'Prawo',
  finance: 'Finanse',
  media: 'Media i komunikacja',
  emotions: 'Emocje i uczucia',
  personality: 'Charakter i osobowość',
  family: 'Rodzina i relacje',
  body: 'Ciało i wygląd',
  clothing: 'Ubrania i moda',
  home: 'Dom i mieszkanie',
  city: 'Miasto',
  transport: 'Transport',
  work: 'Praca i biuro',
  shopping: 'Zakupy',
  hobbies: 'Hobby i czas wolny',
  cooking: 'Gotowanie',
  restaurant: 'Restauracja',
  internet: 'Internet i social media',
  jobs: 'Zawody',
  crime: 'Przestępczość',
  communication: 'Komunikacja',
  emotions_neg: 'Trudne emocje',
}

/** Polska etykieta kategorii; nieznana kategoria — jej nazwa wielką literą. */
export function catLabel(cat: string): string {
  const label = Object.prototype.hasOwnProperty.call(CAT_LABELS, cat) ? CAT_LABELS[cat] : undefined
  if (label !== undefined) return label
  // Pythonowe `str.capitalize()`: pierwsza litera wielka, reszta małe.
  return cat ? cat.charAt(0).toUpperCase() + cat.slice(1).toLowerCase() : ''
}

/**
 * Grupy nadrzędne dla kategorii — 41 pozycji w jednej liście rozwijanej było
 * nieporęczne, więc w interfejsie pokazujemy je pod nagłówkami tematycznymi.
 */
export const CAT_GROUPS: ReadonlyArray<readonly [string, readonly string[]]> = [
  [
    'Codzienne życie',
    ['daily', 'home', 'family', 'clothing', 'body', 'health', 'shopping', 'food', 'cooking', 'restaurant'],
  ],
  ['Praca i prawo', ['business', 'work', 'jobs', 'finance', 'law', 'politics']],
  ['Nauka i technika', ['education', 'science', 'technology', 'internet', 'space']],
  ['Kultura i media', ['art', 'music', 'film', 'literature', 'media', 'communication']],
  [
    'Świat i podróże',
    ['travel', 'transport', 'city', 'geography', 'nature', 'environment', 'weather', 'animals'],
  ],
  ['Człowiek i emocje', ['emotions', 'emotions_neg', 'personality']],
  ['Czas wolny', ['sports', 'hobbies']],
]

/**
 * Kategorie ułożone w grupy: [[nazwa grupy, [kategorie…]], …].
 *
 * Kategorie nieprzypisane do żadnej grupy trafiają do „Inne”, żeby nic nie
 * zniknęło z listy po dodaniu nowej kategorii.
 */
export function groupedCategories(available: Iterable<string>): Array<[string, string[]]> {
  const have = new Set(available)
  const out: Array<[string, string[]]> = []
  const used = new Set<string>()
  for (const [name, cats] of CAT_GROUPS) {
    const present = cats.filter((c) => have.has(c))
    if (present.length) {
      out.push([name, present])
      for (const c of present) used.add(c)
    }
  }
  // Domyślne sortowanie JS (po jednostkach UTF-16) = pythonowe `sorted()` dla
  // napisów z podstawowej płaszczyzny Unicode.
  const rest = [...have].filter((c) => !used.has(c)).sort()
  if (rest.length) out.push(['Inne', rest])
  return out
}

// --------------------------------------------------------------------------
// Etapy nauki
// --------------------------------------------------------------------------
// Baza jest podzielona na dwa etapy, żeby nie zasypywać początkującego
// słownictwem specjalistycznym.
//
// Etap I  (fundament, ok. 3000 haseł): cały A2 i B1 + hasła B2 z kategorii
//         opisujących konkretne życie codzienne (niżej).
// Etap II (rozszerzenie): reszta B2 — słownictwo specjalistyczne (praca,
//         biznes, prawo, nauka, polityka, kultura) — oraz cały C1.
//
// Podział jest zapisany w polu `stage` każdego hasła, a `wordStage()` służy
// jako reguła zapasowa dla haseł bez tego pola.
export const STAGE1 = 1
export const STAGE2 = 2
export const STAGES = [STAGE1, STAGE2] as const
export type Stage = (typeof STAGES)[number]

export const STAGE_LABELS: Readonly<Record<Stage, string>> = {
  1: 'Etap I - podstawy',
  2: 'Etap II - rozszerzenie',
}

/** Próg, po którym aplikacja sugeruje przejście do etapu II (udział opanowanych). */
export const STAGE_MASTERED_PCT = 80

export const STAGE1_B2_CATS: ReadonlySet<string> = new Set([
  'daily',
  'home',
  'food',
  'cooking',
  'restaurant',
  'family',
  'body',
  'health',
  'clothing',
  'shopping',
  'travel',
  'transport',
  'weather',
])

export function stageLabel(stage: number): string {
  const s = stage || STAGE1
  return s === STAGE1 || s === STAGE2 ? STAGE_LABELS[s] : `Etap ${stage}`
}

interface StageInput {
  stage?: unknown
  level?: string
  cat?: string
}

/** Etap hasła. Pole `stage` ma pierwszeństwo, inaczej liczymy z reguły. */
export function wordStage(w: StageInput): Stage {
  const st = w.stage
  if (st === STAGE1 || st === STAGE2) return st
  // Pythonowe `int(st)`: liczba → obcięcie, napis z liczbą całkowitą → liczba.
  let asInt: number | null = null
  if (typeof st === 'number' && Number.isFinite(st)) asInt = Math.trunc(st)
  else if (typeof st === 'string' && /^\s*[+-]?\d+\s*$/.test(st)) asInt = Number(st)
  if (asInt === STAGE1 || asInt === STAGE2) return asInt

  const level = w.level ?? DEFAULT_LEVEL
  if (level === 'A2' || level === 'B1') return STAGE1
  if (level === 'B2' && w.cat !== undefined && STAGE1_B2_CATS.has(w.cat)) return STAGE1
  return STAGE2
}

export interface StageStat {
  total: number
  learned: number
  seen: number
  pct: number
}

/**
 * Postęp w obu etapach: ile haseł, ile opanowanych, ile procent.
 *
 * Używane na ekranie głównym do podpowiedzi „możesz przejść do etapu II”.
 */
export function stageStats(
  words: ReadonlyArray<StageInput & { id: string }>,
  progress: Progress,
): Record<Stage, StageStat> {
  const stat = (stage: Stage): StageStat => {
    const pool = words.filter((w) => wordStage(w) === stage)
    const learned = pool.filter((w) => isLearned(progress, w.id)).length
    const seenN = pool.filter((w) => seen(progress, w.id)).length
    return {
      total: pool.length,
      learned,
      seen: seenN,
      pct: pool.length ? pyRound((100.0 * learned) / pool.length) : 0,
    }
  }
  return { 1: stat(STAGE1), 2: stat(STAGE2) }
}

/** Czy etap można uznać za opanowany (≥ `STAGE_MASTERED_PCT` haseł). */
export function stageMastered(
  words: ReadonlyArray<StageInput & { id: string }>,
  progress: Progress,
  stage: Stage = STAGE1,
): boolean {
  return stageStats(words, progress)[stage].pct >= STAGE_MASTERED_PCT
}

// --------------------------------------------------------------------------
// Identyfikator i przygotowanie hasła
// --------------------------------------------------------------------------
export function wordId(w: { cat: string; pos?: string; en: string }): string {
  return `${w.cat}:${w.pos ?? 'noun'}:${w.en.toLowerCase()}`
}

/** Uzupełnia hasło o pola pomocnicze: id, poziom, etap (odpowiednik `core._prep`). */
export function prepWord(raw: RawWord): Word {
  const level = raw.level || DEFAULT_LEVEL
  const base = { ...raw, level }
  return {
    id: wordId(raw),
    en: raw.en,
    pl: Array.isArray(raw.pl) ? raw.pl : [],
    pos: raw.pos,
    cat: raw.cat,
    example: raw.example ?? '',
    example_pl: raw.example_pl ?? '',
    level,
    // Każde słowo w pamięci ma `stage` — filtr etapu nigdy nie zgubi hasła.
    stage: wordStage(base),
  }
}

/**
 * Baza słówek w pamięci (odpowiednik `core.load_words` bez warstwy edycji
 * użytkownika — edytor bazy to kolejny etap prac). Duplikaty identyfikatorów
 * są pomijane: zostaje pierwsze wystąpienie.
 */
export function prepWords(raw: readonly RawWord[]): Word[] {
  const out: Word[] = []
  const seenIds = new Set<string>()
  for (const r of raw) {
    const w = prepWord(r)
    if (seenIds.has(w.id)) continue
    seenIds.add(w.id)
    out.push(w)
  }
  return out
}

export interface PoolFilter {
  /** `'all'` albo nazwa kategorii. */
  category: string
  /** `'all'` albo poziom. */
  level: string
  /** `'all'`, `'1'` albo `'2'`. */
  stage: string
}

/** Słowa z bieżącego wyboru: etap / kategoria / poziom (odpowiednik `App._pool`). */
export function filterPool<W extends { cat: string; level?: string; stage?: unknown }>(
  words: readonly W[],
  filter: PoolFilter,
): W[] {
  const { category, level, stage } = filter
  return words.filter((w) => {
    if (category !== 'all' && w.cat !== category) return false
    if (level !== 'all' && (w.level ?? DEFAULT_LEVEL) !== level) return false
    if (stage !== 'all' && wordStage(w) !== Number(stage)) return false
    return true
  })
}
