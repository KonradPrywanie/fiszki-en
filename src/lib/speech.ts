/**
 * Wymowa przez Web Speech API (`speechSynthesis`).
 *
 * Wersja okienkowa czyta przez PowerShell i System.Speech; w przeglądarce głos
 * daje system (na iPhonie Samantha/Siri, na Androidzie Google, na Windowsie
 * głosy Microsoftu albo sieciowe głosy przeglądarki). Nic nie jest pobierane
 * ani wysyłane przez aplikację.
 *
 * Aplikacja ma działać także bez głosu: gdy przeglądarka nie zna
 * `speechSynthesis`, wszystkie funkcje po cichu nic nie robią, a przyciski
 * odsłuchu się nie pojawiają (`speechAvailable`).
 *
 * TRZY RZECZY, KTÓRE TU WYGLĄDAJĄ NA NADMIAR, A SĄ POD iPHONE'A (WebKit):
 *
 * 1. `cancel()` nigdy nie stoi tuż przed `speak()`. Na iOS anulowanie idzie do
 *    systemu asynchronicznie i potrafi „skasować” także odczyt zlecony zaraz po
 *    nim — efektem była cisza po każdym naciśnięciu „Wymowa” (zgłoszone
 *    2026-12-01; Chrome i Edge na komputerze znosiły to bez problemu). Dlatego:
 *    gdy nic nie mówi — od razu `speak()`; gdy mówi — `cancel()`, czekamy, aż
 *    przeglądarka potwierdzi ciszę, i dopiero wtedy `speak()`.
 * 2. Pierwszy odczyt na iOS musi wyjść z dotknięcia ekranu; wołany z kodu
 *    (np. automatyczne czytanie nowej karty) jest po cichu odrzucany.
 *    `installSpeechUnlock` przy pierwszym dotknięciu zleca niesłyszalny odczyt,
 *    co zdejmuje tę blokadę na resztę wizyty.
 * 3. W trybie „Automatycznie” NIE wskazujemy głosu, tylko język `en-US`.
 *    System wybiera wtedy swój domyślny angielski głos. Wybór „pierwszego
 *    angielskiego z listy” trafiał na urządzeniach Apple w głosy-zabawki
 *    (lista zaczyna się od „Albert”, „Bad News”, „Bahh”…).
 *
 * Długie teksty (czytanki) idą zdanie po zdaniu — `speakText`: Chrome urywa
 * pojedynczy odczyt głosem sieciowym po kilkunastu sekundach, a kolejka krótkich
 * odczytów tego problemu nie ma.
 */
import type { SpeechSpeed } from '@/domain/settings'

/** Tempo mowy: mnożnik dla `SpeechSynthesisUtterance.rate` (1 = normalnie). */
const RATES: Record<SpeechSpeed, number> = { slow: 0.8, normal: 1.0, fast: 1.2 }
/** „Wolniej” na żądanie — wyraźnie wolniej niż ustawienie „Wolno”. */
const SLOW_RATE = 0.55

/** Po `cancel()` czekamy co najmniej tyle, zanim zlecimy nowy odczyt… */
const RESTART_MIN_MS = 100
/** …potem co tyle sprawdzamy, czy przeglądarka już zamilkła… */
const RESTART_POLL_MS = 30
/** …ale nie dłużej niż tyle (flaga „mówi” potrafi się zawiesić). */
const RESTART_MAX_MS = 450

/**
 * Głosy-zabawki z systemów Apple (śpiewają, szepczą, udają kosmitów). Mają
 * język `en-US`, więc bez tej listy mieszałyby się z prawdziwymi głosami.
 */
const NOVELTY_VOICES = new Set([
  'albert', 'bad news', 'bahh', 'bells', 'boing', 'bubbles', 'cellos', 'deranged',
  'good news', 'hysterical', 'jester', 'organ', 'pipe organ', 'superstar', 'trinoids',
  'whisper', 'wobble', 'zarvox',
])

export interface VoiceOption {
  /** Identyfikator do zapisania w ustawieniach. */
  id: string
  label: string
}

export function speechAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof window.SpeechSynthesisUtterance === 'function'
  )
}

/** Język głosu w zapisie z łącznikiem (Android podaje `en_US`). */
function langOf(voice: SpeechSynthesisVoice): string {
  return voice.lang.replace('_', '-')
}

function isEnglish(voice: SpeechSynthesisVoice): boolean {
  return /^en(-|$)/i.test(langOf(voice))
}

