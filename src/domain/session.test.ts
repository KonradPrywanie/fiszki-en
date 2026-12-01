/**
 * Silnik sesji — przepływy z `app.py`, których w `test_core.py` nie ma
 * (tam żyły w kodzie okienek): karta „Nowe słowo”, „już to znam” z cofnięciem,
 * powrót błędnego słowa, „Dalej z planem”.
 */
import { describe, expect, it } from 'vitest'
import { dailyPlan, newToday, reviewedToday } from './plan'
import {
  INTRO_GAP,
  answerItem,
  beginSession,
  canUndoKnown,
  currentItem,
  freeSessionWords,
  introKnown,
  introNext,
  pickMode,
  planItems,
  reviewWords,
  sessionAccuracy,
  undoKnown,
  wordItems,
  type Session,
} from './session'
import { isLearned, regrade, seen } from './sm2'
import type { Progress } from './types'
import { TODAY, iso, prog, seeded, st } from '@/test/helpers'

interface W {
  id: string
  level: string
}

const pool: W[] = Array.from({ length: 30 }, (_, i) => ({
  id: `w${String(i).padStart(2, '0')}`,
  level: i < 20 ? 'A2' : 'B1',
}))

function startPlan(progress: Progress, sessionLen = 5, newPerDay = 5): Session<W> {
  const plan = dailyPlan(pool, progress, { today: TODAY, rng: seeded(4), newPerDay, sessionLen })
  return beginSession(planItems(plan.session, progress), 'plan')
}

const kinds = (s: Session<W>) => s.items.map((i) => `${i.kind}:${i.word.id}`)

describe('sesja z planu dnia', () => {
  it('nowe słowo zaczyna od karty, a nie od sprawdzianu', () => {
    const p = prog()
    const s = startPlan(p)
    expect(s.items).toHaveLength(5)
    expect(s.items.every((i) => i.kind === 'intro')).toBe(true)
    expect(s.kind).toBe('plan')
  })

  it('słowo już ćwiczone idzie od razu do sprawdzenia, przed nowymi', () => {
    const p = prog({
      w07: { last: iso(3), correct: 1, wrong: 0, ivl: 1, rep: 1, ef: 2.5, due: iso(2) },
    })
    const s = startPlan(p)
    expect(s.items[0]).toEqual({ kind: 'word', word: pool[7] })
    expect(s.items.slice(1).every((i) => i.kind === 'intro')).toBe(true)
  })

  it('„Uczę się”: słowo wraca do sprawdzenia po trzech innych zadaniach', () => {
    const p = prog()
    const s = startPlan(p)
    const first = (currentItem(s) as { word: W }).word
    introNext(s, first)
    expect(s.pos).toBe(1)
    expect(s.items[1 + INTRO_GAP]).toEqual({ kind: 'word', word: first })
    expect(s.items).toHaveLength(6)
    expect(p.size).toBe(0) // karta niczego nie zapisuje w postępie
  })

  it('pod koniec sesji słowo wraca na jej koniec, nie poza nią', () => {
    const p = prog()
    const s = beginSession(planItems(pool.slice(0, 2), p), 'plan')
    introNext(s, pool[0] as W)
    expect(kinds(s)).toEqual(['intro:w00', 'intro:w01', 'word:w00'])
    introNext(s, pool[1] as W)
    expect(kinds(s)).toEqual(['intro:w00', 'intro:w01', 'word:w00', 'word:w01'])
    expect(currentItem(s)).toEqual({ kind: 'word', word: pool[0] })
  })

  it('pełne przejście porcji: karty, sprawdzenia, podsumowanie', () => {
    const p = prog()
    const s = startPlan(p)
    let guard = 0
    for (let item = currentItem(s); item; item = currentItem(s)) {
      if (item.kind === 'intro') introNext(s, item.word)
      else answerItem(s, item.word, p, 'good', TODAY)
      expect(guard++).toBeLessThan(50)
    }
    expect([s.answeredCount, s.correctCount, sessionAccuracy(s)]).toEqual([5, 5, 100])
    expect(newToday(p, TODAY)).toBe(5)
    expect(reviewedToday(p, TODAY)).toBe(5)
    // Dzienny limit wyczerpany, wszystko „dobrze” → jutro; plan na dziś wykonany.
    const after = dailyPlan(pool, p, { today: TODAY, rng: seeded(1), newPerDay: 5, sessionLen: 5 })
    expect(after.done).toBe(true)
  })

  it('„Dalej z planem”: po porcji zostaje reszta limitu nowych słów', () => {
    const p = prog()
    const s = startPlan(p, 5, 10)
    for (let item = currentItem(s); item; item = currentItem(s)) {
      if (item.kind === 'intro') introNext(s, item.word)
      else answerItem(s, item.word, p, 'good', TODAY)
    }
    const next = dailyPlan(pool, p, { today: TODAY, rng: seeded(2), newPerDay: 10, sessionLen: 5 })
    expect([next.done, next.new.length, next.reviews.length]).toEqual([false, 5, 0])
    expect(next.new.some((w) => seen(p, w.id))).toBe(false)
  })
})

