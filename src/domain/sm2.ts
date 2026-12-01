/**
 * Powtórki: SM-2 (SuperMemo 2) z czterema ocenami — port `core.py`.
 *
 * Każda funkcja odpowiada funkcji o tej samej nazwie w `core.py`
 * (`sm2_next` → `sm2Next` itd.). Różnice wobec Pythona są dwie i obie celowe:
 *  - dzisiejszą datę podaje wywołujący (`today`), zamiast pytać zegar,
 *  - zaokrąglenia idą przez `pyRound` / `pyRoundTo`, bo `Math.round` zaokrągla
 *    połówki inaczej niż pythonowe `round()` (patrz `pyround.ts`).
 */
import { addDays, isIsoDate } from './dates'
import { pyFloat, pyInt, pyRound, pyRoundTo } from './pyround'
import type { Grade, GradeInput, Progress, WordState } from './types'

export const SM2_DEFAULT_EF = 2.5 // współczynnik łatwości startowy
export const SM2_MIN_EF = 1.3 // dolna granica z oryginalnego SM-2
export const SM2_MATURE_IVL = 21 // od tego interwału słowo uznajemy za opanowane
export const SM2_MAX_IVL = 365 // górny limit interwału (rok)
export const SM2_MAX_EF = 3.0 // górna granica EF — „łatwe” nie może go windować bez końca
/**
 * Odbudowa EF: bez niej słowo po kilku pomyłkach zostawało „trudne” na zawsze
 * (EF tylko spadał). Każde zwykłe „dobrze” podnosi go o krok, aż do wartości
 * startowej.
 */
export const SM2_EF_RECOVERY = 0.05
export const SM2_HARD_FACTOR = 1.2 // „trudne”: interwał rośnie tylko o 20%
export const SM2_EASY_BONUS = 1.3 // „łatwe”: dodatkowy mnożnik ponad EF

export const GRADE_AGAIN = 'again' satisfies Grade
export const GRADE_HARD = 'hard' satisfies Grade
export const GRADE_GOOD = 'good' satisfies Grade
export const GRADE_EASY = 'easy' satisfies Grade
export const GRADES: readonly Grade[] = [GRADE_AGAIN, GRADE_HARD, GRADE_GOOD, GRADE_EASY]

const GRADE_Q: Record<Grade, number> = { again: 2, hard: 3, good: 4, easy: 5 }
const FIRST_IVL: Record<Exclude<Grade, 'again'>, number> = { hard: 1, good: 1, easy: 4 }
const SECOND_IVL: Record<Exclude<Grade, 'again'>, number> = { hard: 3, good: 6, easy: 10 }

