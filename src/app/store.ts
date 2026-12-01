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
import { loadAll, replaceAll, saveActivityDay, saveSettings, saveWordState } from '@/db/repo'
import { markActivity } from '@/domain/activity'
import { buildLexicon, buildPlIndex, type PlIndex } from '@/domain/answers'
import { buildGap, type GapItem } from '@/domain/gap'
import { dailyPlan, type DailyPlan } from '@/domain/plan'
import {
  answerItem,
  beginSession,
  canUndoKnown,
  currentItem,
  freeSessionWords,
  introKnown,
  introNext,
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
import { nextIntervals, regrade } from '@/domain/sm2'
import { hardWords } from '@/domain/stats'
import {
  buildBackup,
  mergeActivity,
  mergeProgress,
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
import { filterPool, prepWords } from '@/domain/words'

export interface StoreDeps {
  db: FiszkiDb
  rng: Rng
  /** Dzisiejszy dzień użytkownika, `RRRR-MM-DD`. */
  today: () => string
  fetchJson: (url: string) => Promise<unknown>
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
  | (ViewBase & { type: 'typing'; word: Word; direction: Direction })
  | (ViewBase & { type: 'summary' })

export type ImportStrategy = 'merge' | 'replace'

export interface ImportSummary {
  /** Ile słów ma postęp po imporcie. */
  words: number
  added: number
  updated: number
  kept: number
}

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
  activity: Activity = new Map()
  settings: Settings = { ...DEFAULT_SETTINGS }

  session: Session<Word> | null = null
  view: View | null = null

  private version = 0
  private readonly listeners = new Set<() => void>()
  private seq = 0
  /** Ostatnią (poprawną) odpowiedź można jeszcze ocenić jako „trudne” albo „łatwe”. */
  private regradeCtx: { wid: string; prev: WordState | null } | null = null
  private grammarHeads: string[] = []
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
      this.activity = stored.activity
      savedSettings = stored.settings
    } catch {
      // Bez IndexedDB aplikacja nadal uczy — tylko niczego nie zapamięta.
      this.dbOk = false
      this.storageWarning = NO_STORAGE
    }
    this.settings = clampSettings(savedSettings, this.categories)
    this.phase = 'ready'
    this.notify()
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
    this.settings = clampSettings({ ...this.settings, ...patch }, this.categories)
    const copy = { ...this.settings }
    this.write(() => saveSettings(this.deps.db, copy))
    this.notify()
  }

  // ---- start sesji ----------------------------------------------------------
  /**
   * Nauka według planu dnia: zaległe powtórki, potem nowe słowa w limicie.
   * Zwraca `false`, gdy w tym wyborze nie ma dziś nic do zrobienia.
   */
  startPlan(extraNew = 0): boolean {
    const plan = this.plan(extraNew)
    if (plan.session.length === 0) return false
    this.begin(planItems(plan.session, this.progress), 'plan')
    return true
  }

  /** Sesja dowolna: losowe hasła z wyboru, bez dziennego limitu nowych. */
  startFree(): boolean {
    const words = freeSessionWords(this.pool, this.progress, this.sessionOptions())
    if (words.length === 0) return false
    this.begin(wordItems(words))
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

  private begin(items: SessionItem<Word>[], kind: SessionKind = 'free'): void {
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
    } else if (item.kind === 'intro') {
      this.view = { ...base, type: 'intro', word: item.word }
    } else {
      const { direction } = this.settings
      const mode = pickMode(this.settings.mode, this.deps.rng)
      // Dystraktory luki losujemy z CAŁEJ bazy, nie z bieżącego wyboru.
      const gap =
        mode === 'gap'
          ? buildGap(item.word, this.words, this.settings.num_options, this.deps.rng)
          : null
      if (gap) this.view = { ...base, type: 'gap', word: item.word, item: gap }
      else if (mode === 'typing') this.view = { ...base, type: 'typing', word: item.word, direction }
      // Luka bez całego słowa w przykładzie zamienia się w fiszkę.
      else this.view = { ...base, type: 'flashcard', word: item.word, direction }
    }
    this.notify()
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
   * Odpowiedź w trybie sprawdzanym automatycznie (luka, wpisywanie).
   *
   * Poprawna jest od razu zapisana jako „dobrze”; zwracane interwały służą do
   * podpisów przycisków „Trudne” / „Łatwe”, którymi można jeszcze zmienić
   * ocenę (`regradeNext`). Ekran zostaje — dalej idzie się przez `advance`.
   */
  answerAuto(correct: boolean): Record<Grade, number> | null {
    const view = this.view
    if (!this.session || !view || (view.type !== 'gap' && view.type !== 'typing')) return null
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

  // ---- kopia i import -------------------------------------------------------
  exportBackup(): BackupFile {
    return buildBackup(this.progress, this.activity, this.settings, new Date())
  }

  /**
   * Wczytuje dane z pliku.
   *
   *   merge   — scalenie: dla każdego słowa wygrywa nowszy stan (bezpieczne,
   *             można powtarzać),
   *   replace — zastąpienie tego, co plik zawiera (kopia: postęp, aktywność
   *             i ustawienia; `progress.json`: sam postęp).
   *
   * Zapis jest jedną transakcją; dopiero gdy się powiedzie, podmieniamy dane
   * w pamięci. Trwająca sesja jest kończona — jej kolejka dotyczyła starego stanu.
   */
  async applyImport(payload: ImportPayload, strategy: ImportStrategy): Promise<ImportSummary> {
    let progress = this.progress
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
    if (payload.activity) {
      activity =
        strategy === 'replace'
          ? new Map(payload.activity)
          : mergeActivity(this.activity, payload.activity)
    }
    if (payload.settings && strategy === 'replace') {
      settings = clampSettings(payload.settings, this.categories)
    }
    // Sam postęp bez dziennika (plik z wersji okienkowej): odtwarzamy dziennik
    // z dat ostatnich odpowiedzi, tak jak robi to wersja okienkowa.
    if (activity.size === 0 && progress.size > 0) activity = seedActivityFromProgress(progress)

    await this.flush()
    if (this.dbOk) await replaceAll(this.deps.db, { progress, activity, settings })
    this.progress = progress
    this.activity = activity
    if (settings) this.settings = settings
    this.session = null
    this.view = null
    this.regradeCtx = null
    this.notify()
    return { words: progress.size, added, updated, kept }
  }
}
