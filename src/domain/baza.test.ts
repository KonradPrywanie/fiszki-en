/**
 * Testy na CAŁEJ wygenerowanej bazie (`public/data/…`) — przeniesione 1:1
 * z `tests/test_core.py`: TestBazaSlowek i TestLiterowkaCzyInneSlowo.
 *
 * Chronią przed zepsuciem danych i przed rozjechaniem się sprawdzania
 * odpowiedzi z wersją okienkową.
 */
import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { buildLexicon, checkTyped, foldDiacritics, oneTransposition, withinOne } from './answers'
import { buildGap } from './gap'
import {
  LEVELS,
  POS_CHOICES,
  STAGE1,
  STAGE1_B2_CATS,
  STAGE2,
  STAGES,
  WORD_KEYS,
  prepWords,
  wordId,
  wordStage,
} from './words'
import { readData, readGrammar, readWords, seeded } from '@/test/helpers'

const raw = readWords()

describe('TestBazaSlowek', () => {
  // Sanity-checki wbudowanej bazy — chronią przed zepsuciem danych.
  it('test_kazde_haslo_ma_wymagane_pola', () => {
    const want = [...WORD_KEYS].sort()
    for (const w of raw) expect(Object.keys(w).sort(), w.en).toEqual(want)
  })

  it('test_poprawne_wartosci_pos_i_level', () => {
    for (const w of raw) {
      expect(POS_CHOICES as readonly string[], w.en).toContain(w.pos)
      expect(LEVELS as readonly string[], w.en).toContain(w.level)
    }
  })

  it('test_brak_duplikatow', () => {
    const ids = raw.map(wordId)
    expect(ids.length).toBe(new Set(ids).size)
  })

  it('test_przyklad_zawiera_cale_slowo', () => {
    // Bez tego tryb luki nie może zbudować zadania.
    const rng = seeded(1)
    const head = raw.slice(0, 20)
    const zle = raw.filter((w) => buildGap(w, head, 3, rng) === null).map((w) => w.en)
    expect(zle).toEqual([])
  })

  it('test_tlumaczenia_niepuste', () => {
    for (const w of raw) {
      expect(w.pl.length, w.en).toBeGreaterThan(0)
      expect(w.pl.every((p) => p.trim()), w.en).toBe(true)
    }
  })

  it('test_kazde_haslo_ma_etap', () => {
    for (const w of raw) expect(STAGES as readonly unknown[], w.en).toContain(w.stage)
  })

  it('test_etap_zgodny_z_regula', () => {
    // Zapisany etap musi zgadzać się z regułą wordStage(). Gdyby ktoś dodał
    // partię słówek i zapomniał o assign_stages.py, ten test to wyłapie.
    const zle = raw.filter((w) => w.stage !== wordStage({ ...w, stage: null })).map((w) => w.en)
    expect(zle).toEqual([])
  })

  it('test_etap1_to_fundament', () => {
    // Etap I: cały A2 i B1 + B2 tylko z kategorii codziennych.
    for (const w of raw) {
      if (w.level === 'A2' || w.level === 'B1') expect(w.stage, w.en).toBe(STAGE1)
      else if (w.level === 'C1') expect(w.stage, w.en).toBe(STAGE2)
      else if (w.stage === STAGE1) expect(STAGE1_B2_CATS.has(w.cat), w.en).toBe(true)
    }
  })

  it('test_zadna_kategoria_nie_jest_pusta_w_etapie1', () => {
    // Wybór „kategoria + etap I” nie może dać pustej sesji.
    const cats = new Set(raw.map((w) => w.cat))
    const have = new Set(raw.filter((w) => w.stage === STAGE1).map((w) => w.cat))
    expect([...cats].filter((c) => !have.has(c)).sort()).toEqual([])
  })

  it('test_etap1_ma_okolo_trzech_tysiecy', () => {
    const n = raw.filter((w) => w.stage === STAGE1).length
    expect(n).toBeGreaterThanOrEqual(2800)
    expect(n).toBeLessThanOrEqual(3200)
  })
})

