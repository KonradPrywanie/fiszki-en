/**
 * Kopia zapasowa i import plików z wersji okienkowej.
 *
 * Odpowiednik testów TestOchronaPlikowDanych / „odczyt uszkodzonego pliku nie
 * wybucha” z `test_core.py`: zły plik nie może ani wywrócić aplikacji, ani
 * po cichu nadpisać postępu.
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_SETTINGS,
  MODE_CHOICES,
  clampSettings,
  usesDirection,
  usesGapOptions,
} from './settings'
import { isDue, isLearned, recordAnswer, seen } from './sm2'
import {
  BACKUP_APP,
  ImportError,
  buildBackup,
  mergeActivity,
  mergeProgress,
  parseImportFile,
  progressFromJson,
  sanitizeState,
  seedActivityFromProgress,
} from './transfer'
import type { ReadingText, TextsProgress } from './reading'
import type { Activity } from './types'
import { TODAY, iso, plain, prog, st } from '@/test/helpers'

/** Tak wygląda `progress.json` zapisany przez wersję okienkową 1.8.0. */
const DESKTOP_PROGRESS = {
  'business:noun:invoice': {
    last: '2026-03-10', correct: 3, wrong: 1, ivl: 15, rep: 3, ef: 2.36, due: '2026-03-25',
    first: '2026-02-20',
  },
  'daily:noun:spoon': {
    last: '2026-03-15', correct: 0, wrong: 0, ivl: 47, rep: 3, ef: 2.5, due: '2026-05-01',
    known: '2026-03-15',
  },
  'travel:noun:luggage': {
    last: '2026-03-16', correct: 1, wrong: 2, ivl: 0, rep: 0, ef: 1.86, due: '2026-03-16',
    first: '2026-03-01',
  },
}

describe('import progress.json z wersji okienkowej', () => {
  it('czyta plik w kształcie zapisywanym przez wersję okienkową bez zmiany pól', () => {
    const payload = parseImportFile(JSON.stringify(DESKTOP_PROGRESS, null, 2))
    expect(payload.kind).toBe('desktop-progress')
    expect(payload.skipped).toBe(0)
    expect(plain(payload.progress ?? prog())).toEqual(DESKTOP_PROGRESS)
  })

  it('po imporcie logika widzi to samo co wersja okienkowa', () => {
    const { progress } = progressFromJson(DESKTOP_PROGRESS)
    expect(isLearned(progress, 'daily:noun:spoon')).toBe(true)
    expect(isDue(progress, 'travel:noun:luggage', TODAY)).toBe(true)
    expect(isDue(progress, 'business:noun:invoice', TODAY)).toBe(false)
    recordAnswer(progress, 'business:noun:invoice', 'good', '2026-03-25')
    // „Dobrze” przy obniżonym EF: 2.36 + 0.05 = 2.41, a round(15 * 2.41) = 36.
    expect(st(progress, 'business:noun:invoice').ef).toBe(2.41)
    expect(st(progress, 'business:noun:invoice').ivl).toBe(36)
    expect(st(progress, 'business:noun:invoice').first).toBe('2026-02-20')
  })

  it('stary wpis z czasów Leitnera (box, bez pól SM-2) wchodzi jako słowo do powtórki', () => {
    const { progress, skipped } = progressFromJson({
      legacy: { box: 3, last: '2025-11-02', correct: 2, wrong: 1 },
    })
    expect(skipped).toBe(0)
    expect(st(progress, 'legacy')).toEqual({
      last: '2025-11-02', correct: 2, wrong: 1, ivl: 0, rep: 0, ef: 2.5, due: null,
    })
    expect(seen(progress, 'legacy')).toBe(true)
    expect(isDue(progress, 'legacy', TODAY)).toBe(true)
  })

  it('wpisy bez historii są pomijane, śmieci liczone osobno', () => {
    const { progress, skipped } = progressFromJson({
      pusty: { last: null, correct: 0, wrong: 0, ivl: 0, rep: 0, ef: 2.5, due: null },
      smiec: 'napis',
      lista: [1, 2],
      realny: { last: '2026-03-01', correct: 1, wrong: 0, ivl: 1, rep: 1, ef: 2.5, due: '2026-03-02' },
    })
    expect([...progress.keys()]).toEqual(['realny'])
    expect(skipped).toBe(2)
  })

  it('uszkodzone wartości wracają do bezpiecznych, zamiast psuć liczenie', () => {
    expect(
      sanitizeState({
        last: '2026-02-30', correct: -3, wrong: '2', ivl: 9000, rep: 'x', ef: 'NaN',
        due: 'byle-co', first: 20260301, known: '2026-03-01', obce: true,
      }),
    ).toEqual({
      last: null, correct: 0, wrong: 2, ivl: 365, rep: 0, ef: 2.5, due: null, known: '2026-03-01',
    })
    expect(sanitizeState({ ef: 0.4 })?.ef).toBe(1.3)
    expect(sanitizeState({ ef: 7 })?.ef).toBe(3.0)
    expect(sanitizeState(null)).toBeNull()
    expect(sanitizeState('x')).toBeNull()
  })

  it('znacznik BOM z Notatnika nie przeszkadza', () => {
    const payload = parseImportFile('﻿' + JSON.stringify(DESKTOP_PROGRESS))
    expect(payload.progress?.size).toBe(3)
  })
})

