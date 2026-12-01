/**
 * Przeniesione 1:1 z `tests/test_core.py`: TestStanSlowa, TestTerminy, TestSM2,
 * TestOceny. Nazwy testów jak w Pythonie.
 */
import { describe, expect, it } from 'vitest'
import { daysSince } from './dates'
import { newToday, reviewedToday } from './plan'
import {
  GRADES,
  SM2_DEFAULT_EF,
  SM2_MATURE_IVL,
  SM2_MAX_EF,
  SM2_MAX_IVL,
  SM2_MIN_EF,
  asGrade,
  getState,
  isDue,
  isLearned,
  nextIntervals,
  peekState,
  pruneProgress,
  recordAnswer,
  regrade,
  seen,
  sm2Next,
  snapshotState,
} from './sm2'
import type { Grade } from './types'
import { TODAY, iso, plain, prog, st } from '@/test/helpers'

describe('TestStanSlowa', () => {
  it('test_peek_nie_tworzy_wpisu', () => {
    // Kluczowe: odczyt nie może zaśmiecać postępu.
    const p = prog()
    const state = peekState(p, 'x:noun:y')
    expect(p.size).toBe(0)
    expect(state.ivl).toBe(0)
  })

  it('test_get_tworzy_wpis', () => {
    const p = prog()
    getState(p, 'x:noun:y')
    expect(p.has('x:noun:y')).toBe(true)
  })

  it('test_is_due_nie_tworzy_wpisow', () => {
    const p = prog()
    isDue(p, 'a:noun:b', TODAY)
    isDue(p, 'a:noun:b', TODAY)
    isLearned(p, 'a:noun:b')
    expect(p.size).toBe(0)
  })

  it('test_prune_usuwa_puste_zostawia_historie', () => {
    const p = prog({
      pusty: { last: null, correct: 0, wrong: 0, ivl: 0, rep: 0 },
      realny: { last: iso(1), correct: 1, wrong: 0, ivl: 6, rep: 2 },
    })
    expect([...pruneProgress(p).keys()]).toEqual(['realny'])
  })
})

describe('TestTerminy', () => {
  it('test_nowe_slowo_jest_do_powtorki', () => {
    expect(isDue(prog(), 'nowe', TODAY)).toBe(true)
  })

  it('test_uszkodzona_data_traktowana_jak_dawno', () => {
    expect(daysSince('nie-data', TODAY)).toBe(10 ** 6)
    expect(daysSince(null, TODAY)).toBe(10 ** 6)
    expect(daysSince(iso(5), TODAY)).toBe(5)
  })

  it('test_uszkodzony_termin_due', () => {
    const p = prog({
      w: { due: 'byle-co', ivl: 5, rep: 2, ef: 2.5, last: iso(1), correct: 1, wrong: 0 },
    })
    expect(isDue(p, 'w', TODAY)).toBe(true)
  })

  it('test_reviewed_today_liczy_dzisiejsze', () => {
    const p = prog({
      a: { last: iso(0), correct: 1, wrong: 0, ivl: 1, rep: 1 },
      b: { last: iso(0), correct: 0, wrong: 1, ivl: 0, rep: 0 },
      c: { last: iso(3), correct: 2, wrong: 0, ivl: 6, rep: 2 },
    })
    expect(reviewedToday(p, TODAY)).toBe(2)
  })

  it('test_reviewed_today_ogranicza_do_puli', () => {
    const p = prog({
      a: { last: iso(0), correct: 1, wrong: 0 },
      b: { last: iso(0), correct: 1, wrong: 0 },
    })
    expect(reviewedToday(p, TODAY, new Set(['a']))).toBe(1)
  })

  it('test_seen_rozpoznaje_cwiczone', () => {
    const p = prog({
      nowy: { last: null, correct: 0, wrong: 0, ivl: 0 },
      cwiczony: { last: iso(1), correct: 1, wrong: 0, ivl: 1 },
    })
    expect(seen(p, 'nowy')).toBe(false)
    expect(seen(p, 'brak-wpisu')).toBe(false)
    expect(seen(p, 'cwiczony')).toBe(true)
  })

  it('test_liczniki_odpowiedzi', () => {
    const p = prog()
    recordAnswer(p, 'w', true, TODAY)
    recordAnswer(p, 'w', false, TODAY)
    recordAnswer(p, 'w', true, TODAY)
    expect(st(p, 'w').correct).toBe(2)
    expect(st(p, 'w').wrong).toBe(1)
    expect(st(p, 'w').last).toBe(iso(0))
  })
})

