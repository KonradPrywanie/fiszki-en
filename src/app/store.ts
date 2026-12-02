/**
 * Stan aplikacji: baza słówek, postęp, ustawienia i bieżąca sesja.
 *
 * To odpowiednik pól obiektu `App` z `app.py` (`self.words`, `self.progress`,
 * `self.session`, `self.pos`…) i metod sterujących sesją. Reguły nauki są
 * w `domain/`; tutaj dochodzą trzy rzeczy, których logika nie zna: zegar,
 * losowość i zapis do IndexedDB.
 *
 * Postęp żyje w pamięci jako mapa (tak jak słownik w wersji okienkowej),
 * a każda zmiana jednego słowa jest od razu zapisywana jako jeden wiersz —
 * odświeżenie strony w środku sesji nie gubi żadnej odpowiedzi.
 */
import type { FiszkiDb } from '@/db/db'
import {
  deleteUserText,
  loadAll,
  replaceAll,
  resetProgress,
  restoreProgress,
  saveActivityDay,
  saveGrammarState,
  saveSettings,
  saveTextResult,
  saveUserText,
  saveWordState,
} from '@/db/repo'
import { markActivity } from '@/domain/activity'
import { buildLexicon, buildPlIndex, type PlIndex } from '@/domain/answers'
import { buildGap, type GapItem } from '@/domain/gap'
import {
  answerGrammarRun,
  beginGrammarRun,
  checkExercise,
  currentExercise,
  grammarSession,
  prepGrammar,
  shuffledOptions,
  type Exercise,
  type GrammarRun,
  type RawTopic,
  type Topic,
} from '@/domain/grammar'
import { dailyPlan, type DailyPlan } from '@/domain/plan'
import {
  FIND_COUNT,
  MIN_FIND_TARGETS,
  buildFindExercise,
  buildTextExercise,
  checkFind,
  gapCountFor,
  mergeReading,
  preparePastedText,
  recordTextResult,
  scorePct,
  sortUserTexts,
  type FindExercise,
  type PastedText,
  type ReadingText,
  type TextExercise,
  type TextsProgress,
} from '@/domain/reading'
import {
  answerGrammarItem,
  answerItem,
  beginSession,
  canUndoKnown,
  currentItem,
  freeSessionWords,
  interleaveGrammar,
  introKnown,
  introNext,
  pickGrammar,
  pickMode,
  planItems,
  reviewWords,
  undoKnown,
  wordItems,
  type Session,
  type SessionItem,
  type SessionKind,
} from '@/domain/session'
import { DEFAULT_SETTINGS, clampSettings, type Direction, type Settings } from '@/domain/settings'
import { nextIntervals, pruneProgress, recordAnswer, regrade } from '@/domain/sm2'
import { hardWords } from '@/domain/stats'
import {
  buildBackup,
  mergeActivity,
  mergeProgress,
  progressFromJson,
  progressToJson,
  seedActivityFromProgress,
  type BackupFile,
  type ImportPayload,
} from '@/domain/transfer'
import type {
  Activity,
  Grade,
  GradeInput,
  Progress,
  RawWord,
  Rng,
  Word,
  WordState,
} from '@/domain/types'
import { filterPool, prepWords, wordStage } from '@/domain/words'

export interface StoreDeps {
  db: FiszkiDb
  rng: Rng
  /** Dzisiejszy dzień użytkownika, `RRRR-MM-DD`. */
  today: () => string
  fetchJson: (url: string) => Promise<unknown>
  /** Czy przeglądarka potrafi czytać na głos (tryb „Odsłuch i wpisz”). */
  canSpeak: () => boolean
}

interface ViewBase {
  /** Numer ekranu — nowy ekran dostaje czysty stan lokalny (klucz Reacta). */
  seq: number
  /** Słowo, dla którego na tym ekranie można cofnąć „już to znam”. */
  undoWord: Word | null
  /** Liczniki z chwili zbudowania ekranu (jak nagłówek sesji w wersji okienkowej). */
  taskNo: number
  taskCount: number
  correct: number
  answered: number
}

export type View =
  | (ViewBase & { type: 'intro'; word: Word })
  | (ViewBase & { type: 'flashcard'; word: Word; direction: Direction })
  | (ViewBase & { type: 'gap'; word: Word; item: GapItem<Word> })
  /** Wpisywanie; `listening` — słowo jest czytane na głos zamiast pokazane. */
  | (ViewBase & { type: 'typing'; word: Word; direction: Direction; listening: boolean })
  /** Zadanie gramatyczne; `options` — opcje „wybierz formę” już przetasowane. */
  | (ViewBase & { type: 'grammar'; ex: Exercise; topic: Topic; options: string[] })
  | (ViewBase & { type: 'summary' })

/** Ekran sesji z jednego tematu gramatycznego (moduł „Gramatyka”). */
export type RunView =
  | {
      type: 'exercise'
      seq: number
      ex: Exercise
      topic: Topic
      /** Opcje „wybierz formę” już przetasowane. */
      options: string[]
      /** Liczniki z chwili zbudowania ekranu. */
      taskNo: number
      taskCount: number
      correct: number
      answered: number
    }
  | { type: 'summary'; seq: number; topic: Topic }