describe('pliki, których nie da się użyć', () => {
  const fails = (text: string) => {
    try {
      parseImportFile(text)
    } catch (error) {
      expect(error).toBeInstanceOf(ImportError)
      return (error as Error).message
    }
    throw new Error('import powinien się nie udać')
  }

  it('urwany zapis / nie-JSON', () => {
    expect(fails('{"w": {"ivl": 6, "rep"')).toMatch(/nie jest poprawny JSON/)
    expect(fails('{to nie jest json')).toMatch(/nie jest poprawny JSON/)
    expect(fails('')).toMatch(/nie jest poprawny JSON/)
  })

  it('zły typ danych', () => {
    expect(fails('[1, 2, 3]')).toMatch(/nie jest plik postępu/)
    expect(fails('"napis"')).toMatch(/nie jest plik postępu/)
    expect(fails('{"a": "b", "c": true}')).toMatch(/nie jest plik postępu/)
  })

  it('pusty słownik (np. progress.json z folderu projektu) — z podpowiedzią, gdzie leży właściwy', () => {
    expect(fails('{}')).toMatch(/LOCALAPPDATA/)
  })

  it('plik z samymi wpisami bez historii', () => {
    expect(fails('{"x": {"last": null, "correct": 0, "wrong": 0}}')).toMatch(/żadnego słowa/)
  })

  it('kopia z nowszej wersji formatu', () => {
    expect(fails(JSON.stringify({ app: BACKUP_APP, format: 99, progress: {} }))).toMatch(/nowszej wersji/)
  })
})

describe('kopia zapasowa aplikacji', () => {
  it('eksport i ponowny import dają te same dane', () => {
    const progress = progressFromJson(DESKTOP_PROGRESS).progress
    const activity: Activity = new Map([[iso(1), 12], [iso(0), 7]])
    const settings = { ...DEFAULT_SETTINGS, stage: 'all' as const, new_per_day: 15 }
    const file = buildBackup(progress, activity, settings, new Date('2026-03-16T18:30:00Z'))

    expect(file.app).toBe(BACKUP_APP)
    expect(file.exported).toBe('2026-03-16T18:30:00.000Z')
    // Pole `progress` kopii ma kształt progress.json wersji okienkowej.
    expect(file.progress).toEqual(DESKTOP_PROGRESS)
    expect(Object.keys(file.activity)).toEqual([iso(1), iso(0)]) // rosnąco po dacie

    const back = parseImportFile(JSON.stringify(file))
    expect(back.kind).toBe('backup')
    expect(plain(back.progress ?? prog())).toEqual(DESKTOP_PROGRESS)
    expect(Object.fromEntries(back.activity ?? [])).toEqual({ [iso(1)]: 12, [iso(0)]: 7 })
    expect(clampSettings(back.settings, ['daily'])).toEqual(settings)
  })

  it('activity.json z wersji okienkowej jest rozpoznawany osobno', () => {
    const payload = parseImportFile('{"2026-03-14": 20, "2026-03-15": 0, "2026-03-16": 5}')
    expect(payload.kind).toBe('desktop-activity')
    expect(payload.progress).toBeNull()
    expect(Object.fromEntries(payload.activity ?? [])).toEqual({ '2026-03-14': 20, '2026-03-16': 5 })
  })
})