describe('TestLiterowkaCzyInneSlowo', () => {
  // Tolerancja jednej litery nie może zaliczać INNEGO słowa.
  const words = prepWords(raw)
  const lex = buildLexicon(words, readGrammar())

  it('test_pary_mylone_nie_sa_literowka', () => {
    for (const [typed, expected] of [
      ['affect', 'effect'], ['quite', 'quiet'], ['advice', 'advise'],
      ['desert', 'dessert'], ['loose', 'lose'], ['than', 'then'],
    ] as const) {
      expect(checkTyped(typed, [expected], lex), `${typed} / ${expected}`).toBe(false)
    }
  })

  it('test_inna_forma_tego_samego_slowa_nie_jest_literowka', () => {
    expect(checkTyped('invoices', ['invoice'], lex)).toBe(false)
    expect(checkTyped('parent', ['parents'], lex)).toBe(false)
  })

  it('test_prawdziwa_literowka_nadal_wybaczana', () => {
    for (const [typed, expected] of [
      ['invoic', 'invoice'], ['recieve', 'receive'], ['efect', 'effect'], ['freind', 'friend'],
    ] as const) {
      expect(checkTyped(typed, [expected], lex), `${typed} / ${expected}`).toBe(true)
    }
  })

  it('test_zadne_dwa_hasla_bazy_nie_sa_dla_siebie_literowka', () => {
    const ens = [
      ...new Set(
        words.filter((w) => !w.en.includes(' ') && w.en.length >= 4).map((w) => w.en.toLowerCase()),
      ),
    ].sort()
    const byLen = new Map<number, string[]>()
    for (const e of ens) {
      const bucket = byLen.get(e.length)
      if (bucket) bucket.push(e)
      else byLen.set(e.length, [e])
    }
    const bad: string[] = []
    for (const e of ens) {
      for (const other of [...(byLen.get(e.length) ?? []), ...(byLen.get(e.length + 1) ?? [])]) {
        if (other === e) continue
        if (withinOne(e, other) || oneTransposition(e, other)) {
          if (checkTyped(e, [other], lex)) bad.push(`${e} / ${other}`)
        }
      }
    }
    expect(bad).toEqual([])
  })

  it('test_wlasna_odpowiedz_kazdego_hasla_przechodzi', () => {
    for (const w of words) {
      expect(checkTyped(w.en, [w.en], lex), w.en).toBe(true)
      for (const p of w.pl) expect(checkTyped(p, w.pl, lex), `${w.en} / ${p}`).toBe(true)
    }
  })

  it('test_polskie_znaki_nie_sa_wymagane', () => {
    expect(checkTyped('ksiazka', ['książka'], lex)).toBe(true)
    expect(checkTyped('zolw', ['żółw'], lex)).toBe(true)
    expect(checkTyped('KSIĄŻKA', ['książka'], lex)).toBe(true)
  })

  it('test_dopowiedzenie_w_nawiasie_jest_opcjonalne', () => {
    const exp = ['zwalniać (z pracy)']
    expect(checkTyped('zwalniać', exp, lex)).toBe(true)
    expect(checkTyped('zwalniac z pracy', exp, lex)).toBe(true)
    expect(checkTyped('zwalniać (z pracy)', exp, lex)).toBe(true)
    expect(checkTyped('z pracy', exp, lex)).toBe(false)
  })

  it('test_fold_diacritics', () => {
    expect(foldDiacritics('żółw i gęś')).toBe('zolw i ges')
    expect(foldDiacritics('the UK’s')).toBe("the UK's")
  })
})

describe('dane aplikacji a źródło (public/data ↔ C:\\AI\\Angielski\\data)', () => {
  interface Meta {
    source: Record<string, string>
    counts: Record<string, number>
  }
  const meta = readData<Meta>('meta.json')

  it('liczniki w meta.json zgadzają się z plikami', () => {
    expect(meta.counts.words).toBe(raw.length)
    expect(meta.counts.categories).toBe(new Set(raw.map((w) => w.cat)).size)
    const grammar = readGrammar()
    expect(meta.counts.grammar_topics).toBe(grammar.length)
    expect(meta.counts.grammar_exercises).toBe(
      grammar.reduce((n, t) => n + (t.exercises ?? []).length, 0),
    )
    expect(meta.counts.texts).toBe(readData<unknown[]>('texts.json').length)
  })

  it('słownik z listy wyrazów gramatyki = słownik z całej gramatyki', () => {
    // Aplikacja nie pobiera gramatyki przy pierwszym wejściu — do słownika
    // znanych form dostaje samą listę wyrazów (lexicon-grammar.json).
    const words = prepWords(raw)
    const full = buildLexicon(words, readGrammar())
    const lean = buildLexicon(words, null, readData<string[]>('lexicon-grammar.json'))
    expect(lean.size).toBe(full.size)
    expect([...lean].every((t) => full.has(t))).toBe(true)
  })

  // Folder wersji okienkowej istnieje tylko na komputerze, na którym powstaje
  // baza. Tam pilnujemy, żeby wygenerowane pliki nie były starsze niż źródło;
  // gdzie indziej (np. na Renderze) test jest pomijany.
  const SRC = process.env.FISZKI_SRC ?? 'C:\\AI\\Angielski'
  const srcFile = (name: string) => `${SRC}\\data\\${name}`
  const hasSource = existsSync(srcFile('words.json'))

  it.skipIf(!hasSource)('wygenerowane dane są aktualne względem źródła', () => {
    for (const name of ['words.json', 'grammar.json', 'texts.json']) {
      const sha = createHash('sha256').update(readFileSync(srcFile(name))).digest('hex')
      expect(
        meta.source[name],
        `${name}: baza w wersji okienkowej zmieniła się od ostatniego generowania — uruchom „npm run data”`,
      ).toBe(sha)
    }
  })
})
