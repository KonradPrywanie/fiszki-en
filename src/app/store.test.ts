/**
 * Magazyn stanu razem z IndexedDB (atrapa `fake-indexeddb`): to, co w wersji
 * okienkowej sprawdzał `test_zapis_i_odczyt_postepu`, plus cały przebieg planu
 * dnia z odświeżeniem strony w środku.
 */
import Dexie from 'dexie'
import { beforeEach, describe, expect, it } from 'vitest'
import { AppStore, type StoreDeps } from './store'
import { FiszkiDb } from '@/db/db'
import { loadAll } from '@/db/repo'
import { mulberry32 } from '@/domain/rng'
import { isLearned, seen } from '@/domain/sm2'
import { parseImportFile } from '@/domain/transfer'
import type { RawWord } from '@/domain/types'
import { TODAY, plain, readData, readGrammar } from '@/test/helpers'

const WORDS = readData<RawWord[]>('words.json')
const HEADS = readData<string[]>('lexicon-grammar.json')
const GRAMMAR = readGrammar()

let dbCounter = 0

function makeStore(
  db: FiszkiDb,
  overrides: Partial<StoreDeps> = {},
): AppStore {
  return new AppStore({
    db,
    rng: mulberry32(7),
    today: () => TODAY,
    canSpeak: () => true,
    fetchJson: async (url) => {
      if (url.endsWith('words.json')) return WORDS
      if (url.endsWith('lexicon-grammar.json')) return HEADS
      if (url.endsWith('/grammar.json')) return GRAMMAR
      throw new Error(`nieznany adres ${url}`)
    },
    ...overrides,
  })
}

/** Przechodzi bieżącą porcję: karty „Uczę się”, wszystkie odpowiedzi „dobrze”. */
function playThrough(store: AppStore): void {
  for (let guard = 0; store.view && store.view.type !== 'summary'; guard++) {
    if (guard > 500) throw new Error('sesja się nie kończy')
    const view = store.view
    if (view.type === 'intro') store.introNext()
    else if (view.type === 'flashcard') store.gradeFlashcard('good')
    else if (view.type === 'grammar') {
      store.answerGrammar(view.ex.answer ?? '')
      store.advance()
    } else {
      store.answerAuto(true)
      store.advance()
    }
  }
}

