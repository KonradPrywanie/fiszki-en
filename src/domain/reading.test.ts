/**
 * Czytanki — testy przeniesione z `tests/test_core.py` (te same nazwy klas
 * i testów) oraz kilka własnych dla pomocników ekranu.
 */
import { describe, expect, it } from 'vitest'
import { GAP } from './gap'
import {
  buildFindExercise,
  buildTextExercise,
  checkFind,
  findGapCandidates,
  gapCountFor,
  gapHint,
  groupTexts,
  inflectLike,
  mergeReading,
  mergeTextResult,
  nextUserTextId,
  pickSpread,
  plainText,
  preparePastedText,
  recordTextResult,
  scorePct,
  sortUserTexts,
  sourceLabel,
  textStats,
  wordBank,
  wordCount,
  type ReadingText,
  type TextExercise,
  type TextsProgress,
} from './reading'
import { LEVELS, prepWords, wordId } from './words'
import { TODAY, prog, readData, readWords, seeded } from '@/test/helpers'

const words = prepWords(readWords())
const texts = readData<ReadingText[]>('texts.json')

/** Jak `core.build_text_exercise(text, words, {}, max_gaps=n)`. */
function exercise(body: string, maxGaps: number) {
  return buildTextExercise({ body }, words, { progress: prog(), today: TODAY, rng: seeded(), maxGaps })
}

/** Pozycje luk w tekście (suma długości fragmentów przed luką). */
function gapPositions<W>(ex: TextExercise<W>): number[] {
  let pos = 0
  const at: number[] = []
  for (const part of ex.parts) {
    if (part.kind === 'text') pos += part.text.length
    else at.push(pos)
  }
  return at
}

