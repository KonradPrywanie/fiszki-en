/**
 * Baza w przeglądarce (IndexedDB przez Dexie).
 *
 * Trzy tabele — odpowiedniki trzech plików wersji okienkowej:
 *
 *   progress  ← progress.json   wiersz = stan jednego słowa (te same pola:
 *                               ivl, rep, ef, due, last, first, known,
 *                               correct, wrong) + `id` hasła jako klucz
 *   activity  ← activity.json   wiersz = dzień i liczba odpowiedzi
 *   kv        ← settings.json   ustawienia pod kluczem `settings`
 *
 * ZMIANA STRUKTURY = NOWA WERSJA. Każda zmiana tabel lub indeksów wymaga
 * nowego bloku `.version(n).stores(...)` (z `.upgrade()` gdy trzeba przepisać
 * dane) — nigdy edycji wersji już wydanej. Aktualizacja aplikacji nie usuwa
 * danych, ale źle zrobiona migracja mogłaby.
 */
import Dexie, { type Table } from 'dexie'
import type { WordState } from '@/domain/types'

export interface ProgressRow extends WordState {
  /** Identyfikator hasła: `kategoria:część_mowy:słowo`. */
  id: string
}

export interface ActivityRow {
  /** Dzień `RRRR-MM-DD`. */
  date: string
  count: number
}

export interface KvRow {
  key: string
  value: unknown
}

export class FiszkiDb extends Dexie {
  progress!: Table<ProgressRow, string>
  activity!: Table<ActivityRow, string>
  kv!: Table<KvRow, string>

  constructor(name = 'fiszki-en') {
    super(name)
    this.version(1).stores({
      progress: 'id',
      activity: 'date',
      kv: 'key',
    })
  }
}

export const db = new FiszkiDb()