describe('odpowiedzi w sesji', () => {
  it('„nie znam” odsyła słowo na koniec kolejki i zapamiętuje błąd', () => {
    const p = prog()
    const s = beginSession(wordItems(pool.slice(0, 3)))
    const w0 = pool[0] as W
    const res = answerItem(s, w0, p, 'again', TODAY)
    expect(res).toEqual({ prev: null, correct: false })
    expect(kinds(s)).toEqual(['word:w00', 'word:w01', 'word:w02', 'word:w00'])
    expect(s.missed).toEqual([w0])
    expect([s.pos, s.answeredCount, s.correctCount]).toEqual([1, 1, 0])
    // Drugi błąd na tym samym słowie nie dubluje go na liście błędów.
    answerItem(s, pool[1] as W, p, true, TODAY)
    answerItem(s, pool[2] as W, p, 'hard', TODAY)
    answerItem(s, w0, p, false, TODAY)
    expect(s.missed).toEqual([w0])
    expect(st(p, 'w00').wrong).toBe(2)
    expect(sessionAccuracy(s)).toBe(50)
  })

  it('zmiana oceny po poprawnej odpowiedzi: „łatwe” zamiast „dobrze”', () => {
    const p = prog()
    const s = beginSession(wordItems(pool.slice(0, 1)))
    const w0 = pool[0] as W
    const { prev, correct } = answerItem(s, w0, p, true, TODAY)
    expect(correct).toBe(true)
    expect(st(p, 'w00').ivl).toBe(1)
    regrade(p, w0.id, prev, 'easy', TODAY)
    expect(st(p, 'w00').ivl).toBe(4)
    expect(st(p, 'w00').correct).toBe(1) // nadal jedna odpowiedź
    expect(s.answeredCount).toBe(1)
    expect(currentItem(s)).toBeNull()
  })

  it('skuteczność pustej sesji to 0, nie dzielenie przez zero', () => {
    expect(sessionAccuracy(beginSession<W>([]))).toBe(0)
  })
})

