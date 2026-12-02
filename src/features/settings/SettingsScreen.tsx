/**
 * Ustawienia — w wersji okienkowej rozłożone na menu („Ustawienia sesji”)
 * i ekran Statystyk („Ustawienia aplikacji”); na telefonie jeden ekran.
 * Każda zmiana zapisuje się od razu.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { useStore } from '@/app/StoreContext'
import { Button, Card, ChipGroup, Screen, TopBar } from '@/components/ui'
import { DAILY_GOAL_CHOICES } from '@/domain/activity'
import { NEW_PER_DAY_CHOICES, planForecast } from '@/domain/plan'
import {
  MODE_CHOICES,
  NUM_OPTIONS_CHOICES,
  SESSION_LEN_CHOICES,
  SPEED_CHOICES,
  usesDirection,
  usesGapOptions,
  type Direction,
  type StageChoice,
} from '@/domain/settings'
import { seen } from '@/domain/sm2'
import { LEVELS, catLabel, groupedCategories } from '@/domain/words'
import { duration, plural } from '@/lib/format'
import {
  listVoices,
  onVoicesChanged,
  speak,
  speechAvailable,
  type SpeechPrefs,
  type VoiceOption,
} from '@/lib/speech'
import { DataCard } from './DataCard'

const STAGE_CHOICES: ReadonlyArray<readonly [StageChoice, string]> = [
  ['1', 'I - podstawy'],
  ['2', 'II - rozszerzenie'],
  ['all', 'Oba'],
]
const DIRECTION_CHOICES: ReadonlyArray<readonly [Direction, string]> = [
  ['en_pl', 'Angielski → Polski'],
  ['pl_en', 'Polski → Angielski'],
]
const LEVEL_CHOICES: ReadonlyArray<readonly [string, string]> = [
  ['all', 'Wszystkie'],
  ...LEVELS.map((lv) => [lv, lv] as const),
]
const numbers = (values: readonly number[]) => values.map((v) => [v, String(v)] as const)

const SAMPLE = 'This is how the voice sounds.'

/**
 * Odsłuch próbki z informacją zwrotną: co przeglądarka zrobiła z prośbą
 * o odczyt. Dźwięku nie da się sprawdzić z kodu, ale zdarzenia tak — a to
 * wystarcza, żeby odróżnić „przeglądarka nie czyta” od „czyta, tylko nie
 * słychać” (głośność, przełącznik wyciszenia w iPhonie).
 */
function useVoiceSample(): [status: string | null, play: (prefs: SpeechPrefs) => void] {
  const [status, setStatus] = useState<string | null>(null)
  const attempt = useRef(0)
  const play = (prefs: SpeechPrefs) => {
    const id = ++attempt.current
    const set = (text: string) => {
      if (attempt.current === id) setStatus(text)
    }
    const utterance = speak(SAMPLE, prefs)
    if (!utterance) {
      set('Przeglądarka nie przyjęła prośby o odczyt.')
      return
    }
    let started = false
    set('Wysłano do przeglądarki…')
    utterance.addEventListener('start', () => {
      started = true
      set('Przeglądarka czyta próbkę…')
    })
    utterance.addEventListener('end', () =>
      set(
        'Przeglądarka odczytała próbkę. Jeśli nic nie było słychać, sprawdź głośność — ' +
          'a w iPhonie także przełącznik wyciszenia z boku telefonu.',
      ),
    )
    utterance.addEventListener('error', (event) => {
      // „interrupted” / „canceled” to nasze własne przerwanie poprzedniej próbki.
      if (event.error === 'interrupted' || event.error === 'canceled') return
      set(`Przeglądarka zgłosiła błąd wymowy: ${event.error}.`)
    })
    window.setTimeout(() => {
      if (!started) set('Przeglądarka nie zaczęła czytać (brak reakcji po 4 s).')
    }, 4000)
  }
  return [status, play]
}

function useVoices(): VoiceOption[] {
  const [voices, setVoices] = useState<VoiceOption[]>(() => listVoices())
  useEffect(() => {
    const refresh = () => setVoices(listVoices())
    refresh() // lista bywa pusta przy pierwszym odczycie i dociąga się po chwili
    return onVoicesChanged(refresh)
  }, [])
  return voices
}

