/**
 * Wymowa — na atrapie syntezatora, która zachowuje się jak WebKit na iPhonie:
 * `cancel()` działa z opóźnieniem i „połyka” odczyt zlecony zaraz po nim,
 * a odczyt wołany z kodu przed pierwszym dotknięciem ekranu jest odrzucany.
 * To te dwie cechy dawały ciszę po naciśnięciu „Wymowa” (zgłoszenie 2026-12-01).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  installSpeechUnlock,
  isSpeaking,
  listVoices,
  speak,
  speakSlow,
  speakText,
  speechAvailable,
  splitForSpeech,
  stopSpeaking,
} from './speech'

const PREFS = { tts_voice: '', tts_speed: 'normal' } as const

class FakeUtterance {
  voice: unknown = null
  lang = ''
  rate = 1
  volume = 1
  private listeners: Record<string, Array<() => void>> = {}
  constructor(public text: string) {}
  addEventListener(type: string, listener: () => void): void {
    ;(this.listeners[type] ??= []).push(listener)
  }
  /** Przeglądarka zgłasza zdarzenie odczytu („end”, „error”). */
  emit(type: string): void {
    for (const listener of this.listeners[type] ?? []) listener()
  }
}

interface FakeVoice {
  name: string
  lang: string
  voiceURI: string
  localService: boolean
}

const voice = (name: string, lang: string): FakeVoice => ({
  name,
  lang,
  voiceURI: `uri:${name}`,
  localService: true,
})

/** Ile trwa „lot” anulowania do systemu — w tym czasie nowy odczyt przepada. */
const CANCEL_LAG_MS = 60

class FakeSynth {
  speaking = false
  pending = false
  paused = false
  voices: FakeVoice[] = []
  /** Wszystko, co aplikacja zawołała, po kolei. */
  calls: string[] = []
  /** Odczyty, które faktycznie zabrzmiały. */
  heard: FakeUtterance[] = []
  /** Odczyty połknięte przez anulowanie albo blokadę. */
  lost: string[] = []
  /** iOS: przed pierwszym dotknięciem odczyt z kodu jest odrzucany. */
  locked = false
  inGesture = false
  /** Zawieszona flaga „mówi” (zdarza się po powrocie z tła). */
  stuck = false
  private cancelUntil = 0

  getVoices(): FakeVoice[] {
    return this.voices
  }

  speak(u: FakeUtterance): void {
    this.calls.push(`speak:${u.text}`)
    if (this.locked && !this.inGesture) {
      this.lost.push(u.text)
      return
    }
    this.locked = false
    if (Date.now() < this.cancelUntil) {
      this.lost.push(u.text)
      return
    }
    this.speaking = true
    this.heard.push(u)
  }

  cancel(): void {
    this.calls.push('cancel')
    this.cancelUntil = Date.now() + CANCEL_LAG_MS
    setTimeout(() => {
      if (!this.stuck) this.speaking = false
    }, CANCEL_LAG_MS)
  }

  resume(): void {
    this.calls.push('resume')
    this.paused = false
  }

