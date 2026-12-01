/**
 * Sprawdzanie wpisanych odpowiedzi — port `core.py`.
 *
 * Zasada: wybaczamy to, co nie świadczy o braku wiedzy, i nic ponad to.
 * Polskie znaki nie są wymagane, dopowiedzenie w nawiasie jest opcjonalne,
 * jedna literówka przechodzi dla słów od 4 znaków — ale tylko wtedy, gdy
 * wpisany wyraz NIE istnieje („efect” to literówka, „affect” zamiast „effect”
 * to inne słowo). O tym, co istnieje, decyduje słownik znanych form
 * (`buildLexicon`).
 */

// Białe znaki według Pythona (`str.split()` / `str.strip()` bez argumentów).
// Klasa `\s` w JavaScripcie różni się o kilka znaków (zawiera U+FEFF, nie
// zawiera U+001C–U+001F ani U+0085), więc podajemy listę wprost.
const PY_WS = '\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000'
const PY_WS_RUN = new RegExp(`[${PY_WS}]+`)
const PY_WS_TRIM = new RegExp(`^[${PY_WS}]+|[${PY_WS}]+$`, 'g')

/** Pythonowe `s.strip()` bez argumentów. */
export function pyStrip(s: string): string {
  return s.replace(PY_WS_TRIM, '')
}

/** Pythonowe `s.split()` — podział po białych znakach, bez pustych elementów. */
export function pySplit(s: string): string[] {
  const trimmed = s.replace(PY_WS_TRIM, '')
  return trimmed === '' ? [] : trimmed.split(PY_WS_RUN)
}

const EDGE_PUNCT = new Set([' ', '.', ',', '!', '?', ';', ':', '"', "'", '(', ')'])

/** Pythonowe `s.strip(" .,!?;:\"'()")`. */
function stripEdgePunct(s: string): string {
  let start = 0
  let end = s.length
  while (start < end && EDGE_PUNCT.has(s[start] as string)) start++
  while (end > start && EDGE_PUNCT.has(s[end - 1] as string)) end--
  return s.slice(start, end)
}

function str(value: unknown): string {
  return value === null || value === undefined || value === false || value === '' || value === 0
    ? ''
    : String(value)
}

/**
 * Normalizuje wpisaną odpowiedź do porównania (bez różnic w wielkości liter,
 * spacjach i typowej interpunkcji na końcach).
 */
export function normalizeAnswer(s: unknown): string {
  return stripEdgePunct(pySplit(str(s).toLowerCase()).join(' '))
}