/** Wynik sprawdzonego tekstu: ile trafień na ile luk (albo szukanych słów). */
export interface ReadingScore {
  correct: number
  total: number
  pct: number
}

interface ReadingBase {
  /** Numer ekranu — „Jeszcze raz” buduje nowe ćwiczenie z czystymi polami. */
  seq: number
  text: ReadingText
  /** `null`, dopóki tekst nie został sprawdzony. */
  score: ReadingScore | null
}

/** Otwarty tekst do czytania razem z ćwiczeniem (moduł „Czytanie”). */
export type ReadingRun =
  | (ReadingBase & { mode: 'gaps'; ex: TextExercise<Word> })
  | (ReadingBase & { mode: 'find'; ex: FindExercise<Word> })

export const NO_WORDS_IN_TEXT = 'W tym tekście nie znalazłem słów z Twojej bazy.'

export type ImportStrategy = 'merge' | 'replace'

export interface ImportSummary {
  /** Ile słów ma postęp po imporcie. */
  words: number
  added: number
  updated: number
  kept: number
  /** Ile ćwiczeń gramatycznych ma postęp po imporcie. */
  grammar: number
  /** Ile tekstów do czytania ma wynik po imporcie. */
  textResults: number
  /** Ile własnych tekstów jest po imporcie. */
  userTexts: number
}

/** Stan pobierania danych dociąganych dopiero na żądanie (gramatyka, czytanki). */
export type LoadStatus = 'idle' | 'loading' | 'ready' | 'error'
export type GrammarStatus = LoadStatus

const NO_STORAGE =
  'Ta przeglądarka nie pozwala zapisywać danych (np. tryb prywatny). Możesz się uczyć, ' +
  'ale postęp zniknie po zamknięciu karty.'
const WRITE_FAILED =
  'Nie udało się zapisać postępu w pamięci przeglądarki. Zrób kopię w Ustawieniach, ' +
  'zanim zamkniesz aplikację.'

export class AppStore {
  phase: 'loading' | 'ready' | 'error' = 'loading'
  loadError = ''
  /** Ostrzeżenie o zapisie danych — pokazywane na ekranie głównym. */
  storageWarning: string | null = null

  words: Word[] = []
  categories: string[] = []
  progress: Progress = new Map()
  /** Postęp ćwiczeń gramatycznych — osobny harmonogram powtórek. */
  grammarProgress: Progress = new Map()
  activity: Activity = new Map()
  settings: Settings = { ...DEFAULT_SETTINGS }

  /** Tematy gramatyczne; `null`, dopóki nie zostały pobrane. */
  grammar: Topic[] | null = null
  grammarStatus: GrammarStatus = 'idle'

  session: Session<Word> | null = null
  view: View | null = null

  /** Sesja z jednego tematu gramatycznego; osobna od sesji słówek. */
  grammarRun: GrammarRun | null = null
  runView: RunView | null = null

  /** Wbudowane teksty do czytania; `null`, dopóki nie zostały pobrane. */
  builtinTexts: ReadingText[] | null = null
  textsStatus: LoadStatus = 'idle'
  /** Teksty wklejone przez użytkownika (zapisane w przeglądarce). */
  userTexts: ReadingText[] = []
  /** Wyniki tekstów: ile razy przeczytany, najlepszy wynik. */
  textResults: TextsProgress = new Map()
  /** Otwarty tekst z ćwiczeniem; osobny od sesji słówek i sesji tematu. */
  reading: ReadingRun | null = null

  /** Kopia postępu słówek sprzed resetu: kiedy powstała i ile słów zawiera. */
  resetBackup: { saved: string; words: number } | null = null

  private version = 0
  private readonly listeners = new Set<() => void>()
  private seq = 0
  /** Numer ekranu, na którym padła już odpowiedź (patrz `markAnswered`). */
  private answeredSeq = 0
  /** Ostatnią (poprawną) odpowiedź można jeszcze ocenić jako „trudne” albo „łatwe”. */
  private regradeCtx: { wid: string; prev: WordState | null } | null = null
  private grammarHeads: string[] = []
  private grammarLoad: Promise<boolean> | null = null
  private textsLoad: Promise<boolean> | null = null
  /** Treść kopii sprzed resetu (w kształcie `progress.json`). */
  private resetCopy: Record<string, WordState> | null = null
  private stagePoolCache: { key: string; pool: Word[] } | null = null
  private lexiconCache: Set<string> | null = null
  private plIndexCache: PlIndex | null = null
  private poolCache: { key: string; pool: Word[] } | null = null
  private dbOk = true
  private writes: Promise<void> = Promise.resolve()

  constructor(private readonly deps: StoreDeps) {}

  // ---- powiadamianie Reacta -------------------------------------------------
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getVersion = (): number => this.version

  private notify(): void {
    this.version++
    for (const listener of this.listeners) listener()
  }