describe('scalanie: nowszy stan wygrywa', () => {
  const state = (last: string, correct: number, ivl: number) => ({
    last, correct, wrong: 0, ivl, rep: 2, ef: 2.5, due: last,
  })

  it('nowe słowa dochodzą, nowsze nadpisują, starsze nie cofają nauki', () => {
    const mine = prog({ a: state(iso(1), 4, 15), b: state(iso(9), 2, 6), d: state(iso(2), 1, 1) })
    const theirs = prog({ a: state(iso(5), 3, 6), b: state(iso(3), 3, 15), c: state(iso(4), 1, 1) })
    const { progress, added, updated, kept } = mergeProgress(mine, theirs)
    expect([added, updated, kept]).toEqual([1, 1, 1])
    expect(st(progress, 'a').ivl).toBe(15) // mój nowszy zostaje
    expect(st(progress, 'b').ivl).toBe(15) // z pliku nowszy
    expect(progress.has('c')).toBe(true)
    expect(progress.has('d')).toBe(true)
    expect(mine.size).toBe(3) // scalanie nie zmienia danych wejściowych
  })

  it('ta sama data: wygrywa stan z większą liczbą odpowiedzi; remis zostawia mój', () => {
    const mine = prog({ a: state(iso(0), 2, 6), b: state(iso(0), 2, 6) })
    const theirs = prog({ a: state(iso(0), 3, 15), b: state(iso(0), 2, 99) })
    const { progress } = mergeProgress(mine, theirs)
    expect(st(progress, 'a').ivl).toBe(15)
    expect(st(progress, 'b').ivl).toBe(6)
  })

  it('wczytanie tego samego pliku dwa razy niczego nie zmienia', () => {
    const file = progressFromJson(DESKTOP_PROGRESS).progress
    const once = mergeProgress(prog(), file).progress
    const twice = mergeProgress(once, file)
    expect([twice.added, twice.updated, twice.kept]).toEqual([0, 0, 3])
    expect(plain(twice.progress)).toEqual(plain(once))
  })

  it('aktywność: dla każdego dnia większa liczba (bez podwajania przy powtórnym imporcie)', () => {
    const a: Activity = new Map([['2026-03-14', 10], ['2026-03-15', 3]])
    const b: Activity = new Map([['2026-03-15', 8], ['2026-03-16', 4]])
    const merged = mergeActivity(a, b)
    expect(Object.fromEntries(merged)).toEqual({ '2026-03-14': 10, '2026-03-15': 8, '2026-03-16': 4 })
    expect(Object.fromEntries(mergeActivity(merged, b))).toEqual(Object.fromEntries(merged))
  })

  it('dziennik odtworzony z postępu, gdy plik go nie zawiera', () => {
    const seeded = seedActivityFromProgress(progressFromJson(DESKTOP_PROGRESS).progress)
    expect(Object.fromEntries(seeded)).toEqual({ '2026-03-10': 1, '2026-03-15': 1, '2026-03-16': 1 })
  })
})

