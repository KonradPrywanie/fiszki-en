/**
 * Czytanie: dłuższe teksty z lukami wyszukiwanymi automatycznie — port `core.py`.
 *
 * Aplikacja sama znajduje w tekście słowa z bazy (także w formach odmienionych,
 * zgodnie z częścią mowy hasła), rozkłada luki po całym tekście i dobiera
 * dystraktory w tej samej formie co odpowiedź.
 */
import { STOPWORDS, checkTyped, pySplit, pyStrip } from './answers'
import { isIsoDate } from './dates'
import { buildGap } from './gap'
import { floorDiv, pyInt } from './pyround'
import { isDue, isLearned } from './sm2'
import type { Progress, Rng } from './types'
import { DEFAULT_LEVEL, LEVELS } from './words'

/** Tekst do czytania — kształt z `data/texts.json` i `user_texts.json`. */
export interface ReadingText {
  id: string
  title: string
  level?: string
  cat?: string
  /** `gov.uk`, `nasa`, `own` albo `user` (wklejony przez użytkownika). */
  source?: string
  /** Atrybucja licencji — musi być widoczna przy tekście (wymóg OGL). */
  credit?: string
  url?: string
  body: string
}

interface ReadingWord {
  id: string
  en: string
  pos?: string
  level?: string
  pl?: readonly string[]
}

const NV = ['noun', 'verb'] as const
const V = ['verb'] as const
const ADJ = ['adj'] as const

/**
 * Końcówka → [zamiennik, części mowy, które taką formę tworzą].
 *
 * Część mowy jest tu istotna: bez niej „training” trafiało do rzeczownika
 * „train” (pociąg), „interested” do „interest” (odsetki), a „early” — przez
 * regułę „-ly” — do „ear” (ucho). Luka dostawała wtedy złą podpowiedź, a
 * odpowiedź zaliczała się do powtórek zupełnie innego hasła. Reguły „-ly” nie
 * ma wcale: przysłówek to osobne słowo, nie forma przymiotnika.
 */
const SUFFIX_RULES: ReadonlyArray<readonly [string, string, readonly string[]]> = [
  ['ies', 'y', NV], ['ied', 'y', V], ['ying', 'ie', V],
  ['es', '', NV], ['ed', '', V], ['ing', '', V], ['s', '', NV],
  ['ier', 'y', ADJ], ['iest', 'y', ADJ], ['er', '', ADJ], ['est', '', ADJ],
]

const DOUBLING: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['ed', V], ['ing', V], ['er', ADJ], ['est', ADJ],
]

/**
 * Kandydaci na formę podstawową słowa: lista [forma, części mowy].
 *
 * Części mowy mówią, jakie hasło może stać za daną końcówką („-ed” tworzy
 * tylko czasownik, „-er” tylko przymiotnik). Nie jest to pełna lematyzacja —
 * wystarczy, by dopasować „invoices” do „invoice” czy „studies” do „study”.
 */
function baseForms(token: string): Array<[string, readonly string[]]> {
  const t = token.toLowerCase()
  const out: Array<[string, readonly string[]]> = []
  for (const [suf, repl, poses] of SUFFIX_RULES) {
    if (t.endsWith(suf) && t.length - suf.length >= 3) {
      out.push([t.slice(0, t.length - suf.length) + repl, poses])
    }
  }
  for (const [suf, poses] of DOUBLING) {
    if (!t.endsWith(suf)) continue
    const stem = t.slice(0, t.length - suf.length)
    // podwojona spółgłoska: stopped → stop, running → run, bigger → big
    if (stem.length > 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
      out.push([stem.slice(0, -1), poses])
    }
    if (stem.length >= 2) out.push([stem + 'e', poses]) // announced → announce
  }
  return out
}

function isPhrase(en: string): boolean {
  return en.includes(' ') || en.includes('-')
}

/**
 * Słownik forma → hasło, do szukania słówek bazy w dowolnym tekście.
 *
 * Formy odmienione zależą od części mowy hasła (rzeczownik: liczba mnoga,
 * czasownik: -s/-ed/-ing), a forma podstawowa zawsze wygrywa z odmienioną:
 * „building” to hasło „building”, a nie forma czasownika „build”.
 */