  /** Wymusza przeliczenie ekranu (np. po północy, gdy zmienił się „dzisiejszy” dzień). */
  refresh(): void {
    this.notify()
  }

  // ---- wczytanie ------------------------------------------------------------
  async init(): Promise<void> {
    try {
      const [rawWords, heads] = await Promise.all([
        this.deps.fetchJson('/data/words.json'),
        this.deps.fetchJson('/data/lexicon-grammar.json'),
      ])
      if (!Array.isArray(rawWords) || rawWords.length === 0) {
        throw new Error('Baza słówek jest pusta.')
      }
      this.words = prepWords(rawWords as RawWord[])
      this.categories = [...new Set(this.words.map((w) => w.cat))].sort()
      this.grammarHeads = Array.isArray(heads)
        ? heads.filter((h): h is string => typeof h === 'string')
        : []
    } catch (error) {
      this.phase = 'error'
      this.loadError = error instanceof Error ? error.message : String(error)
      this.notify()
      return
    }

    let savedSettings: unknown = null
    try {
      const stored = await loadAll(this.deps.db)
      this.progress = stored.progress
      this.grammarProgress = stored.grammar
      this.activity = stored.activity
      this.textResults = stored.textResults
      this.userTexts = stored.userTexts
      this.setResetCopy(stored.resetBackup?.progress ?? null, stored.resetBackup?.saved ?? '')
      savedSettings = stored.settings
    } catch {
      // Bez IndexedDB aplikacja nadal uczy — tylko niczego nie zapamięta.
      this.dbOk = false
      this.storageWarning = NO_STORAGE
    }
    this.settings = this.clamp(savedSettings)
    this.phase = 'ready'
    this.notify()
    // Tryb z gramatyką był wybrany wcześniej: ćwiczenia dociągamy w tle,
    // żeby „Ucz się” nie musiało na nie czekać.
    if (this.settings.mode === 'everything') void this.ensureGrammar()
  }

  private clamp(raw: unknown): Settings {
    return clampSettings(raw, this.categories, { canListen: this.deps.canSpeak() })
  }

  /**
   * Pobiera ćwiczenia gramatyczne, jeśli jeszcze ich nie ma. Zwraca `true`,
   * gdy są gotowe.
   *
   * Gramatyka (ok. 75 kB po kompresji) nie jest pobierana przy pierwszym
   * wejściu — potrzebuje jej tylko tryb „Wszystko + gramatyka”. Po pierwszym
   * pobraniu service worker trzyma ją w cache, więc działa też offline.
   */
  ensureGrammar(): Promise<boolean> {
    if (this.grammar) return Promise.resolve(true)
    if (this.grammarLoad) return this.grammarLoad
    this.grammarStatus = 'loading'
    this.notify()
    this.grammarLoad = this.deps
      .fetchJson('/data/grammar.json')
      .then((raw) => {
        if (!Array.isArray(raw) || raw.length === 0) throw new Error('Pusta baza gramatyki.')
        this.grammar = prepGrammar(raw as RawTopic[])
        this.grammarStatus = 'ready'
        return true
      })
      .catch(() => {
        this.grammarStatus = 'error'
        return false
      })
      .finally(() => {
        this.grammarLoad = null
        this.notify()
      })
    return this.grammarLoad
  }

  /**
   * Pobiera wbudowane teksty do czytania, jeśli jeszcze ich nie ma. Zwraca
   * `true`, gdy są gotowe. Jak gramatyka: dopiero przy pierwszym wejściu
   * w „Czytanie”, potem z cache service workera — także bez sieci.
   */
  ensureTexts(): Promise<boolean> {
    if (this.builtinTexts) return Promise.resolve(true)
    if (this.textsLoad) return this.textsLoad
    this.textsStatus = 'loading'
    this.notify()
    this.textsLoad = this.deps
      .fetchJson('/data/texts.json')
      .then((raw) => {
        if (!Array.isArray(raw)) throw new Error('Zły format bazy tekstów.')
        this.builtinTexts = (raw as ReadingText[]).filter(
          (t) => t && typeof t.id === 'string' && typeof t.body === 'string' && t.body !== '',
        )
        this.textsStatus = 'ready'
        return true
      })
      .catch(() => {
        this.textsStatus = 'error'
        return false
      })
      .finally(() => {
        this.textsLoad = null
        this.notify()
      })
    return this.textsLoad
  }

  // ---- zapis ----------------------------------------------------------------
  private write(op: () => Promise<void>): void {
    if (!this.dbOk) return
    // Zapisy idą jeden po drugim, w kolejności zdarzeń. Błąd nie jest
    // połykany po cichu: użytkownik musi wiedzieć, że postęp nie trafia na dysk.
    this.writes = this.writes.then(op).catch(() => {
      if (this.storageWarning !== WRITE_FAILED) {
        this.storageWarning = WRITE_FAILED
        this.notify()
      }
    })
  }

  /** Czeka, aż wszystkie zlecone zapisy trafią do bazy. */
  flush(): Promise<void> {
    return this.writes
  }