describe('AppStore + IndexedDB', () => {
  let db: FiszkiDb

  beforeEach(() => {
    db = new FiszkiDb(`test-${++dbCounter}`)
  })

  it('wczytuje bazę, ustawia domyślne ustawienia i pulę etapu I', async () => {
    const store = makeStore(db)
    expect(store.phase).toBe('loading')
    await store.init()
    expect(store.phase).toBe('ready')
    expect(store.words).toHaveLength(5744)
    expect(store.categories).toHaveLength(41)
    expect(store.settings.stage).toBe('1')
    expect(store.pool.length).toBe(WORDS.filter((w) => w.stage === 1).length)
    expect(store.storageWarning).toBeNull()
  })

  it('błąd pobrania bazy nie zostawia aplikacji w wiecznym „wczytywaniu”', async () => {
    const store = makeStore(db, {
      fetchJson: async () => {
        throw new Error('Brak połączenia')
      },
    })
    await store.init()
    expect(store.phase).toBe('error')
    expect(store.loadError).toBe('Brak połączenia')
  })

  it('plan dnia: karty, sprawdzenia, „Dalej z planem”, koniec planu — i liczniki w bazie', async () => {
    const store = makeStore(db)
    await store.init()
    store.setSettings({ session_len: 10, new_per_day: 15 })

    let plan = store.plan()
    expect([plan.reviews.length, plan.new.length, plan.done]).toEqual([0, 15, false])
    expect(plan.new.every((w) => w.level === 'A2')).toBe(true) // od najłatwiejszego poziomu

    expect(store.startPlan()).toBe(true)
    expect(store.view?.type).toBe('intro')
    expect(store.session?.items).toHaveLength(10)
    playThrough(store)
    expect(store.view?.type).toBe('summary')
    expect(store.session?.answeredCount).toBe(10)

    plan = store.plan()
    expect([plan.reviews.length, plan.new.length, plan.newDone]).toEqual([0, 5, 10])
    expect(store.startPlan()).toBe(true) // „Dalej z planem”
    playThrough(store)
    plan = store.plan()
    expect(plan.done).toBe(true)
    expect(store.startPlan()).toBe(false) // nic na dziś
    expect(store.plan(15).new).toHaveLength(15) // „Dodatkowe nowe słowa (+15)”

    await store.flush()
    const stored = await loadAll(db)
    expect(stored.progress.size).toBe(15)
    expect(stored.activity.get(TODAY)).toBe(15)
    expect(plain(stored.progress)).toEqual(plain(store.progress))
  })

  it('odświeżenie strony w środku sesji: odpowiedzi zostają, plan liczy się dalej', async () => {
    const first = makeStore(db)
    await first.init()
    first.setSettings({ session_len: 10, new_per_day: 10, mode: 'flashcards' })
    first.startPlan()
    // 4 karty „Uczę się”, potem pierwsze sprawdzenia: dobrze, nie znam, łatwe.
    for (let i = 0; i < 4; i++) first.introNext()
    const answered: string[] = []
    for (const grade of ['good', 'again', 'easy'] as const) {
      while (first.view?.type === 'intro') first.introNext()
      if (first.view?.type !== 'flashcard') throw new Error('oczekiwano fiszki')
      answered.push(first.view.word.id)
      first.gradeFlashcard(grade)
    }
    await first.flush()

    // „Odświeżenie”: nowy magazyn na tej samej bazie.
    const second = makeStore(db)
    await second.init()
    expect(second.settings.session_len).toBe(10)
    expect(second.settings.mode).toBe('flashcards')
    expect(second.progress.size).toBe(3)
    expect(plain(second.progress)).toEqual(plain(first.progress))
    expect(second.activity.get(TODAY)).toBe(3)
    expect(second.session).toBeNull() // kolejka sesji nie jest zapisywana

    const [good, again, easy] = answered as [string, string, string]
    expect(second.progress.get(good)?.ivl).toBe(1)
    expect(second.progress.get(again)?.ivl).toBe(0)
    expect(second.progress.get(easy)?.ivl).toBe(4)
    const plan = second.plan()
    expect(plan.newDone).toBe(3)
    expect(plan.new).toHaveLength(7) // limit 10 minus 3 poznane dziś
    expect(plan.reviews.map((w) => w.id)).toEqual([again]) // błąd wraca jeszcze dziś
  })

  it('„już to znam” i cofnięcie są zapisywane od razu', async () => {
    const store = makeStore(db)
    await store.init()
    store.startPlan()
    if (store.view?.type !== 'intro') throw new Error('oczekiwano karty nowego słowa')
    const word = store.view.word
    const lengthBefore = store.session?.items.length ?? 0

    store.introKnown()
    await store.flush()
    expect(isLearned(store.progress, word.id)).toBe(true)
    expect((await loadAll(db)).progress.get(word.id)?.known).toBe(TODAY)
    expect(store.session?.items).toHaveLength(lengthBefore + 1) // doszło słowo zastępcze
    expect(store.view?.undoWord).toBe(word)
    expect(store.plan().newDone).toBe(0) // nie zużywa limitu
    expect(store.activity.size).toBe(0) // to nie odpowiedź

    store.undoKnown()
    await store.flush()
    expect(seen(store.progress, word.id)).toBe(false)
    expect((await loadAll(db)).progress.has(word.id)).toBe(false)
    expect(store.view).toMatchObject({ type: 'intro', word, undoWord: null })
    expect(store.session?.items).toHaveLength(lengthBefore + 1) // karta wróciła, zastępcze wypadło
  })

  it('luka i wpisywanie: poprawna odpowiedź to „dobrze”, a „Łatwe” zmienia ocenę bez dublowania', async () => {
    const store = makeStore(db)
    await store.init()
    store.setSettings({ mode: 'gap', session_len: 10 })
    store.startFree()
    if (store.view?.type !== 'gap') throw new Error('oczekiwano luki')
    const { word, item } = store.view
    expect(item.options).toHaveLength(4)
    expect(item.options).toContain(item.answer)
    expect(item.sentence).toContain('_____')

    const intervals = store.answerAuto(true)
    expect(intervals).toEqual({ again: 0, hard: 1, good: 1, easy: 4 })
    expect(store.progress.get(word.id)?.ivl).toBe(1)
    expect(store.view.word).toBe(word) // ekran z wynikiem zostaje do „Dalej”
    store.regradeNext('easy')
    expect(store.progress.get(word.id)).toMatchObject({ ivl: 4, correct: 1, wrong: 0 })
    expect(store.session?.answeredCount).toBe(1)
    expect(store.activity.get(TODAY)).toBe(1)

    // Błąd: słowo wraca na koniec, a zmiana oceny nie jest już możliwa.
    const second = store.view.word
    const before = store.session?.items.length ?? 0
    store.answerAuto(false)
    expect(store.session?.items).toHaveLength(before + 1)
    expect(store.session?.missed).toEqual([second])
    store.regradeNext('easy') // nic do zmiany — tylko przejście dalej
    expect(store.progress.get(second.id)).toMatchObject({ ivl: 0, correct: 0, wrong: 1 })

    await store.flush()
    expect(plain((await loadAll(db)).progress)).toEqual(plain(store.progress))
  })

  it('słownik znanych form i synonimy działają na prawdziwej bazie', async () => {
    const store = makeStore(db)
    await store.init()
    expect(store.lexicon.has('affect')).toBe(true)
    expect(store.lexicon.size).toBeGreaterThan(30000)
    expect(store.plIndex.size).toBeGreaterThan(5000)
  })

  it('import progress.json z wersji okienkowej: scalenie, potem zastąpienie', async () => {
    const store = makeStore(db)
    await store.init()
    store.setSettings({ mode: 'flashcards' })
    store.startPlan()
    store.introNext()
    while (store.view?.type === 'intro') store.introNext()
    store.gradeFlashcard('good')
    const local = [...store.progress.keys()][0] as string

    const desktop = {
      'business:noun:invoice': {
        last: '2026-03-10', correct: 3, wrong: 1, ivl: 15, rep: 3, ef: 2.36, due: '2026-03-25',
        first: '2026-02-20',
      },
      'daily:noun:spoon': {
        last: '2026-03-15', correct: 0, wrong: 0, ivl: 47, rep: 3, ef: 2.5, due: '2026-05-01',
        known: '2026-03-15',
      },
    }
    const payload = parseImportFile(JSON.stringify(desktop))

    const merged = await store.applyImport(payload, 'merge')
    expect(merged).toEqual({ words: 3, added: 2, updated: 0, kept: 0, grammar: 0 })
    expect(store.progress.has(local)).toBe(true)
    expect(store.session).toBeNull() // trwająca sesja została zakończona
    expect((await loadAll(db)).progress.size).toBe(3)
    expect(store.activity.get(TODAY)).toBe(1) // dziennik urządzenia zostaje

    const replaced = await store.applyImport(payload, 'replace')
    expect(replaced.words).toBe(2)
    expect(store.progress.has(local)).toBe(false)
    const stored = await loadAll(db)
    expect(plain(stored.progress)).toEqual(desktop)
  })

  it('kopia: eksport z jednego urządzenia, zastąpienie na drugim — z ustawieniami', async () => {
    const phone = makeStore(db)
    await phone.init()
    phone.setSettings({ stage: 'all', new_per_day: 20, mode: 'typing' })
    phone.startPlan()
    playThrough(phone)
    const file = JSON.stringify(phone.exportBackup())

    const laptopDb = new FiszkiDb(`test-${++dbCounter}`)
    const laptop = makeStore(laptopDb)
    await laptop.init()
    await laptop.applyImport(parseImportFile(file), 'replace')
    expect(plain(laptop.progress)).toEqual(plain(phone.progress))
    expect(laptop.settings).toEqual(phone.settings)
    expect(laptop.activity.get(TODAY)).toBe(phone.activity.get(TODAY))

    const reopened = makeStore(laptopDb)
    await reopened.init()
    expect(reopened.settings.new_per_day).toBe(20)
    expect(reopened.progress.size).toBe(phone.progress.size)
  })

  it('brak IndexedDB: nauka działa, a użytkownik dostaje ostrzeżenie', async () => {
    const broken = new FiszkiDb(`test-${++dbCounter}`)
    broken.close()
    Object.defineProperty(broken, 'progress', {
      get() {
        throw new Error('IndexedDB niedostępne')
      },
    })
    const store = makeStore(broken)
    await store.init()
    expect(store.phase).toBe('ready')
    expect(store.storageWarning).toMatch(/postęp zniknie/)
    expect(store.startPlan()).toBe(true)
    playThrough(store)
    expect(store.progress.size).toBeGreaterThan(0)
  })
})