const FOLD: Readonly<Record<string, string>> = {
  ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's',
  ź: 'z', ż: 'z', ä: 'a', ö: 'o', ü: 'u', é: 'e', è: 'e',
  ê: 'e', ë: 'e', á: 'a', à: 'a', â: 'a', í: 'i', î: 'i',
  ï: 'i', ú: 'u', ù: 'u', û: 'u', ç: 'c', ñ: 'n',
  '’': "'", '‘': "'", '`': "'", '´': "'",
}
const FOLD_RE = /[ąćęłńóśźżäöüéèêëáàâíîïúùûçñ’‘`´]/g

/**
 * Zamienia litery z ogonkami na podstawowe i ujednolica apostrofy.
 *
 * Przy wpisywaniu polskiego tłumaczenia liczy się znajomość znaczenia, a nie
 * polska ortografia — „ksiazka” ma być uznana za „książka”.
 */
export function foldDiacritics(s: unknown): string {
  return str(s).replace(FOLD_RE, (ch) => FOLD[ch] ?? ch)
}

/** Postać do porównań: małe litery, bez ogonków, bez interpunkcji na końcach. */
export function norm(s: unknown): string {
  return normalizeAnswer(foldDiacritics(str(s).toLowerCase()))
}

const ARTICLES = new Set(['a', 'an', 'the'])
const PAREN_RE = /\([^)]*\)/g

export function stripArticles(s: string): string {
  const parts = pySplit(s).filter((p) => !ARTICLES.has(p))
  return parts.length ? parts.join(' ') : s
}

/**
 * Warianty oczekiwanej odpowiedzi, wszystkie w postaci do porównań.
 *
 * Oprócz pełnej: bez dopowiedzenia w nawiasie („zwalniać (z pracy)” →
 * „zwalniac”), z dopowiedzeniem bez nawiasów oraz każdy z nich bez przedimka.
 */
export function answerVariants(e: unknown): Set<string> {
  const raw = str(e)
  const out = new Set<string>([norm(raw)])
  if (raw.includes('(')) {
    out.add(norm(raw.replace(PAREN_RE, ' ')))
    out.add(norm(raw.replaceAll('(', ' ').replaceAll(')', ' ')))
  }
  for (const c of [...out]) out.add(stripArticles(c))
  out.delete('')
  return out
}

// --------------------------------------------------------------------------
// Słownik znanych form — odróżnia literówkę od INNEGO SŁOWA
// --------------------------------------------------------------------------
// Tolerancja jednej literówki jest wygodna, ale „affect” zamiast „effect”,
// „quite” zamiast „quiet” czy „walk” zamiast „walks” to nie literówki, tylko
// dokładnie te błędy, których aplikacja ma uczyć unikać. Dlatego odstępstwo
// o jedną literę wybaczamy tylko wtedy, gdy wpisany wyraz NIE istnieje.

/** Słowa zbyt częste/krótkie, by robić z nich sensowną lukę w tekście. */
export const STOPWORDS: ReadonlySet<string> = new Set(
  `a an the and or but if of to in on at by for with from as is are was were
be been being do does did have has had will would can could should may might must not no
this that these those it its he she they we you i him her them us my your his our their
there here what when where who which how why all any some more most other than then so such
very just also only into over under about after before during while between out up down off
one two three new old good big small many much few little`.split(/\s+/),
)

const IRREGULAR_BASES: ReadonlySet<string> = new Set(
  `
be begin break bring build buy catch choose come cost cut do draw drink drive eat
fall feel fight find fly forget forgive freeze get give go grow have hear hide hit
hold hurt keep know lay lead leave lend let lie lose make mean meet pay put read
ride ring rise run say see sell send set shake shine shoot show shut sing sink sit
sleep speak spend stand steal swim take teach tear tell think throw understand wake
wear win write become bite blow burn learn dream dig feed flee forbid hang deal bend
bind bleed breed creep dive fit kneel leap light prove sew seek slide spin spit split
spread spring stick sting strike swear sweep swing weep wind withdraw beat bear arise
awake can will shall may must walk talk play work live like want need use
`
    .trim()
    .split(/\s+/),
)

const IRREGULAR_FORMS: ReadonlySet<string> = new Set(
  `
am is are was were been being began begun broke broken brought built bought caught
chose chosen came did done does drew drawn drank drunk drove driven ate eaten fell
fallen felt fought found flew flown forgot forgotten forgave forgiven froze frozen got
gotten gave given went gone goes grew grown had has heard hid hidden held kept knew
known laid led left lent lain lost made meant met paid rode ridden rang rung rose
risen ran said saw seen sold sent shook shaken shone shot showed shown sang sung sank
sunk sat slept spoke spoken spent stood stole stolen swam swum took taken taught tore
torn told thought threw thrown understood woke woken wore worn won wrote written
became bit bitten blew blown burnt learnt dreamt dug fed fled forbade forbidden hung
dealt bent bound bled bred crept dove knelt leapt lit proven sewn sought slid spun
spat sprang sprung stuck stung struck swore sworn swept swung wept wound withdrew
withdrawn beaten bore born borne arose arisen awoke awoken could would should might
cannot ought
`
    .trim()
    .split(/\s+/),
)

/** Pary notorycznie mylone — obie połówki muszą być „znane”, nawet gdy brak ich w bazie. */
const CONFUSABLES: ReadonlySet<string> = new Set(
  `
affect effect accept except advice advise quite quiet quit lose loose than then
desert dessert principal principle weather whether breath breathe price prize later
latter passed past peace piece plain plane practice practise licence license personal
personnel angel angle diary dairy its it's your you're their there they're whose who's
to too two were where we're lay lie raise rise bought brought thought though through
thorough tough form from for four of off on one won no know now new knew hear here
right write wright sea see son sun week weak
`
    .trim()
    .split(/\s+/),
)

const LEX_TOKEN_RE = /[a-z]+(?:['-][a-z]+)*/g

/** Wyrazy tekstu w postaci do porównań (z apostrofami i łącznikami w środku). */
export function lexTokens(text: unknown): string[] {
  const out: string[] = []
  for (const m of foldDiacritics(str(text).toLowerCase()).matchAll(LEX_TOKEN_RE)) {
    const tok = m[0]
    out.push(tok)
    if (tok.includes('-')) {
      for (const p of tok.split('-')) if (p) out.push(p)
    }
  }
  return out
}

/**
 * Regularne formy odmienione wyrazu — RAZEM z typowymi błędami pisowni.
 *
 * „stoped”, „comeing”, „studyed”, „finishs”, „biger” czy „informations” mają
 * być rozpoznane jako forma wyrazu (czyli błąd), a nie jako literówka.
 */
function inflections(t: string): string[] {
  const forms = [t + 's', t + 'es', t + 'ed', t + 'ing', t + 'er', t + 'est', t + 'ly']
  if (t.endsWith('e')) {
    forms.push(t + 'd', t + 'r', t + 'st', t.slice(0, -1) + 'ing')
  }
  if (t.endsWith('y')) {
    const stem = t.slice(0, -1)
    forms.push(stem + 'ies', stem + 'ied', stem + 'ier', stem + 'iest', stem + 'ily')
  }
  return forms
}

interface LexWord {
  en?: string
  example?: string
  pl?: readonly string[]
}

interface LexExercise {
  q?: string
  answer?: string
  accept?: readonly string[]
  options?: readonly string[]
}

interface LexTopic {
  exercises?: readonly LexExercise[]
}

/** Wyrazy z ćwiczeń gramatycznych, które trafiają do słownika jako hasła. */
export function grammarHeads(grammar: readonly LexTopic[]): Set<string> {
  const heads = new Set<string>()
  for (const topic of grammar) {
    for (const ex of topic.exercises ?? []) {
      const parts = [ex.q ?? '', ex.answer ?? '', ...(ex.accept ?? []), ...(ex.options ?? [])]
      for (const part of parts) for (const t of lexTokens(part)) heads.add(t)
    }
  }
  return heads
}

/**
 * Zbiór znanych form wyrazowych (małe litery, bez ogonków).
 *
 * Źródła: hasła bazy i ich formy odmienione, wyrazy z przykładów, słowa
 * funkcyjne, czasowniki nieregularne, pary notorycznie mylone, polskie
 * tłumaczenia oraz — gdy podano — wyrazy z ćwiczeń gramatycznych.
 *
 * `extraHeads` — gotowa lista wyrazów z gramatyki (`public/data/
 * lexicon-grammar.json`). Aplikacja podaje ją zamiast całej gramatyki, żeby
 * przy pierwszym wejściu nie pobierać 300 kB ćwiczeń tylko po to, by wyciągnąć
 * z nich wyrazy; wynik jest ten sam (sprawdza to `baza.test.ts`).
 */
export function buildLexicon(
  words: readonly LexWord[],
  grammar?: readonly LexTopic[] | null,
  extraHeads?: Iterable<string> | null,
): Set<string> {
  const lex = new Set<string>(STOPWORDS)
  for (const t of IRREGULAR_FORMS) lex.add(t)
  for (const t of CONFUSABLES) lex.add(t)
  const heads = new Set<string>(IRREGULAR_BASES)
  for (const w of words) {
    for (const t of lexTokens(w.en ?? '')) heads.add(t)
    for (const t of lexTokens(w.example ?? '')) lex.add(t)
    for (const p of w.pl ?? []) for (const t of lexTokens(p)) lex.add(t)
  }
  if (grammar) for (const t of grammarHeads(grammar)) heads.add(t)
  if (extraHeads) for (const t of extraHeads) heads.add(t)
  for (const t of heads) lex.add(t)
  for (const t of heads) {
    if (t.length >= 2 && !t.includes("'")) {
      for (const f of inflections(t)) lex.add(f)
    }
  }
  return lex
}

/** Czy „literówka” jest w rzeczywistości innym, istniejącym wyrazem. */
function isOtherWord(
  typed: string,
  expected: string,
  lexicon: ReadonlySet<string> | null | undefined,
): boolean {
  if (!lexicon || lexicon.size === 0) return false
  const a = pySplit(typed)
  const b = pySplit(expected)
  if (a.length !== b.length) return false // zgubiona/dodana spacja — to zwykła literówka
  for (let i = 0; i < a.length; i++) {
    const x = a[i] as string
    if (x !== b[i] && lexicon.has(x)) return true
  }
  return false
}

export type PlIndex = Map<string, Set<string>>

/** Słownik: polskie tłumaczenie → zbiór angielskich haseł, które je mają. */
export function buildPlIndex(words: ReadonlyArray<{ en?: string; pl?: readonly string[] }>): PlIndex {
  const idx: PlIndex = new Map()
  for (const w of words) {
    const en = norm(w.en ?? '')
    for (const p of w.pl ?? []) {
      for (const v of answerVariants(p)) {
        let set = idx.get(v)
        if (!set) {
          set = new Set()
          idx.set(v, set)
        }
        set.add(en)
      }
    }
  }
  return idx
}

/**
 * Czy wpisano INNE hasło bazy o tym samym polskim tłumaczeniu.
 *
 * Podpowiedź „bagaż” pasuje i do „luggage”, i do „baggage” — wpisanie drugiego
 * nie jest błędem, tylko innym poprawnym słowem. Zwraca to słowo (w postaci do
 * porównań) albo `null`.
 */
export function synonymAnswer(
  text: unknown,
  word: { en?: string; pl?: readonly string[] },
  plIndex: PlIndex | null | undefined,
): string | null {
  const t = norm(text)
  if (!t || !plIndex || plIndex.size === 0) return null
  const own = answerVariants(word.en ?? '')
  for (const cand of [t, stripArticles(t)]) {
    if (own.has(cand)) return null
    for (const p of word.pl ?? []) {
      for (const v of answerVariants(p)) {
        if (plIndex.get(v)?.has(cand)) return cand
      }
    }
  }
  return null
}

// Python porównuje napisy znak po znaku (punkty kodowe), JavaScript — po
// jednostkach UTF-16. Różnica pojawia się dopiero przy znakach spoza
// podstawowej płaszczyzny (np. emoji), więc dla zwykłego tekstu zostajemy przy
// szybkim indeksowaniu napisu, a tablicę znaków budujemy tylko w razie potrzeby.
const SURROGATE_RE = /[\ud800-\udfff]/

function chars(s: string): ArrayLike<string> {
  return SURROGATE_RE.test(s) ? Array.from(s) : s
}

function withinOneSeq(a: ArrayLike<string>, b: ArrayLike<string>): boolean {
  let la = a.length
  let lb = b.length
  if (Math.abs(la - lb) > 1) return false
  if (la > lb) {
    ;[a, b] = [b, a]
    ;[la, lb] = [lb, la]
  }
  let i = 0
  let j = 0
  let diffs = 0
  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i++
      j++
    } else {
      diffs++
      if (diffs > 1) return false
      if (la === lb) {
        i++
        j++
      } else {
        j++
      }
    }
  }
  diffs += lb - j + (la - i)
  return diffs <= 1
}

/** `true`, gdy odległość edycyjna (Levenshteina) między `a` i `b` wynosi ≤ 1. */
export function withinOne(a: string, b: string): boolean {
  return withinOneSeq(chars(a), chars(b))
}

function oneTranspositionSeq(a: ArrayLike<string>, b: ArrayLike<string>): boolean {
  if (a.length !== b.length) return false
  let first = -1
  let second = -1
  let count = 0
  for (let k = 0; k < a.length; k++) {
    if (a[k] !== b[k]) {
      count++
      if (count === 1) first = k
      else if (count === 2) second = k
      else return false
    }
  }
  return count === 2 && second === first + 1 && a[first] === b[second] && a[second] === b[first]
}

/** `true`, gdy `a` i `b` różnią się jedynie zamianą dwóch sąsiednich liter. */
export function oneTransposition(a: string, b: string): boolean {
  return oneTranspositionSeq(chars(a), chars(b))
}

/**
 * Czy wpisany tekst pasuje do któregokolwiek oczekiwanego tłumaczenia.
 *
 * Tolerancyjnie: ignoruje przedimki a/an/the, polskie ogonki i dopowiedzenia
 * w nawiasach oraz akceptuje jedną literówkę (odległość edycyjna 1) dla słów
 * o długości ≥ 4 znaków.
 *
 * `lexicon` — zbiór znanych form (`buildLexicon`). Gdy jest podany, odstępstwo
 * o jedną literę NIE jest wybaczane, jeśli wpisany wyraz istnieje: „affect”
 * zamiast „effect” to inne słowo, a nie literówka.
 */
export function checkTyped(
  text: unknown,
  expected: readonly unknown[],
  lexicon?: ReadonlySet<string> | null,
): boolean {
  const t = norm(text)
  if (!t) return false
  const typed = new Set([t, stripArticles(t)])
  for (const e of expected) {
    for (const c of answerVariants(e)) {
      if (typed.has(c)) return true
      const cSeq = chars(c)
      if (cSeq.length < 4) continue
      for (const cand of typed) {
        const candSeq = chars(cand)
        if (
          (withinOneSeq(candSeq, cSeq) || oneTranspositionSeq(candSeq, cSeq)) &&
          !isOtherWord(cand, c, lexicon)
        ) {
          return true
        }
      }
    }
  }
  return false
}