describe('TestCzytanie', () => {
  const body =
    'The company announced on Monday that it will move its headquarters to a ' +
    'new office in the city centre. The board approved the budget last week and ' +
    'the deadline for the move is the end of June. A spokesperson said the ' +
    'decision was based on rising costs and the need for a more flexible ' +
    'workplace. Several employees have visited the site and the manager ' +
    'confirmed that the furniture will arrive before the staff.'

  it('test_znajduje_slowa_z_bazy', () => {
    const ens = new Set(findGapCandidates(body, words).map((g) => g.word.en))
    for (const expected of ['company', 'budget', 'deadline', 'office']) {
      expect(ens, expected).toContain(expected)
    }
  })

  it('test_dopasowuje_formy_odmienione', () => {
    const found = new Map(findGapCandidates(body, words).map((g) => [g.text.toLowerCase(), g.word.en]))
    expect(found.get('announced')).toBe('announce')
    expect(found.get('costs')).toBe('cost')
  })

  it('test_pomija_slowa_funkcyjne', () => {
    const found = new Set(findGapCandidates(body, words).map((g) => g.text.toLowerCase()))
    for (const stop of ['the', 'and', 'that', 'will', 'for']) {
      expect(found, stop).not.toContain(stop)
    }
  })

  it('test_kazde_slowo_tylko_raz', () => {
    const ids = findGapCandidates(body, words).map((g) => g.word.id)
    expect(ids.length).toBe(new Set(ids).size)
  })

  it('test_luki_rozlozone_po_calym_tekscie', () => {
    const ex = exercise(body, 6)
    expect(ex.gaps.length).toBe(6)
    // ostatnia luka musi być w drugiej połowie tekstu
    const lastGapPos = Math.max(...gapPositions(ex))
    expect(lastGapPos).toBeGreaterThan(body.length * 0.4)
  })

  it('test_luki_nie_stoja_obok_siebie', () => {
    const at = gapPositions(exercise(body, 8))
    for (let i = 1; i < at.length; i++) {
      expect((at[i] as number) - (at[i - 1] as number)).toBeGreaterThanOrEqual(10)
    }
  })

  it('test_odpowiedz_jest_wsrod_opcji', () => {
    for (const g of exercise(body, 6).gaps) {
      expect(g.options, g.answer).toContain(g.answer)
      expect(g.options.length).toBeGreaterThanOrEqual(2)
    }
  })

  // Gdy odpowiedź jest odmieniona, opcje też muszą być — inaczej forma
  // podpowiada rozwiązanie.
  it('test_dystraktory_maja_zgodna_forme', () => {
    const ex = exercise('The company announced the results and reduced its costs last year.', 3)
    for (const g of ex.gaps) {
      if (g.answer.endsWith('ed') && g.answer !== g.word.en) {
        for (const o of g.options) {
          expect(o.endsWith('ed') || o.endsWith('d'), `${g.answer} / ${o}`).toBe(true)
        }
      }
    }
  })

  it('test_inflect_like', () => {
    const cases: Array<[string, string, string, string]> = [
      ['announce', 'announced', 'advertise', 'advertised'],
      ['cost', 'costs', 'expense', 'expenses'],
      ['rise', 'rising', 'grow', 'growing'],
      ['study', 'studies', 'carry', 'carries'],
      ['plan', 'planning', 'work', 'working'],
      ['stop', 'stopped', 'walk', 'walked'],
      ['go', 'went', 'come', 'come'],
    ]
    for (const [base, ans, dist, want] of cases) {
      expect(inflectLike(dist, base, ans), `${base}->${ans}`).toBe(want)
    }
  })

  it('test_postep_tekstu', () => {
    const tprog: TextsProgress = new Map()
    recordTextResult(tprog, 't1', 7, 10, TODAY)
    expect(tprog.get('t1')?.best).toBe(70)
    recordTextResult(tprog, 't1', 9, 10, TODAY)
    expect(tprog.get('t1')?.done).toBe(2)
    expect(tprog.get('t1')?.best).toBe(90)
    recordTextResult(tprog, 't1', 3, 10, TODAY)
    expect(tprog.get('t1')?.best).toBe(90) // najlepszy wynik zostaje
  })

  // Luka na „the Prime _____” (Minister) to zgadywanie nazwy, nie nauka.
  it('test_pomija_nazwy_wlasne_w_srodku_zdania', () => {
    const sample =
      'The Prime Minister met the European Commission in the Gulf region. ' +
      'The department confirmed the budget for the whole project.'
    const found = new Set(findGapCandidates(sample, words).map((g) => g.text))
    for (const proper of ['Minister', 'Commission', 'Gulf']) {
      expect(found, proper).not.toContain(proper)
    }
    // zwykłe słowa pisane małą literą nadal łapiemy
    expect(['department', 'budget', 'project'].some((w) => found.has(w))).toBe(true)
  })

  it('test_slowo_na_poczatku_zdania_jest_dozwolone', () => {
    const sample = 'Budget cuts were announced today. Costs will rise next year.'
    const found = new Set(findGapCandidates(sample, words).map((g) => g.text))
    expect(found.has('Budget') || found.has('Costs')).toBe(true)
  })

  it('test_pusty_tekst_nie_wybucha', () => {
    expect(exercise('', 5).gaps).toEqual([])
  })
})

describe('TestCwiczenieOdwrotne', () => {
  const body =
    'The company approved the budget for the new office. The manager ' +
    'confirmed that the deadline is in June and the staff will move ' +
    'to the building near the city centre after the holidays.'
  const find = (count: number) =>
    buildFindExercise({ body }, words, { progress: prog(), today: TODAY, count })

  it('test_tekst_zostaje_bez_luk', () => {
    const ex = find(5)
    expect(ex.body).toBe(body)
    expect(ex.body).not.toContain(GAP)
  })

  it('test_kazdy_cel_ma_polskie_znaczenie', () => {
    const ex = find(6)
    expect(ex.targets.length).toBeGreaterThan(0)
    for (const t of ex.targets) {
      expect(t.pl.trim(), t.answer).not.toBe('')
      expect(body).toContain(t.answer)
    }
  })

  it('test_sprawdzanie_przyjmuje_forme_z_tekstu_i_haslo', () => {
    const t = find(4).targets[0]
    if (!t) throw new Error('brak celu')
    expect(checkFind(t, t.answer)).toBe(true)
    expect(checkFind(t, t.word.en)).toBe(true)
    expect(checkFind(t, 'zupelnie-inne')).toBe(false)
  })
})

