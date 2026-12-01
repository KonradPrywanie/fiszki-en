/**
 * Budowa zadania „uzupełnij lukę” — port `core.build_gap`.
 */
import { shuffle } from './rng'
import type { Rng } from './types'

export const GAP = '_____'

interface GapWord {
  en: string
  example?: string
  cat: string
  pos: string
}

export interface GapItem<W> {
  word: W
  /** Zdanie przykładowe z luką w miejscu hasła. */
  sentence: string
  /** Opcje do wyboru (dystraktory + poprawna odpowiedź), przetasowane. */
  options: string[]
  answer: string
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Zdanie z luką w miejscu hasła albo `null`, gdy hasła nie ma w przykładzie.
 *
 * Luka tylko dla CAŁEGO słowa (granice wyrazu). Gdy w przykładzie jest jedynie
 * forma odmieniona (np. „achieved” dla „achieve”), zwracamy `null` i zadanie
 * zamienia się w fiszkę — zamiast psuć lukę w środku innego słowa.
 *
 * W Pythonie wzorzec to `(?<![A-Za-z])słowo(?![A-Za-z])`. Tu zamiast spojrzenia
 * wstecz (lookbehind) jest grupa `(^|[^A-Za-z])`: starsze Safari na iOS
 * (przed 16.4) nie zna lookbehind i wywracałoby się już przy budowie wzorca.
 * Pierwsze dopasowanie wypada w tym samym miejscu.
 */
export function blankSentence(en: string, example: string): string | null {
  const m = new RegExp(`(^|[^A-Za-z])(${escapeRegExp(en)})(?![A-Za-z])`, 'i').exec(example)
  if (!m) return null
  const start = m.index + (m[1] ?? '').length
  const end = start + (m[2] ?? '').length
  return example.slice(0, start) + GAP + example.slice(end)
}

/** Tworzy zadanie „uzupełnij lukę” z pojedynczego słowa. */
export function buildGap<W extends GapWord>(
  word: W,
  pool: readonly GapWord[],
  numOptions: number,
  rng: Rng,
): GapItem<W> | null {
  const en = word.en
  const blanked = blankSentence(en, word.example ?? '')
  if (blanked === null) return null

  const enLower = en.toLowerCase()
  const candidates = (pred: (w: GapWord) => boolean): string[] =>
    pool.filter((w) => w.en.toLowerCase() !== enLower && pred(w)).map((w) => w.en)

  // Dystraktory najpierw z tej samej kategorii i części mowy, potem z samej
  // części mowy, na końcu skądkolwiek.
  const sources = [
    candidates((w) => w.cat === word.cat && w.pos === word.pos),
    candidates((w) => w.pos === word.pos),
    candidates(() => true),
  ]

  const distractors: string[] = []
  const want = numOptions - 1
  for (const src of sources) {
    shuffle(rng, src)
    for (const cand of src) {
      if (!distractors.includes(cand)) distractors.push(cand)
      if (distractors.length >= want) break
    }
    if (distractors.length >= want) break
  }

  const options = [...distractors.slice(0, Math.max(0, want)), en]
  shuffle(rng, options)
  return { word, sentence: blanked, options, answer: en }
}