  private saveWord(wid: string): void {
    const state = this.progress.get(wid)
    const copy = state ? { ...state } : undefined
    this.write(() => saveWordState(this.deps.db, wid, copy))
  }

  private saveGrammar(exerciseId: string): void {
    const state = this.grammarProgress.get(exerciseId)
    if (!state) return
    const copy = { ...state }
    this.write(() => saveGrammarState(this.deps.db, exerciseId, copy))
  }

  private countAnswer(): void {
    const today = this.deps.today()
    const count = markActivity(this.activity, today)
    this.write(() => saveActivityDay(this.deps.db, today, count))
  }

  // ---- baza i indeksy pomocnicze -------------------------------------------
  /** Słownik znanych form (literówka czy inne słowo?) — budowany przy pierwszym użyciu. */
  get lexicon(): Set<string> {
    this.lexiconCache ??= buildLexicon(this.words, null, this.grammarHeads)
    return this.lexiconCache
  }

  /** Indeks polskich tłumaczeń (synonimy przy wpisywaniu po angielsku). */
  get plIndex(): PlIndex {
    this.plIndexCache ??= buildPlIndex(this.words)
    return this.plIndexCache
  }

  /** Słowa z bieżącego wyboru: etap / kategoria / poziom. */
  get pool(): Word[] {
    const { category, level, stage } = this.settings
    const key = `${category}|${level}|${stage}`
    if (this.poolCache?.key !== key) {
      this.poolCache = { key, pool: filterPool(this.words, { category, level, stage }) }
    }
    return this.poolCache.pool
  }

  /**
   * Słowa z aktywnego etapu, bez filtra kategorii i poziomu — z nich dobierane
   * są luki w czytankach (odpowiednik `App._stage_pool`).
   */
  get stagePool(): Word[] {
    const { stage } = this.settings
    if (stage === 'all') return this.words
    if (this.stagePoolCache?.key !== stage) {
      const wanted = Number(stage)
      this.stagePoolCache = { key: stage, pool: this.words.filter((w) => wordStage(w) === wanted) }
    }
    return this.stagePoolCache.pool
  }

  /** Plan dnia dla bieżącego wyboru. */
  plan(extraNew = 0): DailyPlan<Word> {
    return dailyPlan(this.pool, this.progress, {
      today: this.deps.today(),
      rng: this.deps.rng,
      newPerDay: this.settings.new_per_day,
      sessionLen: this.settings.session_len,
      extraNew,
    })
  }

  setSettings(patch: Partial<Settings>): void {
    this.settings = this.clamp({ ...this.settings, ...patch })
    const copy = { ...this.settings }
    this.write(() => saveSettings(this.deps.db, copy))
    this.notify()
    if (this.settings.mode === 'everything') void this.ensureGrammar()
  }

  // ---- start sesji ----------------------------------------------------------
  /**
   * Nauka według planu dnia: zaległe powtórki, potem nowe słowa w limicie.
   * Zwraca `false`, gdy w tym wyborze nie ma dziś nic do zrobienia.
   */
  startPlan(extraNew = 0): boolean {
    const plan = this.plan(extraNew)
    if (plan.session.length === 0) return false
    this.begin(this.withGrammar(planItems(plan.session, this.progress)), 'plan')
    return true
  }

  /** Sesja dowolna: losowe hasła z wyboru, bez dziennego limitu nowych. */
  startFree(): boolean {
    const words = freeSessionWords(this.pool, this.progress, this.sessionOptions())
    if (words.length === 0) return false
    this.begin(this.withGrammar(wordItems(words)))
    return true
  }

  /** Powtórka: tylko słowa już ćwiczone, których termin wypada dziś. */
  startReview(): boolean {
    const words = reviewWords(this.pool, this.progress, this.sessionOptions())
    if (words.length === 0) return false
    this.begin(wordItems(words))
    return true
  }

  /** Sesja złożona z najczęściej mylonych słów (z całej bazy, jak w wersji okienkowej). */
  startHard(): boolean {
    const words = hardWords(this.words, this.progress, { limit: 25 }).map((r) => r.word)
    if (words.length === 0) return false
    this.begin(wordItems(words))
    return true
  }

  /** Nowa sesja tylko ze słów, w których padł błąd. */
  practiceMissed(): boolean {
    const missed = this.session?.missed ?? []
    if (missed.length === 0) return false
    this.begin(wordItems([...missed]))
    return true
  }

  private sessionOptions() {
    return {
      sessionLen: this.settings.session_len,
      today: this.deps.today(),
      rng: this.deps.rng,
    }
  }

  /**
   * Tryb „Wszystko + gramatyka”: co trzecia pozycja sesji to zadanie
   * gramatyczne. Gdy ćwiczeń nie udało się pobrać, sesja idzie bez nich —
   * tak jak wersja okienkowa bez pliku gramatyki.
   */
  private withGrammar(items: SessionItem<Word>[]): SessionItem<Word>[] {
    if (this.settings.mode !== 'everything' || !this.grammar) return items
    const picks = pickGrammar(this.grammar, this.grammarProgress, items.length, {
      today: this.deps.today(),
      rng: this.deps.rng,
    })
    return interleaveGrammar(items, picks)
  }

