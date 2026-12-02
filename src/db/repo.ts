/**
 * Odczyt i zapis danych nauki.
 *
 * Aplikacja trzyma postęp w pamięci (mapa, jak słownik w wersji okienkowej),
 * a tutaj zapisuje pojedyncze zmiany: po każdej odpowiedzi jeden wiersz
 * postępu i jeden wiersz aktywności. Nie ma zapisu „całego pliku”, więc
 * zamknięcie karty zaraz po odpowiedzi niczego nie gubi.
 */
import {
  sanitizeTextResult,
  sanitizeUserText,
  sortUserTexts,
  type ReadingText,
  type TextResult,
  type TextsProgress,
} from '@/domain/reading'
import { sanitizeState } from '@/domain/transfer'
import type { Activity, Progress, WordState } from '@/domain/types'
import type { FiszkiDb, ProgressRow } from './db'

const SETTINGS_KEY = 'settings'
const RESET_BACKUP_KEY = 'reset_backup'

/**
 * Postęp słówek sprzed „Zresetuj postęp słówek” — odpowiednik pliku
 * `progress.json.przed-resetem` z wersji okienkowej. Leży w tabeli `kv`.
 */
export interface ResetBackup {
  /** Dzień resetu, `RRRR-MM-DD`. */
  saved: string
  /** Postęp w kształcie `progress.json`. */
  progress: Record<string, WordState>
}

export interface StoredData {
  progress: Progress
  /** Postęp ćwiczeń gramatycznych. */
  grammar: Progress
  activity: Activity
  /** Zapisane ustawienia w surowej postaci (`null` — pierwsze uruchomienie). */
  settings: unknown
  /** Wyniki tekstów do czytania. */
  textResults: TextsProgress
  /** Teksty wklejone przez użytkownika, w kolejności dodania. */
  userTexts: ReadingText[]
  /** Kopia postępu sprzed ostatniego resetu (`null`, gdy resetu nie było). */
  resetBackup: ResetBackup | null
}

function toResetBackup(value: unknown): ResetBackup | null {
  if (typeof value !== 'object' || value === null) return null
  const { saved, progress } = value as Record<string, unknown>
  if (typeof progress !== 'object' || progress === null || Array.isArray(progress)) return null
  return {
    saved: typeof saved === 'string' ? saved : '',
    progress: progress as Record<string, WordState>,
  }
}

function toRow(id: string, state: WordState): ProgressRow {
  return { ...state, id }
}

function toProgress(rows: readonly ProgressRow[]): Progress {
  const progress: Progress = new Map()
  for (const row of rows) {
    const { id, ...rest } = row
    // Ten sam filtr co przy imporcie pliku: wiersz zapisany przez starszą
    // wersję albo uszkodzony nie może wywrócić logiki.
    const state = sanitizeState(rest)
    if (state) progress.set(id, state)
  }
  return progress
}

export async function loadAll(db: FiszkiDb): Promise<StoredData> {
  const [rows, grammarRows, days, settings, resultRows, textRows, reset] = await Promise.all([
    db.progress.toArray(),
    db.grammar.toArray(),
    db.activity.toArray(),
    db.kv.get(SETTINGS_KEY),
    db.textResults.toArray(),
    db.userTexts.toArray(),
    db.kv.get(RESET_BACKUP_KEY),
  ])
  const textResults: TextsProgress = new Map()
  for (const { id, ...rest } of resultRows) {
    const result = sanitizeTextResult(rest)
    if (result) textResults.set(id, result)
  }
  const userTexts = textRows
    .map((row) => sanitizeUserText(row))
    .filter((text): text is ReadingText => text !== null)
  const activity: Activity = new Map()
  for (const day of days) {
    if (typeof day.count === 'number' && day.count > 0) activity.set(day.date, day.count)
  }
  return {
    progress: toProgress(rows),
    grammar: toProgress(grammarRows),
    activity,
    settings: settings?.value ?? null,
    textResults,
    userTexts: sortUserTexts(userTexts),
    resetBackup: toResetBackup(reset?.value),
  }
}