describe('czytanki w kopii i w plikach wersji okienkowej', () => {
  const results: TextsProgress = new Map([
    ['fleet_of_spy_drones', { done: 2, best: 80, gaps: 10, last: '2026-03-15' }],
    ['user_1', { done: 1, best: 50, gaps: 6, last: '2026-03-16' }],
  ])
  const userTexts: ReadingText[] = [
    { id: 'user_1', title: 'Mój tekst', level: 'B2', cat: 'own', source: 'user', credit: '', body: 'One two three.' },
  ]

  it('kopia zawiera wyniki tekstów i własne teksty, a import je odczytuje', () => {
    const backup = buildBackup(prog(), new Map(), DEFAULT_SETTINGS, new Date('2026-03-16T10:00:00Z'), prog(), {
      results,
      userTexts,
    })
    expect(backup.texts_progress).toEqual(Object.fromEntries(results))
    expect(backup.user_texts).toEqual(userTexts)
    const payload = parseImportFile(JSON.stringify(backup))
    expect(payload.kind).toBe('backup')
    expect(Object.fromEntries(payload.texts ?? [])).toEqual(Object.fromEntries(results))
    expect(payload.userTexts).toEqual(userTexts)
  })

  it('kopia sprzed czytanek: brak pól znaczy „nie ruszaj”, a nie „wyzeruj”', () => {
    const old = { app: BACKUP_APP, format: 1, exported: '2026-03-01T00:00:00Z', progress: DESKTOP_PROGRESS, activity: {}, settings: {} }
    const payload = parseImportFile(JSON.stringify(old))
    expect(payload.texts).toBeNull()
    expect(payload.userTexts).toBeNull()
    expect(payload.progress?.size).toBe(3)
  })

  it('texts_progress.json z wersji okienkowej jest rozpoznawany po zawartości', () => {
    const desktop = { fleet_of_spy_drones: { done: 3, best: 87, gaps: 8, last: '2026-03-12' }, user_2: { done: 1, best: 0, gaps: 5, last: '2026-03-10' } }
    const payload = parseImportFile(JSON.stringify(desktop))
    expect(payload.kind).toBe('desktop-texts')
    expect(payload.progress).toBeNull()
    expect(Object.fromEntries(payload.texts ?? [])).toEqual(desktop)
  })

  it('user_texts.json z wersji okienkowej to lista tekstów; śmieci odpadają', () => {
    const desktop = [
      { id: 'user_1', title: 'Artykuł', level: 'C1', cat: 'own', source: 'user', credit: '', body: 'Some body text.' },
      { id: 'user_2', title: '', level: 'X9', source: 'gov.uk', credit: 'podszyte', body: 'Other body.' },
      { id: 'user_3', title: 'bez treści', body: '   ' },
      'napis',
      { id: 'user_1', title: 'powtórzony identyfikator', body: 'Duplicate.' },
    ]
    const payload = parseImportFile(JSON.stringify(desktop))
    expect(payload.kind).toBe('desktop-user-texts')
    expect(payload.userTexts).toEqual([
      { id: 'user_1', title: 'Artykuł', level: 'C1', cat: 'own', source: 'user', credit: '', body: 'Some body text.' },
      // Źródło zawsze „user”, poziom spoza listy wraca do B1, pusty tytuł dostaje domyślny.
      { id: 'user_2', title: 'Mój tekst', level: 'B1', cat: 'own', source: 'user', credit: '', body: 'Other body.' },
    ])
  })

  it('lista, która nie jest listą tekstów, i pusty plik wyników dają czytelny błąd', () => {
    expect(() => parseImportFile('[1, 2, 3]')).toThrow(ImportError)
    expect(() => parseImportFile('[]')).toThrow(ImportError)
    expect(() => parseImportFile(JSON.stringify({ t: { done: 0, best: 0, gaps: 0 } }))).toThrow(/czytanki/)
  })

  it('progress.json nadal jest postępem słówek, nie wynikami czytanek', () => {
    expect(parseImportFile(JSON.stringify(DESKTOP_PROGRESS)).kind).toBe('desktop-progress')
  })
})

