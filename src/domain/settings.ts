/**
 * Ustawienia sesji — te same klucze co `settings.json` wersji okienkowej
 * (`mode`, `category`, `direction`, `num_options`, `session_len`, `level`,
 * `stage`, `new_per_day`, `daily_goal`, `tts_speed`, `read_mode`), plus dwa własne dla przeglądarki
 * (`tts_voice` ma tu inne znaczenie, `auto_speak` nie istnieje w okienkowej).
 */
import { DAILY_GOAL_CHOICES, DEFAULT_DAILY_GOAL } from './activity'
import { DEFAULT_NEW_PER_DAY, NEW_PER_DAY_CHOICES } from './plan'
import type { SessionMode } from './session'
import { LEVELS } from './words'

export type Direction = 'en_pl' | 'pl_en'
export type StageChoice = '1' | '2' | 'all'
export type SpeechSpeed = 'slow' | 'normal' | 'fast'
/** Rodzaj ćwiczenia w czytankach: luki w tekście albo szukanie słów po znaczeniu. */
export type ReadMode = 'gaps' | 'find'

export interface Settings {
  /** Tryb zadań. */
  mode: SessionMode
  /** `'all'` albo nazwa kategorii. */
  category: string
  direction: Direction
  /** Liczba opcji w luce. */
  num_options: number
  /** Długość sesji (porcji planu). */
  session_len: number
  /** `'all'` albo poziom. */
  level: string
  /** Etap nauki: `'1'` (podstawy), `'2'` (rozszerzenie) albo `'all'`. */
  stage: StageChoice
  /** Plan dnia: ile nowych słów dziennie (resztę planu stanowią powtórki). */
  new_per_day: number
  /** Cel dzienny: ile odpowiedzi (pierścień w menu, odcienie kalendarza). */
  daily_goal: number
  /** Identyfikator głosu przeglądarki (`voiceURI`); pusty = wybór automatyczny. */
  tts_voice: string
  tts_speed: SpeechSpeed
  /** Czy czytać słowo na głos bez naciskania przycisku. */
  auto_speak: boolean
  /** Czytanki: rodzaj ćwiczenia (klucz `read_mode` z wersji okienkowej). */
  read_mode: ReadMode
}

/** Tryby zadań w kolejności z wersji okienkowej. */
export const MODE_CHOICES: ReadonlyArray<readonly [SessionMode, string]> = [
  ['flashcards', 'Fiszki'],
  ['gap', 'Uzupełnianie luk'],
  ['typing', 'Wpisywanie'],
  ['listening', 'Odsłuch i wpisz'],
  ['mixed', 'Mieszane'],
  ['everything', 'Wszystko + gramatyka'],
]

/** Kierunek tłumaczenia ma znaczenie tam, gdzie pojawia się fiszka albo wpisywanie. */
export function usesDirection(mode: SessionMode): boolean {
  return mode !== 'gap' && mode !== 'listening'
}

/** Liczba opcji dotyczy tylko zadań z luką. */
export function usesGapOptions(mode: SessionMode): boolean {
  return mode === 'gap' || mode === 'mixed'
}
export const READ_MODE_CHOICES: ReadonlyArray<readonly [ReadMode, string]> = [
  ['gaps', 'Uzupełnij luki'],
  ['find', 'Znajdź słowa w tekście'],
]
export const NUM_OPTIONS_CHOICES = [3, 4, 5] as const
export const SESSION_LEN_CHOICES = [10, 15, 25, 40] as const
export const SPEED_CHOICES: ReadonlyArray<readonly [SpeechSpeed, string]> = [
  ['slow', 'Wolno'],
  ['normal', 'Normalnie'],
  ['fast', 'Szybko'],
]

/** Domyślne jak w wersji okienkowej: tryb mieszany, etap I, 15 zadań, 10 nowych słów. */
export const DEFAULT_SETTINGS: Readonly<Settings> = {
  mode: 'mixed',
  category: 'all',
  direction: 'en_pl',
  num_options: 4,
  session_len: 15,
  level: 'all',
  stage: '1',
  new_per_day: DEFAULT_NEW_PER_DAY,
  daily_goal: DEFAULT_DAILY_GOAL,
  tts_voice: '',
  tts_speed: 'normal',
  auto_speak: true,
  read_mode: 'gaps',
}

function oneOf<T>(value: unknown, allowed: readonly T[], fallback: T): T {
  return (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback
}

/**
 * Ustawienia z dowolnych danych (IndexedDB, plik kopii): brakujące pola
 * dostają wartości domyślne, a te, które straciły sens — np. kategoria, której
 * nie ma już w bazie, albo tryb odsłuchu w przeglądarce bez syntezy mowy —
 * wracają do bezpiecznych. Odpowiednik `App._clamp_settings`.
 *
 * `canListen` — czy przeglądarka potrafi czytać na głos; bez tego tryb
 * „Odsłuch i wpisz” nie ma sensu i wraca do „Mieszane”.
 */
export function clampSettings(
  raw: unknown,
  availableCats: Iterable<string>,
  options: { canListen?: boolean } = {},
): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_SETTINGS
  const cats = new Set(availableCats)
  const category = typeof r.category === 'string' && cats.has(r.category) ? r.category : 'all'
  // Wersja okienkowa zapisuje etap jako napis albo liczbę.
  const stage = oneOf<StageChoice>(String(r.stage ?? d.stage), ['1', '2', 'all'], d.stage)
  let mode = oneOf(r.mode, MODE_CHOICES.map(([m]) => m), d.mode)
  if (mode === 'listening' && options.canListen === false) mode = 'mixed'
  return {
    mode,
    category,
    direction: oneOf<Direction>(r.direction, ['en_pl', 'pl_en'], d.direction),
    num_options: oneOf<number>(Number(r.num_options), NUM_OPTIONS_CHOICES, d.num_options),
    session_len: oneOf<number>(Number(r.session_len), SESSION_LEN_CHOICES, d.session_len),
    level: oneOf<string>(r.level, ['all', ...LEVELS], d.level),
    stage,
    new_per_day: oneOf<number>(Number(r.new_per_day), NEW_PER_DAY_CHOICES, d.new_per_day),
    daily_goal: oneOf<number>(Number(r.daily_goal), DAILY_GOAL_CHOICES, d.daily_goal),
    tts_voice: typeof r.tts_voice === 'string' ? r.tts_voice : d.tts_voice,
    tts_speed: oneOf<SpeechSpeed>(r.tts_speed, ['slow', 'normal', 'fast'], d.tts_speed),
    auto_speak: typeof r.auto_speak === 'boolean' ? r.auto_speak : d.auto_speak,
    read_mode: oneOf<ReadMode>(r.read_mode, ['gaps', 'find'], d.read_mode),
  }
}