describe('TestSM2', () => {
  it('test_progresja_interwalow', () => {
    let [ivl, rep, ef] = [0, 0, SM2_DEFAULT_EF]
    const wyniki: number[] = []
    for (let i = 0; i < 5; i++) {
      ;[ivl, rep, ef] = sm2Next(ivl, rep, ef, true)
      wyniki.push(ivl)
    }
    expect(wyniki.slice(0, 3)).toEqual([1, 6, 15])
    expect(wyniki[3]).toBeGreaterThan(wyniki[2] as number)
  })

  it('test_ef_stabilny_przy_poprawnych', () => {
    // Ocena binarna = q4, więc EF nie powinien rosnąć (inaczej interwały
    // rosną w tysiące dni).
    const [, , ef] = sm2Next(0, 0, SM2_DEFAULT_EF, true)
    expect(ef).toBeCloseTo(SM2_DEFAULT_EF, 6)
  })

  it('test_blad_zeruje_i_obniza_ef', () => {
    const [ivl, rep, ef] = sm2Next(30, 4, 2.5, false)
    expect([ivl, rep]).toEqual([0, 0])
    expect(ef).toBeLessThan(2.5)
  })

  it('test_ef_ma_dolna_granice', () => {
    let ef = SM2_DEFAULT_EF
    for (let i = 0; i < 30; i++) [, , ef] = sm2Next(0, 0, ef, false)
    expect(ef).toBeGreaterThanOrEqual(SM2_MIN_EF)
  })

  it('test_interwal_ma_gorna_granice', () => {
    let [ivl, rep, ef] = [0, 0, SM2_DEFAULT_EF]
    for (let i = 0; i < 20; i++) [ivl, rep, ef] = sm2Next(ivl, rep, ef, true)
    expect(ivl).toBeLessThanOrEqual(SM2_MAX_IVL)
  })

  it('test_due_wyznacza_termin', () => {
    const p = prog()
    recordAnswer(p, 'w', true, TODAY)
    expect(st(p, 'w').due).toBe(iso(-1)) // jutro
    expect(isDue(p, 'w', TODAY)).toBe(false)
  })

  it('test_po_bledzie_do_powtorki_dzis', () => {
    const p = prog()
    recordAnswer(p, 'w', false, TODAY)
    expect(st(p, 'w').due).toBe(iso(0))
    expect(isDue(p, 'w', TODAY)).toBe(true)
  })

  it('test_opanowane_od_dlugiego_interwalu', () => {
    const p = prog({
      w: { ivl: SM2_MATURE_IVL, rep: 3, ef: 2.5, due: iso(-5), last: iso(1), correct: 3, wrong: 0 },
    })
    expect(isLearned(p, 'w')).toBe(true)
    st(p, 'w').ivl = SM2_MATURE_IVL - 1
    expect(isLearned(p, 'w')).toBe(false)
  })

  it('test_stary_wpis_bez_pol_sm2', () => {
    // Kompatybilność z postępem zapisanym przed dodaniem SM-2.
    const p = prog({ legacy: { box: 3, last: iso(1), correct: 2, wrong: 1 } })
    expect(isDue(p, 'legacy', TODAY)).toBe(true)
    expect(isLearned(p, 'legacy')).toBe(false)
    recordAnswer(p, 'legacy', true, TODAY)
    for (const k of ['ivl', 'rep', 'ef', 'due']) expect(st(p, 'legacy')).toHaveProperty(k)
  })

  it('test_stare_pole_box_jest_usuwane', () => {
    // Po przejściu na sam SM-2 pozostałość po Leitnerze ma zniknąć.
    const p = prog({ w: { box: 3, last: iso(2), correct: 1, wrong: 0 } })
    recordAnswer(p, 'w', true, TODAY)
    expect('box' in st(p, 'w')).toBe(false)
  })
})

