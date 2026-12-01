/**
 * Odczyt i zapis danych nauki.
 *
 * Aplikacja trzyma postęp w pamięci (mapa, jak słownik w wersji okienkowej),
 * a tutaj zapisuje pojedyncze zmiany: po każdej odpowiedzi jeden wiersz
 * postępu i jeden wiersz aktywności. Nie ma zapisu „całego pliku”, więc
 * zamknięcie karty zaraz po odpowiedzi niczego nie gubi.
 */
import { sanitizeState } from '@/domain/transfer'
import type { Activity, Progress, WordState } from '@/domain/types'
import type { FiszkiDb, ProgressRow } from './db'

const SETTINGS_KEY = 'settings'

export interface StoredData {
  progress: Progress
  activity: Activity
  /** Zapisane ustawienia w surowej postaci (`null` — pierwsze uruchomienie). */
  settings: unknown
}

function toRow(wid: string, state: WordState): ProgressRow {
  return { ...state, id: wid }
}

export async function loadAll(db: FiszkiDb): Promise<StoredData> {
  const [rows, days, settings] = await Promise.all([
    db.progress.toArray(),
    db.activity.toArray(),
    db.kv.get(SETTINGS_KEY),
  ])
  const progress: Progress = new Map()
  for (const row of rows) {
    const { id, ...rest } = row
    // Ten sam filtr co przy imporcie pliku: wiersz zapisany przez starszą
    // wersję albo uszkodzony nie może wywrócić logiki.
    const state = sanitizeState(rest)
    if (state) progress.set(id, state)
  }
  const activity: Activity = new Map()
  for (const day of days) {
    if (typeof day.count === 'number' && day.count > 0) activity.set(day.date, day.count)
  }
  return { progress, activity, settings: settings?.value ?? null }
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

export async function saveActivityDay(db: FiszkiDb, date: string, count: number): Promise<void> {
  await db.activity.put({ date, count })
}

export async function saveSettings(db: FiszkiDb, settings: object): Promise<void> {
  await db.kv.put({ key: SETTINGS_KEY, value: { ...settings } })
}

/**
 * Podmienia cały postęp i aktywność (import pliku) w jednej transakcji:
 * albo wchodzi wszystko, albo nic — przerwany import nie zostawia połowy.
 */
export async function replaceAll(
  db: FiszkiDb,
  data: { progress: Progress; activity: Activity; settings?: object },
): Promise<void> {
  await db.transaction('rw', db.progress, db.activity, db.kv, async () => {
    await db.progress.clear()
    await db.progress.bulkPut([...data.progress].map(([wid, state]) => toRow(wid, state)))
    await db.activity.clear()
    await db.activity.bulkPut([...data.activity].map(([date, count]) => ({ date, count })))
    if (data.settings) await db.kv.put({ key: SETTINGS_KEY, value: { ...data.settings } })
  })
}
