/**
 * Przeniesione 1:1 z `tests/test_core.py`: TestBudowaLuki.
 */
import { describe, expect, it } from 'vitest'
import { buildGap } from './gap'
import { seeded } from '@/test/helpers'

describe('TestBudowaLuki', () => {
  const pool = [
    { en: 'invoice', pl: ['faktura'], pos: 'noun', cat: 'business', example: 'Please send the invoice today.', level: 'B1' },
    { en: 'budget', pl: ['budzet'], pos: 'noun', cat: 'business', example: 'The budget is tight.', level: 'B1' },
    { en: 'revenue', pl: ['przychod'], pos: 'noun', cat: 'business', example: 'Revenue grew.', level: 'B2' },
    { en: 'profit', pl: ['zysk'], pos: 'noun', cat: 'business', example: 'The profit was small.', level: 'B1' },
    { en: 'achieve', pl: ['osiagac'], pos: 'verb', cat: 'business', example: 'You can achieve it.', level: 'B1' },
  ]
  const first = pool[0] as (typeof pool)[number]

  it('test_tworzy_luke_i_opcje', () => {
    const it_ = buildGap(first, pool, 4, seeded())
    expect(it_).not.toBeNull()
    expect(it_?.sentence).toContain('_____')
    expect(it_?.sentence).not.toContain('invoice')
    expect(it_?.options).toHaveLength(4)
    expect(it_?.options).toContain('invoice')
    expect(it_?.answer).toBe('invoice')
  })

  it('test_opcje_sa_unikalne', () => {
    const rng = seeded(7)
    for (let i = 0; i < 20; i++) {
      const it_ = buildGap(first, pool, 4, rng)
      expect(new Set(it_?.options).size).toBe(it_?.options.length)
    }
  })

  it('test_tylko_cale_slowo', () => {
    // Słowo występujące jedynie w formie odmienionej nie może robić luki
    // w środku innego wyrazu.
    const w = { en: 'achieve', pl: ['osiagac'], pos: 'verb', cat: 'business', example: 'The team achieved all goals.', level: 'B1' }
    expect(buildGap(w, pool, 4, seeded())).toBeNull()
  })

  it('test_brak_slowa_w_przykladzie', () => {
    const w = { ...first, example: 'Zupelnie inne zdanie.' }
    expect(buildGap(w, pool, 4, seeded())).toBeNull()
  })

  it('test_wielkosc_liter_nie_przeszkadza', () => {
    const w = { ...first, example: 'Invoice must be paid.' }
    const it_ = buildGap(w, pool, 3, seeded())
    expect(it_?.sentence.startsWith('_____')).toBe(true)
  })

  it('test_rozna_liczba_opcji', () => {
    for (const n of [3, 4, 5]) {
      const it_ = buildGap(first, pool, n, seeded(n))
      expect(it_?.options).toHaveLength(n)
    }
  })
})

describe('budowa luki — losowość wstrzykiwana (różnica TS ↔ Python)', () => {
  const pool = [
    { en: 'invoice', pos: 'noun', cat: 'business', example: 'Send the invoice.' },
    { en: 'budget', pos: 'noun', cat: 'business', example: 'The budget is tight.' },
    { en: 'profit', pos: 'noun', cat: 'business', example: 'The profit was small.' },
    { en: 'table', pos: 'noun', cat: 'home', example: 'A table.' },
    { en: 'run', pos: 'verb', cat: 'sports', example: 'I run.' },
  ]

  it('to samo ziarno daje ten sam układ opcji', () => {
    const word = pool[0] as (typeof pool)[number]
    expect(buildGap(word, pool, 4, seeded(42))).toEqual(buildGap(word, pool, 4, seeded(42)))
  })

  it('dystraktory najpierw z tej samej kategorii i części mowy', () => {
    const word = pool[0] as (typeof pool)[number]
    for (let seed = 0; seed < 20; seed++) {
      const item = buildGap(word, pool, 3, seeded(seed))
      expect([...(item?.options ?? [])].sort()).toEqual(['budget', 'invoice', 'profit'])
    }
  })

  it('nie zmienia puli, z której losuje', () => {
    const before = pool.map((w) => w.en)
    buildGap(pool[0] as (typeof pool)[number], pool, 5, seeded(3))
    expect(pool.map((w) => w.en)).toEqual(before)
  })
})
