/**
 * Przeniesione 1:1 z `tests/test_core.py`: TestAktywnosc,
 * TestKalendarzAktywnosci, TestAgregaty, TestIdentyfikatoryIZapis (część bez
 * plików), TestEtapy, TestGrupowanieKategorii.
 */
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_DAILY_GOAL,
  activityGrid,
  activityShade,
  activitySummary,
  currentStreak,
  dayBars,
  goalFraction,
  gridMonthLabels,
  heatHint,
  lastDaysCounts,
} from './activity'
import { weekday } from './dates'
import { SM2_MATURE_IVL, getState } from './sm2'
import {
  CATS_ON_STATS,
  categoryStats,
  hardSummary,
  hardWords,
  intervalBuckets,
  poolStats,
  shownCategories,
  totals,
} from './stats'
import type { Activity } from './types'
import {
  CAT_LABELS,
  STAGE1,
  STAGE2,
  STAGES,
  filterPool,
  groupedCategories,
  prepWord,
  stageLabel,
  stageMastered,
  stageStats,
  wordId,
  wordStage,
} from './words'
import { TODAY, iso, prog } from '@/test/helpers'

const act = (entries: Record<string, number>): Activity => new Map(Object.entries(entries))

describe('TestAktywnosc', () => {
  it('test_seria_liczona_od_dzis', () => {
    expect(currentStreak(act({ [iso(0)]: 5, [iso(1)]: 3, [iso(2)]: 1 }), TODAY)).toBe(3)
  })

  it('test_seria_liczona_od_wczoraj', () => {
    expect(currentStreak(act({ [iso(1)]: 3, [iso(2)]: 1 }), TODAY)).toBe(2)
  })

  it('test_przerwa_konczy_serie', () => {
    expect(currentStreak(act({ [iso(0)]: 1, [iso(1)]: 1, [iso(3)]: 1 }), TODAY)).toBe(2)
  })

  it('test_brak_aktywnosci', () => {
    expect(currentStreak(act({}), TODAY)).toBe(0)
    expect(currentStreak(act({ [iso(5)]: 2 }), TODAY)).toBe(0)
  })

  it('test_last_days_counts_zwraca_liczby', () => {
    const dni = lastDaysCounts(act({ [iso(0)]: 7, [iso(2)]: 3 }), TODAY, 5)
    expect(dni).toHaveLength(5)
    expect(dni.at(-1)?.[1]).toBe(7)
    expect(dni.at(-3)?.[1]).toBe(3)
    expect(dni.at(-2)?.[1]).toBe(0)
  })
})

describe('TestKalendarzAktywnosci', () => {
  it('test_siatka_ma_tygodnie_po_siedem_dni', () => {
    const g = activityGrid(act({}), TODAY, 12)
    expect(g).toHaveLength(12)
    for (const col of g) expect(col).toHaveLength(7)
  })

  it('test_pierwszy_dzien_kolumny_to_poniedzialek', () => {
    const g = activityGrid(act({}), TODAY, 4)
    const first = g[0]?.find((c) => c !== null)
    expect(first).toBeTruthy()
    expect(weekday((first as [string, number])[0])).toBe(0) // 0 = poniedziałek
  })

  it('test_dni_przyszle_sa_puste', () => {
    // Sprawdzamy dla każdego dnia tygodnia, nie tylko dla stałego „dziś”.
    for (let back = 0; back < 7; back++) {
      const today = iso(back)
      const last = activityGrid(act({}), today, 2).at(-1) ?? []
      for (const item of last) if (item) expect(item[0] <= today).toBe(true)
      expect(last.filter((c) => c !== null)).toHaveLength(weekday(today) + 1)
    }
  })

  it('test_liczby_z_dziennika', () => {
    const cells = new Map<string, number>()
    for (const col of activityGrid(act({ [iso(0)]: 12, [iso(3)]: 5 }), TODAY, 4)) {
      for (const c of col) if (c) cells.set(c[0], c[1])
    }
    expect(cells.get(iso(0))).toBe(12)
    expect(cells.get(iso(3))).toBe(5)
    expect(cells.get(iso(1))).toBe(0)
  })

  it('test_odcienie_powiazane_z_celem', () => {
    expect(activityShade(0, 20)).toBe(0)
    expect(activityShade(20, 20)).toBe(4)
    expect(activityShade(50, 20)).toBe(4) // powyżej celu też 4
    expect(activityShade(1, 20)).toBe(1)
    const mid = activityShade(8, 20)
    expect(mid > 0 && mid < 4).toBe(true)
  })

  it('test_zerowy_lub_brakujacy_cel_wraca_do_domyslnego', () => {
    // Cel 0 / brak celu nie może wywalać funkcji ani zaliczać każdej aktywności
    // jako osiągniętego celu — używamy wtedy celu domyślnego.
    for (const goal of [0, null]) {
      expect(activityShade(5, goal)).toBe(activityShade(5, DEFAULT_DAILY_GOAL))
      expect(activityShade(DEFAULT_DAILY_GOAL, goal)).toBe(4)
    }
  })

  it('test_podsumowanie', () => {
    const s = activitySummary(act({ [iso(0)]: 7, [iso(1)]: 30, [iso(5)]: 3 }), TODAY, 4)
    expect(s.today).toBe(7)
    expect(s.bestCount).toBe(30)
    expect(s.bestDay).toBe(iso(1))
    expect(s.total).toBe(40)
    expect(s.days).toBe(3)
  })

  it('test_podsumowanie_bez_danych', () => {
    const s = activitySummary(act({}), TODAY, 4)
    expect([s.today, s.bestCount, s.total, s.days]).toEqual([0, 0, 0, 0])
  })
})

