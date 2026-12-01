/**
 * Zgodność z wersją okienkową: te same dane wejściowe → ten sam wynik co
 * PRAWDZIWY `core.py`.
 *
 * `scripts/build_data.py` uruchamia `core.py` i zapisuje jego odpowiedzi do
 * `__golden__/golden.json`. Tutaj liczymy to samo portem w TypeScripcie.
 * Przeniesione testy jednostkowe sprawdzają reguły; ten plik sprawdza, że port
 * nie rozjechał się z oryginałem w szczegółach, których testy nie nazywają:
 * zaokrąglenia, kolejność działań na liczbach zmiennoprzecinkowych, białe
 * znaki, wielkość liter, słownik znanych form na całej bazie.
 */
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  activityGrid,
  activityShade,
  activitySummary,
  currentStreak,
  lastDaysCounts,
} from './activity'
import {
  answerVariants,
  buildLexicon,
  buildPlIndex,
  checkTyped,
  foldDiacritics,
  norm,
  normalizeAnswer,
  synonymAnswer,
} from './answers'
import { addDays } from './dates'
import { blankSentence } from './gap'
import {
  checkExercise,
  diffCounts,
  gapFilled,
  grammarSession,
  prepGrammar,
  topicStats,
} from './grammar'
import {
  dailyPlan,
  knownCount,
  markKnown,
  newToday,
  planForecast,
  reviewedToday,
} from './plan'
import { pyRound, pyRoundTo } from './pyround'
import { isDue, isLearned, nextIntervals, recordAnswer, seen, sm2Next } from './sm2'
import { categoryStats, hardWords, totals } from './stats'
import type { Activity, Grade, GradeInput, Progress, WordState } from './types'
import { prepWords, stageStats, wordStage } from './words'
import { plain, readData, readGrammar, readWords, seeded } from '@/test/helpers'

interface Golden {
  meta: { source: Record<string, string> }
  round: { int: Array<[number, number]>; three: Array<[number, number]> }
  sm2: {
    ivls: number[]
    reps: number[]
    efs: number[]
    grades: Grade[]
    out: Array<[number, number, number]>
    chains: Array<{ grades: string; steps: Array<[number, number, number]> }>
  }
  normalize: Array<[string, string, string, string]>
  variants: Array<[string, string[]]>
  typed: Array<[string, string[], boolean, boolean]>
  synonyms: Array<[string, number, string | null]>
  lexicon: { size: number; sha256: string; size_words_only: number; sha256_words_only: string }
  pl_index: { size: number; sha256: string }
  words: { count: number; ids_sha256: string; stage_rule: string }
  gaps: { count: number; sha256: string; sample: Array<[number, string]> }
  history: {
    today: string
    pool: number
    ops: Array<[number, 'known' | 'answer', number, GradeInput]>
    progress: Record<string, WordState>
    totals: Record<string, number>
    new_today: number
    reviewed_today: number
    reviewed_today_pool100: number
    known_count: number
    hard_words: Array<[string, number, number, number]>
    category_stats: Array<Record<string, string | number>>
    stage_stats: Record<string, Record<string, number>>
    due_ids: string[]
    learned_ids: string[]
    plan: {
      review_dues: string[]
      review_ids: string[]
      new_count: number
      new_levels: string[]
      new_done: number
      unseen: number
      session_len: number
      done: boolean
    }
    next_intervals: Record<string, Record<Grade, number>>
  }
  activity: {
    today: string
    activity: Record<string, number>
    streak: number
    last7: Array<[string, number]>
    grid: Array<Array<[string, number] | null>>
    summary: Record<string, number | string | null>
    shades: Array<[number, number | null, number]>
  }
  forecast: Array<[number, number, [number, number]]>
  grammar: {
    /** Dla każdego ćwiczenia (w kolejności z pliku): [wpisana odpowiedź, 1 = zaliczona]. */
    cases: Array<Array<[string, 0 | 1]>>
    count: number
    ops: Array<[day: number, topic: number, exercise: number, ok: boolean]>
    topic_stats: Array<Record<string, number>>
    diff_counts: Array<Record<string, number>>
    due_only_ids: string[][]
    full: Array<[topic: number, exercise: number, sentence: string]>
  }
}

const golden = JSON.parse(
  readFileSync(fileURLToPath(new URL('./__golden__/golden.json', import.meta.url)), 'utf8'),
) as Golden

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')