// Sanity-checki wbudowanych tekstów do czytania.
describe('TestBazaTekstow', () => {
  it('test_pola_tekstu', () => {
    for (const t of texts) {
      for (const k of ['id', 'title', 'level', 'body', 'source'] as const) {
        expect(t, `${t.id}: ${k}`).toHaveProperty(k)
      }
      expect(LEVELS as readonly string[], t.id).toContain(t.level)
      expect(wordCount(t.body), t.id).toBeGreaterThanOrEqual(100)
    }
  })

  it('test_unikalne_id', () => {
    const ids = texts.map((t) => t.id)
    expect(ids.length).toBe(new Set(ids).size)
  })

  // Teksty z gov.uk muszą mieć informację o licencji OGL.
  it('test_atrybucja_dla_zrodel_licencjonowanych', () => {
    for (const t of texts) {
      if (t.source === 'gov.uk') {
        expect(t.credit ?? '', t.id).toContain('Open Government Licence')
      }
    }
  })

  it('test_kazdy_tekst_daje_sensowne_cwiczenie', () => {
    const rng = seeded(7)
    for (const t of texts) {
      const ex = buildTextExercise(t, words, { progress: prog(), today: TODAY, rng, maxGaps: 8 })
      expect(ex.gaps.length, t.id).toBeGreaterThanOrEqual(5)
      for (const g of ex.gaps) expect(g.options, t.id).toContain(g.answer)
    }
  })
})

// Forma odmieniona musi trafić do hasła o pasującej części mowy.
describe('TestCzytanieCzescMowy', () => {
  const small = [
    { en: 'train', pl: ['pociąg'], pos: 'noun', cat: 'transport' },
    { en: 'ear', pl: ['ucho'], pos: 'noun', cat: 'body' },
    { en: 'interest', pl: ['odsetki'], pos: 'noun', cat: 'finance' },
    { en: 'announce', pl: ['ogłaszać'], pos: 'verb', cat: 'media' },
    { en: 'build', pl: ['budować'], pos: 'verb', cat: 'work' },
    { en: 'building', pl: ['budynek'], pos: 'noun', cat: 'city' },
    { en: 'cheap', pl: ['tani'], pos: 'adj', cat: 'shopping' },
    { en: 'cost', pl: ['koszt'], pos: 'noun', cat: 'finance' },
    { en: 'stop', pl: ['zatrzymać'], pos: 'verb', cat: 'daily' },
  ].map((w) => ({ ...w, id: wordId(w) }))

  const found = (body: string) =>
    new Map(findGapCandidates(body, small).map((g) => [g.text.toLowerCase(), g.word.en]))

  it('test_forma_czasownika_nie_trafia_do_rzeczownika', () => {
    const got = found('We are training hard and they were interested in the result.')
    expect(got.has('training')).toBe(false)
    expect(got.has('interested')).toBe(false)
  })

  it('test_przyslowek_na_ly_nie_trafia_do_rzeczownika', () => {
    expect(found('We arrived early in the morning today.').has('early')).toBe(false)
  })

  it('test_haslo_wygrywa_z_forma_odmieniona', () => {
    const got = found('The old building was sold and they stopped the work.')
    expect(got.get('building')).toBe('building')
    expect(got.get('stopped')).toBe('stop')
  })

  it('test_formy_zgodne_z_czescia_mowy_nadal_dzialaja', () => {
    const got = found('They announced that costs are rising and this one is cheaper.')
    expect(got.get('announced')).toBe('announce')
    expect(got.get('costs')).toBe('cost')
    expect(got.get('cheaper')).toBe('cheap')
  })
})

describe('TestIdentyfikatorWlasnegoTekstu', () => {
  const result = { done: 1, best: 0, gaps: 0 }

  it('test_pierwszy_tekst', () => {
    expect(nextUserTextId([], new Map())).toBe('user_1')
  })

  // były user_1 i user_2, usunięto pierwszy — nowy nie może być znowu user_2
  it('test_po_usunieciu_nie_powtarza_zajetego', () => {
    expect(nextUserTextId([{ id: 'user_2' }], new Map())).toBe('user_3')
  })

  it('test_nie_dziedziczy_wyniku_po_usunietym', () => {
    expect(nextUserTextId([], new Map([['user_4', result]]))).toBe('user_5')
  })

  it('test_ignoruje_obce_identyfikatory', () => {
    expect(nextUserTextId([{ id: 'fleet_of_spy_drones' }, { id: 'user_x' }, {}], null)).toBe('user_1')
  })
})