describe('tryb „Odsłuch i wpisz”', () => {
  it('słowo jest czytane zamiast pokazane: ekran wpisywania ze słuchu', async () => {
    const store = makeStore(new FiszkiDb(`test-${++dbCounter}`))
    await store.init()
    store.setSettings({ mode: 'listening', session_len: 10 })
    expect(store.settings.mode).toBe('listening')
    store.startFree()
    expect(store.view).toMatchObject({ type: 'typing', listening: true })
    const word = store.view?.type === 'typing' ? store.view.word : null
    const intervals = store.answerAuto(true)
    expect(intervals).toEqual({ again: 0, hard: 1, good: 1, easy: 4 })
    expect(store.progress.get(word?.id ?? '')?.correct).toBe(1)
    store.advance()
    expect(store.view).toMatchObject({ type: 'typing', listening: true })
  })

  it('zwykłe wpisywanie nie jest odsłuchem', async () => {
    const store = makeStore(new FiszkiDb(`test-${++dbCounter}`))
    await store.init()
    store.setSettings({ mode: 'typing' })
    store.startFree()
    expect(store.view).toMatchObject({ type: 'typing', listening: false })
  })

  it('przeglądarka bez syntezy mowy: zapisany tryb odsłuchu wraca do „Mieszane”', async () => {
    const db = new FiszkiDb(`test-${++dbCounter}`)
    const talking = makeStore(db)
    await talking.init()
    talking.setSettings({ mode: 'listening' })
    await talking.flush()

    const mute = makeStore(db, { canSpeak: () => false })
    await mute.init()
    expect(mute.settings.mode).toBe('mixed')
    mute.setSettings({ mode: 'listening' })
    expect(mute.settings.mode).toBe('mixed') // nie da się go też wybrać
  })
})