describe('ustawienia', () => {
  it('pierwsze uruchomienie: domyślne jak w wersji okienkowej (etap I, tryb mieszany)', () => {
    expect(clampSettings(null, ['daily'])).toEqual(DEFAULT_SETTINGS)
    expect(DEFAULT_SETTINGS.stage).toBe('1')
    expect(DEFAULT_SETTINGS.mode).toBe('mixed')
  })

  it('settings.json z wersji okienkowej: znane pola przechodzą, reszta wraca do bezpiecznych', () => {
    const desktop = {
      mode: 'listening', category: 'nieistniejaca', direction: 'pl_en', num_options: 5,
      session_len: 25, level: 'B2', stage: 2, scale: 110, tts_voice: 'windows:Microsoft Zira Desktop',
      tts_speed: 'fast', daily_goal: 30, new_per_day: 7, read_mode: 'find',
    }
    // Przeglądarka bez syntezy mowy: „Odsłuch i wpisz” nie ma sensu → „Mieszane”.
    expect(clampSettings(desktop, ['daily', 'law'], { canListen: false })).toEqual({
      mode: 'mixed',
      category: 'all',
      direction: 'pl_en',
      num_options: 5,
      session_len: 25,
      level: 'B2',
      stage: '2',
      new_per_day: 10, // 7 nie jest jednym z dozwolonych limitów
      daily_goal: 30,
      tts_voice: 'windows:Microsoft Zira Desktop',
      tts_speed: 'fast',
      auto_speak: true,
      read_mode: 'find',
    })
    expect(clampSettings({ read_mode: 'cokolwiek' }, []).read_mode).toBe('gaps')
    expect(clampSettings({ daily_goal: 25 }, []).daily_goal).toBe(20) // spoza listy → domyślny
    expect(clampSettings({ daily_goal: '50' }, []).daily_goal).toBe(50)
  })

  it('tryby z wersji okienkowej: odsłuch zostaje, gdy przeglądarka czyta; „Wszystko + gramatyka” zawsze', () => {
    expect(clampSettings({ mode: 'listening' }, [], { canListen: true }).mode).toBe('listening')
    expect(clampSettings({ mode: 'listening' }, []).mode).toBe('listening')
    expect(clampSettings({ mode: 'listening' }, [], { canListen: false }).mode).toBe('mixed')
    expect(clampSettings({ mode: 'everything' }, [], { canListen: false }).mode).toBe('everything')
    expect(clampSettings({ mode: 'nieznany' }, []).mode).toBe('mixed')
  })

  it('kierunek i liczba opcji są pokazywane tylko tam, gdzie mają znaczenie', () => {
    const direction = MODE_CHOICES.filter(([m]) => usesDirection(m)).map(([m]) => m)
    const options = MODE_CHOICES.filter(([m]) => usesGapOptions(m)).map(([m]) => m)
    expect(direction).toEqual(['flashcards', 'typing', 'mixed', 'everything'])
    expect(options).toEqual(['gap', 'mixed'])
    expect(MODE_CHOICES.map(([, label]) => label)).toEqual([
      'Fiszki', 'Uzupełnianie luk', 'Wpisywanie', 'Odsłuch i wpisz', 'Mieszane', 'Wszystko + gramatyka',
    ])
  })
})

describe('postęp gramatyki w plikach', () => {
  /** Tak wygląda `grammar_progress.json` wersji okienkowej: klucze `temat#numer`. */
  const DESKTOP_GRAMMAR = {
    'present_perfect#0': {
      last: '2026-03-15', correct: 2, wrong: 0, ivl: 6, rep: 2, ef: 2.5, due: '2026-03-21',
      first: '2026-03-14',
    },
    'present_perfect#7': {
      last: '2026-03-16', correct: 0, wrong: 1, ivl: 0, rep: 0, ef: 2.18, due: '2026-03-16',
      first: '2026-03-16',
    },
  }

  it('grammar_progress.json jest rozpoznawany po kluczach i nie miesza się ze słówkami', () => {
    const payload = parseImportFile(JSON.stringify(DESKTOP_GRAMMAR))
    expect(payload.kind).toBe('desktop-grammar')
    expect(payload.progress).toBeNull()
    expect(plain(payload.grammar ?? prog())).toEqual(DESKTOP_GRAMMAR)
  })

  it('progress.json nadal jest postępem słówek (pole grammar puste)', () => {
    const payload = parseImportFile(JSON.stringify(DESKTOP_PROGRESS))
    expect(payload.kind).toBe('desktop-progress')
    expect(payload.grammar).toBeNull()
  })

  it('kopia zawiera postęp gramatyki i oddaje go przy imporcie', () => {
    const words = progressFromJson(DESKTOP_PROGRESS).progress
    const grammar = progressFromJson(DESKTOP_GRAMMAR).progress
    const file = buildBackup(words, new Map(), DEFAULT_SETTINGS, new Date('2026-03-16T10:00:00Z'), grammar)
    expect(file.grammar_progress).toEqual(DESKTOP_GRAMMAR)
    const back = parseImportFile(JSON.stringify(file))
    expect(plain(back.grammar ?? prog())).toEqual(DESKTOP_GRAMMAR)
    expect(plain(back.progress ?? prog())).toEqual(DESKTOP_PROGRESS)
  })

  it('kopia sprzed dodania gramatyki: import nie rusza postępu gramatyki', () => {
    const old = buildBackup(progressFromJson(DESKTOP_PROGRESS).progress, new Map(), DEFAULT_SETTINGS, new Date(0))
    const { grammar_progress: _dropped, ...withoutGrammar } = old
    const payload = parseImportFile(JSON.stringify(withoutGrammar))
    expect(payload.kind).toBe('backup')
    expect(payload.grammar).toBeNull() // null = „plik tego nie zawiera”, a nie „wyzeruj”
    expect(payload.progress?.size).toBe(3)
  })
})