// --------------------------------------------------------------------------
// Poniżej testy własne tej wersji (pomocnicy ekranów czytanek).
// --------------------------------------------------------------------------
describe('wybór luk', () => {
  const cand = (start: number, en: string, text = en) => ({
    start,
    end: start + text.length,
    text,
    word: { id: `x:noun:${en}`, en },
  })

  it('bez kandydatów nie ma luk', () => {
    expect(pickSpread([], 100, 5, null, TODAY)).toEqual([])
  })

  it('z każdego przedziału tekstu bierze jedno słowo, w kolejności tekstu', () => {
    const cands = [cand(0, 'alpha'), cand(10, 'beta'), cand(120, 'gamma'), cand(260, 'delta')]
    const got = pickSpread(cands, 300, 3, null, TODAY)
    expect(got.map((g) => g.word.en)).toEqual(['alpha', 'gamma', 'delta'])
  })

  it('forma podstawowa wygrywa z odmienioną w tym samym przedziale', () => {
    const cands = [cand(0, 'cost', 'costs'), cand(50, 'budget')]
    expect(pickSpread(cands, 100, 1, null, TODAY).map((g) => g.word.en)).toEqual(['budget'])
  })

  it('słowo nieopanowane wygrywa z opanowanym, zaległe z niezaległym', () => {
    const cands = [cand(0, 'known'), cand(45, 'fresh'), cand(90, 'later')]
    const progress = prog({
      'x:noun:known': { ivl: 40, due: '2026-04-20' },
      'x:noun:later': { ivl: 5, due: '2026-03-20' },
    })
    expect(pickSpread(cands, 100, 1, progress, TODAY).map((g) => g.word.en)).toEqual(['fresh'])
  })

  it('luki nie stoją bliżej niż minimalny odstęp', () => {
    const cands = [cand(0, 'alpha'), cand(20, 'beta'), cand(60, 'gamma')]
    expect(pickSpread(cands, 80, 3, null, TODAY).map((g) => g.word.en)).toEqual(['alpha', 'gamma'])
  })
})

describe('pomocnicy ekranów czytanek', () => {
  it('liczba luk: jedna na 25 słów, od 5 do 12', () => {
    const body = (n: number) => Array.from({ length: n }, () => 'word').join(' ')
    expect(gapCountFor(body(60))).toBe(5)
    expect(gapCountFor(body(150))).toBe(6)
    expect(gapCountFor(body(274))).toBe(10)
    expect(gapCountFor(body(900))).toBe(12)
    expect(gapCountFor('')).toBe(5)
  })

  it('liczba słów liczy po białych znakach, także po nowych liniach', () => {
    expect(wordCount('  one two\nthree\t four  ')).toBe(4)
    expect(wordCount('')).toBe(0)
  })

  it('bank słów: odpowiedzi i po dwie pierwsze opcje, alfabetycznie bez względu na wielkość liter', () => {
    const gap = (answer: string, options: string[]) => ({
      answer,
      word: { id: answer, en: answer },
      options,
      given: null,
      correct: null,
    })
    const ex = {
      parts: [],
      gaps: [gap('costs', ['prices', 'costs', 'bills']), gap('Budget', ['Budget', 'apple'])],
    }
    expect(wordBank(ex)).toEqual(['apple', 'Budget', 'costs', 'prices'])
  })

  it('podpowiedź luki to polskie znaczenia, a bez nich pierwsza litera', () => {
    expect(gapHint({ answer: 'costs', word: { pl: ['koszt', 'wydatek'] } })).toBe('koszt, wydatek')
    expect(gapHint({ answer: 'costs', word: { pl: [] } })).toBe('c...')
    expect(gapHint({ answer: 'costs', word: {} })).toBe('c...')
  })

  it('tekst do czytania na głos pomija wycięte słowa', () => {
    const ex = exercise('The company approved the budget for the new office in the city centre.', 2)
    const plain = plainText(ex)
    for (const g of ex.gaps) expect(plain).not.toContain(g.answer)
    expect(plain.startsWith('The ')).toBe(true)
  })

  it('wynik w procentach zaokrągla w dół i znosi zero luk', () => {
    expect(scorePct(2, 3)).toBe(66)
    expect(scorePct(5, 5)).toBe(100)
    expect(scorePct(0, 0)).toBe(0)
  })

  it('wynik tekstu: licznik, liczba luk, data, statystyki nieznanego tekstu', () => {
    const tprog: TextsProgress = new Map()
    expect(textStats({ id: 'brak' }, tprog)).toEqual({ done: 0, best: 0, gaps: 0 })
    expect(recordTextResult(tprog, 't', 2, 3, TODAY)).toEqual({ done: 1, best: 66, gaps: 3, last: TODAY })
    recordTextResult(tprog, 't', 0, 0, '2026-03-17')
    expect(tprog.get('t')).toEqual({ done: 2, best: 66, gaps: 0, last: '2026-03-17' })
    expect(textStats({ id: 't' }, tprog)).toEqual({ done: 2, best: 66, gaps: 0 })
  })

  it('grupy na liście: najpierw własne teksty, potem źródła alfabetycznie', () => {
    const list = [
      { id: 'a', source: 'nasa' },
      { id: 'b', source: 'gov.uk' },
      { id: 'c' },
      { id: 'd', source: 'user' },
      { id: 'e', source: 'gov.uk' },
    ]
    const groups = groupTexts(list)
    expect(groups.map(([source]) => source)).toEqual(['user', 'gov.uk', 'nasa', 'own'])
    expect(groups[1]?.[1].map((t) => t.id)).toEqual(['b', 'e'])
  })

  it('każde źródło wbudowanych tekstów ma polski nagłówek', () => {
    for (const [source] of groupTexts(texts)) {
      expect(sourceLabel(source), source).not.toBe(source)
    }
    expect(sourceLabel('nieznane')).toBe('nieznane')
  })
})

