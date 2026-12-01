/**
 * Przeniesione 1:1 z `tests/test_core.py`: TestGramatykaLogika,
 * TestTrudnoscCwiczen, TestBazaGramatyki, TestGramatykaBezPoblazania.
 * Nazwy testów jak w Pythonie.
 */
import { describe, expect, it } from 'vitest'
import { buildLexicon } from './answers'
import { opcodes } from './difflib'
import {
  DEFAULT_DIFF,
  GAP,
  answerGrammarRun,
  beginGrammarRun,
  checkExercise,
  currentExercise,
  diffCounts,
  exDiff,
  fullSentence,
  gapFilled,
  grammarRunAccuracy,
  grammarSession,
  grammarTotals,
  groupTopics,
  prepGrammar,
  shuffledOptions,
  topicStats,
  type Topic,
} from './grammar'
import { recordAnswer } from './sm2'
import { LEVELS, prepWords } from './words'
import { TODAY, prog, readGrammar, readWords, seeded } from '@/test/helpers'

describe('TestGramatykaLogika', () => {
  const topic: Topic = {
    id: 't', title: 'T', group: 'G', level: 'B1',
    summary: 'x'.repeat(40), forms: [['a', 'b', 'c'], ['d', 'e', 'f']],
    pitfalls: ['p'],
    exercises: [
      { type: 'choice', q: 'I _____ it.', options: ['have done', 'did'],
        answer: 'have done', why: 'bo tak', id: 't#0', topic: 't' },
      { type: 'type', q: 'She _____ (go).', answer: 'has gone',
        accept: ["'s gone"], why: 'bo tak', id: 't#1', topic: 't' },
      { type: 'fix', q: 'I have seen him yesterday.',
        answer: 'I saw him yesterday.', why: 'bo tak', id: 't#2', topic: 't' },
    ],
  }
  const [choice, type, fix] = topic.exercises as [Topic['exercises'][0], Topic['exercises'][0], Topic['exercises'][0]]

  it('test_choice_wymaga_dokladnego_wyboru', () => {
    expect(checkExercise(choice, 'have done')).toBe(true)
    expect(checkExercise(choice, 'did')).toBe(false)
    expect(checkExercise(choice, 'have don')).toBe(false) // bez tolerancji
  })

  it('test_type_jest_tolerancyjny', () => {
    expect(checkExercise(type, 'has gone')).toBe(true)
    expect(checkExercise(type, "'s gone")).toBe(true) // z listy accept
    expect(checkExercise(type, 'has gonne')).toBe(true) // literówka
    expect(checkExercise(type, 'went')).toBe(false)
  })

  it('test_fix_porownuje_cale_zdanie', () => {
    expect(checkExercise(fix, 'I saw him yesterday')).toBe(true)
    expect(checkExercise(fix, 'I have seen him yesterday')).toBe(false)
  })

  it('test_gap_filled_wstawia_odpowiedz', () => {
    expect(gapFilled('I _____ it.', 'have done')).toBe('I have done it.')
  })

  it('test_topic_stats_i_sesja', () => {
    const p = prog()
    let stat = topicStats(topic, p, TODAY)
    expect([stat.total, stat.done, stat.learned]).toEqual([3, 0, 0])
    const s = grammarSession(topic, p, { today: TODAY, rng: seeded(1), limit: 2 })
    expect(s).toHaveLength(2)
    recordAnswer(p, 't#0', true, TODAY)
    recordAnswer(p, 't#1', false, TODAY)
    stat = topicStats(topic, p, TODAY)
    expect(stat.done).toBe(2)
    expect([stat.correct, stat.wrong]).toEqual([1, 1])
    expect(stat.accuracy).toBe(50)
  })

  it('test_powtorka_tylko_zalegle', () => {
    const p = prog()
    recordAnswer(p, 't#1', false, TODAY) // błąd → zalega dziś
    recordAnswer(p, 't#0', true, TODAY) // dobrze → jutro
    const due = grammarSession(topic, p, { today: TODAY, rng: seeded(1), onlyDue: true })
    expect(due.map((e) => e.id)).toEqual(['t#1'])
  })
})

