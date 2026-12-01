/**
 * Przeniesione 1:1 z `tests/test_core.py`: TestNormalizacja,
 * TestSprawdzanieOdpowiedzi, TestSynonimy. Nazwy testów jak w Pythonie.
 */
import { describe, expect, it } from 'vitest'
import {
  buildPlIndex,
  checkTyped,
  foldDiacritics,
  normalizeAnswer,
  synonymAnswer,
  type PlIndex,
} from './answers'

describe('TestNormalizacja', () => {
  it('test_obcina_spacje_i_wielkosc', () => {
    expect(normalizeAnswer('  Faktura  ')).toBe('faktura')
  })

  it('test_obcina_interpunkcje_na_koncach', () => {
    expect(normalizeAnswer('invoice.')).toBe('invoice')
    expect(normalizeAnswer('"Don\'t!"')).toBe("don't")
  })

  it('test_scala_wielokrotne_spacje', () => {
    expect(normalizeAnswer('a   b')).toBe('a b')
  })

  it('test_pusty_i_none', () => {
    expect(normalizeAnswer(null)).toBe('')
    expect(normalizeAnswer('   ')).toBe('')
  })
})

describe('TestSprawdzanieOdpowiedzi', () => {
  it('test_dokladne_dopasowanie', () => {
    expect(checkTyped('faktura', ['faktura', 'rachunek'])).toBe(true)
    expect(checkTyped('rachunek', ['faktura', 'rachunek'])).toBe(true)
  })

  it('test_ignoruje_wielkosc_i_spacje', () => {
    expect(checkTyped('  FAKTURA ', ['faktura'])).toBe(true)
  })

  it('test_ignoruje_przedimki', () => {
    expect(checkTyped('the invoice', ['invoice'])).toBe(true)
    expect(checkTyped('invoice', ['an invoice'])).toBe(true)
  })

  it('test_jedna_literowka_dozwolona', () => {
    expect(checkTyped('invoic', ['invoice'])).toBe(true) // brak litery
    expect(checkTyped('invoicee', ['invoice'])).toBe(true) // nadmiar
    expect(checkTyped('invoise', ['invoice'])).toBe(true) // podmiana
  })

  it('test_zamiana_sasiednich_liter', () => {
    expect(checkTyped('recieve', ['receive'])).toBe(true)
    expect(checkTyped('freind', ['friend'])).toBe(true)
  })

  it('test_krotkie_slowa_bez_tolerancji', () => {
    expect(checkTyped('cat', ['cot'])).toBe(false)
    expect(checkTyped('teh', ['the'])).toBe(false)
    expect(checkTyped('dog', ['dog'])).toBe(true)
  })

  it('test_dwa_bledy_odrzucone', () => {
    expect(checkTyped('receeeive', ['receive'])).toBe(false)
    expect(checkTyped('xyz', ['invoice'])).toBe(false)
  })

  it('test_pusta_odpowiedz_zawsze_bledna', () => {
    expect(checkTyped('', ['invoice'])).toBe(false)
    expect(checkTyped('   ', ['invoice'])).toBe(false)
  })
})

describe('TestSynonimy', () => {
  // Inne hasło o tym samym polskim tłumaczeniu to nie błąd.
  const words = [
    { en: 'luggage', pl: ['bagaż'], pos: 'noun', cat: 'travel' },
    { en: 'baggage', pl: ['bagaż'], pos: 'noun', cat: 'travel' },
    { en: 'fire', pl: ['zwalniać (z pracy)'], pos: 'verb', cat: 'work' },
    { en: 'dismiss', pl: ['zwalniać', 'odprawiać'], pos: 'verb', cat: 'work' },
    { en: 'table', pl: ['stół'], pos: 'noun', cat: 'home' },
  ] as const
  const idx: PlIndex = buildPlIndex(words)

  it('test_rozpoznaje_synonim', () => {
    expect(synonymAnswer('Baggage', words[0], idx)).toBe('baggage')
    expect(synonymAnswer('the baggage', words[0], idx)).toBe('baggage')
  })

  it('test_synonim_przez_dopowiedzenie_w_nawiasie', () => {
    expect(synonymAnswer('dismiss', words[2], idx)).toBe('dismiss')
  })

  it('test_wlasne_haslo_i_obce_slowo_to_nie_synonim', () => {
    expect(synonymAnswer('luggage', words[0], idx)).toBeNull()
    expect(synonymAnswer('table', words[0], idx)).toBeNull()
    expect(synonymAnswer('', words[0], idx)).toBeNull()
  })
})

describe('fold_diacritics (z TestLiterowkaCzyInneSlowo)', () => {
  it('test_fold_diacritics', () => {
    expect(foldDiacritics('żółw i gęś')).toBe('zolw i ges')
    expect(foldDiacritics('the UK’s')).toBe("the UK's")
  })
})
