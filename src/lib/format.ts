/**
 * Napisy interfejsu liczone z liczb — przeniesione z `app.py`
 * (`_plural`, `_duration`, `_ivl_short`, `_ivl_when`, `_short`).
 */
import { pyRound } from '@/domain/pyround'

/** Polska odmiana po liczebniku: 1 powtórka, 2 powtórki, 5 powtórek. */
export function plural(n: number, one: string, few: string, many: string): string {
  const k = Math.abs(Math.trunc(n))
  if (k === 1) return one
  if ([2, 3, 4].includes(k % 10) && ![12, 13, 14].includes(k % 100)) return few
  return many
}

/** Liczba dni słownie: do dwóch miesięcy w dniach, dalej w miesiącach. */
export function duration(days: number): string {
  const d = Math.trunc(days)
  if (d < 60) return `${d} ${plural(d, 'dzień', 'dni', 'dni')}`
  const months = pyRound(d / 30.0)
  return `${months} ${plural(months, 'miesiąc', 'miesiące', 'miesięcy')}`
}

/** Interwał powtórki w skrócie — do podpisu na przycisku oceny. */
export function ivlShort(days: number): string {
  const d = Math.trunc(days)
  if (d <= 0) return 'dziś'
  if (d === 1) return '1 dzień'
  if (d < 60) return `${d} dni`
  if (d < 345) return `${pyRound(d / 30.0)} mies.`
  return 'rok'
}

/** Kiedy słowo wróci, w zdaniu: „jutro”, „za 6 dni”, „za 3 mies.”. */
export function ivlWhen(days: number): string {
  const d = Math.trunc(days)
  if (d <= 0) return 'jeszcze dziś'
  if (d === 1) return 'jutro'
  return 'za ' + ivlShort(d)
}

/** Skraca tekst do limitu znaków, zaznaczając skrót wielokropkiem. */
export function short(text: string, limit: number): string {
  return text.length <= limit ? text : text.slice(0, limit - 1).trimEnd() + '…'
}

/** „3 powtórki + 10 nowych słów” — opis planu dnia na przycisku i w podsumowaniu. */
export function planParts(reviews: number, fresh: number): string {
  const parts: string[] = []
  if (reviews) parts.push(`${reviews} ${plural(reviews, 'powtórka', 'powtórki', 'powtórek')}`)
  if (fresh) parts.push(`${fresh} ${plural(fresh, 'nowe słowo', 'nowe słowa', 'nowych słów')}`)
  return parts.join(' + ')
}