describe('TestTrudnoscCwiczen', () => {
  it('test_domyslna_trudnosc_gdy_brak_pola', () => {
    expect(exDiff({ q: 'x' } as { diff?: unknown })).toBe(DEFAULT_DIFF)
  })

  it('test_nieznana_wartosc_wraca_do_domyslnej', () => {
    expect(exDiff({ diff: 'bardzo trudne' })).toBe(DEFAULT_DIFF)
  })

  it('test_rozpoznaje_poprawne_wartosci', () => {
    for (const d of ['easy', 'medium', 'hard']) expect(exDiff({ diff: d })).toBe(d)
  })

  it('test_sesja_ulozona_od_latwych', () => {
    const topic = {
      exercises: [
        { id: 'a', diff: 'hard', q: '1' },
        { id: 'b', diff: 'easy', q: '2' },
        { id: 'c', diff: 'medium', q: '3' },
        { id: 'd', q: '4' }, // brak pola = medium
      ],
    }
    const order = grammarSession(topic, prog(), { today: TODAY, rng: seeded(2), limit: 4 }).map(exDiff)
    expect(order[0]).toBe('easy')
    expect(order.at(-1)).toBe('hard')
  })

  it('test_diff_counts', () => {
    const topic = { exercises: [{ diff: 'easy' }, { diff: 'easy' }, { diff: 'hard' }, {}] }
    expect(diffCounts(topic)).toEqual({ easy: 2, medium: 1, hard: 1 })
  })
})

const topics = prepGrammar(readGrammar())

describe('TestBazaGramatyki', () => {
  // Sanity-checki wygenerowanej bazy gramatyki.
  it('test_baza_istnieje', () => {
    expect(topics.length).toBeGreaterThan(20)
  })

  it('test_pola_tematu', () => {
    for (const t of topics) {
      for (const k of ['id', 'title', 'group', 'level', 'summary', 'forms', 'pitfalls', 'exercises']) {
        expect(t, t.id).toHaveProperty(k)
      }
      expect(LEVELS as readonly string[], t.id).toContain(t.level)
      expect((t.forms ?? []).length, t.id).toBeGreaterThanOrEqual(2)
      expect((t.pitfalls ?? []).length, t.id).toBeGreaterThan(0)
    }
  })

  it('test_unikalne_id_tematow', () => {
    const ids = topics.map((t) => t.id)
    expect(ids.length).toBe(new Set(ids).size)
  })

  it('test_liczba_cwiczen', () => {
    for (const t of topics) expect(t.exercises.length, t.id).toBeGreaterThanOrEqual(12)
  })

  it('test_cwiczenia_poprawne', () => {
    const count = (text: string) => text.split(GAP).length - 1
    for (const t of topics) {
      for (const ex of t.exercises) {
        const tid = `${t.id}/${ex.id}`
        expect(['choice', 'type', 'fix'], tid).toContain(ex.type)
        expect((ex.answer ?? '').trim(), tid).toBeTruthy()
        expect((ex.why ?? '').trim(), tid).toBeTruthy()
        if (ex.type === 'choice') {
          expect(ex.options ?? [], tid).toContain(ex.answer)
          expect(count(ex.q ?? ''), tid).toBe(1)
          expect((ex.options ?? []).length, tid).toBeGreaterThanOrEqual(3)
        } else if (ex.type === 'type') {
          expect(count(ex.q ?? ''), tid).toBe(1)
        } else {
          expect(ex.q ?? '', tid).not.toContain(GAP)
          expect((ex.q ?? '').trim().toLowerCase(), tid).not.toBe((ex.answer ?? '').trim().toLowerCase())
        }
      }
    }
  })

  it('test_kazde_cwiczenie_ma_unikalne_id', () => {
    const ids = topics.flatMap((t) => t.exercises.map((ex) => ex.id))
    expect(ids.length).toBe(new Set(ids).size)
    expect(ids.length).toBe(1296)
  })

  it('test_trudnosc_ma_dozwolone_wartosci', () => {
    for (const t of topics) {
      for (const ex of t.exercises) {
        expect(['easy', 'medium', 'hard'], `${t.id}/${ex.id}`).toContain(exDiff(ex))
      }
    }
  })

  it('test_odpowiedz_wlasna_jest_uznawana', () => {
    // Poprawna odpowiedź z danych musi przechodzić przez checkExercise.
    for (const t of topics) {
      for (const ex of t.exercises) {
        expect(checkExercise(ex, ex.answer), `${t.id}/${ex.id}`).toBe(true)
      }
    }
  })
})