  private begin(items: SessionItem<Word>[], kind: SessionKind = 'free'): void {
    this.grammarRun = null
    this.runView = null
    this.reading = null
    this.session = beginSession(items, kind)
    this.advance()
  }

  endSession(): void {
    this.session = null
    this.view = null
    this.regradeCtx = null
    this.notify()
  }

  // ---- przebieg sesji -------------------------------------------------------
  /** Buduje kolejny ekran sesji (odpowiednik `App.next_item`). */
  advance(): void {
    const session = this.session
    if (!session) return
    this.regradeCtx = null // ocenę można zmienić tylko przed przejściem dalej
    const base: ViewBase = {
      seq: ++this.seq,
      undoWord: canUndoKnown(session) ? (session.lastKnown?.word ?? null) : null,
      taskNo: session.pos + 1,
      taskCount: session.items.length,
      correct: session.correctCount,
      answered: session.answeredCount,
    }
    const item = currentItem(session)
    if (!item) {
      this.view = { ...base, type: 'summary' }
    } else if (item.kind === 'grammar') {
      this.view = {
        ...base,
        type: 'grammar',
        ex: item.ex,
        topic: item.topic,
        options: shuffledOptions(item.ex, this.deps.rng),
      }
    } else if (item.kind === 'intro') {
      this.view = { ...base, type: 'intro', word: item.word }
    } else {
      const { direction } = this.settings
      const word = item.word
      const mode = pickMode(this.settings.mode, this.deps.rng)
      // Dystraktory luki losujemy z CAŁEJ bazy, nie z bieżącego wyboru.
      const gap =
        mode === 'gap' ? buildGap(word, this.words, this.settings.num_options, this.deps.rng) : null
      if (gap) {
        this.view = { ...base, type: 'gap', word, item: gap }
      } else if (mode === 'typing') {
        this.view = { ...base, type: 'typing', word, direction, listening: false }
      } else if (mode === 'listening' && this.deps.canSpeak()) {
        this.view = { ...base, type: 'typing', word, direction, listening: true }
      } else {
        // Fiszka — także wtedy, gdy luki nie da się zbudować (w przykładzie nie
        // ma całego słowa) albo przeglądarka nie potrafi czytać na głos.
        this.view = { ...base, type: 'flashcard', word, direction }
      }
    }
    this.notify()
  }

  /**
   * Na jeden ekran przypada jedna odpowiedź. Po odpowiedzi ekran zostaje
   * (wynik, wyjaśnienie), ale sesja wskazuje już następne zadanie — druga
   * odpowiedź z tego samego ekranu zapisałaby się podwójnie i przeskoczyła
   * zadanie. Zwraca `false`, gdy ten ekran ma już odpowiedź.
   */
  private markAnswered(view: { seq: number }): boolean {
    if (this.answeredSeq === view.seq) return false
    this.answeredSeq = view.seq
    return true
  }

  /** „Uczę się”: karta nowego słowa → słowo wróci do sprawdzenia za chwilę. */
  introNext(): void {
    if (!this.session || this.view?.type !== 'intro') return
    introNext(this.session, this.view.word)
    this.advance()
  }

  /** „Już to znam”: długi interwał od razu, bez zużywania dziennego limitu. */
  introKnown(): void {
    if (!this.session || this.view?.type !== 'intro') return
    const word = this.view.word
    introKnown(this.session, word, this.pool, this.progress, {
      today: this.deps.today(),
      rng: this.deps.rng,
    })
    this.saveWord(word.id)
    this.advance()
  }

  /** Cofa ostatnie „już to znam”: słowo znów jest nowe i jego karta wraca od razu. */
  undoKnown(): void {
    if (!this.session) return
    const word = undoKnown(this.session, this.progress)
    if (!word) return
    this.saveWord(word.id)
    this.advance()
  }

  /** Ocena fiszki: „nie znam” / „trudne” / „dobrze” / „łatwe”. */
  gradeFlashcard(grade: Grade): void {
    if (!this.session || this.view?.type !== 'flashcard') return
    const word = this.view.word
    answerItem(this.session, word, this.progress, grade, this.deps.today())
    this.saveWord(word.id)
    this.countAnswer()
    this.advance()
  }

  /**
   * Odpowiedź w trybie sprawdzanym automatycznie (luka, wpisywanie, odsłuch).
   *
   * Poprawna jest od razu zapisana jako „dobrze”; zwracane interwały służą do
   * podpisów przycisków „Trudne” / „Łatwe”, którymi można jeszcze zmienić
   * ocenę (`regradeNext`). Ekran zostaje — dalej idzie się przez `advance`.
   */
  answerAuto(correct: boolean): Record<Grade, number> | null {
    const view = this.view
    if (!this.session || !view || (view.type !== 'gap' && view.type !== 'typing')) return null
    if (!this.markAnswered(view)) return null
    const wid = view.word.id
    const { prev } = answerItem(this.session, view.word, this.progress, correct, this.deps.today())
    this.saveWord(wid)
    this.countAnswer()
    this.regradeCtx = correct ? { wid, prev } : null
    // Interwały liczymy ze stanu SPRZED odpowiedzi — pokazują, co da każda ocena.
    const before: Progress = new Map()
    if (prev) before.set(wid, prev)
    this.notify()
    return nextIntervals(before, wid)
  }