  /** Odczyt dobiegł końca sam z siebie. */
  finish(): void {
    this.speaking = false
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}

let synth: FakeSynth
let doc: EventTarget
const heardTexts = () => synth.heard.map((u) => u.text)

beforeEach(() => {
  vi.useFakeTimers()
  synth = new FakeSynth()
  doc = new EventTarget()
  Object.assign(globalThis, {
    window: { speechSynthesis: synth, SpeechSynthesisUtterance: FakeUtterance },
    SpeechSynthesisUtterance: FakeUtterance,
    document: doc,
  })
})

afterEach(() => {
  stopSpeaking()
  vi.useRealTimers()
  for (const key of ['window', 'SpeechSynthesisUtterance', 'document']) {
    delete (globalThis as Record<string, unknown>)[key]
  }
})

describe('zlecanie odczytu', () => {
  it('gdy nic nie mówi: od razu speak(), BEZ cancel() przed nim', () => {
    speak('ball', PREFS)
    expect(synth.calls).toEqual(['speak:ball'])
    expect(heardTexts()).toEqual(['ball'])
  })

  it('kolejne naciśnięcia po zakończonym odczycie też nie wołają cancel()', () => {
    speak('ball', PREFS)
    synth.finish()
    speak('ball', PREFS)
    synth.finish()
    speakSlow('ball', PREFS)
    expect(synth.calls).toEqual(['speak:ball', 'speak:ball', 'speak:ball'])
    expect(synth.lost).toEqual([])
    expect(synth.heard.map((u) => u.rate)).toEqual([1, 1, 0.55])
  })

  it('przerwanie w trakcie: cancel(), a nowy odczyt dopiero gdy przeglądarka zamilknie', () => {
    speak('The children play with a ball in the park.', PREFS)
    speak('ball', PREFS)
    expect(synth.calls).toEqual(['speak:The children play with a ball in the park.', 'cancel'])
    vi.advanceTimersByTime(CANCEL_LAG_MS - 1)
    expect(synth.calls).toHaveLength(2) // jeszcze czekamy
    vi.advanceTimersByTime(200)
    expect(synth.calls.at(-1)).toBe('speak:ball')
    expect(synth.lost).toEqual([]) // nic nie przepadło
    expect(heardTexts().at(-1)).toBe('ball')
  })

  it('stary sposób (cancel i od razu speak) na tej atrapie daje ciszę — stąd poprawka', () => {
    synth.cancel()
    synth.speak(new FakeUtterance('ball'))
    expect(synth.heard).toEqual([])
    expect(synth.lost).toEqual(['ball'])
  })

  it('szybkie przewijanie: zabrzmi tylko ostatnie słowo', () => {
    speak('one', PREFS)
    speak('two', PREFS)
    vi.advanceTimersByTime(20)
    speak('three', PREFS)
    vi.advanceTimersByTime(500)
    expect(heardTexts()).toEqual(['one', 'three'])
    expect(synth.lost).toEqual([])
  })

  it('zawieszona flaga „mówi” nie blokuje wymowy na zawsze', () => {
    speak('one', PREFS)
    synth.stuck = true
    speak('two', PREFS)
    vi.advanceTimersByTime(400)
    expect(heardTexts()).toEqual(['one'])
    vi.advanceTimersByTime(200)
    expect(heardTexts()).toEqual(['one', 'two'])
  })

  it('stopSpeaking() odwołuje także odczyt czekający na swoją kolej', () => {
    speak('one', PREFS)
    speak('two', PREFS)
    stopSpeaking()
    vi.advanceTimersByTime(1000)
    expect(heardTexts()).toEqual(['one'])
  })

  it('zapauzowany syntezator jest wznawiany przed odczytem', () => {
    synth.paused = true
    speak('ball', PREFS)
    expect(synth.calls).toEqual(['resume', 'speak:ball'])
  })

  it('pusty tekst niczego nie zleca; białe znaki są porządkowane', () => {
    expect(speak('   ', PREFS)).toBeNull()
    expect(speak('', PREFS)).toBeNull()
    speak('  ice \n  cream ', PREFS)
    expect(synth.calls).toEqual(['speak:ice cream'])
  })
})

describe('długi tekst (czytanka)', () => {
  it('dzieli tekst na zdania — także po nowej linii i z cudzysłowem po kropce', () => {
    const text = 'First sentence here. Second one, with a comma!\nThird line without a dot\n\n"Quoted end." Last?'
    expect(splitForSpeech(text)).toEqual([
      'First sentence here.',
      'Second one, with a comma!',
      'Third line without a dot',
      '"Quoted end."',
      'Last?',
    ])
    expect(splitForSpeech('  \n ')).toEqual([])
  })

  it('bardzo długie zdanie dzieli na przecinkach, niczego nie gubiąc', () => {
    const sentence = `${Array.from({ length: 40 }, (_, i) => `item number ${i}`).join(', ')}.`
    const chunks = splitForSpeech(sentence)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.every((c) => c.length <= 262)).toBe(true)
    expect(chunks.join(' ')).toBe(sentence)
    expect(chunks.slice(0, -1).every((c) => c.endsWith(','))).toBe(true)
  })

  it('zleca wszystkie zdania po kolei; koniec zgłasza raz, po ostatnim', () => {
    const onEnd = vi.fn()
    expect(speakText('One. Two.\nThree.', PREFS, { onEnd })).toBe(true)
    expect(synth.calls).toEqual(['speak:One.', 'speak:Two.', 'speak:Three.'])
    synth.heard[0]?.emit('end')
    expect(onEnd).not.toHaveBeenCalled()
    synth.heard[2]?.emit('end')
    synth.heard[2]?.emit('error')
    expect(onEnd).toHaveBeenCalledTimes(1)
  })

  it('„wolniej” czyta każde zdanie w tempie 0,55', () => {
    speakText('One. Two.', PREFS, { slow: true })
    expect(synth.heard.map((u) => u.rate)).toEqual([0.55, 0.55])
    expect(synth.heard.map((u) => u.lang)).toEqual(['en-US', 'en-US'])
  })

  it('nowy odczyt przerywa czytankę tak samo jak pojedyncze słowo', () => {
    speakText('One. Two.', PREFS)
    speakText('Three. Four.', PREFS)
    expect(synth.calls).toEqual(['speak:One.', 'speak:Two.', 'cancel'])
    vi.advanceTimersByTime(300)
    expect(synth.calls.slice(3)).toEqual(['speak:Three.', 'speak:Four.'])
    expect(synth.lost).toEqual([])
  })

  it('isSpeaking: w trakcie odczytu i w czasie czekania na ciszę po przerwaniu', () => {
    expect(isSpeaking()).toBe(false)
    speakText('One. Two.', PREFS)
    expect(isSpeaking()).toBe(true)
    synth.finish()
    expect(isSpeaking()).toBe(false)
    speak('one', PREFS)
    speak('two', PREFS) // czeka, aż przeglądarka zamilknie
    synth.finish()
    expect(isSpeaking()).toBe(true)
    stopSpeaking()
    expect(isSpeaking()).toBe(false)
  })

  it('pusty tekst niczego nie zleca', () => {
    expect(speakText(' \n ', PREFS)).toBe(false)
    expect(synth.calls).toEqual([])
  })
})