describe('TestGramatykaBezPoblazania', () => {
  // Sprawdzanie gramatyki: literówka tak, inna forma gramatyczna nie.
  const lex = buildLexicon(prepWords(readWords()), topics)

  const type = (answer: string, given: string, accept: string[] = []) =>
    checkExercise({ type: 'type', q: 'x _____ y', answer, accept }, given, lex)
  const fix = (wrong: string, answer: string, given: string) =>
    checkExercise({ type: 'fix', q: wrong, answer }, given, lex)

  it('test_koncowka_to_gramatyka_a_nie_literowka', () => {
    for (const [answer, given] of [
      ['walks', 'walk'], ['lived', 'live'], ['could swim', 'could swims'],
      ['plays', 'play'], ['thought', 'though'],
    ] as const) {
      expect(type(answer, given), `${answer} / ${given}`).toBe(false)
    }
  })

  it('test_inna_istniejaca_forma_nie_jest_literowka', () => {
    for (const [answer, given] of [['went', 'want'], ['sang', 'sung'], ['knew', 'know']] as const) {
      expect(type(answer, given), `${answer} / ${given}`).toBe(false)
    }
  })

  it('test_typowe_bledy_pisowni_form_sa_bledem', () => {
    for (const [answer, given] of [
      ['stopped', 'stoped'], ['studied', 'studyed'], ['bigger', 'biger'], ['coming', 'comeing'],
    ] as const) {
      expect(type(answer, given), `${answer} / ${given}`).toBe(false)
    }
  })

  it('test_przedimek_sie_liczy', () => {
    expect(type('an hour', 'a hour')).toBe(false)
    expect(type('the book', 'book')).toBe(false)
    expect(fix('She is a engineer.', 'She is an engineer.', 'She is a engineer.')).toBe(false)
    expect(fix('She is a engineer.', 'She is an engineer.', 'she is an engineer')).toBe(true)
  })

  it('test_literowka_poza_koncowka_nadal_wybaczana', () => {
    expect(type('has gone', 'has gonne')).toBe(true)
    expect(fix('I have seen him yesterday.', 'I saw him yesterday.', 'I saw him yestreday.')).toBe(true)
  })

  it('test_zdanie_bez_poprawki_nie_przechodzi', () => {
    expect(
      fix('She cans speak German very well.', 'She can speak German very well.', 'She cans speak German very well.'),
    ).toBe(false)
    expect(fix("I didn't knew that.", "I didn't know that.", "I didn't knew that.")).toBe(false)
  })

  it('test_literowka_w_poprawianym_wyrazie_nie_przechodzi', () => {
    // „drives” to wyraz, który trzeba było poprawić — tu literówki nie wybaczamy
    expect(fix('My father drive to work.', 'My father drives to work.', 'My father drivs to work.')).toBe(false)
  })

  it('test_poprawka_samej_interpunkcji_wymaga_interpunkcji', () => {
    const wrong = 'My mother who lives in Krakow is a doctor.'
    const answer = 'My mother, who lives in Krakow, is a doctor.'
    expect(fix(wrong, answer, 'My mother, who lives in Krakow, is a doctor')).toBe(true)
    expect(fix(wrong, answer, wrong)).toBe(false)
  })

  it('test_wariant_z_listy_accept', () => {
    expect(type('has gone', "'s gone", ["'s gone"])).toBe(true)
    expect(type('do not', 'don’t', ["don't"])).toBe(true)
  })

  it('test_w_calej_bazie_zdanie_z_bledem_nie_jest_uznawane', () => {
    for (const t of topics) {
      for (const ex of t.exercises) {
        if (ex.type === 'fix') expect(checkExercise(ex, ex.q, lex), `${t.id}: ${ex.q}`).toBe(false)
      }
    }
  })

  it('test_w_calej_bazie_wzorzec_i_warianty_sa_uznawane', () => {
    for (const t of topics) {
      for (const ex of t.exercises) {
        if (ex.type === 'choice') continue
        for (const a of [ex.answer, ...(ex.accept ?? [])]) {
          expect(checkExercise(ex, a, lex), `${t.id}: ${a}`).toBe(true)
        }
      }
    }
  })

  it('test_opcje_sa_tasowane', () => {
    const ex = { type: 'choice', options: ['a', 'b', 'c'], answer: 'a' }
    const first = new Set<string>()
    const rng = seeded(4)
    for (let i = 0; i < 60; i++) {
      const opts = shuffledOptions(ex, rng)
      expect([...opts].sort()).toEqual(['a', 'b', 'c'])
      first.add(opts[0] as string)
    }
    expect([...first].sort()).toEqual(['a', 'b', 'c'])
    expect(ex.options).toEqual(['a', 'b', 'c']) // dane nietknięte
  })
})

