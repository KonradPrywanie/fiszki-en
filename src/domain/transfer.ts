/**
 * Przenoszenie postępu plikiem: kopia zapasowa aplikacji i import plików
 * z wersji okienkowej (`progress.json`, `grammar_progress.json`,
 * `activity.json`, `texts_progress.json`, `user_texts.json`).
 *
 * Dane żyją tylko w przeglądarce — telefon i komputer nie widzą nawzajem
 * swojego postępu. Plik jest jedyną drogą między urządzeniami, więc import
 * musi przeżyć wszystko, co użytkownik mu poda: stary format, uszkodzony wpis,
 * plik z innego programu. Tu nic nie dotyka bazy ani plików — sama zamiana
 * danych; zapis robi warstwa aplikacji.
 */
import { isIsoDate } from './dates'
import { pyFloat, pyInt } from './pyround'
import {
  textsProgressFromJson,
  textsProgressToJson,
  userTextsFromJson,
  type ReadingText,
  type TextResult,
  type TextsProgress,
} from './reading'
import { SM2_DEFAULT_EF, SM2_MAX_EF, SM2_MAX_IVL, SM2_MIN_EF, pruneProgress } from './sm2'
import type { Activity, Progress, WordState } from './types'

export const BACKUP_APP = 'fiszki-en-pwa'
export const BACKUP_FORMAT = 1

/** Kopia zapasowa. Pole `progress` ma ten sam kształt co `progress.json` wersji okienkowej. */
export interface BackupFile {
  app: typeof BACKUP_APP
  format: number
  /** Chwila eksportu (ISO 8601). */
  exported: string
  progress: Record<string, WordState>
  /** Postęp ćwiczeń gramatycznych — kształt `grammar_progress.json` wersji okienkowej. */
  grammar_progress: Record<string, WordState>
  activity: Record<string, number>
  settings: Record<string, unknown>
  /** Wyniki czytanek — kształt `texts_progress.json` wersji okienkowej. */
  texts_progress: Record<string, TextResult>
  /** Własne teksty do czytania — kształt `user_texts.json` wersji okienkowej. */
  user_texts: ReadingText[]
}

/** Błąd importu z komunikatem gotowym do pokazania użytkownikowi. */
export class ImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ImportError'
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}

/**
 * Wpis postępu doprowadzony do pełnego, poprawnego kształtu albo `null`,
 * gdy to w ogóle nie jest wpis.
 *
 * Braki uzupełniamy tym, co i tak przyjęłaby logika (`peekState`): interwał 0,
 * EF 2,5, brak terminu = do powtórki. Uszkodzona data znaczy to samo co jej
 * brak. Nieznane pola (np. `box` z dawnego Leitnera) odpadają.
 */
export function sanitizeState(raw: unknown): WordState | null {
  if (!isPlainObject(raw)) return null
  const out: WordState = {
    last: isIsoDate(raw.last) ? raw.last : null,
    correct: Math.max(0, pyInt(raw.correct, 0)),
    wrong: Math.max(0, pyInt(raw.wrong, 0)),
    ivl: clamp(pyInt(raw.ivl, 0), 0, SM2_MAX_IVL),
    rep: Math.max(0, pyInt(raw.rep, 0)),
    ef: clamp(pyFloat(raw.ef, SM2_DEFAULT_EF), SM2_MIN_EF, SM2_MAX_EF),
    due: isIsoDate(raw.due) ? raw.due : null,
  }
  if (isIsoDate(raw.first)) out.first = raw.first
  if (isIsoDate(raw.known)) out.known = raw.known
  return out
}

/** Postęp ze słownika z pliku. Zwraca też liczbę wpisów, których nie dało się odczytać. */
export function progressFromJson(data: unknown): { progress: Progress; skipped: number } {
  const progress: Progress = new Map()
  let skipped = 0
  if (!isPlainObject(data)) return { progress, skipped }
  for (const [wid, raw] of Object.entries(data)) {
    const state = sanitizeState(raw)
    if (state === null || wid === '') skipped++
    else progress.set(wid, state)
  }
  return { progress: pruneProgress(progress), skipped }
}

export function progressToJson(progress: Progress): Record<string, WordState> {
  return Object.fromEntries(pruneProgress(progress))
}