function isState(value: unknown): value is WordState {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Stan słowa w SM-2: interwał, numer powtórki, EF, termin + liczniki odpowiedzi. */
export function newState(): WordState {
  return { last: null, correct: 0, wrong: 0, ivl: 0, rep: 0, ef: SM2_DEFAULT_EF, due: null }
}

/** Stan słowa DO ZAPISU — tworzy wpis, gdy go nie ma. */
export function getState(progress: Progress, wid: string): WordState {
  let st = progress.get(wid)
  if (!isState(st)) {
    st = newState()
    progress.set(wid, st)
  }
  return st
}

/**
 * Stan słowa DO ODCZYTU — nie tworzy wpisu w postępie.
 *
 * Ważne: używane przez `isDue` i statystyki, które przeglądają całą bazę.
 * Gdyby tworzyły wpisy, postęp rósłby do rozmiaru bazy (kilka tysięcy pustych
 * wpisów zapisywanych w IndexedDB).
 */
export function peekState(progress: Progress, wid: string): WordState {
  const st = progress.get(wid)
  return isState(st) ? st : newState()
}

/** Czy słowo było już ćwiczone (ma zapisaną historię). */
export function seen(progress: Progress, wid: string): boolean {
  const st = progress.get(wid)
  if (!isState(st)) return false
  return (st.last !== null && st.last !== undefined) || Boolean(st.correct) || Boolean(st.wrong)
}

/** Ocena z wartości: nazwa oceny albo prawda/fałsz (good/again). */
export function asGrade(value: GradeInput): Grade {
  if (typeof value === 'string' && (GRADES as readonly string[]).includes(value)) {
    return value
  }
  return value ? GRADE_GOOD : GRADE_AGAIN
}

/**
 * Kolejny stan SM-2: [interwał w dniach, numer powtórki, EF].
 *
 *   again: nauka od nowa, powtórka jeszcze dziś, EF wyraźnie w dół (q=2),
 *   hard:  interwał rośnie tylko o 20%, EF lekko w dół (q=3),
 *   good:  klasyczny SM-2 (1, 6, potem × EF); EF bez zmian, a gdy wcześniej
 *          spadł — powoli wraca do wartości startowej,
 *   easy:  dłuższy interwał (4, 10, potem × EF × 1,3), EF w górę (q=5).
 *
 * Poprawna odpowiedź zawsze wydłuża interwał co najmniej o dzień.
 */
export function sm2Next(
  ivl: number,
  rep: number,
  ef: number,
  gradeInput: GradeInput,
): [ivl: number, rep: number, ef: number] {
  const grade = asGrade(gradeInput)
  const q = GRADE_Q[grade]
  // Kolejność działań jak w Pythonie — wynik zmiennoprzecinkowy ma być ten sam
  // co do bitu, bo trafia do zaokrąglenia.
  ef = ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
  if (grade === GRADE_GOOD && ef < SM2_DEFAULT_EF) {
    ef = Math.min(SM2_DEFAULT_EF, ef + SM2_EF_RECOVERY)
  }
  ef = Math.min(SM2_MAX_EF, Math.max(SM2_MIN_EF, ef))
  if (grade === GRADE_AGAIN) {
    return [0, 0, pyRoundTo(ef, 3)] // do powtórki jeszcze dzisiaj
  }

  let next: number
  if (rep <= 0) {
    next = FIRST_IVL[grade]
  } else if (rep === 1) {
    next = SECOND_IVL[grade]
  } else if (grade === GRADE_HARD) {
    next = Math.max(ivl + 1, pyRound(ivl * SM2_HARD_FACTOR))
  } else {
    next = Math.max(ivl + 1, pyRound(ivl * ef))
    if (grade === GRADE_EASY) {
      next = Math.max(next + 1, pyRound(ivl * ef * SM2_EASY_BONUS))
    }
  }
  // Poprawna odpowiedź nigdy nie skraca interwału — także na pierwszych krokach
  // (np. „trudne” po wcześniejszym „łatwe”: 4 dni → 5, a nie sztywne 3).
  next = Math.max(next, ivl + 1)
  return [Math.min(next, SM2_MAX_IVL), rep + 1, pyRoundTo(ef, 3)]
}

function stateNumbers(st: WordState): [ivl: number, rep: number, ef: number] {
  return [pyInt(st.ivl, 0), pyInt(st.rep, 0), pyFloat(st.ef, SM2_DEFAULT_EF)]
}

/** Jaki interwał (w dniach) da każda z ocen — do podpisów na przyciskach. */
export function nextIntervals(progress: Progress, wid: string): Record<Grade, number> {
  const [ivl, rep, ef] = stateNumbers(peekState(progress, wid))
  return {
    again: sm2Next(ivl, rep, ef, GRADE_AGAIN)[0],
    hard: sm2Next(ivl, rep, ef, GRADE_HARD)[0],
    good: sm2Next(ivl, rep, ef, GRADE_GOOD)[0],
    easy: sm2Next(ivl, rep, ef, GRADE_EASY)[0],
  }
}

/** Kopia stanu słowa (albo `null`, gdy go nie ma) — do `restoreState`. */
export function snapshotState(progress: Progress, wid: string): WordState | null {
  const st = progress.get(wid)
  return isState(st) ? { ...st } : null
}

/** Przywraca stan słowa sprzed zmiany (`prev = null` — słowo znów jest nowe). */
export function restoreState(progress: Progress, wid: string, prev: WordState | null): void {
  if (prev === null) progress.delete(wid)
  else progress.set(wid, { ...prev })
}

/**
 * Zmienia ocenę ostatniej odpowiedzi: wraca do stanu `prev` sprzed niej
 * (`snapshotState`) i zapisuje odpowiedź jeszcze raz, z nową oceną.
 */
export function regrade(
  progress: Progress,
  wid: string,
  prev: WordState | null,
  grade: GradeInput,
  today: string,
): void {
  restoreState(progress, wid, prev)
  recordAnswer(progress, wid, grade, today)
}

/** Czy słowo jest do powtórki dziś (termin `due` minął lub słowo jest nowe). */
export function isDue(progress: Progress, wid: string, today: string): boolean {
  const due = peekState(progress, wid).due
  if (!due) return true
  if (!isIsoDate(due)) return true // uszkodzony termin = do powtórki
  return due <= today // poprawne daty ISO porównują się jak napisy
}

/** Opanowane = interwał powtórki sięgnął `SM2_MATURE_IVL` (3 tygodnie). */
export function isLearned(progress: Progress, wid: string): boolean {
  return pyInt(peekState(progress, wid).ivl, 0) >= SM2_MATURE_IVL
}

/**
 * Zapisuje odpowiedź i przelicza kolejny termin powtórki według SM-2.
 *
 * `grade` — ocena („again” / „hard” / „good” / „easy”) albo prawda/fałsz.
 * Wszystko poza „again” liczy się jako odpowiedź poprawna.
 */
export function recordAnswer(
  progress: Progress,
  wid: string,
  gradeInput: GradeInput,
  today: string,
): void {
  const grade = asGrade(gradeInput)
  const hadHistory = seen(progress, wid)
  const st = getState(progress, wid)
  if (!hadHistory && !('first' in st)) {
    // Dzień pierwszej odpowiedzi — z niego liczymy dzienny limit nowych słów.
    st.first = today
  }
  if (grade !== GRADE_AGAIN) st.correct = pyInt(st.correct, 0) + 1
  else st.wrong = pyInt(st.wrong, 0) + 1
  st.last = today

  const [oldIvl, oldRep, oldEf] = stateNumbers(st)
  const [ivl, rep, ef] = sm2Next(oldIvl, oldRep, oldEf, grade)
  st.ivl = ivl
  st.rep = rep
  st.ef = ef
  st.due = addDays(today, ivl)
  delete st.box // pozostałość po dawnym Leitnerze
}

/**
 * Usuwa wpisy bez żadnej historii (pozostałość po starszych wersjach).
 *
 * Taki wpis znaczy dokładnie to samo, co brak wpisu (patrz `peekState`),
 * więc czyszczenie nie zmienia zachowania — tylko skraca dane.
 */
export function pruneProgress(progress: Progress): Progress {
  const out: Progress = new Map()
  for (const [wid, st] of progress) {
    const empty =
      isState(st) && (st.last === null || st.last === undefined) && !st.correct && !st.wrong
    if (!empty) out.set(wid, st)
  }
  return out
}