describe('moduł „Gramatyka”: lista tematów i sesja z tematu (z app.py)', () => {
  it('grupy alfabetycznie, w grupie od najłatwiejszego poziomu, potem po tytule', () => {
    const grouped = groupTopics(topics)
    expect(grouped.map(([name]) => name)).toEqual([
      'Czasowniki modalne', 'Czasy', 'Przyimki i łączniki', 'Przymiotniki i przysłówki',
      'Rzeczowniki i określniki', 'Struktury zdania', 'Tryby warunkowe',
    ])
    expect(grouped.reduce((n, [, list]) => n + list.length, 0)).toBe(36)
    const czasy = grouped.find(([name]) => name === 'Czasy')?.[1] ?? []
    expect(czasy.slice(0, 4).map((t) => `${t.level} ${t.title}`)).toEqual([
      'A2 Past Simple', 'A2 Present Continuous', 'A2 Present Simple', 'B1 Past Continuous',
    ])
    expect(czasy.map((t) => t.level)).toEqual([...czasy.map((t) => t.level)].sort())
  })

  it('temat bez grupy trafia do „Inne”, a dane wejściowe zostają w swojej kolejności', () => {
    const input = [
      { title: 'b', level: 'B1' },
      { title: 'a', level: 'B1', group: 'Zzz' },
      { title: 'c', level: 'A2' },
    ]
    expect(groupTopics(input)).toEqual([
      ['Inne', [{ title: 'c', level: 'A2' }, { title: 'b', level: 'B1' }]],
      ['Zzz', [{ title: 'a', level: 'B1', group: 'Zzz' }]],
    ])
    expect(input.map((t) => t.title)).toEqual(['b', 'a', 'c'])
  })

  it('nagłówek listy: tematy, zadania, opanowane, do powtórki', () => {
    const p = prog()
    expect(grammarTotals(topics, p, TODAY)).toEqual({ topics: 36, total: 1296, learned: 0, due: 0 })
    const first = topics[0] as Topic
    recordAnswer(p, `${first.id}#0`, false, TODAY) // błąd → do powtórki dziś
    recordAnswer(p, `${first.id}#1`, true, TODAY) // dobrze → jutro
    p.set(`${first.id}#2`, { last: TODAY, correct: 4, wrong: 0, ivl: 30, rep: 4, ef: 2.5, due: '2026-04-15' })
    expect(grammarTotals(topics, p, TODAY)).toEqual({ topics: 36, total: 1296, learned: 1, due: 1 })
  })

  it('sesja z tematu: wynik, lista „do przemyślenia”, koniec po ostatnim zadaniu', () => {
    const topic = topics[0] as Topic
    const items = grammarSession(topic, prog(), { today: TODAY, rng: seeded(6), limit: 4 })
    const run = beginGrammarRun(topic, items)
    expect(currentExercise(run)).toBe(items[0])
    answerGrammarRun(run, true)
    answerGrammarRun(run, false)
    answerGrammarRun(run, true)
    expect([run.pos, run.correct, run.missed]).toEqual([3, 2, [items[1]]])
    expect(currentExercise(run)).toBe(items[3])
    answerGrammarRun(run, false)
    expect(currentExercise(run)).toBeNull()
    expect(run.missed).toEqual([items[1], items[3]])
    expect(run.items).toHaveLength(4) // błędne zadanie nie wraca w tej samej sesji
    expect(grammarRunAccuracy(run)).toBe(50)
    answerGrammarRun(run, true) // po końcu sesji nic się nie dzieje
    expect([run.pos, run.correct]).toEqual([4, 2])
  })

  it('„Przećwicz błędy”: nowa sesja z samych pomyłek, z czystym licznikiem', () => {
    const topic = topics[0] as Topic
    const run = beginGrammarRun(topic, topic.exercises.slice(0, 3))
    answerGrammarRun(run, false)
    answerGrammarRun(run, true)
    answerGrammarRun(run, false)
    const again = beginGrammarRun(topic, run.missed)
    expect(again.items).toEqual([topic.exercises[0], topic.exercises[2]])
    expect([again.pos, again.correct, again.missed]).toEqual([0, 0, []])
    expect(grammarRunAccuracy(beginGrammarRun(topic, []))).toBe(0)
  })

  it('„Ćwicz” bierze najpierw nowe zadania, „Powtórka tematu” tylko zaległe', () => {
    const topic = topics[0] as Topic
    const p = prog()
    for (const i of [0, 1, 2]) recordAnswer(p, `${topic.id}#${i}`, false, TODAY)
    const practice = grammarSession(topic, p, { today: TODAY, rng: seeded(1), limit: 10 })
    expect(practice).toHaveLength(10)
    expect(practice.some((e) => ['#0', '#1', '#2'].some((s) => e.id.endsWith(s)))).toBe(false)
    const review = grammarSession(topic, p, { today: TODAY, rng: seeded(1), limit: 10, onlyDue: true })
    expect(review.map((e) => e.id).sort()).toEqual([`${topic.id}#0`, `${topic.id}#1`, `${topic.id}#2`])
  })
})