describe('tryb „Wszystko + gramatyka”', () => {
  it('gramatyka nie jest pobierana, dopóki nikt jej nie potrzebuje', async () => {
    const asked: string[] = []
    const store = makeStore(new FiszkiDb(`test-${++dbCounter}`), {
      fetchJson: async (url) => {
        asked.push(url)
        if (url.endsWith('words.json')) return WORDS
        if (url.endsWith('lexicon-grammar.json')) return HEADS
        return GRAMMAR
      },
    })
    await store.init()
    store.startPlan()
    playThrough(store)
    expect(asked).toEqual(['/data/words.json', '/data/lexicon-grammar.json'])
    expect(store.grammar).toBeNull()
    expect(store.grammarStatus).toBe('idle')

    store.setSettings({ mode: 'everything' }) // wybór trybu zleca pobranie
    expect(store.grammarStatus).toBe('loading')
    expect(await store.ensureGrammar()).toBe(true)
    expect(asked.filter((u) => u.endsWith('/grammar.json'))).toHaveLength(1) // jedno pobranie
    expect(store.grammar).toHaveLength(36)
    expect(store.grammarStatus).toBe('ready')
  })

  it('sesja: słowa jako fiszki, co trzecia pozycja to zadanie gramatyczne z osobnym postępem', async () => {
    const db = new FiszkiDb(`test-${++dbCounter}`)
    const store = makeStore(db)
    await store.init()
    store.setSettings({ mode: 'everything', session_len: 10, new_per_day: 10 })
    await store.ensureGrammar()

    expect(store.startFree()).toBe(true)
    const kinds = store.session?.items.map((i) => i.kind) ?? []
    expect(kinds).toHaveLength(13) // 10 słów + 3 zadania
    expect(kinds.filter((k) => k === 'grammar')).toHaveLength(3)
    expect([kinds[3], kinds[7], kinds[11]]).toEqual(['grammar', 'grammar', 'grammar'])

    // Trzy słowa (fiszki), potem pierwsze zadanie gramatyczne.
    for (let i = 0; i < 3; i++) {
      expect(store.view?.type).toBe('flashcard')
      store.gradeFlashcard('good')
    }
    const view = store.view
    if (view?.type !== 'grammar') throw new Error('oczekiwano zadania gramatycznego')
    expect(view.ex.id).toMatch(/^[a-z0-9_]+#\d+$/)
    expect(view.topic.exercises).toContain(view.ex)
    if (view.ex.type === 'choice') expect([...view.options].sort()).toEqual([...(view.ex.options ?? [])].sort())
    expect([view.taskNo, view.taskCount, view.correct, view.answered]).toEqual([4, 13, 3, 3])

    // Poprawna odpowiedź: zapis w postępie GRAMATYKI, nie słówek.
    expect(store.answerGrammar(view.ex.answer ?? '')).toBe(true)
    expect(store.view).toBe(view) // ekran z wyjaśnieniem zostaje do „Dalej”
    expect(store.grammarProgress.get(view.ex.id)).toMatchObject({ correct: 1, wrong: 0, ivl: 1, first: TODAY })
    expect(store.progress.has(view.ex.id)).toBe(false)
    expect(store.session).toMatchObject({ answeredCount: 4, correctCount: 4, pos: 4 })
    expect(store.activity.get(TODAY)).toBe(4)
    // Druga odpowiedź z tego samego ekranu niczego nie zapisuje i nie przeskakuje zadania.
    expect(store.answerGrammar('cokolwiek')).toBeNull()
    expect(store.session).toMatchObject({ answeredCount: 4, correctCount: 4, pos: 4 })
    expect(store.grammarProgress.get(view.ex.id)).toMatchObject({ correct: 1, wrong: 0 })
    store.advance()

    await store.flush()
    const stored = await loadAll(db)
    expect(plain(stored.grammar)).toEqual(plain(store.grammarProgress))
    expect(stored.progress.size).toBe(3)
  })

  it('błędna odpowiedź w gramatyce: zapisany błąd, zadanie nie wraca do tej sesji', async () => {
    const store = makeStore(new FiszkiDb(`test-${++dbCounter}`))
    await store.init()
    store.setSettings({ mode: 'everything', session_len: 10 })
    await store.ensureGrammar()
    store.startFree()
    for (let i = 0; i < 3; i++) store.gradeFlashcard('good')
    const view = store.view
    if (view?.type !== 'grammar') throw new Error('oczekiwano zadania gramatycznego')
    const before = store.session?.items.length

    expect(store.answerGrammar('zupełnie źle')).toBe(false)
    expect(store.grammarProgress.get(view.ex.id)).toMatchObject({ correct: 0, wrong: 1, ivl: 0, due: TODAY })
    expect(store.session?.items).toHaveLength(before ?? -1)
    expect(store.session?.missed).toEqual([])
    store.advance()
    expect(store.view?.type).toBe('flashcard')
  })

  it('plan dnia z gramatyką: karty nowych słów, zadania gramatyczne, pełne przejście i odświeżenie', async () => {
    const db = new FiszkiDb(`test-${++dbCounter}`)
    const store = makeStore(db)
    await store.init()
    store.setSettings({ mode: 'everything', session_len: 10, new_per_day: 10 })
    await store.ensureGrammar()
    expect(store.startPlan()).toBe(true)
    expect(store.session?.items.filter((i) => i.kind === 'grammar')).toHaveLength(3)
    playThrough(store)
    expect(store.view?.type).toBe('summary')
    expect(store.session).toMatchObject({ answeredCount: 13, correctCount: 13 })
    expect(store.plan().done).toBe(true)
    await store.flush()

    const again = makeStore(db)
    await again.init()
    expect(again.settings.mode).toBe('everything')
    expect(again.grammarProgress.size).toBe(3)
    expect(again.progress.size).toBe(10)
    expect(again.activity.get(TODAY)).toBe(13)
    await again.ensureGrammar() // po odświeżeniu ćwiczenia dociągają się same (init)
    expect(again.grammar).toHaveLength(36)
  })

  it('brak sieci przy pobieraniu ćwiczeń: sesja idzie bez gramatyki, a stan mówi dlaczego', async () => {
    let online = false
    const store = makeStore(new FiszkiDb(`test-${++dbCounter}`), {
      fetchJson: async (url) => {
        if (url.endsWith('words.json')) return WORDS
        if (url.endsWith('lexicon-grammar.json')) return HEADS
        if (!online) throw new Error('Brak połączenia')
        return GRAMMAR
      },
    })
    await store.init()
    store.setSettings({ mode: 'everything', session_len: 10 })
    expect(await store.ensureGrammar()).toBe(false)
    expect(store.grammarStatus).toBe('error')
    expect(store.startFree()).toBe(true)
    expect(store.session?.items.every((i) => i.kind === 'word')).toBe(true)

    online = true
    expect(await store.ensureGrammar()).toBe(true) // „Spróbuj ponownie”
    store.startFree()
    expect(store.session?.items.some((i) => i.kind === 'grammar')).toBe(true)
  })

  it('powtórka, trudne słowa i „Przećwicz błędy” zostają bez gramatyki', async () => {
    const store = makeStore(new FiszkiDb(`test-${++dbCounter}`))
    await store.init()
    store.setSettings({ mode: 'everything', session_len: 10 })
    await store.ensureGrammar()
    store.startFree()
    for (let i = 0; i < 3; i++) store.gradeFlashcard('again')
    expect(store.startReview()).toBe(true)
    expect(store.session?.items.every((i) => i.kind === 'word')).toBe(true)
    expect(store.startHard()).toBe(true)
    expect(store.session?.items.every((i) => i.kind === 'word')).toBe(true)
    store.gradeFlashcard('again')
    expect(store.practiceMissed()).toBe(true)
    expect(store.session?.items.every((i) => i.kind === 'word')).toBe(true)
  })

  it('kopia i import przenoszą postęp gramatyki razem ze słówkami', async () => {
    const phone = makeStore(new FiszkiDb(`test-${++dbCounter}`))
    await phone.init()
    phone.setSettings({ mode: 'everything', session_len: 10 })
    await phone.ensureGrammar()
    phone.startPlan()
    playThrough(phone)
    const file = JSON.stringify(phone.exportBackup())

    const laptopDb = new FiszkiDb(`test-${++dbCounter}`)
    const laptop = makeStore(laptopDb)
    await laptop.init()
    const summary = await laptop.applyImport(parseImportFile(file), 'merge')
    expect(summary.grammar).toBe(3)
    expect(plain(laptop.grammarProgress)).toEqual(plain(phone.grammarProgress))
    expect(plain((await loadAll(laptopDb)).grammar)).toEqual(plain(phone.grammarProgress))

    // Sam plik gramatyki z wersji okienkowej: słówek nie rusza.
    const words = laptop.progress.size
    const desktop = { 'present_simple#0': { last: '2026-03-10', correct: 2, wrong: 0, ivl: 6, rep: 2, ef: 2.5, due: '2026-03-16' } }
    await laptop.applyImport(parseImportFile(JSON.stringify(desktop)), 'replace')
    expect([...laptop.grammarProgress.keys()]).toEqual(['present_simple#0'])
    expect(laptop.progress.size).toBe(words)
  })
})

describe('aktualizacja bazy w przeglądarce (wersja 1 → 2)', () => {
  it('postęp, aktywność i ustawienia z wersji bez gramatyki zostają nietknięte', async () => {
    const name = `test-${++dbCounter}`
    // Baza w kształcie z pierwszego wdrożenia (2026-12-01): bez tabeli gramatyki.
    const v1 = new Dexie(name)
    v1.version(1).stores({ progress: 'id', activity: 'date', kv: 'key' })
    const state = { last: '2026-03-15', correct: 3, wrong: 1, ivl: 15, rep: 3, ef: 2.36, due: '2026-03-30', first: '2026-03-01' }
    await v1.table('progress').put({ id: 'business:noun:invoice', ...state })
    await v1.table('activity').put({ date: '2026-03-15', count: 12 })
    await v1.table('kv').put({ key: 'settings', value: { mode: 'typing', new_per_day: 20, stage: 'all' } })
    v1.close()

    const store = makeStore(new FiszkiDb(name))
    await store.init()
    expect(store.storageWarning).toBeNull()
    expect(plain(store.progress)).toEqual({ 'business:noun:invoice': state })
    expect(store.activity.get('2026-03-15')).toBe(12)
    expect(store.settings).toMatchObject({ mode: 'typing', new_per_day: 20, stage: 'all' })
    expect(store.grammarProgress.size).toBe(0)

    // Nowa tabela działa od razu.
    store.setSettings({ mode: 'everything', session_len: 10 })
    await store.ensureGrammar()
    store.startFree()
    playThrough(store)
    await store.flush()
    expect(store.grammarProgress.size).toBe(3)
    expect(store.storageWarning).toBeNull()
  })
})

describe('moduł „Gramatyka”: sesja z jednego tematu', () => {
  const TOPIC = 'present_perfect'

  async function ready(db = new FiszkiDb(`test-${++dbCounter}`)): Promise<AppStore> {
    const store = makeStore(db)
    await store.init()
    store.setSettings({ session_len: 10 })
    await store.ensureGrammar()
    return store
  }
  /** Bieżące zadanie sesji tematu (rzuca, gdy to już podsumowanie). */
  function exercise(store: AppStore) {
    const view = store.runView
    if (view?.type !== 'exercise') throw new Error('oczekiwano zadania')
    return view
  }

  it('bez pobranej gramatyki i dla nieznanego tematu sesja się nie zaczyna', async () => {
    const store = makeStore(new FiszkiDb(`test-${++dbCounter}`))
    await store.init()
    expect(store.startTopic(TOPIC)).toBe(false) // gramatyka jeszcze niepobrana
    await store.ensureGrammar()
    expect(store.startTopic('nie_ma_takiego')).toBe(false)
    expect(store.runView).toBeNull()
  })

  it('„Ćwicz”: tyle zadań, ile wynosi długość sesji, od łatwych do trudnych', async () => {
    const store = await ready()
    expect(store.startTopic(TOPIC)).toBe(true)
    const run = store.grammarRun
    expect(run?.items).toHaveLength(10)
    expect(run?.topic.id).toBe(TOPIC)
    const order = { easy: 0, medium: 1, hard: 2 } as Record<string, number>
    const ranks = (run?.items ?? []).map((e) => order[e.diff ?? 'medium'] ?? 1)
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
    expect(exercise(store)).toMatchObject({ taskNo: 1, taskCount: 10, correct: 0, answered: 0 })
  })

  it('przebieg: odpowiedzi, liczniki, podsumowanie i „Przećwicz błędy”', async () => {
    const db = new FiszkiDb(`test-${++dbCounter}`)
    const store = await ready(db)
    store.startTopic(TOPIC)

    const first = exercise(store)
    expect(store.answerRun(first.ex.answer ?? '')).toBe(true)
    expect(store.runView).toBe(first) // wyjaśnienie zostaje na ekranie do „Dalej”
    expect(store.answerRun('drugi raz')).toBeNull() // jedna odpowiedź na ekran
    expect(store.grammarProgress.get(first.ex.id)).toMatchObject({ correct: 1, wrong: 0, ivl: 1 })
    store.advanceRun()

    const second = exercise(store)
    expect(second).toMatchObject({ taskNo: 2, taskCount: 10, correct: 1, answered: 1 })
    expect(store.answerRun('zupełnie nie to')).toBe(false)
    expect(store.grammarProgress.get(second.ex.id)).toMatchObject({ correct: 0, wrong: 1, due: TODAY })
    store.advanceRun()

    for (let i = 0; i < 8; i++) {
      const view = exercise(store)
      store.answerRun(view.ex.answer ?? '')
      store.advanceRun()
    }
    expect(store.runView).toMatchObject({ type: 'summary' })
    expect(store.grammarRun).toMatchObject({ correct: 9, pos: 10 })
    expect(store.grammarRun?.missed).toEqual([second.ex])
    expect(store.activity.get(TODAY)).toBe(10)
    expect(store.progress.size).toBe(0) // słówek to nie rusza

    await store.flush()
    expect(plain((await loadAll(db)).grammar)).toEqual(plain(store.grammarProgress))

    // „Przećwicz błędy”: sama pomyłka, licznik od zera.
    expect(store.practiceRunMissed()).toBe(true)
    expect(exercise(store)).toMatchObject({ ex: second.ex, taskNo: 1, taskCount: 1, correct: 0 })
    store.answerRun(second.ex.answer ?? '')
    store.advanceRun()
    expect(store.runView?.type).toBe('summary')
    expect(store.practiceRunMissed()).toBe(false) // tym razem bez błędów
    expect(store.grammarProgress.get(second.ex.id)).toMatchObject({ correct: 1, wrong: 1 })
  })

  it('„Powtórka tematu”: tylko zadania już robione, których termin wypada dziś', async () => {
    const store = await ready()
    expect(store.startTopic(TOPIC, true)).toBe(false) // nic jeszcze nie było ćwiczone
    store.startTopic(TOPIC)
    const wrong: string[] = []
    for (let i = 0; i < 10; i++) {
      const view = exercise(store)
      const ok = i >= 3 // trzy pierwsze źle → zalegają jeszcze dziś
      if (!ok) wrong.push(view.ex.id)
      store.answerRun(ok ? (view.ex.answer ?? '') : 'źle')
      store.advanceRun()
    }
    expect(store.startTopic(TOPIC, true)).toBe(true)
    expect(store.grammarRun?.items.map((e) => e.id).sort()).toEqual([...wrong].sort())
    // Następne „Ćwicz” bierze najpierw zadania, których jeszcze nie było.
    store.startTopic(TOPIC)
    const done = new Set([...store.grammarProgress.keys()])
    expect(store.grammarRun?.items.some((e) => done.has(e.id))).toBe(false)
  })

  it('sesja tematu i sesja słówek nie biegną naraz', async () => {
    const store = await ready()
    store.startFree()
    expect(store.session).not.toBeNull()
    store.startTopic(TOPIC)
    expect([store.session, store.view]).toEqual([null, null])
    expect(store.runView?.type).toBe('exercise')
    store.startFree()
    expect([store.grammarRun, store.runView]).toEqual([null, null])
    store.startTopic(TOPIC)
    store.endRun()
    expect([store.grammarRun, store.runView]).toEqual([null, null])
  })

  it('postęp z modułu i z trybu „Wszystko + gramatyka” to ten sam harmonogram', async () => {
    const store = await ready()
    store.startTopic(TOPIC)
    const view = exercise(store)
    store.answerRun(view.ex.answer ?? '')
    store.endRun()
    // To samo zadanie nie jest już „nowe” dla sesji mieszanej z tego tematu.
    const topic = store.grammar?.find((t) => t.id === TOPIC)
    expect(topic?.exercises).toContain(view.ex)
    expect(store.grammarProgress.get(view.ex.id)?.first).toBe(TODAY)
    expect(store.exportBackup().grammar_progress[view.ex.id]).toMatchObject({ correct: 1 })
  })
})
