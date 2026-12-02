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
  dayBars,
  goalFraction,
  gridMonthLabels,
  heatHint,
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
import {
  buildFindExercise,
  buildTextExercise,
  findGapCandidates,
  gapCountFor,
  inflectLike,
  nextUserTextId,
  recordTextResult,
  textStats,
  wordCount,
  type GapCandidate,
  type ReadingText,
  type TextExercise,
  type TextResult,
  type TextsProgress,
} from './reading'
import {
  isDue,
  isLearned,
  newState,
  nextIntervals,
  recordAnswer,
  seen,
  sm2Next,
} from './sm2'
import {
  categoryStats,
  hardSummary,
  hardWords,
  intervalBuckets,
  shownCategories,
  totals,
} from './stats'
import type { Activity, Grade, GradeInput, Progress, Word, WordState } from './types'
import { STAGE1, prepWords, stageStats, wordStage } from './words'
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
    stats_view: {
      shown_cats: Record<string, string[]>
      shown_cats_fresh: string[]
      hard_count: number
      hard_worst: string | null
      hard_avg: number | null
      buckets: number[]
    }
  }
  activity: {
    today: string
    activity: Record<string, number>
    streak: number
    last7: Array<[string, number]>
    grid: Array<Array<[string, number] | null>>
    summary: Record<string, number | string | null>
    shades: Array<[number, number | null, number]>
    month_labels: Array<string | null>
    hints: Array<[day: string, count: number, text: string]>
    bars: { labels: Array<string | null>; counts: number[]; max: number; sum: number; empty_max: number }
    goal_fracs: Array<[done: number, goal: number, frac: number]>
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
  reading: {
    today: string
    stage1: number
    texts: Array<{
      id: string
      words: number
      max_gaps: number
      cands: number
      cands_sha: string
      cands1: number
      cands1_sha: string
      cands_b2: number
      gaps_none: GapRow[]
      gaps_prog: GapRow[]
      gaps_all8: GapRow[]
      find_prog: Array<[pl: string, answer: string, wordId: string]>
    }>
    inflect_distractors: string[]
    inflect_grid: Array<[base: string, answer: string, results: string[]]>
    inflect_real: Array<[word: string, base: string, answer: string, result: string]>
    result_ops: Array<[day: number, textId: string, correct: number, total: number]>
    results: Record<string, TextResult>
    stats: Record<string, { done: number; best: number; gaps: number }>
    next_ids: Array<[textIds: Array<string | null>, resultIds: string[], next: string]>
  }
}