describe('TestAgregaty', () => {
  const words = [
    { id: 'a', en: 'alpha', pl: ['a'], cat: 'business', pos: 'noun', level: 'B1' },
    { id: 'b', en: 'beta', pl: ['b'], cat: 'business', pos: 'noun', level: 'B1' },
    { id: 'c', en: 'gamma', pl: ['c'], cat: 'travel', pos: 'noun', level: 'A2' },
  ]
  const progress = () =>
    prog({
      a: { ivl: 1, rep: 1, ef: 2.2, due: iso(-1), last: iso(0), correct: 1, wrong: 4 },
      b: { ivl: 40, rep: 5, ef: 2.5, due: iso(-40), last: iso(0), correct: 5, wrong: 1 },
    })

  it('test_totals', () => {
    const t = totals(progress())
    expect(t.correct).toBe(6)
    expect(t.wrong).toBe(5)
    expect(t.answered).toBe(11)
    expect(t.accuracy).toBe(54)
    expect(t.seen).toBe(2)
  })

  it('test_totals_bez_danych', () => {
    const t = totals(prog())
    expect([t.answered, t.accuracy]).toEqual([0, 0])
  })

  it('test_hard_words_sortowanie', () => {
    const hw = hardWords(words, progress())
    expect(hw.map((r) => r.word.en)).toEqual(['alpha', 'beta'])
    expect(hw[0]?.wrong).toBe(4)
    expect(hw[0]?.acc).toBe(20)
  })

  it('test_hard_words_pomija_bez_bledow', () => {
    const p = prog({
      a: { ivl: 6, rep: 2, ef: 2.5, due: iso(-6), last: iso(0), correct: 3, wrong: 0 },
    })
    expect(hardWords(words, p)).toEqual([])
  })

  it('test_hard_words_limit', () => {
    expect(hardWords(words, progress(), { limit: 1 })).toHaveLength(1)
  })

  it('test_category_stats', () => {
    const cs = new Map(categoryStats(words, progress(), TODAY).map((r) => [r.cat, r]))
    expect(cs.get('business')?.total).toBe(2)
    expect(cs.get('business')?.seen).toBe(2)
    expect(cs.get('business')?.learned).toBe(1) // beta ma długi interwał
    expect(cs.get('travel')?.total).toBe(1)
    expect(cs.get('travel')?.seen).toBe(0)
    expect(cs.get('travel')?.due).toBe(1) // nieznane = do powtórki
  })
})

describe('TestIdentyfikatoryIZapis', () => {
  it('test_word_id_zalezy_od_kat_pos_slowa', () => {
    expect(wordId({ cat: 'business', pos: 'noun', en: 'Invoice' })).toBe('business:noun:invoice')
  })
})