  /** Zmienia ocenę ostatniej odpowiedzi i przechodzi do kolejnego zadania. */
  regradeNext(grade: GradeInput): void {
    const ctx = this.regradeCtx
    if (ctx) {
      this.regradeCtx = null
      regrade(this.progress, ctx.wid, ctx.prev, grade, this.deps.today())
      this.saveWord(ctx.wid)
    }
    this.advance()
  }

  /**
   * Odpowiedź na zadanie gramatyczne (odpowiednik `App._exercise_answer`
   * i `_advance_mixed`). Zapisuje się w postępie gramatyki — oceny dobrze / źle,
   * bez „trudne” i „łatwe”. Ekran zostaje: po odpowiedzi najważniejsze jest
   * pełne zdanie z wyjaśnieniem; dalej idzie się przez `advance`.
   */
  answerGrammar(given: string): boolean | null {
    const view = this.view
    if (!this.session || view?.type !== 'grammar') return null
    if (!this.markAnswered(view)) return null
    const correct = checkExercise(view.ex, given, this.lexicon)
    recordAnswer(this.grammarProgress, view.ex.id, correct, this.deps.today())
    this.saveGrammar(view.ex.id)
    this.countAnswer()
    answerGrammarItem(this.session, correct)
    this.notify()
    return correct
  }

  // ---- moduł „Gramatyka”: sesja z jednego tematu ------------------------------
  /**
   * Zaczyna ćwiczenia z tematu (odpowiednik `App.start_grammar`).
   *
   * `onlyDue` — „Powtórka tematu”: tylko zadania już robione, których termin
   * wypada dziś. Zwraca `false`, gdy nie ma czego ćwiczyć.
   */
  startTopic(topicId: string, onlyDue = false): boolean {
    const topic = this.grammar?.find((t) => t.id === topicId)
    if (!topic) return false
    const items = grammarSession(topic, this.grammarProgress, {
      today: this.deps.today(),
      rng: this.deps.rng,
      limit: this.settings.session_len,
      onlyDue,
    })
    if (items.length === 0) return false
    this.beginRun(topic, items)
    return true
  }

  /** Nowa sesja z samych zadań, w których padł błąd. */
  practiceRunMissed(): boolean {
    const run = this.grammarRun
    if (!run || run.missed.length === 0) return false
    this.beginRun(run.topic, run.missed)
    return true
  }

  private beginRun(topic: Topic, items: readonly Exercise[]): void {
    // Sesja tematu i sesja słówek nie biegną naraz.
    this.session = null
    this.view = null
    this.regradeCtx = null
    this.reading = null
    this.grammarRun = beginGrammarRun(topic, items)
    this.advanceRun()
  }

  /** Buduje kolejny ekran sesji tematu (odpowiednik `App.next_exercise`). */
  advanceRun(): void {
    const run = this.grammarRun
    if (!run) return
    const ex = currentExercise(run)
    const seq = ++this.seq
    this.runView = ex
      ? {
          type: 'exercise',
          seq,
          ex,
          topic: run.topic,
          options: shuffledOptions(ex, this.deps.rng),
          taskNo: run.pos + 1,
          taskCount: run.items.length,
          correct: run.correct,
          answered: run.pos,
        }
      : { type: 'summary', seq, topic: run.topic }
    this.notify()
  }

  /**
   * Odpowiedź na zadanie w sesji tematu. Zapis w postępie gramatyki i dzienniku
   * aktywności; ekran zostaje (pełne zdanie i wyjaśnienie), dalej przez `advanceRun`.
   */
  answerRun(given: string): boolean | null {
    const run = this.grammarRun
    const view = this.runView
    if (!run || view?.type !== 'exercise') return null
    if (!this.markAnswered(view)) return null
    const correct = checkExercise(view.ex, given, this.lexicon)
    recordAnswer(this.grammarProgress, view.ex.id, correct, this.deps.today())
    this.saveGrammar(view.ex.id)
    this.countAnswer()
    answerGrammarRun(run, correct)
    this.notify()
    return correct
  }

  endRun(): void {
    this.grammarRun = null
    this.runView = null
    this.notify()
  }

  // ---- moduł „Czytanie” ------------------------------------------------------
  /** Wszystkie teksty: wbudowane (gdy już pobrane), potem wklejone przez użytkownika. */
  get texts(): ReadingText[] {
    return [...(this.builtinTexts ?? []), ...this.userTexts]
  }

  findText(textId: string): ReadingText | null {
    return this.texts.find((t) => t.id === textId) ?? null
  }