function indexWords<W extends ReadingWord>(words: readonly W[]): Map<string, W> {
  const idx = new Map<string, W>()
  const setDefault = (form: string, w: W) => {
    if (!idx.has(form)) idx.set(form, w)
  }
  for (const w of words) {
    // 1. formy podstawowe (zwroty pomijamy w skanowaniu tekstu)
    const en = w.en.toLowerCase()
    if (!isPhrase(en)) setDefault(en, w)
  }
  for (const w of words) {
    // 2. najczęstsze formy odmienione
    const en = w.en.toLowerCase()
    const pos = w.pos
    if (isPhrase(en) || (pos !== 'noun' && pos !== 'verb')) continue
    const forms = [en + 's', en + 'es']
    if (en.endsWith('y')) forms.push(en.slice(0, -1) + 'ies')
    if (pos === 'verb') {
      forms.push(en + 'ed', en + 'ing', en + 'd')
      if (en.endsWith('y')) forms.push(en.slice(0, -1) + 'ied')
      if (en.endsWith('e')) forms.push(en.slice(0, -1) + 'ing')
    }
    for (const form of forms) setDefault(form, w)
  }
  return idx
}

const posKey = (en: string, pos: string | undefined) => `${en}\u0000${pos ?? ''}`

/** Słownik (forma podstawowa, część mowy) → hasło. */
function indexByPos<W extends ReadingWord>(words: readonly W[]): Map<string, W> {
  const idx = new Map<string, W>()
  for (const w of words) {
    const en = w.en.toLowerCase()
    const key = posKey(en, w.pos)
    if (!isPhrase(en) && !idx.has(key)) idx.set(key, w)
  }
  return idx
}

const TOKEN_RE = /[A-Za-z][A-Za-z'-]*/g

/** Czy pozycja jest początkiem zdania (po kropce/wykrzykniku/nowej linii). */
function isSentenceStart(body: string, pos: number): boolean {
  let i = pos - 1
  while (i >= 0 && ' \t"\'(['.includes(body[i] as string)) i--
  return i < 0 || '.!?\n:;'.includes(body[i] as string)
}

/**
 * Słowo z dużej litery w środku zdania to prawie zawsze nazwa własna.
 *
 * Luka na takim słowie („the Prime _____” → Minister, „European _____” →
 * Commission) to zgadywanie nazwy, a nie ćwiczenie słownictwa.
 */
function looksLikeProperNoun(body: string, token: string, start: number): boolean {
  const first = token.charAt(0)
  return first >= 'A' && first <= 'Z' && !isSentenceStart(body, start)
}

/** Słowo z bazy znalezione w tekście: pozycja, forma z tekstu i hasło. */
export interface GapCandidate<W> {
  start: number
  end: number
  /** Forma, w jakiej słowo stoi w tekście (może być odmieniona). */
  text: string
  word: W
}

/**
 * Znajduje w tekście słowa z bazy, które mogą zostać lukami — każde hasło
 * tylko raz, bez słów funkcyjnych i nazw własnych.
 */
export function findGapCandidates<W extends ReadingWord>(
  body: string,
  words: readonly W[],
  level?: string | null,
): GapCandidate<W>[] {
  const idx = indexWords(words)
  const byPos = indexByPos(words)
  const found: GapCandidate<W>[] = []
  const usedWords = new Set<string>()
  for (const m of body.matchAll(TOKEN_RE)) {
    const token = m[0]
    const start = m.index
    const low = token.toLowerCase()
    if (STOPWORDS.has(low) || low.length < 3) continue
    if (looksLikeProperNoun(body, token, start)) continue
    let w = idx.get(low)
    if (!w) {
      for (const [cand, poses] of baseForms(low)) {
        for (const p of poses) {
          w = byPos.get(posKey(cand, p))
          if (w) break
        }
        if (w) break
      }
    }
    if (!w || usedWords.has(w.id)) continue
    if (level && level !== 'all' && (w.level ?? DEFAULT_LEVEL) !== level) continue
    usedWords.add(w.id)
    found.push({ start, end: start + token.length, text: token, word: w })
  }
  return found
}

/**
 * Nadaje słowu `word` taką samą końcówkę, jaką ma `answer` wobec `base`.
 *
 * Potrzebne, by dystraktory pasowały formą do odpowiedzi — inaczej luka
 * „announced” z opcjami „advertise/subscribe” rozwiązuje się sama.
 */
export function inflectLike(word: string, base: string, answer: string): string {
  const b = base.toLowerCase()
  const a = answer.toLowerCase()
  const w = word
  const wl = w.toLowerCase()
  const consonantY =
    wl.endsWith('y') && w.length > 1 && !'aeiou'.includes(wl[wl.length - 2] as string)
  if (a === b) return w
  const yPlural = b.endsWith('y') && a === b.slice(0, -1) + 'ies'
  if (a === b + 's' || a === b + 'es' || yPlural) {
    if (consonantY) return w.slice(0, -1) + 'ies'
    if (['s', 'x', 'ch', 'sh', 'z', 'o'].some((end) => wl.endsWith(end))) return w + 'es'
    return w + 's'
  }
  if (a === b + 'ed' || a === b + 'd' || (b.endsWith('y') && a === b.slice(0, -1) + 'ied')) {
    if (wl.endsWith('e')) return w + 'd'
    if (consonantY) return w.slice(0, -1) + 'ied'
    return w + 'ed'
  }
  const doubled = b.length > 2 && a === b + b[b.length - 1] + 'ing' // plan → planning
  if (a === b + 'ing' || (b.endsWith('e') && a === b.slice(0, -1) + 'ing') || doubled) {
    if (wl.endsWith('e') && !wl.endsWith('ee')) return w.slice(0, -1) + 'ing'
    return w + 'ing'
  }
  if (b.length > 2 && a === b + b[b.length - 1] + 'ed') {
    // stop → stopped
    if (wl.endsWith('e')) return w + 'd'
    return w + 'ed'
  }
  return w // nietypowa odmiana — zostawiamy jak jest
}

/** Minimalny odstęp między lukami (w znakach). */
export const MIN_GAP_DISTANCE = 40

type Score = readonly [number, number, number]

function lessThan(a: Score, b: Score): boolean {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return (a[i] as number) < (b[i] as number)
  }
  return false
}