describe('scalanie czytanek z pliku (import „Scal”)', () => {
  const text = (id: string, body: string): ReadingText => ({
    id, title: id, level: 'B1', cat: 'own', source: 'user', credit: '', body,
  })
  const res = (done: number, best: number, last: string, gaps = 8) => ({ done, best, gaps, last })

  it('wynik tego samego tekstu: nic nie ubywa, liczba luk z późniejszego podejścia', () => {
    expect(mergeTextResult(res(3, 60, '2026-03-10', 8), res(1, 90, '2026-03-12', 10))).toEqual(
      res(3, 90, '2026-03-12', 10),
    )
    expect(mergeTextResult(res(1, 90, '2026-03-12', 10), res(3, 60, '2026-03-10', 8))).toEqual(
      res(3, 90, '2026-03-12', 10),
    )
  })

  it('ten sam tekst (ta sama treść) nie jest dublowany, nawet pod innym numerem', () => {
    const current = { results: new Map([['user_1', res(1, 50, '2026-03-10')]]), userTexts: [text('user_1', 'Alpha.')] }
    const incoming = { results: new Map([['user_4', res(2, 70, '2026-03-12')]]), userTexts: [text('user_4', 'Alpha.')] }
    const merged = mergeReading(current, incoming)
    expect(merged.userTexts.map((t) => t.id)).toEqual(['user_1'])
    // Wynik z pliku trafia do tekstu, który już jest na urządzeniu.
    expect(Object.fromEntries(merged.results)).toEqual({ user_1: res(2, 70, '2026-03-12') })
  })

  it('inny tekst pod zajętym numerem dostaje nowy numer razem ze swoim wynikiem', () => {
    const current = { results: new Map([['user_1', res(1, 50, '2026-03-10')]]), userTexts: [text('user_1', 'Alpha.')] }
    const incoming = {
      results: new Map([['user_1', res(4, 100, '2026-03-12')], ['gov_text', res(1, 40, '2026-03-11')]]),
      userTexts: [text('user_1', 'Beta.'), text('user_2', 'Gamma.')],
    }
    const merged = mergeReading(current, incoming)
    expect(merged.userTexts.map((t) => [t.id, t.body])).toEqual([
      ['user_1', 'Alpha.'],
      ['user_2', 'Gamma.'],
      ['user_3', 'Beta.'],
    ])
    expect(Object.fromEntries(merged.results)).toEqual({
      user_1: res(1, 50, '2026-03-10'),
      user_3: res(4, 100, '2026-03-12'),
      gov_text: res(1, 40, '2026-03-11'),
    })
  })

  it('scalenie można powtarzać — drugi raz niczego nie zmienia', () => {
    const current = { results: new Map([['a', res(1, 50, '2026-03-10')]]), userTexts: [text('user_1', 'Alpha.')] }
    const incoming = { results: new Map([['a', res(2, 40, '2026-03-11')]]), userTexts: [text('user_1', 'Beta.')] }
    const once = mergeReading(current, incoming)
    const twice = mergeReading(once, incoming)
    expect(twice.userTexts).toEqual(once.userTexts)
    expect(Object.fromEntries(twice.results)).toEqual(Object.fromEntries(once.results))
  })

  it('plik z samymi wynikami albo samymi tekstami nie rusza reszty', () => {
    const current = { results: new Map([['a', res(1, 50, '2026-03-10')]]), userTexts: [text('user_1', 'Alpha.')] }
    const onlyResults = mergeReading(current, { results: new Map([['b', res(1, 10, '2026-03-11')]]), userTexts: null })
    expect(onlyResults.userTexts).toEqual(current.userTexts)
    expect([...onlyResults.results.keys()]).toEqual(['a', 'b'])
    const onlyTexts = mergeReading(current, { results: null, userTexts: [text('user_2', 'Beta.')] })
    expect(onlyTexts.userTexts.map((t) => t.id)).toEqual(['user_1', 'user_2'])
    expect(Object.fromEntries(onlyTexts.results)).toEqual(Object.fromEntries(current.results))
  })

  it('własne teksty są układane według numeru, nie alfabetycznie', () => {
    const list = ['user_10', 'user_2', 'obcy', 'user_1'].map((id) => ({ id }))
    expect(sortUserTexts(list).map((t) => t.id)).toEqual(['user_1', 'user_2', 'user_10', 'obcy'])
  })
})