/** Luka we wzorcu: [pozycja w tekście, forma z tekstu, identyfikator hasła]. */
type GapRow = [start: number, answer: string, wordId: string]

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

  it('ekran Statystyk: dobór kategorii, trudne słowa, rozkład interwałów', () => {
    const view = h.stats_view
    const cstats = categoryStats(pool, progress, h.today)
    for (const [limit, want] of Object.entries(view.shown_cats)) {
      expect(shownCategories(cstats, Number(limit)).map((r) => r.cat), `limit ${limit}`).toEqual(want)
    }
    // Bez postępu: największe kategorie, w kolejności z category_stats.
    expect(shownCategories(categoryStats(pool, new Map(), h.today)).map((r) => r.cat)).toEqual(
      view.shown_cats_fresh,
    )
    const hard = hardWords(pool, progress, { limit: 200 })
    const summary = hardSummary(hard)
    expect(hard.length).toBe(view.hard_count)
    expect(summary?.worst.word.id ?? null).toBe(view.hard_worst)
    expect(summary?.avgAcc ?? null).toBe(view.hard_avg)
    expect(intervalBuckets(pool, progress).map((b) => b.count)).toEqual(view.buckets)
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

describe('wzorzec z core.py — czytanki', () => {
  const r = golden.reading
  const texts = readData<ReadingText[]>('texts.json')
  const stage1 = words.filter((w) => wordStage(w) === STAGE1)

  /**
   * Postęp wyliczany z numeru hasła — ta sama reguła co `reading_state`
   * w `scripts/build_data.py`. Pokrywa wszystkie kombinacje „opanowane”
   * × „do powtórki”, od których zależy wybór luk.
   */
  const progress: Progress = new Map()
  const STATES: ReadonlyArray<readonly [ivl: number, due: number]> = [
    [30, 12], [30, 12], [4, -1], [4, -1], [25, 0], [6, 3], [6, 3],
  ]
  words.forEach((w, i) => {
    const k = (i * 7919) % 10
    if (k < 3) return
    const [ivl, due] = STATES[k - 3] as readonly [number, number]
    progress.set(w.id, {
      ...newState(),
      ivl,
      rep: 2,
      correct: 2,
      last: addDays(r.today, -1),
      due: addDays(r.today, due),
    })
  })

  const candSha = (cands: ReadonlyArray<GapCandidate<Word>>) =>
    sha256(cands.map((g) => `${g.start}\t${g.end}\t${g.text}\t${g.word.id}`).join('\n'))

  const gapRows = (ex: TextExercise<Word>): GapRow[] => {
    const rows: GapRow[] = []
    let pos = 0
    for (const part of ex.parts) {
      if (part.kind === 'text') {
        pos += part.text.length
      } else {
        const g = ex.gaps[part.index]
        if (!g) throw new Error(`brak luki ${part.index}`)
        rows.push([pos, g.answer, g.word.id])
        pos += g.answer.length
      }
    }
    return rows
  }

  it('wzorzec obejmuje wszystkie teksty i ten sam zbiór haseł etapu I', () => {
    expect(r.texts.map((t) => t.id)).toEqual(texts.map((t) => t.id))
    expect(stage1.length).toBe(r.stage1)
  })

  it('liczba słów i liczba luk każdego tekstu', () => {
    for (const [i, t] of texts.entries()) {
      const want = r.texts[i]
      expect(wordCount(t.body), t.id).toBe(want?.words)
      expect(gapCountFor(t.body), t.id).toBe(want?.max_gaps)
    }
  })

  it('find_gap_candidates: te same słowa w tych samych miejscach (cała baza, etap I, filtr poziomu)', () => {
    const diffs: string[] = []
    for (const [i, t] of texts.entries()) {
      const want = r.texts[i]
      const all = findGapCandidates(t.body, words)
      const first = findGapCandidates(t.body, stage1)
      if (all.length !== want?.cands || candSha(all) !== want.cands_sha) diffs.push(`${t.id}: cała baza`)
      if (first.length !== want?.cands1 || candSha(first) !== want.cands1_sha) diffs.push(`${t.id}: etap I`)
      if (findGapCandidates(t.body, words, 'B2').length !== want?.cands_b2) diffs.push(`${t.id}: B2`)
    }
    expect(diffs).toEqual([])
  })

  it('build_text_exercise: te same luki bez postępu, z postępem i na całej bazie', () => {
    const rng = seeded(11)
    for (const [i, t] of texts.entries()) {
      const want = r.texts[i]
      const maxGaps = gapCountFor(t.body)
      const none = buildTextExercise(t, stage1, { today: r.today, rng, maxGaps })
      const withProgress = buildTextExercise(t, stage1, { progress, today: r.today, rng, maxGaps })
      const all8 = buildTextExercise(t, words, { progress: new Map(), today: r.today, rng, maxGaps: 8 })
      expect(gapRows(none), `${t.id}: bez postępu`).toEqual(want?.gaps_none)
      expect(gapRows(withProgress), `${t.id}: z postępem`).toEqual(want?.gaps_prog)
      expect(gapRows(all8), `${t.id}: cała baza`).toEqual(want?.gaps_all8)
      // Fragmenty i luki składają się z powrotem w oryginalny tekst.
      const rebuilt = withProgress.parts
        .map((p) => (p.kind === 'text' ? p.text : withProgress.gaps[p.index]?.answer))
        .join('')
      expect(rebuilt, t.id).toBe(t.body)
    }
  })

  it('postęp zmienia wybór luk (wzorzec naprawdę sprawdza preferencje)', () => {
    const changed = r.texts.filter((t) => JSON.stringify(t.gaps_none) !== JSON.stringify(t.gaps_prog))
    expect(changed.length).toBeGreaterThan(r.texts.length / 2)
  })

  it('build_find_exercise: te same słowa do znalezienia i te same znaczenia', () => {
    for (const [i, t] of texts.entries()) {
      const ex = buildFindExercise(t, stage1, { progress, today: r.today, count: 8 })
      expect(ex.body).toBe(t.body)
      expect(ex.targets.map((x) => [x.pl, x.answer, x.word.id]), t.id).toEqual(r.texts[i]?.find_prog)
    }
  })

  it(`inflect_like: siatka przypadków brzegowych i ${golden.reading.inflect_real.length} form z tekstów`, () => {
    const diffs: string[] = []
    for (const [base, answer, results] of r.inflect_grid) {
      r.inflect_distractors.forEach((d, n) => {
        const got = inflectLike(d, base, answer)
        if (got !== results[n]) diffs.push(`${d} jak ${base}→${answer}: ${got}, a core.py: ${results[n]}`)
      })
    }
    for (const [word, base, answer, want] of r.inflect_real) {
      const got = inflectLike(word, base, answer)
      if (got !== want) diffs.push(`${word} jak ${base}→${answer}: ${got}, a core.py: ${want}`)
    }
    expect(diffs.slice(0, 10)).toEqual([])
  })

  it('wyniki tekstów po tygodniu czytania', () => {
    const tprog: TextsProgress = new Map()
    for (const [day, textId, correct, total] of r.result_ops) {
      recordTextResult(tprog, textId, correct, total, addDays(r.today, day))
    }
    expect(Object.fromEntries(tprog)).toEqual(r.results)
    for (const [textId, want] of Object.entries(r.stats)) {
      expect(textStats({ id: textId }, tprog), textId).toEqual(want)
    }
  })

  it('identyfikator kolejnego własnego tekstu', () => {
    for (const [textIds, resultIds, want] of r.next_ids) {
      const list = textIds.map((id) => (id === null ? {} : { id }))
      const results: TextsProgress = new Map(resultIds.map((id) => [id, { done: 1, best: 0, gaps: 0 }]))
      expect(nextUserTextId(list, results), JSON.stringify([textIds, resultIds])).toBe(want)
    }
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

  it('podpisy miesięcy pod siatką i opis dnia', () => {
    expect(gridMonthLabels(activityGrid(activity, a.today, 12))).toEqual(a.month_labels)
    for (const [day, n, want] of a.hints) expect(heatHint(day, n), day).toBe(want)
  })

  it('wykres 30 dni: słupki, podpisy co piąty dzień, skala i suma', () => {
    const bars = dayBars(activity, a.today, 30)
    expect(bars.bars.map((b) => b.label)).toEqual(a.bars.labels)
    expect(bars.bars.map((b) => b.count)).toEqual(a.bars.counts)
    expect([bars.max, bars.sum]).toEqual([a.bars.max, a.bars.sum])
    expect(dayBars(new Map(), a.today, 30).max).toBe(a.bars.empty_max)
  })

  it('wypełnienie pierścienia dziennego celu', () => {
    for (const [done, goal, want] of a.goal_fracs) {
      expect(goalFraction(done, goal), `${done}/${goal}`).toBe(want)
    }
  })

  it('odcienie kalendarza', () => {
    for (const [n, goal, want] of a.shades) expect(activityShade(n, goal), `${n}/${goal}`).toBe(want)
  })
})