describe('„już to znam” i cofnięcie', () => {
  it('słowo dostaje długi interwał, a na jego miejsce dochodzi kolejne nowe', () => {
    const p = prog()
    const s = startPlan(p)
    const before = new Set(s.items.map((i) => i.word.id))
    const first = (currentItem(s) as { word: W }).word
    introKnown(s, first, pool, p, { today: TODAY, rng: seeded(8) })

    expect(isLearned(p, first.id)).toBe(true)
    expect(newToday(p, TODAY)).toBe(0) // nie zużywa dziennego limitu
    expect(s.answeredCount).toBe(0) // to nie odpowiedź
    expect(s.items).toHaveLength(6)
    const added = s.items[5]
    expect(added?.kind).toBe('intro')
    expect(before.has((added as { word: W }).word.id)).toBe(false)
    expect(s.pos).toBe(1)
    expect(canUndoKnown(s)).toBe(true)
  })

  it('cofnięcie widać tylko na ekranie zaraz po oznaczeniu', () => {
    const p = prog()
    const s = startPlan(p)
    introKnown(s, (currentItem(s) as { word: W }).word, pool, p, { today: TODAY, rng: seeded(8) })
    expect(canUndoKnown(s)).toBe(true)
    introNext(s, (currentItem(s) as { word: W }).word)
    expect(canUndoKnown(s)).toBe(false)
  })

  it('cofnięcie: słowo znów jest nowe, jego karta wraca od razu, zastępcze wypada', () => {
    const p = prog()
    const s = startPlan(p)
    const original = kinds(s)
    const first = (currentItem(s) as { word: W }).word
    introKnown(s, first, pool, p, { today: TODAY, rng: seeded(8) })
    const undone = undoKnown(s, p)

    expect(undone).toBe(first)
    expect(p.has(first.id)).toBe(false)
    expect(currentItem(s)).toEqual({ kind: 'intro', word: first })
    // Kolejka: przerobiona już karta, potem ta sama karta jeszcze raz i reszta.
    expect(kinds(s)).toEqual([original[0], ...original])
    expect(s.items.filter((i) => i.kind === 'intro').length).toBe(6)
    expect(canUndoKnown(s)).toBe(false)
    expect(undoKnown(s, p)).toBeNull() // drugi raz nie ma czego cofać
  })

  it('cofnięcie przywraca wcześniejszy stan słowa, gdy nie było nowe', () => {
    const state = { last: iso(4), correct: 2, wrong: 1, ivl: 6, rep: 2, ef: 2.36, due: iso(-2) }
    const p = prog({ w03: { ...state } })
    const s = beginSession<W>([{ kind: 'intro', word: pool[3] as W }], 'plan')
    introKnown(s, pool[3] as W, pool, p, { today: TODAY, rng: seeded(8) })
    expect(st(p, 'w03').known).toBe(TODAY)
    undoKnown(s, p)
    expect(st(p, 'w03')).toEqual(state)
  })

  it('gdy pula nowych słów jest pusta, sesja po prostu się kończy — i nadal da się cofnąć', () => {
    const tiny = pool.slice(0, 1)
    const p = prog()
    const s = beginSession(planItems(tiny, p), 'plan')
    introKnown(s, tiny[0] as W, tiny, p, { today: TODAY, rng: seeded(8) })
    expect(currentItem(s)).toBeNull() // podsumowanie
    expect(canUndoKnown(s)).toBe(true)
    undoKnown(s, p)
    expect(currentItem(s)).toEqual({ kind: 'intro', word: tiny[0] })
  })

  it('słowo zastępcze nie powtarza żadnego słowa z sesji, także już przerobionego', () => {
    const p = prog()
    const s = startPlan(p, 5, 5)
    const rng = seeded(21)
    // Przeklikujemy 25 znanych słów z rzędu — pula ma 30.
    for (let i = 0; i < 25; i++) {
      const item = currentItem(s)
      expect(item?.kind).toBe('intro')
      introKnown(s, (item as { word: W }).word, pool, p, { today: TODAY, rng })
    }
    const ids = s.items.map((i) => i.word.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toHaveLength(30)
    // Poziomy rosną: najpierw całe A2, dopiero potem B1.
    const levels = s.items.map((i) => i.word.level)
    expect(levels.lastIndexOf('A2')).toBeLessThan(levels.indexOf('B1'))
  })
})

describe('pozostałe rodzaje sesji', () => {
  const p = () =>
    prog({
      w00: { last: iso(5), correct: 1, wrong: 0, ivl: 1, rep: 1, ef: 2.5, due: iso(4) },
      w01: { last: iso(1), correct: 1, wrong: 0, ivl: 6, rep: 2, ef: 2.5, due: iso(-5) },
    })

  it('powtórka: tylko słowa już ćwiczone, których termin minął', () => {
    const got = reviewWords(pool, p(), { sessionLen: 15, today: TODAY, rng: seeded(1) })
    expect(got.map((w) => w.id)).toEqual(['w00'])
  })

  it('sesja dowolna: najpierw to, co do powtórki (z nowymi), słowo „na później” na końcu', () => {
    const got = freeSessionWords(pool, p(), { sessionLen: 30, today: TODAY, rng: seeded(1) })
    expect(got).toHaveLength(30)
    expect(got.at(-1)?.id).toBe('w01')
    expect(freeSessionWords(pool, p(), { sessionLen: 10, today: TODAY, rng: seeded(1) })).toHaveLength(10)
  })

  it('tryb mieszany losuje jeden z trzech rodzajów zadań', () => {
    const rng = seeded(5)
    const seenModes = new Set<string>()
    for (let i = 0; i < 200; i++) seenModes.add(pickMode('mixed', rng))
    expect([...seenModes].sort()).toEqual(['flashcards', 'gap', 'typing'])
    expect(pickMode('gap', rng)).toBe('gap')
  })
})