/**
 * Wybiera luki rozłożone po całym tekście, nie tylko na początku.
 *
 * Tekst dzielimy na tyle przedziałów, ile luk chcemy, i z każdego bierzemy
 * najlepszego kandydata (preferując słowa nieopanowane i formy podstawowe).
 * `progress = null` — bez preferencji wynikających z postępu.
 */
export function pickSpread<W extends ReadingWord>(
  cands: readonly GapCandidate<W>[],
  bodyLen: number,
  maxGaps: number,
  progress: Progress | null,
  today: string,
  minDist: number = MIN_GAP_DISTANCE,
): GapCandidate<W>[] {
  if (cands.length === 0) return []

  const score = (g: GapCandidate<W>): Score => {
    const exact = g.text.toLowerCase() === g.word.en.toLowerCase() ? 0 : 1 // forma podstawowa lepsza
    if (progress === null) return [exact, 0, 0]
    return [
      exact,
      isLearned(progress, g.word.id) ? 1 : 0,
      isDue(progress, g.word.id, today) ? 0 : 1,
    ]
  }

  const chosen: GapCandidate<W>[] = []
  const fits = (g: GapCandidate<W>) =>
    chosen.every((c) => Math.abs(g.start - c.start) >= minDist && c.word.id !== g.word.id)

  const step = Math.max(1, floorDiv(bodyLen, Math.max(1, maxGaps)))
  for (let i = 0; i < maxGaps; i++) {
    const lo = i * step
    const hi = i < maxGaps - 1 ? (i + 1) * step : bodyLen + 1
    // Jak pythonowe `min(bucket, key=score)`: przy remisie wygrywa pierwszy.
    let best: GapCandidate<W> | null = null
    let bestScore: Score | null = null
    for (const g of cands) {
      if (g.start < lo || g.start >= hi || !fits(g)) continue
      const s = score(g)
      if (bestScore === null || lessThan(s, bestScore)) {
        best = g
        bestScore = s
      }
    }
    if (best) chosen.push(best)
  }
  if (chosen.length < maxGaps) {
    // dosypujemy, gdy przedziały były puste
    const rest = cands.filter((g) => !chosen.includes(g) && fits(g))
    // Sortowanie stabilne, jak `list.sort` w Pythonie.
    const scored = rest.map((g) => [g, score(g)] as const)
    scored.sort((x, y) => (lessThan(x[1], y[1]) ? -1 : lessThan(y[1], x[1]) ? 1 : 0))
    for (const [g] of scored.slice(0, maxGaps - chosen.length)) {
      if (chosen.every((c) => Math.abs(g.start - c.start) >= minDist)) chosen.push(g)
    }
  }
  return chosen.sort((a, b) => a.start - b.start)
}

