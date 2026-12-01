/**
 * Przeniesione 1:1 z `tests/test_core.py`: TestPlanDnia.
 * Plan dnia: najpierw zaległe powtórki, potem ograniczona porcja nowych.
 */
import { describe, expect, it } from 'vitest'
import {
  KNOWN_IVL_RANGE,
  dailyPlan,
  knownCount,
  markKnown,
  newToday,
  nextNewWords,
  planForecast,
  reviewedToday,
} from './plan'
import {
  SM2_MATURE_IVL,
  SM2_MAX_IVL,
  isDue,
  isLearned,
  pruneProgress,
  recordAnswer,
  restoreState,
  seen,
} from './sm2'
import type { WordState } from './types'
import { LEVEL_ORDER } from './words'
import { TODAY, iso, prog, seeded, st } from '@/test/helpers'

describe('TestPlanDnia', () => {
  const levels = ['C1', 'B2', 'A2', 'B1']
  const words = Array.from({ length: 40 }, (_, i) => {
    const id = `w${String(i).padStart(2, '0')}`
    return { id, en: id, level: levels[i % 4] as string }
  })
  const ids = (list: Array<{ id: string }>) => list.map((w) => w.id)
  const wid = (i: number) => `w${String(i).padStart(2, '0')}`

  function seenState(dueInDays: number, first?: string): WordState {
    const state: WordState = {
      last: iso(3), correct: 1, wrong: 0, ivl: 3, rep: 1, ef: 2.5, due: iso(-dueInDays),
    }
    if (first) state.first = first
    return state
  }

  const opts = (extra: object = {}) => ({ today: TODAY, rng: seeded(11), ...extra })

  it('test_pierwsza_odpowiedz_zapisuje_dzien_poznania', () => {
    const p = prog()
    recordAnswer(p, 'x', false, TODAY)
    expect(st(p, 'x').first).toBe(iso(0))
    st(p, 'x').first = iso(5)
    recordAnswer(p, 'x', true, TODAY)
    expect(st(p, 'x').first).toBe(iso(5)) // kolejne odpowiedzi nie ruszają
  })

  it('test_stary_wpis_bez_pola_first_nie_liczy_sie_jako_dzisiejszy', () => {
    const p = prog({
      x: { last: iso(9), correct: 2, wrong: 0, ivl: 6, rep: 2, ef: 2.5, due: iso(3) },
    })
    recordAnswer(p, 'x', true, TODAY)
    expect('first' in st(p, 'x')).toBe(false)
    expect(newToday(p, TODAY)).toBe(0)
  })

  it('test_new_today_liczy_tylko_dzisiejsze', () => {
    const p = prog({
      a: { first: iso(0) },
      b: { first: iso(1) },
      c: { last: iso(0) },
      d: 'smiec',
    })
    expect(newToday(p, TODAY)).toBe(1)
  })

  it('test_bez_postepu_same_nowe_w_limicie', () => {
    const plan = dailyPlan(words, prog(), opts({ newPerDay: 10 }))
    expect(plan.reviews).toEqual([])
    expect(plan.new).toHaveLength(10)
    expect([plan.newDone, plan.unseen, plan.done]).toEqual([0, 40, false])
  })

  it('test_nowe_slowa_od_najlatwiejszego_poziomu', () => {
    const plan = dailyPlan(words, prog(), opts({ newPerDay: 25 }))
    const order = plan.new.map((w) => LEVEL_ORDER[w.level] as number)
    expect(order).toEqual([...order].sort((a, b) => a - b))
    expect(plan.new.slice(0, 10).map((w) => w.level)).toEqual(Array(10).fill('A2'))
  })

  it('test_powtorki_przed_nowymi_i_od_najdawniej_zaleglych', () => {
    const p = prog({
      w01: seenState(-1), // zalega od wczoraj
      w02: seenState(-9), // zalega od 9 dni
      w03: seenState(4), // termin za 4 dni
    })
    const plan = dailyPlan(words, p, opts({ newPerDay: 5 }))
    expect(ids(plan.reviews)).toEqual(['w02', 'w01'])
    expect(ids(plan.session.slice(0, 2))).toEqual(['w02', 'w01'])
    expect(plan.session).toHaveLength(7)
    expect(ids(plan.session)).not.toContain('w03')
    expect(plan.unseen).toBe(37)
  })

  it('test_limit_uwzglednia_slowa_poznane_dzis', () => {
    const p = prog(
      Object.fromEntries([0, 1, 2, 3].map((i) => [wid(i), seenState(1, iso(0))])),
    )
    const plan = dailyPlan(words, p, opts({ newPerDay: 10 }))
    expect(plan.newDone).toBe(4)
    expect(plan.new).toHaveLength(6)
    const full = dailyPlan(words, p, opts({ newPerDay: 4 }))
    expect(full.new).toEqual([])
    expect(full.done).toBe(true)
  })

  it('test_dodatkowa_porcja_ponad_limit', () => {
    const p = prog(
      Object.fromEntries([0, 1, 2, 3, 4].map((i) => [wid(i), seenState(1, iso(0))])),
    )
    const plan = dailyPlan(words, p, opts({ newPerDay: 5, extraNew: 7 }))
    expect(plan.new).toHaveLength(7)
    expect(plan.done).toBe(false)
  })

  it('test_porcja_ograniczona_dlugoscia_sesji', () => {
    const p = prog(
      Object.fromEntries(Array.from({ length: 20 }, (_, i) => [wid(i), seenState(-2)])),
    )
    const plan = dailyPlan(words, p, opts({ newPerDay: 10, sessionLen: 15 }))
    expect(plan.session).toHaveLength(15)
    expect(plan.session.every((w) => seen(p, w.id))).toBe(true) // same powtórki
    expect([plan.reviews.length, plan.new.length]).toEqual([20, 10])
  })

  it('test_wyczerpana_pula_nowych', () => {
    const p = prog(Object.fromEntries(words.map((w) => [w.id, seenState(5)])))
    const plan = dailyPlan(words, p, opts({ newPerDay: 10 }))
    expect([plan.new, plan.unseen, plan.done]).toEqual([[], 0, true])
  })

  it('test_blad_z_dzisiaj_wraca_jako_powtorka', () => {
    const p = prog()
    recordAnswer(p, 'w05', false, TODAY) // błąd → termin dziś
    const plan = dailyPlan(words, p, opts({ newPerDay: 3 }))
    expect(ids(plan.reviews)).toEqual(['w05'])
    expect(plan.new).toHaveLength(2) // w05 zużyło 1 z 3
  })

  it('test_kolejne_nowe_slowa_z_pominieciem_obecnych_w_sesji', () => {
    const p = prog({ w02: seenState(3) }) // A2, już ćwiczone
    const a2 = words.filter((w) => w.level === 'A2').map((w) => w.id)
    const exclude = new Set([a2[1] as string, a2[2] as string])
    const got = nextNewWords(words, p, { count: 3, exclude, rng: seeded(5) })
    expect(got).toHaveLength(3)
    expect(got.every((w) => w.level === 'A2')).toBe(true)
    const forbidden = new Set(['w02', a2[1], a2[2]])
    expect(got.some((w) => forbidden.has(w.id))).toBe(false)
    expect(nextNewWords(words, p, { count: 0, rng: seeded(5) })).toEqual([])
  })

  it('test_juz_to_znam_pomija_cykl_powtorek', () => {
    const p = prog()
    const prev = markKnown(p, 'w05', { today: TODAY, rng: seeded(3) })
    expect(prev).toBeNull()
    const state = st(p, 'w05')
    expect(isLearned(p, 'w05')).toBe(true) // od razu „opanowane”
    expect(isDue(p, 'w05', TODAY)).toBe(false)
    expect(seen(p, 'w05')).toBe(true)
    const [lo, hi] = KNOWN_IVL_RANGE
    expect((state.ivl as number) >= lo && (state.ivl as number) <= hi).toBe(true)
    expect(state.due).toBe(iso(-(state.ivl as number)))
    expect([state.correct, state.wrong]).toEqual([0, 0]) // to nie była odpowiedź
  })

  it('test_juz_to_znam_nie_zuzywa_limitu_i_nie_jest_powtorka', () => {
    const p = prog()
    const rng = seeded(9)
    for (const id of ['w01', 'w02', 'w03']) markKnown(p, id, { today: TODAY, rng })
    expect(newToday(p, TODAY)).toBe(0)
    expect(reviewedToday(p, TODAY)).toBe(0)
    expect(knownCount(p)).toBe(3)
    const plan = dailyPlan(words, p, opts({ newPerDay: 5 }))
    expect(plan.new).toHaveLength(5) // pełny limit nadal dostępny
    const known = new Set(['w01', 'w02', 'w03'])
    expect(plan.new.some((w) => known.has(w.id))).toBe(false)
    expect(plan.reviews).toEqual([])
    expect(plan.unseen).toBe(37)
  })

  it('test_juz_to_znam_przezywa_zapis_i_czyszczenie', () => {
    const p = prog()
    markKnown(p, 'w05', { today: TODAY, ivl: 45 })
    expect(pruneProgress(p).has('w05')).toBe(true)
  })

  it('test_cofniecie_juz_to_znam', () => {
    const p = prog()
    let prev = markKnown(p, 'w05', { today: TODAY, rng: seeded(1) })
    restoreState(p, 'w05', prev)
    expect(p.has('w05')).toBe(false) // znów jest nowe
    p.set('w06', seenState(-2))
    const before = { ...st(p, 'w06') }
    prev = markKnown(p, 'w06', { today: TODAY, rng: seeded(1) })
    expect(prev).toEqual(before)
    restoreState(p, 'w06', prev)
    expect(st(p, 'w06')).toEqual(before)
  })

  it('test_po_znanym_slowie_dalej_dziala_zwykly_sm2', () => {
    const p = prog()
    markKnown(p, 'w05', { today: TODAY, ivl: 40 })
    recordAnswer(p, 'w05', true, TODAY) // powtórka kontrolna
    expect(st(p, 'w05').ivl).toBe(100) // 40 * 2.5
    expect('first' in st(p, 'w05')).toBe(false)
    expect(knownCount(p)).toBe(0) // ma już prawdziwą odpowiedź
    recordAnswer(p, 'w05', false, TODAY) // pomyłka → nauka od nowa
    expect(st(p, 'w05').ivl).toBe(0)
    expect(isLearned(p, 'w05')).toBe(false)
  })

  it('test_interwal_znanego_slowa_w_dozwolonych_granicach', () => {
    const p = prog()
    markKnown(p, 'a', { today: TODAY, ivl: 3 })
    markKnown(p, 'b', { today: TODAY, ivl: 5000 })
    expect(st(p, 'a').ivl).toBe(SM2_MATURE_IVL)
    expect(st(p, 'b').ivl).toBe(SM2_MAX_IVL)
  })

  it('test_prognoza', () => {
    expect(planForecast(3000, 10)).toEqual([50, 300])
    expect(planForecast(101, 10)).toEqual([50, 11])
    expect(planForecast(0, 0)).toEqual([5, 0])
  })
})