describe('wybór głosu', () => {
  beforeEach(() => {
    synth.voices = [
      voice('Zosia', 'pl-PL'),
      voice('Albert', 'en-US'),
      voice('Bad News', 'en-US'),
      voice('Daniel', 'en-GB'),
      voice('Karen', 'en-AU'),
      voice('Eddy (English (US))', 'en-US'),
      voice('Samantha', 'en-US'),
      voice('Whisper', 'en-US'),
      voice('angielski Stany Zjednoczone', 'en_US'),
    ]
  })

  it('„Automatycznie”: sam język en-US, głos wybiera system', () => {
    const u = speak('ball', PREFS) as unknown as FakeUtterance
    expect(u.voice).toBeNull()
    expect(u.lang).toBe('en-US')
  })

  it('wybrany głos jest ustawiany razem z jego językiem', () => {
    const u = speak('ball', { ...PREFS, tts_voice: 'uri:Daniel' }) as unknown as FakeUtterance
    expect((u.voice as FakeVoice).name).toBe('Daniel')
    expect(u.lang).toBe('en-GB')
  })

  it('język z Androida (en_US) trafia do odczytu z łącznikiem', () => {
    const u = speak('ball', {
      ...PREFS,
      tts_voice: 'uri:angielski Stany Zjednoczone',
    }) as unknown as FakeUtterance
    expect(u.lang).toBe('en-US')
  })

  it('głos zapisany na innym urządzeniu, którego tu nie ma → wybór systemu', () => {
    const u = speak('ball', { ...PREFS, tts_voice: 'uri:Microsoft Zira' }) as unknown as FakeUtterance
    expect(u.voice).toBeNull()
    expect(u.lang).toBe('en-US')
  })

  it('lista: tylko angielskie, bez głosów-zabawek, amerykańskie przed brytyjskimi', () => {
    expect(listVoices().map((v) => v.label)).toEqual([
      'Eddy (English (US)) [en-US]',
      'Samantha [en-US]',
      'angielski Stany Zjednoczone [en-US]',
      'Daniel [en-GB]',
      'Karen [en-AU]',
    ])
  })

  it('głosu-zabawki nie da się wybrać nawet z zapisanych ustawień', () => {
    const u = speak('ball', { ...PREFS, tts_voice: 'uri:Albert' }) as unknown as FakeUtterance
    expect(u.voice).toBeNull()
  })
})

describe('blokada mowy na iPhonie', () => {
  const tap = (run: () => void = () => undefined) => {
    synth.inGesture = true
    doc.dispatchEvent(new Event('click'))
    run()
    synth.inGesture = false
  }

  it('bez odblokowania automatyczne czytanie nowej karty przepada', () => {
    synth.locked = true
    speak('ball', PREFS) // wołane z kodu, nie z dotknięcia
    expect(synth.heard).toEqual([])
    expect(synth.lost).toEqual(['ball'])
  })

  it('pierwsze dotknięcie zleca niesłyszalny odczyt i zdejmuje blokadę', () => {
    synth.locked = true
    installSpeechUnlock()
    tap() // np. przycisk „Ucz się”
    expect(synth.heard).toHaveLength(1)
    expect(synth.heard[0]?.volume).toBe(0)
    synth.finish()

    speak('ball', PREFS) // automatyczne czytanie karty — już bez dotknięcia
    expect(heardTexts().at(-1)).toBe('ball')
    expect(synth.lost).toEqual([])
  })

  it('odblokowanie działa raz — kolejne dotknięcia niczego nie zlecają', () => {
    installSpeechUnlock()
    tap()
    synth.finish()
    tap()
    tap()
    expect(synth.calls).toEqual(['speak: '])
  })

  it('pierwsze dotknięcie to od razu „Wymowa”: słowo brzmi mimo trwającego odblokowania', () => {
    synth.locked = true
    installSpeechUnlock()
    tap(() => speak('ball', PREFS))
    vi.advanceTimersByTime(500)
    expect(heardTexts().at(-1)).toBe('ball')
    expect(synth.lost).toEqual([])
  })
})

describe('przeglądarka bez syntezy mowy', () => {
  it('nic nie robi i niczego nie rzuca', () => {
    delete (globalThis as Record<string, unknown>).window
    expect(speechAvailable()).toBe(false)
    expect(speak('ball', PREFS)).toBeNull()
    expect(listVoices()).toEqual([])
    expect(() => stopSpeaking()).not.toThrow()
    expect(() => installSpeechUnlock()).not.toThrow()
  })
})