export type TextPart = { kind: 'text'; text: string } | { kind: 'gap'; index: number }

export interface TextGap<W> {
  /** Forma z tekstu — to ją trzeba wpisać (przyjmowane jest też samo hasło). */
  answer: string
  word: W
  /** Odpowiedź i dystraktory w tej samej formie — do banku słów. */
  options: string[]
  given: string | null
  correct: boolean | null
}

export interface TextExercise<W> {
  /** Naprzemiennie fragmenty tekstu i miejsca luk. */
  parts: TextPart[]
  gaps: TextGap<W>[]
}

/** Liczba słów w tekście — pythonowe `len(body.split())`. */
export function wordCount(body: string): number {
  return pySplit(body).length
}

/** Ile luk dostaje tekst: jedna na 25 słów, nie mniej niż 5 i nie więcej niż 12. */
export function gapCountFor(body: string): number {
  return Math.min(12, Math.max(5, floorDiv(wordCount(body), 25)))
}

/** Ile słów szuka się w ćwiczeniu „znajdź słowa w tekście”. */
export const FIND_COUNT = 8
/** Poniżej tylu znalezionych słów ćwiczenie „znajdź słowa” nie ma sensu. */
export const MIN_FIND_TARGETS = 3

/** Przygotowuje ćwiczenie z tekstu: fragmenty + luki z opcjami. */
export function buildTextExercise<W extends ReadingWord & { cat: string; pos: string; example?: string }>(
  text: { body?: string },
  words: readonly W[],
  options: {
    progress?: Progress | null
    today: string
    rng: Rng
    maxGaps?: number
    numOptions?: number
  },
): TextExercise<W> {
  const { progress = null, today, rng, maxGaps = 10, numOptions = 4 } = options
  const body = text.body ?? ''
  // Bez filtra poziomu: poziom opisuje trudność tekstu, a nie to, które słowa
  // wolno wyciąć. Filtrowanie po nim zostawiało za mało kandydatów na luki.
  const cands = findGapCandidates(body, words)
  const chosen = pickSpread(cands, body.length, maxGaps, progress, today)

  const gaps: TextGap<W>[] = []
  const parts: TextPart[] = []
  let pos = 0
  chosen.forEach((g, i) => {
    parts.push({ kind: 'text', text: body.slice(pos, g.start) })
    parts.push({ kind: 'gap', index: i })
    pos = g.end
    const base = g.word.en
    const answer = g.text
    const item = buildGap(g.word, words, numOptions, rng)
    const raw = item ? item.options : [base]
    // Dystraktory dostają tę samą końcówkę co odpowiedź, by forma nie
    // podpowiadała rozwiązania.
    const opts = raw.map((o) =>
      o.toLowerCase() === base.toLowerCase() ? answer : inflectLike(o, base, answer),
    )
    if (!opts.includes(answer)) opts[0] = answer
    gaps.push({ answer, word: g.word, options: [...new Set(opts)], given: null, correct: null })
  })
  parts.push({ kind: 'text', text: body.slice(pos) })
  return { parts, gaps }
}

export interface FindTarget<W> {
  /** Polskie znaczenie, którego trzeba poszukać w tekście. */
  pl: string
  answer: string
  word: W
  given: string | null
  correct: boolean | null
}

export interface FindExercise<W> {
  body: string
  targets: FindTarget<W>[]
}

/**
 * Ćwiczenie odwrotne: tekst BEZ luk + polskie znaczenia do odnalezienia.
 *
 * Uczy czytania ze zrozumieniem i przeszukiwania tekstu, a nie odtwarzania
 * słowa z pamięci — to inna umiejętność niż uzupełnianie luk.
 */
export function buildFindExercise<W extends ReadingWord>(
  text: { body?: string },
  words: readonly W[],
  options: { progress?: Progress | null; today: string; count?: number },
): FindExercise<W> {
  const { progress = null, today, count = 8 } = options
  const body = text.body ?? ''
  const cands = findGapCandidates(body, words)
  const chosen = pickSpread(cands, body.length, count, progress, today)
  const targets: FindTarget<W>[] = []
  for (const g of chosen) {
    const pl = (g.word.pl ?? []).join(', ')
    if (!pl) continue
    targets.push({ pl, answer: g.text, word: g.word, given: null, correct: null })
  }
  return { body, targets }
}

