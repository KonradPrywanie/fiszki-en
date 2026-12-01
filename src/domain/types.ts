/**
 * Typy wspólne dla warstwy `domain/`.
 *
 * `domain/` jest portem `core.py` z wersji okienkowej (Python + Tkinter).
 * Zasady warstwy: żadnego Reacta, żadnego Dexie, żadnego `Math.random()` ani
 * zegara systemowego wprost — losowość (`Rng`) i dzisiejszą datę (`today`,
 * napis `RRRR-MM-DD`) podaje wywołujący. Dzięki temu każdą regułę da się
 * sprawdzić testem i porównać z wynikiem prawdziwego `core.py`
 * (patrz `golden.test.ts`).
 */

/** Hasło w takim kształcie, w jakim leży w `data/words.json`. */
export interface RawWord {
  en: string
  pl: string[]
  pos: string
  cat: string
  example: string
  example_pl: string
  level: string
  stage?: unknown
}

/** Hasło w pamięci: z identyfikatorem i policzonym etapem (`prepWord`). */
export interface Word {
  id: string
  en: string
  pl: string[]
  pos: string
  cat: string
  example: string
  example_pl: string
  level: string
  stage: 1 | 2
}

/**
 * Stan słowa w SM-2 — te same pola co wpis w `progress.json` wersji okienkowej.
 *
 * Wszystkie pola są opcjonalne, bo starsze wersje zapisywały mniej (np. samo
 * `box`, `last`, `correct`, `wrong` z czasów Leitnera) i taki wpis musi dalej
 * działać. Pola nieobecnego nie zapisujemy jako `undefined` — o tym, czy słowo
 * ma dzień poznania, decyduje OBECNOŚĆ klucza `first`.
 */
export interface WordState {
  /** Data ostatniej odpowiedzi (albo oznaczenia „już to znam”). */
  last?: string | null
  correct?: number
  wrong?: number
  /** Interwał powtórki w dniach. */
  ivl?: number
  /** Numer powtórki (ile poprawnych odpowiedzi z rzędu). */
  rep?: number
  /** Współczynnik łatwości. */
  ef?: number
  /** Termin następnej powtórki. */
  due?: string | null
  /** Dzień pierwszej odpowiedzi — z niego liczy się dzienny limit nowych słów. */
  first?: string
  /** Dzień oznaczenia „już to znam”. */
  known?: string
  /** Pozostałość po dawnym Leitnerze; usuwana przy pierwszej odpowiedzi. */
  box?: number
}

/** Postęp nauki: identyfikator hasła → stan. Odpowiednik słownika z `progress.json`. */
export type Progress = Map<string, WordState>

/** Dziennik aktywności: data → liczba odpowiedzi. Odpowiednik `activity.json`. */
export type Activity = Map<string, number>

export type Grade = 'again' | 'hard' | 'good' | 'easy'

/** Ocena albo prawda/fałsz (dobrze/źle) — jak w `core.as_grade`. */
export type GradeInput = Grade | boolean | number

/** Źródło losowości: liczba z przedziału [0, 1). W aplikacji `Math.random`. */
export type Rng = () => number