const rawWords = readWords()
const words = prepWords(rawWords)
const grammar = readGrammar()
const lexicon = buildLexicon(words, grammar)

describe('wzorzec z core.py — przygotowanie', () => {
  it('wzorzec powstał z tych samych danych, które ma aplikacja', () => {
    const meta = readData<{ source: Record<string, string> }>('meta.json')
    expect(golden.meta.source, 'uruchom „npm run data” — wzorzec i dane są z różnych przebiegów').toEqual(
      meta.source,
    )
  })

  it('te same hasła, w tej samej kolejności, z tymi samymi identyfikatorami', () => {
    expect(words.length).toBe(golden.words.count)
    expect(sha256(words.map((w) => w.id).join('\n'))).toBe(golden.words.ids_sha256)
  })

  it('reguła etapu daje to samo dla każdego hasła', () => {
    const rule = rawWords.map((w) => String(wordStage({ ...w, stage: null }))).join('')
    expect(rule).toBe(golden.words.stage_rule)
  })
})

describe('wzorzec z core.py — zaokrąglenia i SM-2', () => {
  it('round(x): połówki do parzystej', () => {
    for (const [x, want] of golden.round.int) expect(pyRound(x), String(x)).toBe(want)
  })

  it('round(x, 3)', () => {
    for (const [x, want] of golden.round.three) expect(pyRoundTo(x, 3), String(x)).toBe(want)
  })

  it('sm2_next na siatce stanów i ocen', () => {
    const { ivls, reps, efs, grades, out } = golden.sm2
    let i = 0
    const diffs: string[] = []
    for (const ivl of ivls) {
      for (const rep of reps) {
        for (const ef of efs) {
          for (const g of grades) {
            const got = sm2Next(ivl, rep, ef, g)
            const want = out[i++] as [number, number, number]
            if (got[0] !== want[0] || got[1] !== want[1] || got[2] !== want[2]) {
              diffs.push(`sm2Next(${ivl}, ${rep}, ${ef}, ${g}) = ${got} zamiast ${want}`)
            }
          }
        }
      }
    }
    expect(i).toBe(out.length)
    expect(diffs.slice(0, 10)).toEqual([])
  })

  it('łańcuchy 40 ocen: EF i interwał nie rozjeżdżają się po drodze', () => {
    const letters: Record<string, Grade> = { a: 'again', h: 'hard', g: 'good', e: 'easy' }
    for (const chain of golden.sm2.chains) {
      let [ivl, rep, ef] = [0, 0, 2.5]
      const steps: Array<[number, number, number]> = []
      for (const ch of chain.grades) {
        ;[ivl, rep, ef] = sm2Next(ivl, rep, ef, letters[ch] as Grade)
        steps.push([ivl, rep, ef])
      }
      expect(steps, chain.grades).toEqual(chain.steps)
    }
  })

  it('prognoza obciążenia', () => {
    for (const [unseen, perDay, want] of golden.forecast) {
      expect(planForecast(unseen, perDay), `${unseen}/${perDay}`).toEqual(want)
    }
  })
})