/** Czy wpisane słowo odpowiada szukanemu (forma z tekstu lub hasło). */
export function checkFind(
  target: { answer: string; word: { en: string } },
  given: unknown,
  lexicon?: ReadonlySet<string> | null,
): boolean {
  return checkTyped(given, [target.answer, target.word.en], lexicon)
}

/** Luka w tekście jest sprawdzana tak samo: forma z tekstu albo samo hasło. */
export const checkGap = checkFind

/**
 * Podpowiedź do jednej luki: polskie tłumaczenie szukanego słowa, a gdy hasło
 * go nie ma — pierwsza litera odpowiedzi.
 */
export function gapHint(gap: { answer: string; word: { pl?: readonly string[] } }): string {
  const pl = (gap.word.pl ?? []).join(', ')
  return pl || `${gap.answer.charAt(0)}...`
}

/** Tekst bez wyciętych słów — do przeczytania na głos przy lukach. */
export function plainText<W>(ex: TextExercise<W>): string {
  return ex.parts
    .filter((p): p is Extract<TextPart, { kind: 'text' }> => p.kind === 'text')
    .map((p) => p.text)
    .join(' ')
}

/** Wynik ćwiczenia w procentach, zaokrąglony w dół (jak `100 * correct // total`). */
export function scorePct(correct: number, total: number): number {
  return total ? floorDiv(100 * correct, total) : 0
}

/** Od tylu procent wynik tekstu jest pokazywany na zielono. */
export const PASS_PCT = 60

/** Słowa do „banku słów”: odpowiedzi i po dwie pierwsze opcje każdej luki, alfabetycznie. */
export function wordBank<W>(ex: TextExercise<W>): string[] {
  const bank = new Set<string>()
  for (const g of ex.gaps) {
    bank.add(g.answer)
    for (const o of g.options.slice(0, 2)) bank.add(o)
  }
  // Jak `sorted(..., key=str.lower)`: po małych literach, stabilnie.
  return [...bank].sort((a, b) => {
    const x = a.toLowerCase()
    const y = b.toLowerCase()
    return x < y ? -1 : x > y ? 1 : 0
  })
}

// --------------------------------------------------------------------------
// Wyniki tekstów i własne teksty
// --------------------------------------------------------------------------
/** Wynik jednego tekstu — kształt wpisu w `texts_progress.json`. */
export interface TextResult {
  done: number
  best: number
  gaps: number
  last?: string
}

export type TextsProgress = Map<string, TextResult>

export function textStats(text: { id?: string }, tprogress: TextsProgress): Required<Omit<TextResult, 'last'>> {
  const st = tprogress.get(text.id ?? '')
  return { done: pyInt(st?.done, 0), best: pyInt(st?.best, 0), gaps: pyInt(st?.gaps, 0) }
}

/** Zapisuje wynik przeczytanego tekstu; najlepszy wynik zostaje. */
export function recordTextResult(
  tprogress: TextsProgress,
  textId: string,
  correct: number,
  total: number,
  today: string,
): TextResult {
  const prev = tprogress.get(textId)
  const pct = scorePct(correct, total)
  const st: TextResult = {
    done: pyInt(prev?.done, 0) + 1,
    best: Math.max(pyInt(prev?.best, 0), pct),
    gaps: total,
    last: today,
  }
  tprogress.set(textId, st)
  return st
}

/**
 * Nowy, nigdy wcześniej nieużyty identyfikator własnego tekstu („user_N”).
 *
 * Liczenie „liczba tekstów + 1” dawało po usunięciu tekstu identyfikator już
 * zajęty: dwa teksty dzieliły wtedy wynik, a usunięcie jednego kasowało oba.
 * Uwzględniamy też identyfikatory z zapisanych wyników, żeby nowy tekst nie
 * odziedziczył statystyk po usuniętym.
 */
export function nextUserTextId(
  texts: ReadonlyArray<{ id?: unknown }>,
  tprogress?: TextsProgress | null,
): string {
  let n = 0
  const ids = [...texts.map((t) => t.id ?? ''), ...(tprogress ? tprogress.keys() : [])]
  for (const tid of ids) {
    const m = /^user_(\d+)$/.exec(String(tid))
    if (m) n = Math.max(n, Number(m[1]))
  }
  return `user_${n + 1}`
}