function isNovelty(voice: SpeechSynthesisVoice): boolean {
  // „Eddy (English (US))” → „eddy”
  return NOVELTY_VOICES.has(voice.name.replace(/\s*\(.*$/, '').trim().toLowerCase())
}

/** Kolejność: amerykańskie (najbardziej neutralne dla uczących się), brytyjskie, reszta. */
function rank(voice: SpeechSynthesisVoice): number {
  const lang = langOf(voice).toLowerCase()
  if (lang === 'en-us') return 0
  if (lang === 'en-gb') return 1
  return 2
}

function englishVoices(): SpeechSynthesisVoice[] {
  if (!speechAvailable()) return []
  return window.speechSynthesis
    .getVoices()
    .filter((voice) => isEnglish(voice) && !isNovelty(voice))
    .map((voice, index) => ({ voice, index }))
    .sort((a, b) => rank(a.voice) - rank(b.voice) || a.index - b.index)
    .map((x) => x.voice)
}

/** Angielskie głosy dostępne w tej przeglądarce (może być pusta lista). */
export function listVoices(): VoiceOption[] {
  return englishVoices().map((v) => ({ id: v.voiceURI, label: `${v.name} [${langOf(v)}]` }))
}

/**
 * Przeglądarki wczytują listę głosów z opóźnieniem — pierwsze `getVoices()`
 * bywa puste. Zwraca funkcję wyrejestrowującą.
 */
export function onVoicesChanged(callback: () => void): () => void {
  if (!speechAvailable()) return () => undefined
  const synth = window.speechSynthesis
  synth.addEventListener?.('voiceschanged', callback)
  return () => synth.removeEventListener?.('voiceschanged', callback)
}

// Bieżący odczyt (albo kolejkę zdań długiego tekstu) trzymamy w zmiennej:
// Chrome potrafi „posprzątać” obiekt odczytu, do którego nikt nie ma
// odwołania, i przestają przychodzić zdarzenia.
let current: readonly SpeechSynthesisUtterance[] | null = null
let waiting: ReturnType<typeof setTimeout> | undefined

function clearWaiting(): void {
  if (waiting !== undefined) {
    clearTimeout(waiting)
    waiting = undefined
  }
}

function startNow(utterances: readonly SpeechSynthesisUtterance[]): void {
  const synth = window.speechSynthesis
  if (synth.paused) synth.resume() // Chrome bywa „zapauzowany” po długim odczycie
  // Kolejka przeglądarki: zdania idą jedno po drugim, a `cancel()` czyści wszystkie.
  for (const utterance of utterances) synth.speak(utterance)
}

/** Zleca odczyt; jeśli coś właśnie mówi, najpierw to przerywa (patrz punkt 1 u góry). */
function enqueue(utterances: readonly SpeechSynthesisUtterance[]): void {
  const synth = window.speechSynthesis
  clearWaiting()
  current = utterances
  if (!synth.speaking && !synth.pending) {
    startNow(utterances)
    return
  }
  // Nowy tekst przerywa poprzedni — szybkie przewijanie fiszek nie zalega kolejką.
  synth.cancel()
  const deadline = Date.now() + RESTART_MAX_MS
  const retry = () => {
    waiting = undefined
    if (current !== utterances) return // w międzyczasie zlecono coś nowszego
    if ((synth.speaking || synth.pending) && Date.now() < deadline) {
      waiting = setTimeout(retry, RESTART_POLL_MS)
      return
    }
    try {
      startNow(utterances)
    } catch {
      // Wymowa jest dodatkiem: jej błąd nie może przerwać nauki.
    }
  }
  waiting = setTimeout(retry, RESTART_MIN_MS)
}

function sayAll(
  parts: readonly string[],
  voiceId: string,
  rate: number,
): SpeechSynthesisUtterance[] | null {
  if (!speechAvailable()) return null
  const clean = parts.map((part) => part.split(/\s+/).filter(Boolean).join(' ')).filter(Boolean)
  if (clean.length === 0) return null
  try {
    // Głos wskazujemy tylko wtedy, gdy użytkownik go wybrał i nadal istnieje
    // na tym urządzeniu (ustawienia mogły przyjść z kopii z innego sprzętu).
    const voice = voiceId ? englishVoices().find((v) => v.voiceURI === voiceId) : undefined
    const utterances = clean.map((part) => {
      const utterance = new SpeechSynthesisUtterance(part)
      if (voice) {
        utterance.voice = voice
        utterance.lang = langOf(voice)
      } else {
        utterance.lang = 'en-US'
      }
      utterance.rate = rate
      return utterance
    })
    enqueue(utterances)
    return utterances
  } catch {
    return null
  }
}

function say(text: string, voiceId: string, rate: number): SpeechSynthesisUtterance | null {
  return sayAll([text], voiceId, rate)?.[0] ?? null
}

export interface SpeechPrefs {
  tts_voice: string
  tts_speed: SpeechSpeed
}

/**
 * Czyta tekst na głos wybranym głosem i tempem. Bezpieczne, gdy mowy nie ma.
 * Zwraca zlecony odczyt (do podpięcia zdarzeń `start` / `end` / `error`) albo `null`.
 */
export function speak(text: string, prefs: SpeechPrefs): SpeechSynthesisUtterance | null {
  return say(text, prefs.tts_voice, RATES[prefs.tts_speed] ?? RATES.normal)
}

/** Czyta tekst wyraźnie wolniej (do wychwycenia wymowy). */
export function speakSlow(text: string, prefs: SpeechPrefs): SpeechSynthesisUtterance | null {
  return say(text, prefs.tts_voice, SLOW_RATE)
}

/** Zdania dłuższe niż tyle znaków są jeszcze dzielone na przecinkach. */
const MAX_CHUNK = 260

/**
 * Dzieli długi tekst na zdania do przeczytania po kolei. Bez „spojrzenia
 * wstecz” w wyrażeniu regularnym — starsze Safari na iOS go nie zna.
 */
export function splitForSpeech(text: string): string[] {
  const sentences = text.match(/[^.!?\n]+(?:[.!?]+["'”’)\]]*)?/g) ?? []
  const out: string[] = []
  for (const raw of sentences) {
    const sentence = raw.trim()
    if (!sentence) continue
    if (sentence.length <= MAX_CHUNK) {
      out.push(sentence)
      continue
    }
    // Bardzo długie zdanie: sklejamy kawałki między przecinkami do limitu.
    // Podział zachowuje separatory (kawałek, „, ”, kawałek…), więc przecinek
    // zostaje przy tym, co stoi przed nim.
    let chunk = ''
    for (const piece of sentence.split(/([,;:]\s+)/)) {
      const isSeparator = /^[,;:]\s+$/.test(piece)
      if (!isSeparator && chunk.trim() && (chunk + piece).length > MAX_CHUNK) {
        out.push(chunk.trim())
        chunk = ''
      }
      chunk += piece
    }
    if (chunk.trim()) out.push(chunk.trim())
  }
  return out
}

/**
 * Czyta na głos długi tekst (czytankę), zdanie po zdaniu. `onEnd` jest wołane
 * raz, gdy skończy się ostatnie zdanie — także wtedy, gdy odczyt został
 * przerwany. Zwraca `false`, gdy nie ma czego albo czym czytać.
 */
export function speakText(
  text: string,
  prefs: SpeechPrefs,
  options: { slow?: boolean; onEnd?: () => void } = {},
): boolean {
  const rate = options.slow ? SLOW_RATE : (RATES[prefs.tts_speed] ?? RATES.normal)
  const utterances = sayAll(splitForSpeech(text), prefs.tts_voice, rate)
  if (!utterances) return false
  const last = utterances[utterances.length - 1]
  if (last && options.onEnd) {
    let done = false
    const finish = () => {
      if (done) return
      done = true
      options.onEnd?.()
    }
    last.addEventListener('end', finish)
    last.addEventListener('error', finish)
  }
  return true
}

/** Czy coś jest właśnie czytane albo czeka w kolejce. */
export function isSpeaking(): boolean {
  if (!speechAvailable()) return false
  const synth = window.speechSynthesis
  return synth.speaking || synth.pending || waiting !== undefined
}

export function stopSpeaking(): void {
  if (!speechAvailable()) return
  clearWaiting()
  current = null
  try {
    window.speechSynthesis.cancel()
  } catch {
    // jak wyżej
  }
}

const UNLOCK_EVENTS = ['touchend', 'click', 'keydown'] as const

/**
 * Zdejmuje blokadę mowy na iOS: przy pierwszym dotknięciu ekranu (albo
 * naciśnięciu klawisza) zleca niesłyszalny odczyt. Od tej chwili aplikacja może
 * czytać także bez dotknięcia — np. sama przeczytać słowo na nowej karcie.
 * Wołane raz, przy starcie aplikacji; w innych przeglądarkach nieszkodliwe.
 */
export function installSpeechUnlock(): void {
  if (!speechAvailable() || typeof document === 'undefined') return
  // Faza przechwytywania: przed obsługą kliknięcia przez samą aplikację.
  const options = { capture: true }
  const unlock = () => {
    for (const type of UNLOCK_EVENTS) document.removeEventListener(type, unlock, options)
    try {
      const primer = new SpeechSynthesisUtterance(' ')
      primer.volume = 0
      primer.lang = 'en-US'
      window.speechSynthesis.speak(primer)
    } catch {
      // jak wyżej
    }
  }
  for (const type of UNLOCK_EVENTS) document.addEventListener(type, unlock, options)
}