  /**
   * Otwiera tekst i buduje ćwiczenie według ustawienia „Rodzaj ćwiczenia”
   * (odpowiednik `App.start_text`). Zwraca komunikat, gdy ćwiczenia nie da
   * się zrobić, albo `null`, gdy tekst jest gotowy.
   *
   * Luki dobierane są ze słów aktywnego etapu, z pierwszeństwem dla słów
   * jeszcze nieopanowanych i zaległych.
   */
  startText(textId: string): string | null {
    const text = this.findText(textId)
    if (!text) return 'Nie ma takiego tekstu.'
    const pool = this.stagePool
    const today = this.deps.today()
    let run: ReadingRun
    if (this.settings.read_mode === 'find') {
      const ex = buildFindExercise(text, pool, { progress: this.progress, today, count: FIND_COUNT })
      if (ex.targets.length < MIN_FIND_TARGETS) return NO_WORDS_IN_TEXT
      run = { mode: 'find', seq: ++this.seq, text, ex, score: null }
    } else {
      const ex = buildTextExercise(text, pool, {
        progress: this.progress,
        today,
        rng: this.deps.rng,
        maxGaps: gapCountFor(text.body),
        numOptions: this.settings.num_options,
      })
      if (ex.gaps.length === 0) return NO_WORDS_IN_TEXT
      run = { mode: 'gaps', seq: ++this.seq, text, ex, score: null }
    }
    // Czytanka, sesja słówek i sesja tematu nie biegną naraz.
    this.session = null
    this.view = null
    this.regradeCtx = null
    this.grammarRun = null
    this.runView = null
    this.reading = run
    this.notify()
    return null
  }

  /**
   * Sprawdza cały tekst naraz (odpowiednik `_check_text` i `_check_find`).
   *
   * Każda luka — trafiona czy nie — zalicza się do powtórek swojego słowa
   * i do dziennika aktywności; wynik tekstu trafia do jego statystyk.
   * Zwraca `null`, gdy tekst był już sprawdzony.
   */
  checkReading(givens: readonly string[]): ReadingScore | null {
    const run = this.reading
    if (!run || run.score) return null
    const today = this.deps.today()
    const items = run.mode === 'gaps' ? run.ex.gaps : run.ex.targets
    let correct = 0
    items.forEach((item, i) => {
      const given = givens[i] ?? ''
      const ok = checkFind(item, given, this.lexicon)
      item.given = given
      item.correct = ok
      if (ok) correct++
      recordAnswer(this.progress, item.word.id, ok, today)
      this.saveWord(item.word.id)
    })
    if (items.length > 0) {
      const count = markActivity(this.activity, today, items.length)
      this.write(() => saveActivityDay(this.deps.db, today, count))
    }
    const result = { ...recordTextResult(this.textResults, run.text.id, correct, items.length, today) }
    this.write(() => saveTextResult(this.deps.db, run.text.id, result))
    const score = { correct, total: items.length, pct: scorePct(correct, items.length) }
    this.reading = { ...run, score }
    this.notify()
    return score
  }

  endReading(): void {
    if (!this.reading) return
    this.reading = null
    this.notify()
  }

  /**
   * Zapisuje wklejony tekst (odpowiednik `_save_pasted`). Zwraca gotowy wpis
   * albo komunikat, dlaczego tekst się nie nadaje. Tekst zostaje wyłącznie
   * w tej przeglądarce.
   */
  addUserText(input: { title: string; body: string; level: string }): PastedText {
    const prepared = preparePastedText(input, this.stagePool, this.userTexts, this.textResults)
    if (!prepared.ok) return prepared
    const text = prepared.text
    this.userTexts = [...this.userTexts, text]
    this.write(() => saveUserText(this.deps.db, text))
    this.notify()
    return prepared
  }

  /** Usuwa własny tekst razem z jego wynikiem — inaczej odziedziczyłby go kolejny. */
  removeUserText(textId: string): void {
    if (!this.userTexts.some((t) => t.id === textId)) return
    this.userTexts = this.userTexts.filter((t) => t.id !== textId)
    this.textResults.delete(textId)
    if (this.reading?.text.id === textId) this.reading = null
    this.write(() => deleteUserText(this.deps.db, textId))
    this.notify()
  }

  // ---- reset postępu słówek ---------------------------------------------------
  private setResetCopy(copy: Record<string, WordState> | null, saved: string): void {
    const words = copy ? Object.keys(copy).length : 0
    this.resetCopy = words > 0 ? copy : null
    this.resetBackup = words > 0 ? { saved, words } : null
  }

  /** Kończy wszystko, co trwa — kolejki dotyczyły stanu sprzed zmiany postępu. */
  private endEverything(): void {
    this.session = null
    this.view = null
    this.grammarRun = null
    this.runView = null
    this.regradeCtx = null
    this.reading = null
  }