describe('plan dnia — losowość wstrzykiwana (różnica TS ↔ Python)', () => {
  const words = Array.from({ length: 30 }, (_, i) => ({
    id: `n${i}`,
    level: i % 2 ? 'A2' : 'B1',
  }))

  it('to samo ziarno daje ten sam plan, inne — inną kolejność w obrębie poziomu', () => {
    const a = dailyPlan(words, prog(), { today: TODAY, rng: seeded(1), newPerDay: 10 })
    const b = dailyPlan(words, prog(), { today: TODAY, rng: seeded(1), newPerDay: 10 })
    const c = dailyPlan(words, prog(), { today: TODAY, rng: seeded(2), newPerDay: 10 })
    expect(a.new).toEqual(b.new)
    expect(a.new.map((w) => w.id)).not.toEqual(c.new.map((w) => w.id))
    expect(c.new.every((w) => w.level === 'A2')).toBe(true)
  })

  it('interwał „już to znam” jest losowany z całego zakresu 30–90', () => {
    const seenIvls = new Set<number>()
    const rng = seeded(123)
    for (let i = 0; i < 3000; i++) {
      const p = prog()
      markKnown(p, 'w', { today: TODAY, rng })
      seenIvls.add(st(p, 'w').ivl as number)
    }
    expect(Math.min(...seenIvls)).toBe(30)
    expect(Math.max(...seenIvls)).toBe(90)
    expect(seenIvls.size).toBe(61)
  })
})