describe('TestEtapy', () => {
  // Logika etapów: reguła zapasowa, statystyki, próg sugestii.
  const w = (kw: Record<string, unknown> = {}) => ({
    en: 'x', pl: ['x'], pos: 'noun', cat: 'daily', level: 'B1',
    example: 'an x here', example_pl: 'x', ...kw,
  })

  it('test_regula_bez_pola_stage', () => {
    expect(wordStage(w({ level: 'A2' }))).toBe(STAGE1)
    expect(wordStage(w({ level: 'B1' }))).toBe(STAGE1)
    expect(wordStage(w({ level: 'C1' }))).toBe(STAGE2)
    // B2 zależy od kategorii
    expect(wordStage(w({ level: 'B2', cat: 'food' }))).toBe(STAGE1)
    expect(wordStage(w({ level: 'B2', cat: 'law' }))).toBe(STAGE2)
  })

  it('test_jawne_pole_stage_ma_pierwszenstwo', () => {
    expect(wordStage(w({ level: 'C1', stage: 1 }))).toBe(STAGE1)
    expect(wordStage(w({ level: 'A2', stage: 2 }))).toBe(STAGE2)
  })

  it('test_bledne_pole_stage_wraca_do_reguly', () => {
    for (const bad of [0, 7, 'trzy', null, '']) {
      expect(wordStage(w({ level: 'A2', stage: bad }))).toBe(STAGE1)
    }
  })

  it('test_clean_word_zachowuje_etap', () => {
    // W wersji okienkowej dotyczy `_clean_word` (zapis hasła w edytorze).
    // Edytora tu jeszcze nie ma; tę samą gwarancję daje `prepWord`, przez
    // który przechodzi każde hasło wczytane do pamięci.
    expect(prepWord(w({ level: 'C1', stage: 1 })).stage).toBe(1)
    expect(prepWord(w({ level: 'B2', cat: 'law' })).stage).toBe(STAGE2)
  })

  it('test_stage_stats_i_prog', () => {
    const words = [
      prepWord(w({ en: 'a', level: 'A2' })),
      prepWord(w({ en: 'b', level: 'A2' })),
      prepWord(w({ en: 'c', level: 'C1' })),
    ]
    const p = prog()
    let stat = stageStats(words, p)
    expect(stat[STAGE1].total).toBe(2)
    expect(stat[STAGE2].total).toBe(1)
    expect(stat[STAGE1].pct).toBe(0)
    expect(stageMastered(words, p)).toBe(false)
    // Oba słowa etapu I opanowane → 100%, próg przekroczony.
    for (const word of words.slice(0, 2)) getState(p, word.id).ivl = SM2_MATURE_IVL
    stat = stageStats(words, p)
    expect(stat[STAGE1].pct).toBe(100)
    expect(stageMastered(words, p)).toBe(true)
  })

  it('test_etykiety_etapow', () => {
    for (const stage of STAGES) expect(stageLabel(stage).trim()).toBeTruthy()
  })
})

describe('TestGrupowanieKategorii', () => {
  it('test_wszystkie_kategorie_trafiaja_do_grup', () => {
    const cats = Object.keys(CAT_LABELS).filter((c) => c !== 'all')
    const flat = groupedCategories(cats).flatMap(([, cs]) => cs)
    expect([...flat].sort()).toEqual([...cats].sort())
    expect(flat.length).toBe(new Set(flat).size) // bez duplikatów
  })

  it('test_nieznana_kategoria_ladnie_w_innych', () => {
    const grouped = new Map(groupedCategories(['daily', 'zupelnie_nowa']))
    expect(grouped.get('Inne') ?? []).toContain('zupelnie_nowa')
  })

  it('test_puste_grupy_sa_pomijane', () => {
    expect(groupedCategories(['daily']).map(([g]) => g)).toEqual(['Codzienne życie'])
  })
})

describe('liczniki ekranu głównego (z app.py: _pool, _stats, _sm2_chart)', () => {
  const words = [
    prepWord({ en: 'a', pl: ['a'], pos: 'noun', cat: 'daily', level: 'A2', example: 'a', example_pl: 'a' }),
    prepWord({ en: 'b', pl: ['b'], pos: 'noun', cat: 'daily', level: 'B2', example: 'b', example_pl: 'b' }),
    prepWord({ en: 'c', pl: ['c'], pos: 'noun', cat: 'law', level: 'B2', example: 'c', example_pl: 'c' }),
    prepWord({ en: 'd', pl: ['d'], pos: 'verb', cat: 'law', level: 'C1', example: 'd', example_pl: 'd' }),
  ]

  it('filtr etapu, kategorii i poziomu', () => {
    const all = { category: 'all', level: 'all', stage: 'all' }
    expect(filterPool(words, all)).toHaveLength(4)
    expect(filterPool(words, { ...all, stage: '1' }).map((w) => w.en)).toEqual(['a', 'b'])
    expect(filterPool(words, { ...all, stage: '2' }).map((w) => w.en)).toEqual(['c', 'd'])
    expect(filterPool(words, { ...all, category: 'law', level: 'B2' }).map((w) => w.en)).toEqual(['c'])
    // Jedyne puste połączenie w prawdziwej bazie: etap I + poziom C1.
    expect(filterPool(words, { ...all, stage: '1', level: 'C1' })).toEqual([])
  })

  it('zaległa powtórka to słowo już ćwiczone po terminie; nowe się nie liczą', () => {
    const [a, b, c] = words.map((w) => w.id) as [string, string, string]
    const p = prog({
      [a]: { last: iso(2), correct: 1, wrong: 0, ivl: 1, rep: 1, ef: 2.5, due: iso(1) },
      [b]: { last: iso(0), correct: 4, wrong: 0, ivl: 30, rep: 4, ef: 2.5, due: iso(-30) },
      [c]: { last: iso(0), known: iso(0), correct: 0, wrong: 0, ivl: 45, rep: 3, ef: 2.5, due: iso(-45) },
    })
    const s = poolStats(words, p, TODAY)
    expect(s).toEqual({ total: 4, due: 2, learned: 2, todo: 2, today: 1, review: 1 })
    const buckets = Object.fromEntries(intervalBuckets(words, p).map((x) => [x.label, x.count]))
    expect(buckets).toEqual({
      nowe: 1, '1 dzień': 1, '2-6 dni': 0, '1-3 tyg.': 0, '3-12 tyg.': 2, '> 12 tyg.': 0,
    })
  })
})

