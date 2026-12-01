/**
 * Wymowa przez Web Speech API (`speechSynthesis`).
 *
 * Wersja okienkowa czyta przez PowerShell i System.Speech; w przeglądarce głos
 * daje system (na iPhonie Siri/Samantha, na Androidzie Google, na Windowsie
 * głosy Microsoftu). Nic nie jest pobierane ani wysyłane.
 *
 * Aplikacja ma działać także bez głosu: gdy przeglądarka nie zna
 * `speechSynthesis`, wszystkie funkcje po cichu nic nie robią, a przyciski
 * odsłuchu się nie pojawiają (`speechAvailable`).
 */
import type { SpeechSpeed } from '@/domain/settings'

/** Tempo mowy: mnożnik dla `SpeechSynthesisUtterance.rate` (1 = normalnie). */
const RATES: Record<SpeechSpeed, number> = { slow: 0.8, normal: 1.0, fast: 1.2 }
/** „Wolniej” na żądanie — wyraźnie wolniej niż ustawienie „Wolno”. */
const SLOW_RATE = 0.55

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

function isEnglish(voice: SpeechSynthesisVoice): boolean {
  return /^en([-_]|$)/i.test(voice.lang)
}

/** Kolejność: amerykańskie (najbardziej neutralne dla uczących się), brytyjskie, reszta. */
function rank(voice: SpeechSynthesisVoice): number {
  const lang = voice.lang.replace('_', '-').toLowerCase()
  if (lang === 'en-us') return 0
  if (lang === 'en-gb') return 1
  return 2
}

function englishVoices(): SpeechSynthesisVoice[] {
  if (!speechAvailable()) return []
  return window.speechSynthesis
    .getVoices()
    .filter(isEnglish)
    .map((voice, index) => ({ voice, index }))
    .sort((a, b) => rank(a.voice) - rank(b.voice) || a.index - b.index)
    .map((x) => x.voice)
}

/** Angielskie głosy dostępne w tej przeglądarce (może być pusta lista). */
export function listVoices(): VoiceOption[] {
  return englishVoices().map((v) => ({
    id: v.voiceURI,
    label: `${v.name} [${v.lang.replace('_', '-')}]`,
  }))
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

function pickVoice(voiceId: string): SpeechSynthesisVoice | null {
  const voices = englishVoices()
  return voices.find((v) => v.voiceURI === voiceId) ?? voices[0] ?? null
}

function say(text: string, voiceId: string, rate: number): void {
  if (!speechAvailable()) return
  const clean = text.split(/\s+/).filter(Boolean).join(' ')
  if (!clean) return
  try {
    const synth = window.speechSynthesis
    const utterance = new SpeechSynthesisUtterance(clean)
    const voice = pickVoice(voiceId)
    if (voice) utterance.voice = voice
    // Język ustawiamy zawsze: bez angielskiego głosu przeglądarka przynajmniej
    // spróbuje dobrać go sama, zamiast czytać angielski polską wymową.
    utterance.lang = voice?.lang ?? 'en-US'
    utterance.rate = rate
    // Nowy tekst przerywa poprzedni — szybkie przewijanie fiszek nie zalega kolejką.
    synth.cancel()
    synth.speak(utterance)
  } catch {
    // Wymowa jest dodatkiem: jej błąd nie może przerwać nauki.
  }
}

export interface SpeechPrefs {
  tts_voice: string
  tts_speed: SpeechSpeed
}

/** Czyta tekst na głos wybranym głosem i tempem. Bezpieczne, gdy mowy nie ma. */
export function speak(text: string, prefs: SpeechPrefs): void {
  say(text, prefs.tts_voice, RATES[prefs.tts_speed] ?? RATES.normal)
}

/** Czyta tekst wyraźnie wolniej (do wychwycenia wymowy). */
export function speakSlow(text: string, prefs: SpeechPrefs): void {
  say(text, prefs.tts_voice, SLOW_RATE)
}

export function stopSpeaking(): void {
  if (!speechAvailable()) return
  try {
    window.speechSynthesis.cancel()
  } catch {
    // jak wyżej
  }
}