describe('wklejanie własnego tekstu', () => {
  const article =
    'The company announced on Monday that it will move its headquarters to a new office in the ' +
    'city centre.\n\nThe board approved the budget last week and the deadline for the move is the ' +
    'end of June. A spokesperson said the decision was based on rising costs and the need for a ' +
    'more flexible workplace.   Several employees have visited the site and the manager confirmed ' +
    'that the furniture will arrive before the staff.'

  it('za krótki tekst jest odrzucany z komunikatem', () => {
    const got = preparePastedText({ title: 'x', body: 'Too short.', level: 'B1' }, words, [], new Map())
    expect(got).toEqual({ ok: false, message: 'Wklej przynajmniej 60 słów, żeby dało się zrobić luki.' })
  })

  it('tekst bez słów z bazy jest odrzucany z liczbą znalezionych', () => {
    const body = Array.from({ length: 70 }, (_, i) => `zzq${i}`).join(' ')
    const got = preparePastedText({ title: '', body, level: 'B1' }, words, [], new Map())
    expect(got.ok).toBe(false)
    if (!got.ok) expect(got.message).toContain('tylko 0 słów')
  })

  it('poprawny tekst dostaje identyfikator, źródło „user” i jeden akapit', () => {
    const got = preparePastedText(
      { title: '  Przeprowadzka  ', body: article, level: 'B2' },
      words,
      [{ id: 'user_2' }],
      new Map([['user_5', { done: 1, best: 50, gaps: 6 }]]),
    )
    if (!got.ok) throw new Error(got.message)
    expect(got.text).toMatchObject({
      id: 'user_6',
      title: 'Przeprowadzka',
      level: 'B2',
      cat: 'own',
      source: 'user',
      credit: '',
    })
    expect(got.text.body).not.toMatch(/\s{2,}|\n/)
    expect(wordCount(got.text.body)).toBe(wordCount(article))
  })

  it('pusty tytuł zastępuje „Mój tekst”', () => {
    const got = preparePastedText({ title: '   ', body: article, level: 'B1' }, words, [], new Map())
    expect(got.ok && got.text.title).toBe('Mój tekst')
  })
})