describe('gramatyka — szczegóły portu (różnice TS ↔ Python)', () => {
  it('opcodes jak difflib: wstawienie, zamiana, usunięcie', () => {
    expect(opcodes(['my', 'father', 'drive', 'to', 'work'], ['my', 'father', 'drives', 'to', 'work'])).toEqual([
      ['equal', 0, 2, 0, 2], ['replace', 2, 3, 2, 3], ['equal', 3, 5, 3, 5],
    ])
    expect(opcodes(['i', 'go'], ['i', 'will', 'go'])).toEqual([
      ['equal', 0, 1, 0, 1], ['insert', 1, 1, 1, 2], ['equal', 1, 2, 2, 3],
    ])
    expect(opcodes(['a', 'b', 'c'], ['a', 'c'])).toEqual([
      ['equal', 0, 1, 0, 1], ['delete', 1, 2, 1, 1], ['equal', 2, 3, 1, 2],
    ])
    expect(opcodes([], ['x'])).toEqual([['insert', 0, 0, 0, 1]])
    expect(opcodes(['x'], ['x'])).toEqual([['equal', 0, 1, 0, 1]])
  })

  it('odpowiedź ze znakiem $ nie psuje pełnego zdania', () => {
    expect(gapFilled('It costs _____ now.', '$5 or $& more')).toBe('It costs $5 or $& more now.')
    expect(gapFilled('_____ and _____', 'x')).toBe('x and _____') // tylko pierwsza luka
  })

  it('pełne zdanie: dla „popraw błąd” to odpowiedź, dla luki — zdanie z wstawioną formą', () => {
    expect(fullSentence({ type: 'fix', q: 'He go.', answer: 'He goes.' })).toBe('He goes.')
    expect(fullSentence({ type: 'type', q: 'He _____ (go).', answer: 'goes' })).toBe('He goes (go).')
  })

  it('każde ćwiczenie ma identyfikator „temat#numer” — klucz postępu jak w wersji okienkowej', () => {
    const first = topics[0] as Topic
    expect(first.exercises[0]?.id).toBe(`${first.id}#0`)
    expect(first.exercises[5]?.topic).toBe(first.id)
  })
})