/**
 * Zeruje postęp słówek, zostawiając jego kopię — jedna transakcja: albo jest
 * kopia i pusty postęp, albo nic się nie zmieniło.
 */
export async function resetProgress(db: FiszkiDb, backup: ResetBackup): Promise<void> {
  await db.transaction('rw', db.progress, db.kv, async () => {
    await db.kv.put({ key: RESET_BACKUP_KEY, value: backup })
    await db.progress.clear()
  })
}

/** Zapisuje przywrócony postęp i usuwa zużytą kopię sprzed resetu. */
export async function restoreProgress(db: FiszkiDb, progress: Progress): Promise<void> {
  await db.transaction('rw', db.progress, db.kv, async () => {
    await db.progress.clear()
    await db.progress.bulkPut([...progress].map(([wid, state]) => toRow(wid, state)))
    await db.kv.delete(RESET_BACKUP_KEY)
  })
}

/** Zapisuje stan jednego słowa; `undefined` usuwa wpis (słowo znów jest nowe). */
export async function saveWordState(
  db: FiszkiDb,
  wid: string,
  state: WordState | undefined,
): Promise<void> {
  if (state === undefined) await db.progress.delete(wid)
  else await db.progress.put(toRow(wid, state))
}

/** Zapisuje stan jednego ćwiczenia gramatycznego. */
export async function saveGrammarState(
  db: FiszkiDb,
  exerciseId: string,
  state: WordState,
): Promise<void> {
  await db.grammar.put(toRow(exerciseId, state))
}

/** Zapisuje wynik jednego tekstu do czytania. */
export async function saveTextResult(db: FiszkiDb, textId: string, result: TextResult): Promise<void> {
  await db.textResults.put({ ...result, id: textId })
}

export async function saveUserText(db: FiszkiDb, text: ReadingText): Promise<void> {
  await db.userTexts.put({ ...text })
}

/** Usuwa własny tekst razem z jego wynikiem — inaczej odziedziczyłby go kolejny. */
export async function deleteUserText(db: FiszkiDb, textId: string): Promise<void> {
  await db.transaction('rw', db.userTexts, db.textResults, async () => {
    await db.userTexts.delete(textId)
    await db.textResults.delete(textId)
  })
}

export async function saveActivityDay(db: FiszkiDb, date: string, count: number): Promise<void> {
  await db.activity.put({ date, count })
}

export async function saveSettings(db: FiszkiDb, settings: object): Promise<void> {
  await db.kv.put({ key: SETTINGS_KEY, value: { ...settings } })
}

/**
 * Podmienia postęp i aktywność (import pliku) w jednej transakcji: albo
 * wchodzi wszystko, albo nic — przerwany import nie zostawia połowy.
 * Postęp gramatyki, czytanki i ustawienia są podmieniane tylko wtedy, gdy
 * zostały podane.
 */
export async function replaceAll(
  db: FiszkiDb,
  data: {
    progress: Progress
    activity: Activity
    grammar?: Progress
    settings?: object
    reading?: { results: TextsProgress; userTexts: readonly ReadingText[] }
  },
): Promise<void> {
  const tables = [db.progress, db.grammar, db.activity, db.kv, db.textResults, db.userTexts]
  await db.transaction('rw', tables, async () => {
    await db.progress.clear()
    await db.progress.bulkPut([...data.progress].map(([wid, state]) => toRow(wid, state)))
    if (data.grammar) {
      await db.grammar.clear()
      await db.grammar.bulkPut([...data.grammar].map(([id, state]) => toRow(id, state)))
    }
    await db.activity.clear()
    await db.activity.bulkPut([...data.activity].map(([date, count]) => ({ date, count })))
    if (data.settings) await db.kv.put({ key: SETTINGS_KEY, value: { ...data.settings } })
    if (data.reading) {
      await db.textResults.clear()
      await db.textResults.bulkPut(
        [...data.reading.results].map(([id, result]) => ({ ...result, id })),
      )
      await db.userTexts.clear()
      await db.userTexts.bulkPut(data.reading.userTexts.map((text) => ({ ...text })))
    }
  })
}