export function SettingsScreen() {
  const store = useStore()
  const { settings } = store
  const version = store.getVersion()
  const voices = useVoices()
  const [sampleStatus, playSample] = useVoiceSample()
  const set = store.setSettings.bind(store)

  const { total, unseen } = useMemo(() => {
    const pool = store.pool
    return {
      total: pool.length,
      unseen: pool.filter((w) => !seen(store.progress, w.id)).length,
    }
  }, [store, version])
  const [perDay, days] = planForecast(unseen, settings.new_per_day)
  const groups = useMemo(() => groupedCategories(store.categories), [store.categories])
  const { mode } = settings
  // „Odsłuch i wpisz” tylko tam, gdzie przeglądarka potrafi czytać na głos.
  const modes = MODE_CHOICES.filter(([m]) => m !== 'listening' || speechAvailable())

  return (
    <Screen
      top={
        <TopBar
          left={
            <Link
              to="/"
              className="flex min-h-10 items-center rounded-full border border-white/25 px-4 text-sm font-semibold"
            >
              ‹ Menu
            </Link>
          }
          title="Ustawienia"
        />
      }
    >
      <div className="flex flex-col gap-3">
        <Card className="divide-y divide-line-soft px-4 py-1">
          <h2 className="py-3 font-semibold text-ink">Ustawienia sesji</h2>
          <ChipGroup label="Tryb zadań" value={mode} options={modes} onChange={(v) => set({ mode: v })} />
          {mode === 'listening' ? (
            <p className="pb-3 text-sm text-dim">
              Aplikacja czyta słowo na głos, a Ty wpisujesz je po angielsku. Wymaga dźwięku
              i angielskiego głosu w telefonie.
            </p>
          ) : null}
          {mode === 'everything' ? (
            <p className="pb-3 text-sm text-dim">
              Słówka jako fiszki, a co trzecia pozycja sesji to zadanie gramatyczne. Gramatyka ma
              własny harmonogram powtórek.{' '}
              {store.grammarStatus === 'loading' ? 'Pobieram ćwiczenia gramatyczne…' : null}
              {store.grammarStatus === 'error'
                ? 'Nie udało się pobrać ćwiczeń gramatycznych — sprawdź połączenie; do tego czasu sesje idą bez gramatyki.'
                : null}
            </p>
          ) : null}
          <ChipGroup label="Etap" value={settings.stage} options={STAGE_CHOICES} onChange={(v) => set({ stage: v })} />
          <div className="py-3">
            <label htmlFor="kategoria" className="mb-2 block text-sm font-semibold text-ink">
              Kategoria
            </label>
            <select
              id="kategoria"
              value={settings.category}
              onChange={(e) => set({ category: e.target.value })}
              className="min-h-12 w-full rounded-xl border border-line bg-surface px-3 text-ink"
            >
              <option value="all">Wszystkie kategorie</option>
              {groups.map(([group, cats]) => (
                <optgroup key={group} label={group}>
                  {cats.map((cat) => (
                    <option key={cat} value={cat}>
                      {catLabel(cat)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>
          <ChipGroup label="Poziom" value={settings.level} options={LEVEL_CHOICES} onChange={(v) => set({ level: v })} />
          {/* Kierunek tylko tam, gdzie ma sens; opcje w luce tylko dla luk i trybu mieszanego. */}
          {usesDirection(mode) ? (
            <ChipGroup
              label="Kierunek"
              value={settings.direction}
              options={DIRECTION_CHOICES}
              onChange={(v) => set({ direction: v })}
            />
          ) : null}
          {usesGapOptions(mode) ? (
            <ChipGroup
              label="Opcje w luce"
              value={settings.num_options}
              options={numbers(NUM_OPTIONS_CHOICES)}
              onChange={(v) => set({ num_options: v })}
            />
          ) : null}
          <ChipGroup
            label="Długość sesji"
            value={settings.session_len}
            options={numbers(SESSION_LEN_CHOICES)}
            onChange={(v) => set({ session_len: v })}
          />
          <p className={`py-3 text-sm ${total === 0 ? 'font-semibold text-bad-600' : 'text-dim'}`}>
            {total === 0
              ? 'Ten wybór jest pusty. Etap I nie zawiera poziomu C1 — zmień etap na II albo oba.'
              : `W tym wyborze: ${total} ${plural(total, 'hasło', 'hasła', 'haseł')}, w tym ${unseen} jeszcze nie ćwiczonych.`}
          </p>
        </Card>

        <Card className="px-4 py-1">
          <h2 className="pt-3 font-semibold text-ink">Plan dnia</h2>
          <ChipGroup
            label="Nowe słowa na dzień"
            value={settings.new_per_day}
            options={numbers(NEW_PER_DAY_CHOICES)}
            onChange={(v) => set({ new_per_day: v })}
          />
          <p className="pb-3 text-sm text-dim">
            Przy tym limicie po rozpędzeniu wyjdzie ok. {perDay} odpowiedzi dziennie (każde nowe
            słowo to pierwsza odpowiedź i powtórki po 1, 6, 15 i 38 dniach). Na poznanie wszystkich
            nowych słów z bieżącego wyboru ({unseen}) potrzeba ok. {duration(days)}.
          </p>
          <ChipGroup
            label="Cel dzienny (odpowiedzi)"
            value={settings.daily_goal}
            options={numbers(DAILY_GOAL_CHOICES)}
            onChange={(v) => set({ daily_goal: v })}
          />
          <p className="pb-3 text-sm text-dim">
            Od celu zależy pierścień w menu i odcienie kalendarza w Statystykach. Liczy się każda
            odpowiedź: słówko, zadanie gramatyczne, luka w czytance.
          </p>
        </Card>

        <Card className="px-4 py-1">
          <h2 className="pt-3 font-semibold text-ink">Wymowa</h2>
          {speechAvailable() ? (
            <>
              <div className="py-3">
                <label htmlFor="glos" className="mb-2 block text-sm font-semibold text-ink">
                  Głos
                </label>
                <div className="flex gap-2">
                  <select
                    id="glos"
                    value={voices.some((v) => v.id === settings.tts_voice) ? settings.tts_voice : ''}
                    onChange={(e) => {
                      set({ tts_voice: e.target.value })
                      playSample({ ...settings, tts_voice: e.target.value })
                    }}
                    className="min-h-12 min-w-0 flex-1 rounded-xl border border-line bg-surface px-3 text-ink"
                  >
                    <option value="">Automatycznie (angielski głos systemu)</option>
                    {voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                  <Button
                    kind="ghost"
                    className="shrink-0 px-4!"
                    onClick={() => playSample(settings)}
                  >
                    🔊 Posłuchaj
                  </Button>
                </div>
                {sampleStatus ? (
                  <p role="status" className="mt-2 text-sm text-dim">
                    {sampleStatus}
                  </p>
                ) : null}
                {voices.length === 0 ? (
                  <p className="mt-2 text-sm text-dim">
                    Ta przeglądarka nie zgłosiła żadnego angielskiego głosu. Wymowa może nie działać
                    albo brzmieć niepoprawnie — głosy dodaje się w ustawieniach systemu.
                  </p>
                ) : null}
              </div>
              <ChipGroup
                label="Tempo mowy"
                value={settings.tts_speed}
                options={SPEED_CHOICES}
                onChange={(v) => set({ tts_speed: v })}
              />
              <ChipGroup
                label="Czytaj słowo automatycznie"
                value={settings.auto_speak ? 'tak' : 'nie'}
                options={[
                  ['tak', 'Tak'],
                  ['nie', 'Nie'],
                ]}
                onChange={(v) => set({ auto_speak: v === 'tak' })}
              />
            </>
          ) : (
            <p className="py-3 text-sm text-dim">
              Ta przeglądarka nie udostępnia syntezy mowy. Aplikacja działa normalnie, tylko bez
              odsłuchu wymowy.
            </p>
          )}
        </Card>

        <DataCard />

        <p className="px-1 pb-2 text-xs text-faint">
          Fiszki EN {__APP_VERSION__} · baza: {store.words.length} haseł w {store.categories.length}{' '}
          kategoriach (z wersji okienkowej).
        </p>
      </div>
    </Screen>
  )
}