  /**
   * Kasuje postęp nauki słówek (odpowiednik `App.reset_progress`). Postęp
   * gramatyki, wyniki czytanek i kalendarz aktywności zostają.
   *
   * Dotychczasowy postęp trafia do kopii w tej przeglądarce — wersja okienkowa
   * zostawia go w pliku `progress.json.przed-resetem`. Kopia z wcześniejszego
   * resetu nie jest nadpisywana, tylko uzupełniana: dwa resety z rzędu nie
   * mogą zgubić postępu. Zwraca liczbę wykasowanych słów.
   */
  async resetWordProgress(): Promise<number> {
    const current = pruneProgress(this.progress)
    const previous = progressFromJson(this.resetCopy ?? {}).progress
    const copy = progressToJson(mergeProgress(previous, current).progress)
    const saved = this.deps.today()
    await this.flush()
    if (this.dbOk) await resetProgress(this.deps.db, { saved, progress: copy })
    this.setResetCopy(copy, saved)
    this.progress = new Map()
    this.endEverything()
    this.notify()
    return current.size
  }

  /**
   * Przywraca postęp sprzed resetu. Słowa ćwiczone już po resecie zachowują
   * nowszy stan (scalenie jak przy imporcie pliku), więc przywrócenie niczego
   * nie cofa. Zwraca liczbę słów z postępem albo `null`, gdy nie ma kopii.
   */
  async restoreResetBackup(): Promise<number | null> {
    if (!this.resetCopy) return null
    const merged = mergeProgress(this.progress, progressFromJson(this.resetCopy).progress).progress
    await this.flush()
    if (this.dbOk) await restoreProgress(this.deps.db, merged)
    this.progress = merged
    this.setResetCopy(null, '')
    this.endEverything()
    this.notify()
    return merged.size
  }

  // ---- kopia i import -------------------------------------------------------
  exportBackup(): BackupFile {
    return buildBackup(
      this.progress,
      this.activity,
      this.settings,
      new Date(),
      this.grammarProgress,
      { results: this.textResults, userTexts: this.userTexts },
    )
  }

  /**
   * Wczytuje dane z pliku.
   *
   *   merge   — scalenie: dla każdego słowa i ćwiczenia wygrywa nowszy stan
   *             (bezpieczne, można powtarzać),
   *   replace — zastąpienie tego, co plik zawiera (kopia: postęp słówek
   *             i gramatyki, czytanki, aktywność i ustawienia;
   *             `progress.json`: sam postęp słówek).
   *
   * Zapis jest jedną transakcją; dopiero gdy się powiedzie, podmieniamy dane
   * w pamięci. Trwająca sesja jest kończona — jej kolejka dotyczyła starego stanu.
   */
  async applyImport(payload: ImportPayload, strategy: ImportStrategy): Promise<ImportSummary> {
    let progress = this.progress
    let grammar = this.grammarProgress
    let activity = this.activity
    let settings: Settings | undefined
    let added = 0
    let updated = 0
    let kept = 0

    if (payload.progress) {
      if (strategy === 'replace') {
        progress = new Map(payload.progress)
        added = progress.size
      } else {
        const merged = mergeProgress(this.progress, payload.progress)
        ;({ progress, added, updated, kept } = merged)
      }
    }
    if (payload.grammar) {
      grammar =
        strategy === 'replace'
          ? new Map(payload.grammar)
          : mergeProgress(this.grammarProgress, payload.grammar).progress
    }
    if (payload.activity) {
      activity =
        strategy === 'replace'
          ? new Map(payload.activity)
          : mergeActivity(this.activity, payload.activity)
    }
    if (payload.settings && strategy === 'replace') {
      settings = this.clamp(payload.settings)
    }
    let reading: { results: TextsProgress; userTexts: ReadingText[] } | undefined
    if (payload.texts || payload.userTexts) {
      reading =
        strategy === 'replace'
          ? {
              // Zastępujemy tylko to, co plik zawiera — reszta czytanek zostaje.
              results: payload.texts ? new Map(payload.texts) : this.textResults,
              userTexts: payload.userTexts ? sortUserTexts(payload.userTexts) : this.userTexts,
            }
          : mergeReading(
              { results: this.textResults, userTexts: this.userTexts },
              { results: payload.texts, userTexts: payload.userTexts },
            )
    }
    // Sam postęp bez dziennika (plik z wersji okienkowej): odtwarzamy dziennik
    // z dat ostatnich odpowiedzi, tak jak robi to wersja okienkowa.
    if (activity.size === 0 && progress.size > 0) activity = seedActivityFromProgress(progress)

    await this.flush()
    if (this.dbOk) {
      await replaceAll(this.deps.db, { progress, grammar, activity, settings, reading })
    }
    this.progress = progress
    this.grammarProgress = grammar
    this.activity = activity
    if (settings) this.settings = settings
    if (reading) {
      this.textResults = reading.results
      this.userTexts = reading.userTexts
    }
    this.reading = null
    this.session = null
    this.view = null
    this.grammarRun = null
    this.runView = null
    this.regradeCtx = null
    this.notify()
    if (this.settings.mode === 'everything') void this.ensureGrammar()
    return {
      words: progress.size,
      added,
      updated,
      kept,
      grammar: grammar.size,
      textResults: this.textResults.size,
      userTexts: this.userTexts.length,
    }
  }
}