describe('TestOceny', () => {
  // Oceny „trudne / dobrze / łatwe” obok dotychczasowego dobrze / źle.
  const STANY: Array<[number, number, number]> = []
  for (const ivl of [0, 1, 3, 6, 15, 38, 120, 364, 365]) {
    for (const rep of [0, 1, 2, 5]) {
      for (const ef of [1.3, 1.86, 2.5, 3.0]) STANY.push([ivl, rep, ef])
    }
  }

  it('test_prawda_i_falsz_to_good_i_again', () => {
    expect(asGrade(true)).toBe('good')
    expect(asGrade(false)).toBe('again')
    expect(asGrade(1)).toBe('good')
    expect(asGrade('hard')).toBe('hard')
    for (const [ivl, rep, ef] of STANY) {
      expect(sm2Next(ivl, rep, ef, true)).toEqual(sm2Next(ivl, rep, ef, 'good'))
      expect(sm2Next(ivl, rep, ef, false)).toEqual(sm2Next(ivl, rep, ef, 'again'))
    }
  })

  it('test_sciezka_dobrze_bez_zmian', () => {
    let [ivl, rep, ef] = [0, 0, SM2_DEFAULT_EF]
    const seq: number[] = []
    for (let i = 0; i < 4; i++) {
      ;[ivl, rep, ef] = sm2Next(ivl, rep, ef, 'good')
      seq.push(ivl)
    }
    expect(seq).toEqual([1, 6, 15, 38])
    expect(ef).toBe(SM2_DEFAULT_EF)
  })

  it('test_trudne_krocej_latwe_dluzej', () => {
    for (const [ivl, rep, ef] of STANY) {
      const hard = sm2Next(ivl, rep, ef, 'hard')[0]
      const good = sm2Next(ivl, rep, ef, 'good')[0]
      const easy = sm2Next(ivl, rep, ef, 'easy')[0]
      expect(hard <= good && good <= easy, `${ivl} ${rep} ${ef}: ${hard} ${good} ${easy}`).toBe(true)
    }
  })

  it('test_latwe_wyraznie_przyspiesza_nowe_slowo', () => {
    expect(sm2Next(0, 0, 2.5, 'easy')[0]).toBe(4)
    expect(sm2Next(4, 1, 2.6, 'easy')[0]).toBe(10)
    expect(sm2Next(10, 2, 2.7, 'easy')[0]).toBeGreaterThan(sm2Next(10, 2, 2.7, 'good')[0])
  })

  it('test_poprawna_odpowiedz_zawsze_wydluza_interwal', () => {
    for (const [ivl, rep, ef] of STANY) {
      if (ivl >= SM2_MAX_IVL) continue
      for (const g of ['hard', 'good', 'easy'] as const) {
        expect(sm2Next(ivl, rep, ef, g)[0], `${ivl} ${rep} ${ef} ${g}`).toBeGreaterThan(ivl)
      }
    }
  })

  it('test_trudne_po_latwym_nie_skraca_interwalu', () => {
    const [ivl, rep, ef] = sm2Next(0, 0, SM2_DEFAULT_EF, 'easy') // 4 dni
    expect(ivl).toBe(4)
    expect(sm2Next(ivl, rep, ef, 'hard')[0]).toBe(5)
    expect(sm2Next(ivl, rep, ef, 'good')[0]).toBe(6)
    expect(sm2Next(ivl, rep, ef, 'easy')[0]).toBe(10)
  })

  it('test_interwal_i_ef_w_granicach', () => {
    for (const [ivl, rep, ef] of STANY) {
      for (const g of GRADES) {
        const [nIvl, nRep, nEf] = sm2Next(ivl, rep, ef, g)
        expect(nIvl >= 0 && nIvl <= SM2_MAX_IVL).toBe(true)
        expect(nEf >= SM2_MIN_EF && nEf <= SM2_MAX_EF, `${g} ${nEf}`).toBe(true)
        expect(nRep).toBe(g === 'again' ? 0 : rep + 1)
      }
    }
  })

  it('test_kierunek_zmiany_ef', () => {
    const ef = 2.0
    expect(sm2Next(10, 3, ef, 'again')[2]).toBeLessThan(sm2Next(10, 3, ef, 'hard')[2])
    expect(sm2Next(10, 3, ef, 'hard')[2]).toBeLessThan(ef)
    expect(sm2Next(10, 3, ef, 'easy')[2]).toBeGreaterThan(ef)
  })

  it('test_ef_odbudowuje_sie_po_pomylkach', () => {
    // Słowo po kilku pomyłkach nie zostaje „trudne” na zawsze.
    let ef = SM2_DEFAULT_EF
    for (let i = 0; i < 3; i++) [, , ef] = sm2Next(0, 0, ef, 'again')
    const low = ef
    let [ivl, rep] = [0, 0]
    for (let i = 0; i < 40; i++) [ivl, rep, ef] = sm2Next(ivl, rep, ef, 'good')
    expect(low).toBeLessThan(2.0)
    expect(ef).toBe(SM2_DEFAULT_EF) // wrócił, ale nie wyżej
  })

  it('test_ocena_trudne_liczy_sie_jako_poprawna', () => {
    const p = prog()
    recordAnswer(p, 'w', 'hard', TODAY)
    recordAnswer(p, 'w', 'easy', TODAY)
    recordAnswer(p, 'w', 'again', TODAY)
    expect([st(p, 'w').correct, st(p, 'w').wrong]).toEqual([2, 1])
  })

  it('test_podpowiedz_interwalow_na_przyciskach', () => {
    const p = prog()
    expect(nextIntervals(p, 'w')).toEqual({ again: 0, hard: 1, good: 1, easy: 4 })
    expect(p.size).toBe(0) // podgląd nic nie zapisuje
    recordAnswer(p, 'w', true, TODAY)
    expect(nextIntervals(p, 'w')).toEqual({ again: 0, hard: 3, good: 6, easy: 10 })
  })

  it('test_zmiana_oceny_ostatniej_odpowiedzi', () => {
    const p = prog()
    recordAnswer(p, 'w', true, TODAY) // 1. odpowiedź: dobrze
    const prev = snapshotState(p, 'w')
    recordAnswer(p, 'w', true, TODAY) // 2. odpowiedź: dobrze → 6 dni
    expect(st(p, 'w').ivl).toBe(6)
    regrade(p, 'w', prev, 'easy', TODAY) // …jednak łatwe → 10 dni
    expect(st(p, 'w').ivl).toBe(10)
    expect(st(p, 'w').correct).toBe(2) // nadal dwie odpowiedzi, nie trzy
    expect(st(p, 'w').due).toBe(iso(-10))
  })

  it('test_zmiana_oceny_pierwszej_odpowiedzi_zachowuje_dzien_poznania', () => {
    const p = prog()
    const prev = snapshotState(p, 'w')
    expect(prev).toBeNull()
    recordAnswer(p, 'w', true, TODAY)
    regrade(p, 'w', prev, 'hard', TODAY)
    expect(st(p, 'w').first).toBe(iso(0))
    expect([st(p, 'w').correct, st(p, 'w').ivl]).toEqual([1, 1])
    expect(newToday(p, TODAY)).toBe(1)
  })
})

describe('zgodność zaokrągleń z Pythonem (różnica TS ↔ Python)', () => {
  it('połówka interwału idzie do liczby parzystej, nie w górę', () => {
    // Python: round(1 * 2.5) == 2 i round(5 * 2.5) == 12; Math.round dałoby 3 i 13.
    expect(sm2Next(1, 2, 2.5, 'good')[0]).toBe(2)
    expect(sm2Next(5, 2, 2.5, 'good')[0]).toBe(12)
    expect(sm2Next(3, 2, 2.5, 'good')[0]).toBe(8)
  })

  it('każda ocena jest jedną z czterech nazw', () => {
    const grades: Grade[] = ['again', 'hard', 'good', 'easy']
    expect([...GRADES]).toEqual(grades)
    expect(plain(prog())).toEqual({})
  })
})