describe('wzorzec z core.py — sprawdzanie odpowiedzi', () => {
  it('normalizacja, ogonki, postać do porównań', () => {
    for (const [s, n, folded, normed] of golden.normalize) {
      expect(normalizeAnswer(s), JSON.stringify(s)).toBe(n)
      expect(foldDiacritics(s), JSON.stringify(s)).toBe(folded)
      expect(norm(s), JSON.stringify(s)).toBe(normed)
    }
  })

  it('warianty oczekiwanej odpowiedzi', () => {
    for (const [s, want] of golden.variants) {
      expect([...answerVariants(s)].sort(), JSON.stringify(s)).toEqual(want)
    }
  })

  it('słownik znanych form jest identyczny (z gramatyką i bez)', () => {
    expect(lexicon.size).toBe(golden.lexicon.size)
    expect(sha256([...lexicon].sort().join('\n'))).toBe(golden.lexicon.sha256)
    const wordsOnly = buildLexicon(words)
    expect(wordsOnly.size).toBe(golden.lexicon.size_words_only)
    expect(sha256([...wordsOnly].sort().join('\n'))).toBe(golden.lexicon.sha256_words_only)
  })

  it('słownik z pliku lexicon-grammar.json jest tym samym słownikiem', () => {
    const lean = buildLexicon(words, null, readData<string[]>('lexicon-grammar.json'))
    expect(sha256([...lean].sort().join('\n'))).toBe(golden.lexicon.sha256)
  })

  it('indeks polskich tłumaczeń jest identyczny', () => {
    const idx = buildPlIndex(words)
    expect(idx.size).toBe(golden.pl_index.size)
    const lines = [...idx.entries()]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${k}\t${[...v].sort().join(',')}`)
    expect(sha256(lines.join('\n'))).toBe(golden.pl_index.sha256)
  })

  it(`check_typed: ${golden.typed.length} przypadków ze słownikiem i bez`, () => {
    const diffs: string[] = []
    for (const [typed, expected, withLex, withoutLex] of golden.typed) {
      const a = checkTyped(typed, expected, lexicon)
      const b = checkTyped(typed, expected)
      if (a !== withLex || b !== withoutLex) {
        diffs.push(`${JSON.stringify(typed)} → ${JSON.stringify(expected)}: ${a}/${b} zamiast ${withLex}/${withoutLex}`)
      }
    }
    expect(diffs.slice(0, 10)).toEqual([])
  })

  it(`synonym_answer: ${golden.synonyms.length} przypadków`, () => {
    const idx = buildPlIndex(words)
    const diffs: string[] = []
    for (const [typed, wordIndex, want] of golden.synonyms) {
      const got = synonymAnswer(typed, words[wordIndex] as (typeof words)[number], idx)
      if (got !== want) diffs.push(`${JSON.stringify(typed)} @${wordIndex}: ${got} zamiast ${want}`)
    }
    expect(diffs.slice(0, 10)).toEqual([])
  })
})

describe('wzorzec z core.py — luki', () => {
  it('zdanie z luką dla każdego hasła bazy', () => {
    const sentences = words.map((w) => blankSentence(w.en, w.example) ?? '<NONE>')
    for (const [i, want] of golden.gaps.sample) expect(sentences[i], `#${i}`).toBe(want)
    expect(sentences.length).toBe(golden.gaps.count)
    expect(sha256(sentences.join('\n'))).toBe(golden.gaps.sha256)
  })
})

describe('wzorzec z core.py — trzy tygodnie nauki odtworzone operacja po operacji', () => {
  const h = golden.history
  const pool = words.slice(0, h.pool)
  const progress: Progress = new Map()
  for (const [day, op, index, arg] of h.ops) {
    const today = addDays(h.today, day)
    const wid = (pool[index] as (typeof pool)[number]).id
    if (op === 'known') markKnown(progress, wid, { today, ivl: arg as number })
    else recordAnswer(progress, wid, arg, today)
  }

  it('stan każdego słowa jest identyczny co do pola', () => {
    expect(progress.size).toBe(Object.keys(h.progress).length)
    expect(plain(progress)).toEqual(h.progress)
    // Kolejność wpisów też — od niej zależy kolejność w eksporcie.
    expect([...progress.keys()]).toEqual(Object.keys(h.progress))
  })

  it('liczniki i agregaty', () => {
    expect(totals(progress)).toEqual(h.totals)
    expect(newToday(progress, h.today)).toBe(h.new_today)
    expect(reviewedToday(progress, h.today)).toBe(h.reviewed_today)
    const ids100 = new Set(pool.slice(0, 100).map((w) => w.id))
    expect(reviewedToday(progress, h.today, ids100)).toBe(h.reviewed_today_pool100)
    expect(knownCount(progress)).toBe(h.known_count)
    expect(categoryStats(pool, progress, h.today)).toEqual(h.category_stats)
    expect(stageStats(pool, progress)).toEqual(h.stage_stats)
  })

  it('trudne słowa w tej samej kolejności', () => {
    const got = hardWords(pool, progress, { limit: 25 }).map((r) => [r.word.id, r.wrong, r.correct, r.acc])
    expect(got).toEqual(h.hard_words)
  })

  it('terminy: zaległe i opanowane', () => {
    const due = pool.filter((w) => isDue(progress, w.id, h.today) && seen(progress, w.id)).map((w) => w.id)
    expect(due.sort()).toEqual(h.due_ids)
    expect(pool.filter((w) => isLearned(progress, w.id)).map((w) => w.id).sort()).toEqual(h.learned_ids)
  })

  it('plan dnia: te same powtórki w kolejności terminów, ten sam limit nowych', () => {
    const plan = dailyPlan(pool, progress, {
      today: h.today, rng: seeded(1), newPerDay: 10, sessionLen: 15,
    })
    expect(plan.reviews.map((w) => progress.get(w.id)?.due ?? '')).toEqual(h.plan.review_dues)
    expect(plan.reviews.map((w) => w.id).sort()).toEqual(h.plan.review_ids)
    expect(plan.new.length).toBe(h.plan.new_count)
    expect(plan.new.map((w) => w.level)).toEqual(h.plan.new_levels)
    expect(plan.newDone).toBe(h.plan.new_done)
    expect(plan.unseen).toBe(h.plan.unseen)
    expect(plan.session.length).toBe(h.plan.session_len)
    expect(plan.done).toBe(h.plan.done)
  })

  it('podpisy interwałów na przyciskach ocen', () => {
    for (const [wid, want] of Object.entries(h.next_intervals)) {
      expect(nextIntervals(progress, wid), wid).toEqual(want)
    }
  })
})