/** Minimalna długość wklejanego tekstu i minimalna liczba znalezionych słów. */
export const MIN_PASTED_WORDS = 60
export const MIN_PASTED_CANDIDATES = 4
export const DEFAULT_TEXT_TITLE = 'Mój tekst'

export type PastedText =
  | { ok: true; text: ReadingText }
  | { ok: false; message: string }

/**
 * Sprawdza wklejony tekst i przygotowuje wpis do zapisania — odpowiednik
 * `_save_pasted` z wersji okienkowej. Treść trafia do jednego akapitu, bez
 * nadmiarowych odstępów; `pool` to słowa aktywnego etapu.
 */
export function preparePastedText(
  input: { title: string; body: string; level: string },
  pool: readonly ReadingWord[],
  userTexts: ReadonlyArray<{ id?: unknown }>,
  tprogress: TextsProgress,
): PastedText {
  const body = pySplit(input.body).join(' ')
  const title = pyStrip(input.title) || DEFAULT_TEXT_TITLE
  if (wordCount(body) < MIN_PASTED_WORDS) {
    return {
      ok: false,
      message: `Wklej przynajmniej ${MIN_PASTED_WORDS} słów, żeby dało się zrobić luki.`,
    }
  }
  const found = findGapCandidates(body, pool)
  if (found.length < MIN_PASTED_CANDIDATES) {
    return {
      ok: false,
      message: `W tym tekście znalazłem tylko ${found.length} słów z Twojej bazy — za mało na sensowne ćwiczenie.`,
    }
  }
  return {
    ok: true,
    text: {
      id: nextUserTextId(userTexts, tprogress),
      title,
      level: input.level,
      cat: 'own',
      source: 'user',
      credit: '',
      body,
    },
  }
}

// --------------------------------------------------------------------------
// Dane z pliku albo z bazy przeglądarki: tylko to, co na pewno jest poprawne
// --------------------------------------------------------------------------
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Wynik tekstu doprowadzony do poprawnego kształtu albo `null`, gdy to nie jest wynik. */
export function sanitizeTextResult(raw: unknown): TextResult | null {
  if (!isRecord(raw)) return null
  const done = Math.max(0, pyInt(raw.done, 0))
  if (done === 0) return null // tekst bez ani jednego podejścia nie ma wyniku
  const out: TextResult = {
    done,
    best: Math.min(100, Math.max(0, pyInt(raw.best, 0))),
    gaps: Math.max(0, pyInt(raw.gaps, 0)),
  }
  if (isIsoDate(raw.last)) out.last = raw.last
  return out
}

/** Wyniki tekstów ze słownika z pliku (`texts_progress.json`). */
export function textsProgressFromJson(data: unknown): TextsProgress {
  const out: TextsProgress = new Map()
  if (!isRecord(data)) return out
  for (const [id, raw] of Object.entries(data)) {
    const result = sanitizeTextResult(raw)
    if (result && id !== '') out.set(id, result)
  }
  return out
}

export function textsProgressToJson(tprogress: TextsProgress): Record<string, TextResult> {
  return Object.fromEntries(tprogress)
}

/**
 * Własny tekst z pliku albo z bazy: musi mieć identyfikator i treść. Źródło
 * jest zawsze `user` — plik nie może podszyć się pod tekst wbudowany.
 */
export function sanitizeUserText(raw: unknown): ReadingText | null {
  if (!isRecord(raw)) return null
  const { id, body } = raw
  if (typeof id !== 'string' || id === '' || typeof body !== 'string' || pyStrip(body) === '') {
    return null
  }
  const title = typeof raw.title === 'string' ? pyStrip(raw.title) : ''
  const level = (LEVELS as readonly unknown[]).includes(raw.level) ? (raw.level as string) : DEFAULT_LEVEL
  return {
    id,
    title: title || DEFAULT_TEXT_TITLE,
    level,
    cat: 'own',
    source: USER_SOURCE,
    credit: '',
    body,
  }
}

/** Własne teksty z listy z pliku (`user_texts.json`); powtórzony identyfikator — wygrywa pierwszy. */
export function userTextsFromJson(data: unknown): ReadingText[] {
  if (!Array.isArray(data)) return []
  const out: ReadingText[] = []
  const seen = new Set<string>()
  for (const raw of data) {
    const text = sanitizeUserText(raw)
    if (!text || seen.has(text.id)) continue
    seen.add(text.id)
    out.push(text)
  }
  return out
}