export function activityFromJson(data: unknown): Activity {
  const activity: Activity = new Map()
  if (!isPlainObject(data)) return activity
  for (const [day, raw] of Object.entries(data)) {
    if (!isIsoDate(day)) continue
    const n = pyInt(raw, 0)
    if (n > 0) activity.set(day, n)
  }
  return activity
}

export function activityToJson(activity: Activity): Record<string, number> {
  return Object.fromEntries([...activity.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
}

export function buildBackup(
  progress: Progress,
  activity: Activity,
  settings: object,
  exportedAt: Date,
  grammarProgress: Progress = new Map(),
  reading: { results: TextsProgress; userTexts: readonly ReadingText[] } = {
    results: new Map(),
    userTexts: [],
  },
): BackupFile {
  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    exported: exportedAt.toISOString(),
    progress: progressToJson(progress),
    grammar_progress: progressToJson(grammarProgress),
    activity: activityToJson(activity),
    settings: { ...settings },
    texts_progress: textsProgressToJson(reading.results),
    user_texts: reading.userTexts.map((t) => ({ ...t })),
  }
}

export type ImportKind =
  | 'backup'
  | 'desktop-progress'
  | 'desktop-grammar'
  | 'desktop-activity'
  | 'desktop-texts'
  | 'desktop-user-texts'

/** Klucz postępu gramatyki: `temat#numer` (klucz słówka to `kategoria:część_mowy:słowo`). */
const GRAMMAR_ID_RE = /^[^:]+#\d+$/

export interface ImportPayload {
  kind: ImportKind
  /** Postęp słówek z pliku (`null`, gdy plik go nie zawiera). */
  progress: Progress | null
  /** Postęp ćwiczeń gramatycznych z pliku (`null`, gdy plik go nie zawiera). */
  grammar: Progress | null
  activity: Activity | null
  settings: Record<string, unknown> | null
  /** Wyniki czytanek z pliku (`null`, gdy plik ich nie zawiera). */
  texts: TextsProgress | null
  /** Własne teksty do czytania z pliku (`null`, gdy plik ich nie zawiera). */
  userTexts: ReadingText[] | null
  /** Ile wpisów postępu pominięto jako nieczytelne. */
  skipped: number
}

const NOTHING = {
  progress: null,
  grammar: null,
  activity: null,
  settings: null,
  texts: null,
  userTexts: null,
  skipped: 0,
} as const

/** Wpis wyniku czytanki ma licznik podejść i nie ma pól harmonogramu powtórek. */
function looksLikeTextResult(value: unknown): boolean {
  return isPlainObject(value) && 'done' in value && !('ivl' in value) && !('ef' in value)
}

/**
 * Rozpoznaje i czyta plik: kopię tej aplikacji albo jeden z plików danych
 * wersji okienkowej (rozpoznawany po zawartości). Rzuca `ImportError` z polskim
 * komunikatem, gdy pliku nie da się użyć — nigdy nie zwraca „pustego sukcesu”.
 */
export function parseImportFile(text: string): ImportPayload {
  let data: unknown
  try {
    // Notatnik Windows zapisuje UTF-8 ze znacznikiem BOM, którego JSON.parse nie lubi.
    data = JSON.parse(text.replace(/^﻿/, ''))
  } catch {
    throw new ImportError('Tego pliku nie da się odczytać — to nie jest poprawny JSON.')
  }
  // `user_texts.json` wersji okienkowej to lista tekstów.
  if (Array.isArray(data)) {
    const userTexts = userTextsFromJson(data)
    if (userTexts.length === 0) {
      throw new ImportError('To nie jest plik postępu Fiszek EN.')
    }
    return { ...NOTHING, kind: 'desktop-user-texts', userTexts }
  }
  if (!isPlainObject(data)) {
    throw new ImportError('To nie jest plik postępu Fiszek EN.')
  }

  if (data.app === BACKUP_APP) {
    if (pyInt(data.format, 0) > BACKUP_FORMAT) {
      throw new ImportError(
        'Ta kopia pochodzi z nowszej wersji aplikacji. Odśwież aplikację i spróbuj ponownie.',
      )
    }
    const { progress, skipped } = progressFromJson(data.progress)
    // Kopie sprzed dodania gramatyki nie mają tego pola — wtedy postępu
    // gramatyki import nie rusza (zamiast go zerować).
    const grammar = isPlainObject(data.grammar_progress)
      ? progressFromJson(data.grammar_progress)
      : null
    return {
      kind: 'backup',
      progress,
      grammar: grammar ? grammar.progress : null,
      activity: activityFromJson(data.activity),
      settings: isPlainObject(data.settings) ? data.settings : null,
      // Kopie sprzed dodania czytanek nie mają tych pól — wtedy import
      // czytanek nie rusza.
      texts: isPlainObject(data.texts_progress) ? textsProgressFromJson(data.texts_progress) : null,
      userTexts: Array.isArray(data.user_texts) ? userTextsFromJson(data.user_texts) : null,
      skipped: skipped + (grammar ? grammar.skipped : 0),
    }
  }

  const values = Object.values(data)
  if (values.length === 0) {
    throw new ImportError(
      'Plik jest pusty — nie ma w nim żadnego postępu. Postęp wersji okienkowej leży w ' +
        '%LOCALAPPDATA%\\FiszkiEN\\progress.json.',
    )
  }
  if (values.every((v) => typeof v === 'number') && Object.keys(data).every(isIsoDate)) {
    return { ...NOTHING, kind: 'desktop-activity', activity: activityFromJson(data) }
  }
  if (values.every(looksLikeTextResult)) {
    const texts = textsProgressFromJson(data)
    if (texts.size === 0) {
      throw new ImportError('W pliku nie ma żadnego wyniku czytanki.')
    }
    return { ...NOTHING, kind: 'desktop-texts', texts }
  }
  if (values.some(isPlainObject)) {
    const { progress, skipped } = progressFromJson(data)
    if (progress.size === 0) {
      throw new ImportError('W pliku nie ma żadnego słowa z zapisaną historią nauki.')
    }
    // `progress.json` i `grammar_progress.json` mają ten sam kształt; różnią
    // się kluczami. Rozstrzyga większość kluczy.
    const grammarKeys = [...progress.keys()].filter((key) => GRAMMAR_ID_RE.test(key)).length
    if (grammarKeys * 2 > progress.size) {
      return { ...NOTHING, kind: 'desktop-grammar', grammar: progress, skipped }
    }
    return { ...NOTHING, kind: 'desktop-progress', progress, skipped }
  }
  throw new ImportError('To nie jest plik postępu Fiszek EN.')
}

function answers(st: WordState): number {
  return pyInt(st.correct, 0) + pyInt(st.wrong, 0)
}

export interface MergeResult {
  progress: Progress
  /** Słowa, których na tym urządzeniu nie było. */
  added: number
  /** Słowa, dla których plik miał nowszy stan. */
  updated: number
  /** Słowa, dla których zostaje stan z tego urządzenia. */
  kept: number
}

/**
 * Scala postęp z pliku z postępem urządzenia: dla każdego słowa wygrywa stan
 * z późniejszą datą ostatniej odpowiedzi, a przy tej samej dacie — ten, który
 * ma więcej odpowiedzi. Scalenie nigdy nie cofa nauki, więc ten sam plik można
 * wczytać dwa razy albo przenosić postęp w obie strony.
 */
export function mergeProgress(current: Progress, incoming: Progress): MergeResult {
  const progress: Progress = new Map(current)
  let added = 0
  let updated = 0
  let kept = 0
  for (const [wid, theirs] of incoming) {
    const mine = current.get(wid)
    if (!mine) {
      progress.set(wid, theirs)
      added++
      continue
    }
    const a = mine.last ?? ''
    const b = theirs.last ?? ''
    if (b > a || (b === a && answers(theirs) > answers(mine))) {
      progress.set(wid, theirs)
      updated++
    } else {
      kept++
    }
  }
  return { progress, added, updated, kept }
}

/** Scala dzienniki aktywności: dla każdego dnia większa z dwóch liczb. */
export function mergeActivity(current: Activity, incoming: Activity): Activity {
  const out: Activity = new Map(current)
  for (const [day, n] of incoming) out.set(day, Math.max(out.get(day) ?? 0, n))
  return out
}

/**
 * Dziennik aktywności odtworzony z postępu — po jednej odpowiedzi na słowo
 * w dniu jego ostatniej powtórki. Wersja okienkowa robi to samo przy
 * pierwszym uruchomieniu, gdy `activity.json` jeszcze nie istnieje.
 */
export function seedActivityFromProgress(progress: Progress): Activity {
  const activity: Activity = new Map()
  for (const st of progress.values()) {
    if (st.last && isIsoDate(st.last)) activity.set(st.last, (activity.get(st.last) ?? 0) + 1)
  }
  return activity
}