describe('ekran Statystyk (z app.py: _activity_card, _activity_bars, _build_stats)', () => {
  it('pierścień celu: część celu, nigdy ponad 1, cel zerowy nie dzieli przez zero', () => {
    expect(goalFraction(0, 20)).toBe(0)
    expect(goalFraction(5, 20)).toBe(0.25)
    expect(goalFraction(20, 20)).toBe(1)
    expect(goalFraction(57, 20)).toBe(1)
    expect(goalFraction(3, 0)).toBe(1)
  })

  it('miesiąc pod kolumną, w której zaczyna się nowy miesiąc', () => {
    // TODAY = poniedziałek 16.03.2026; cztery tygodnie wstecz zaczynają się 23.02.
    const labels = gridMonthLabels(activityGrid(act({}), TODAY, 4))
    expect(labels).toEqual([null, 'mar', null, null]) // kolumny od 23.02, 2.03, 9.03, 16.03
  })

  it('opis dnia: miesiąc z zerem, liczba pojedyncza tylko dla jednej odpowiedzi', () => {
    expect(heatHint('2026-03-05', 1)).toBe('5.03  —  1 odpowiedź')
    expect(heatHint('2026-11-16', 0)).toBe('16.11  —  0 odpowiedzi')
    expect(heatHint('2026-11-16', 22)).toBe('16.11  —  22 odpowiedzi')
  })

  it('wykres 30 dni: podpis co piąty dzień i ostatni, skala co najmniej 1', () => {
    const bars = dayBars(act({ [TODAY]: 7, [iso(3)]: 12, [iso(40)]: 99 }), TODAY, 30)
    expect(bars.bars).toHaveLength(30)
    expect(bars.bars.at(-1)).toEqual({ day: TODAY, count: 7, label: '16.3' })
    expect(bars.bars.filter((b) => b.label !== null)).toHaveLength(7) // 0, 5, …, 25 i ostatni
    expect([bars.max, bars.sum]).toEqual([12, 19]) // dzień sprzed 40 dni jest poza wykresem
    expect(dayBars(act({}), TODAY, 30)).toMatchObject({ max: 1, sum: 0 })
  })

  it('kategorie: tylko rozpoczęte, od największej liczby powtórek; bez postępu — największe', () => {
    const row = (cat: string, total: number, seenCount: number, due: number) => ({
      cat, total, seen: seenCount, learned: 0, due,
    })
    const cstats = [row('a', 50, 0, 50), row('b', 40, 3, 38), row('c', 30, 9, 40), row('d', 20, 5, 40)]
    expect(shownCategories(cstats).map((r) => r.cat)).toEqual(['c', 'd', 'b'])
    expect(shownCategories(cstats, 2).map((r) => r.cat)).toEqual(['c', 'd'])
    const fresh = cstats.map((r) => ({ ...r, seen: 0 }))
    expect(shownCategories(fresh).map((r) => r.cat)).toEqual(['a', 'b', 'c', 'd'])
    expect(CATS_ON_STATS).toBe(10)
    expect(cstats.map((r) => r.cat)).toEqual(['a', 'b', 'c', 'd']) // wejście nietknięte
  })

  it('podsumowanie trudnych słów: najgorsze i średnia w dół; pusta lista → null', () => {
    const hard = [
      { word: { id: 'x', en: 'x' }, wrong: 5, correct: 1, acc: 16 },
      { word: { id: 'y', en: 'y' }, wrong: 2, correct: 2, acc: 50 },
      { word: { id: 'z', en: 'z' }, wrong: 1, correct: 9, acc: 90 },
    ]
    expect(hardSummary(hard)).toEqual({ worst: hard[0], avgAcc: 52 }) // 156 // 3
    expect(hardSummary([])).toBeNull()
  })
})