/** Kolejność własnych tekstów: według numeru w identyfikatorze (`user_2` przed `user_10`). */
export function sortUserTexts<T extends { id: string }>(texts: readonly T[]): T[] {
  const num = (id: string) => {
    const m = /^user_(\d+)$/.exec(id)
    return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER
  }
  return [...texts].sort((a, b) => num(a.id) - num(b.id) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** Scala dwa wyniki tego samego tekstu: nic nie ubywa, liczba luk z późniejszego podejścia. */
export function mergeTextResult(mine: TextResult, theirs: TextResult): TextResult {
  const newer = (theirs.last ?? '') > (mine.last ?? '') ? theirs : mine
  const out: TextResult = {
    done: Math.max(mine.done, theirs.done),
    best: Math.max(mine.best, theirs.best),
    gaps: newer.gaps,
  }
  if (newer.last) out.last = newer.last
  return out
}

export interface ReadingData {
  results: TextsProgress
  userTexts: ReadingText[]
}

/**
 * Scala czytanki z pliku z czytankami urządzenia (import „Scal”).
 *
 * Własne teksty mają na każdym urządzeniu własną numerację (`user_1`,
 * `user_2`…), więc ten sam identyfikator może znaczyć dwa różne teksty.
 * Rozstrzyga treść: tekst o tej samej treści to ten sam tekst, a tekst
 * o zajętym identyfikacie i innej treści dostaje nowy numer — razem ze swoim
 * wynikiem. Scalenie niczego nie usuwa i można je powtarzać.
 */
export function mergeReading(
  current: { results: TextsProgress; userTexts: readonly ReadingText[] },
  incoming: { results: TextsProgress | null; userTexts: readonly ReadingText[] | null },
): ReadingData {
  const userTexts = [...current.userTexts]
  const results: TextsProgress = new Map(current.results)
  const renamed = new Map<string, string>()
  for (const text of incoming.userTexts ?? []) {
    const same = userTexts.find((t) => t.body === text.body)
    if (same) {
      renamed.set(text.id, same.id)
      continue
    }
    let id = text.id
    if (userTexts.some((t) => t.id === id)) {
      // Numer nie może kolidować także z wynikami z pliku, które zaraz dojdą.
      const taken: TextsProgress = new Map(results)
      for (const [rid, r] of incoming.results ?? []) taken.set(rid, r)
      id = nextUserTextId([...userTexts, ...(incoming.userTexts ?? [])], taken)
    }
    renamed.set(text.id, id)
    userTexts.push({ ...text, id })
  }
  for (const [id, theirs] of incoming.results ?? []) {
    const target = renamed.get(id) ?? id
    const mine = results.get(target)
    results.set(target, mine ? mergeTextResult(mine, theirs) : theirs)
  }
  return { results, userTexts: sortUserTexts(userTexts) }
}

// --------------------------------------------------------------------------
// Lista tekstów
// --------------------------------------------------------------------------
/** Źródło tekstów wklejonych przez użytkownika. */
export const USER_SOURCE = 'user'

/** Nagłówki grup na liście tekstów — według pola `source`. */
export const SOURCE_LABELS: Readonly<Record<string, string>> = {
  'gov.uk': 'Autentyczne teksty prasowe (gov.uk, licencja OGL v3)',
  nasa: 'Teksty popularnonaukowe NASA (domena publiczna)',
  own: 'Teksty przygotowane pod bazę słówek',
  user: 'Twoje wklejone teksty',
}

export function sourceLabel(source: string): string {
  return SOURCE_LABELS[source] ?? source
}

/**
 * Teksty pogrupowane według źródła: najpierw wklejone przez użytkownika,
 * potem pozostałe źródła alfabetycznie; w grupie — w kolejności z pliku.
 */
export function groupTexts<T extends { source?: string }>(texts: readonly T[]): Array<[string, T[]]> {
  const groups = new Map<string, T[]>()
  for (const t of texts) {
    const source = t.source ?? 'own'
    const list = groups.get(source)
    if (list) list.push(t)
    else groups.set(source, [t])
  }
  // Jak `sorted(groups, key=lambda s: (s != "user", s))`.
  return [...groups.entries()].sort(([a], [b]) => {
    const ua = a !== USER_SOURCE
    const ub = b !== USER_SOURCE
    if (ua !== ub) return ua ? 1 : -1
    return a < b ? -1 : a > b ? 1 : 0
  })
}
