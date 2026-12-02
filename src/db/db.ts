/**
 * Baza w przeglądarce (IndexedDB przez Dexie).
 *
 * Sześć tabel — odpowiedniki plików wersji okienkowej:
 *
 *   progress  ← progress.json          wiersz = stan jednego słowa (te same
 *                                      pola: ivl, rep, ef, due, last, first,
 *                                      known, correct, wrong) + `id` hasła
 *   grammar   ← grammar_progress.json  to samo dla ćwiczeń gramatycznych;
 *                                      `id` = `temat#numer`
 *   activity  ← activity.json          wiersz = dzień i liczba odpowiedzi
 *   kv        ← settings.json          ustawienia pod kluczem `settings`;
 *                                      pod kluczem `reset_backup` postęp słówek
 *                                      sprzed resetu (odpowiednik pliku
 *                                      `progress.json.przed-resetem`)
 *   textResults ← texts_progress.json  wynik jednego tekstu do czytania:
 *                                      ile razy, najlepszy wynik, ile luk
 *   userTexts ← user_texts.json        teksty wklejone przez użytkownika
 *
 * ZMIANA STRUKTURY = NOWA WERSJA. Każda zmiana tabel lub indeksów wymaga
 * nowego bloku `.version(n).stores(...)` (z `.upgrade()` gdy trzeba przepisać
 * dane) — nigdy edycji wersji już wydanej. Aktualizacja aplikacji nie usuwa
 * danych, ale źle zrobiona migracja mogłaby.
 */
import Dexie, { type Table } from 'dexie'
import type { ReadingText, TextResult } from '@/domain/reading'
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

export interface TextResultRow extends TextResult {
  /** Identyfikator tekstu. */
  id: string
}

export interface KvRow {
  key: string
  value: unknown
}

export class FiszkiDb extends Dexie {
  progress!: Table<ProgressRow, string>
  grammar!: Table<ProgressRow, string>
  activity!: Table<ActivityRow, string>
  kv!: Table<KvRow, string>
  textResults!: Table<TextResultRow, string>
  userTexts!: Table<ReadingText, string>

  constructor(name = 'fiszki-en') {
    super(name)
    // Wersja 1 (2026-12-01, etap 1): słówka, aktywność, ustawienia.
    this.version(1).stores({
      progress: 'id',
      activity: 'date',
      kv: 'key',
    })
    // Wersja 2: postęp ćwiczeń gramatycznych (tryb „Wszystko + gramatyka”).
    // Wymieniamy tylko nową tabelę — pozostałe Dexie przenosi bez zmian,
    // razem z danymi z wersji 1.
    this.version(2).stores({
      grammar: 'id',
    })
    // Wersja 3: czytanki — wyniki tekstów i teksty wklejone przez użytkownika.
    this.version(3).stores({
      textResults: 'id',
      userTexts: 'id',
    })
  }
}

export const db = new FiszkiDb()
