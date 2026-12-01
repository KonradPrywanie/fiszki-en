/**
 * Magazyn stanu razem z IndexedDB (atrapa `fake-indexeddb`): to, co w wersji
 * okienkowej sprawdzał `test_zapis_i_odczyt_postepu`, plus cały przebieg planu
 * dnia z odświeżeniem strony w środku.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { AppStore, type StoreDeps } from './store'
import { FiszkiDb } from '@/db/db'
import { loadAll } from '@/db/repo'
import { mulberry32 } from '@/domain/rng'
import { isLearned, seen } from '@/domain/sm2'
import { parseImportFile } from '@/domain/transfer'
import type { RawWord } from '@/domain/types'
import { TODAY, plain, readData } from '@/test/helpers'

const WORDS = readData<RawWord[]>('words.json')
const HEADS = readData<string[]>('lexicon-grammar.json')

let dbCounter = 0

function makeStore(
  db: FiszkiDb,
  overrides: Partial<StoreDeps> = {},
): AppStore {
  return new AppStore({
    db,
    rng: mulberry32(7),
    today: () => TODAY,
    fetchJson: async (url) => {
      if (url.endsWith('words.json')) return WORDS
      if (url.endsWith('lexicon-grammar.json')) return HEADS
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
    else {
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
    expect(merged).toEqual({ words: 3, added: 2, updated: 0, kept: 0 })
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