describe('wzorzec z core.py — gramatyka', () => {
  const g = golden.grammar
  const topics = prepGrammar(grammar)
  const exercises = topics.flatMap((t) => t.exercises)

  it(`check_exercise: ${g.count} odpowiedzi na wszystkie ${g.cases.length} ćwiczeń`, () => {
    expect(exercises.length).toBe(g.cases.length)
    const diffs: string[] = []
    let checked = 0
    exercises.forEach((ex, n) => {
      for (const [given, want] of g.cases[n] ?? []) {
        checked++
        const got = checkExercise(ex, given, lexicon)
        if (got !== (want === 1)) {
          diffs.push(`${ex.id} (${ex.type}) „${given}” → ${got}, a core.py: ${want === 1} [wzorzec: ${ex.answer}]`)
        }
      }
    })
    expect(checked).toBe(g.count)
    expect(diffs.slice(0, 10)).toEqual([])
  })

  it('pełne zdanie po wstawieniu odpowiedzi w lukę', () => {
    for (const [ti, ei, want] of g.full) {
      const ex = topics[ti]?.exercises[ei]
      expect(gapFilled(ex?.q ?? '', ex?.answer), `${ti}/${ei}`).toBe(want)
    }
  })

  it('rozkład trudności w każdym temacie', () => {
    expect(topics.map((t) => diffCounts(t))).toEqual(g.diff_counts)
  })

  it('statystyki tematów i powtórka zaległych po dziesięciu dniach odpowiedzi', () => {
    const today = golden.history.today
    const progress: Progress = new Map()
    for (const [day, ti, ei, ok] of g.ops) {
      const ex = topics[ti]?.exercises[ei]
      if (!ex) throw new Error(`brak ćwiczenia ${ti}/${ei}`)
      recordAnswer(progress, ex.id, ok, addDays(today, day))
    }
    expect(topics.slice(0, 8).map((t) => topicStats(t, progress, today))).toEqual(g.topic_stats)
    const dueOnly = topics.slice(0, 6).map((t) =>
      grammarSession(t, progress, { today, rng: seeded(3), limit: 99, onlyDue: true })
        .map((e) => e.id)
        .sort(),
    )
    expect(dueOnly).toEqual(g.due_only_ids)
  })
})

describe('wzorzec z core.py — dziennik aktywności', () => {
  const a = golden.activity
  const activity: Activity = new Map(Object.entries(a.activity))

  it('seria, ostatnie dni, siatka 12 tygodni, podsumowanie', () => {
    expect(currentStreak(activity, a.today)).toBe(a.streak)
    expect(lastDaysCounts(activity, a.today, 7)).toEqual(a.last7)
    expect(activityGrid(activity, a.today, 12)).toEqual(a.grid)
    const s = activitySummary(activity, a.today, 12)
    expect({
      today: s.today, best_count: s.bestCount, best_day: s.bestDay,
      total: s.total, days: s.days, streak: s.streak,
    }).toEqual(a.summary)
  })

  it('odcienie kalendarza', () => {
    for (const [n, goal, want] of a.shades) expect(activityShade(n, goal), `${n}/${goal}`).toBe(want)
  })
})
