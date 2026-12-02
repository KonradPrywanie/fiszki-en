/**
 * Menu — odpowiednik `App.show_home` z wersji okienkowej.
 *
 * Najważniejsza rzecz na ekranie to pasek na dole: „Ucz się: N powtórek +
 * M nowych słów”. Jest przypięty poza obszarem przewijania, żeby główny
 * przycisk aplikacji był zawsze pod kciukiem.
 */
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useStore } from '@/app/StoreContext'
import { GoalRing } from '@/components/GoalRing'
import { Button, Card, Notice, Screen, TopBar } from '@/components/ui'
import { currentStreak, goalFraction } from '@/domain/activity'
import { MODE_CHOICES } from '@/domain/settings'
import { hardWords, poolStats } from '@/domain/stats'
import {
  STAGE1,
  STAGE2,
  STAGE_MASTERED_PCT,
  catLabel,
  stageLabel,
  stageStats,
  type StageStat,
} from '@/domain/words'
import { pyRound } from '@/domain/pyround'
import { todayIso } from '@/lib/clock'
import { planParts, plural } from '@/lib/format'
import { useKeys } from '@/lib/useKeys'

const EMPTY_POOL_HINT = 'Etap I nie zawiera poziomu C1 — zmień etap na II albo oba.'

export function HomeScreen() {
  const store = useStore()
  const navigate = useNavigate()
  const [notice, setNotice] = useState<string | null>(null)
  const [loadingGrammar, setLoadingGrammar] = useState(false)
  const version = store.getVersion()
  const today = todayIso()

  // Powrót do menu (także przyciskiem „wstecz” przeglądarki) kończy sesję.
  useEffect(() => {
    if (store.session) store.endSession()
    if (store.grammarRun) store.endRun()
    if (store.reading) store.endReading()
  }, [store])

  const data = useMemo(() => {
    const plan = store.plan()
    return {
      stats: poolStats(store.pool, store.progress, today),
      reviews: plan.reviews.length,
      fresh: plan.new.length,
      done: plan.done,
      unseen: plan.unseen,
      stages: stageStats(store.words, store.progress),
      hard: hardWords(store.words, store.progress, { limit: 25 }).length,
      answersToday: store.activity.get(today) ?? 0,
      streak: currentStreak(store.activity, today),
    }
    // `version` zmienia się po każdej odpowiedzi i zmianie ustawień.
  }, [store, version, today])

  const { settings } = store
  const { stats } = data
  const extra = Math.min(settings.new_per_day, data.unseen)

  const go = (started: boolean, emptyMessage: string) => {
    if (started) navigate('/sesja')
    else setNotice(emptyMessage)
  }
  // Tryb „Wszystko + gramatyka”: ćwiczenia gramatyczne są pobierane dopiero
  // na żądanie, więc przed pierwszą sesją trzeba na nie chwilę poczekać.
  // Gdy pobranie się nie uda, sesja rusza bez gramatyki (i mówi o tym
  // komunikat na tym ekranie) — brak sieci nie może blokować nauki słówek.
  const start = async (run: () => boolean, emptyMessage: string) => {
    if (settings.mode === 'everything' && !store.grammar) {
      setLoadingGrammar(true)
      await store.ensureGrammar()
      setLoadingGrammar(false)
    }
    go(run(), emptyMessage)
  }
  const startPlan = (extraNew = 0) =>
    void start(
      () => store.startPlan(extraNew),
      'W tym wyborze (etap / kategoria / poziom) nie ma dziś nic do zrobienia.',
    )
  const startFree = () =>
    void start(
      () => store.startFree(),
      `Ten wybór (etap / kategoria / poziom) jest pusty.\n${EMPTY_POOL_HINT}`,
    )
  const startReview = () =>
    go(
      store.startReview(),
      'Nie ma dziś nic do powtórzenia w tym wyborze.\n\nPowtórka obejmuje tylko słowa, które ' +
        'już ćwiczyłeś i których termin wypada dziś. Nowe słowa poznasz przez „Ucz się”.',
    )
  const startHard = () =>
    go(store.startHard(), 'Nie ma jeszcze słów z błędami do powtórzenia.')

  const canLearn = stats.total > 0 && !data.done
  useKeys({ enter: canLearn ? () => startPlan() : null })

  const modeLabel = MODE_CHOICES.find(([m]) => m === settings.mode)?.[1] ?? settings.mode
  const selection = [
    settings.stage === 'all' ? 'Oba etapy' : stageLabel(Number(settings.stage)),
    settings.category === 'all' ? 'Wszystkie kategorie' : catLabel(settings.category),
    settings.level === 'all' ? 'Wszystkie poziomy' : `Poziom ${settings.level}`,
  ]

  return (
    <Screen
      top={
        <TopBar
          left={<img src="/icon.svg" alt="" className="h-8 w-8 rounded-lg" />}
          title="Fiszki EN"
          right={
            <Link
              to="/ustawienia"
              className="flex min-h-10 items-center rounded-full border border-white/25 px-4 text-sm font-semibold"
            >
              Ustawienia
            </Link>
          }
        />
      }
      footer={
        <div className="flex flex-col gap-3">
          {stats.total === 0 ? (
            <div className="py-1">
              <div className="font-semibold text-dim">Ten wybór jest pusty</div>
              <div className="text-sm text-faint">{EMPTY_POOL_HINT}</div>
            </div>
          ) : canLearn ? (
            <Button className="w-full" onClick={() => startPlan()} disabled={loadingGrammar}>
              {loadingGrammar
                ? 'Pobieram ćwiczenia gramatyczne…'
                : `Ucz się: ${planParts(data.reviews, data.fresh)}`}
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-ok-600">✓ Plan na dziś wykonany</span>
              {extra > 0 ? (
                <Button kind="ghost" size="sm" onClick={() => startPlan(extra)}>
                  Dodatkowe nowe słowa (+{extra})
                </Button>
              ) : null}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <Button kind="ghost" size="sm" onClick={startFree}>
              Sesja dowolna
            </Button>
            <Button kind="ghost" size="sm" onClick={startReview} disabled={stats.review === 0}>
              Powtórka dziś ({stats.review})
            </Button>
            {data.hard > 0 ? (
              <Button kind="ghost" size="sm" onClick={startHard}>
                Trudne słowa ({data.hard})
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {store.storageWarning ? <Notice tone="warn">{store.storageWarning}</Notice> : null}
        {notice ? (
          <Notice onClose={() => setNotice(null)}>{notice}</Notice>
        ) : null}
        {settings.mode === 'everything' && store.grammarStatus === 'error' ? (
          <Notice tone="warn">
            Nie udało się pobrać ćwiczeń gramatycznych (brak połączenia?). Do tego czasu sesje
            w trybie „Wszystko + gramatyka” idą bez gramatyki.
            <button
              type="button"
              onClick={() => void store.ensureGrammar()}
              className="mt-2 block min-h-10 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-brand-700"
            >
              Spróbuj ponownie
            </button>
          </Notice>
        ) : null}

        <div className="grid grid-cols-3 gap-2">
          <StatCard value={stats.todo} caption="Do opanowania" tone="text-brand-900" />
          <StatCard value={stats.today} caption="Powtórzone dzisiaj" tone="text-brand-500" />
          <StatCard value={stats.learned} caption="Opanowane" tone="text-ok-600" />
        </div>

        <StageCard
          active={settings.stage}
          stages={data.stages}
          onSwitch={() => store.setSettings({ stage: '2' })}
        />

        <Link to="/statystyki" className="block rounded-2xl active:opacity-80">
          <Card className="flex items-center gap-4 px-4 py-3">
            <GoalRing done={data.answersToday} goal={settings.daily_goal} size={64} />
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold text-ink">Twoja nauka</h2>
              <p className={`mt-1 text-sm font-semibold ${data.streak ? 'text-ok-600' : 'text-faint'}`}>
                {data.streak
                  ? `Seria: ${data.streak} ${data.streak === 1 ? 'dzień' : 'dni'} z rzędu`
                  : 'Zacznij serię dzisiaj'}
              </p>
              <p className="mt-1 text-sm text-dim">
                {goalFraction(data.answersToday, settings.daily_goal) >= 1
                  ? 'Cel dzienny osiągnięty!'
                  : `Dziś: ${data.answersToday} z ${settings.daily_goal} odpowiedzi`}{' '}
                · kalendarz i statystyki
              </p>
            </div>
            <span aria-hidden className="shrink-0 text-2xl text-faint">
              ›
            </span>
          </Card>
        </Link>

        <Card className="px-4 py-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-semibold text-ink">Ustawienia sesji</h2>
            <Link to="/ustawienia" className="-my-2 flex min-h-11 items-center px-2 text-sm font-semibold text-brand-700">
              Zmień
            </Link>
          </div>
          <p className="mt-1 text-sm text-dim">{selection.join(' · ')}</p>
          <p className="mt-1 text-sm text-dim">
            Tryb: {modeLabel} · sesja po {settings.session_len} · nowych słów na dzień:{' '}
            {settings.new_per_day}
          </p>
          <p className="mt-1 text-sm text-faint">
            W tym wyborze: {stats.total} {plural(stats.total, 'hasło', 'hasła', 'haseł')}
          </p>
        </Card>

        <Link to="/gramatyka" className="block rounded-2xl active:opacity-80">
          <Card className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold text-ink">Gramatyka</h2>
              <p className="mt-1 text-sm text-dim">
                Tematy A2–C1: kiedy używamy, budowa, typowe błędy i ćwiczenia.
              </p>
              {store.grammarProgress.size > 0 ? (
                <p className="mt-1 text-sm text-faint">
                  Przećwiczone zadania: {store.grammarProgress.size}
                </p>
              ) : null}
            </div>
            <span aria-hidden className="shrink-0 text-2xl text-faint">
              ›
            </span>
          </Card>
        </Link>

        <Link to="/czytanie" className="block rounded-2xl active:opacity-80">
          <Card className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <h2 className="font-semibold text-ink">Czytanie</h2>
              <p className="mt-1 text-sm text-dim">
                Dłuższe teksty B2–C1 z lukami ze słówek z Twojej bazy; możesz też wkleić własny.
              </p>
              {store.textResults.size > 0 ? (
                <p className="mt-1 text-sm text-faint">Przeczytane teksty: {store.textResults.size}</p>
              ) : null}
            </div>
            <span aria-hidden className="shrink-0 text-2xl text-faint">
              ›
            </span>
          </Card>
        </Link>
      </div>
    </Screen>
  )
}

function StatCard({ value, caption, tone }: { value: number; caption: string; tone: string }) {
  return (
    <Card className="px-3 py-2">
      <div className={`text-2xl font-semibold tabular-nums ${tone}`}>{value}</div>
      <div className="text-xs leading-tight text-dim">{caption}</div>
    </Card>
  )
}

/**
 * Karta postępu w etapie: pasek, licznik i sugestia kolejnego etapu.
 *
 * Etapy nie są blokowane — karta tylko pokazuje, gdzie jesteś, i sama
 * proponuje przejście dalej, gdy fundament jest opanowany.
 */
function StageCard({
  active,
  stages,
  onSwitch,
}: {
  active: string
  stages: Record<1 | 2, StageStat>
  onSwitch: () => void
}) {
  const shown = active === 'all' ? ([STAGE1, STAGE2] as const) : ([Number(active) as 1 | 2] as const)
  const total = shown.reduce((n, s) => n + stages[s].total, 0)
  const learned = shown.reduce((n, s) => n + stages[s].learned, 0)
  const pct = total ? pyRound((100.0 * learned) / total) : 0
  const first = stages[STAGE1]
  const second = stages[STAGE2]

  return (
    <Card className="px-4 py-3">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="font-semibold text-ink">
          {active === 'all' ? 'Oba etapy' : stageLabel(Number(active))}
        </h2>
        <span className="text-right text-xs text-dim">
          {learned} / {total} opanowanych ({pct}%)
        </span>
      </div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-track">
        <div className="h-full rounded-full bg-ok-600" style={{ width: `${Math.min(pct, 100)}%` }} />
      </div>
      {active === String(STAGE1) && first.pct >= STAGE_MASTERED_PCT ? (
        <div className="mt-3 flex flex-col gap-2">
          <p className="text-sm text-ink">
            Etap I opanowany w {first.pct}%. Możesz ruszyć dalej — czeka {second.total} haseł
            etapu II.
          </p>
          <Button size="sm" className="self-start" onClick={onSwitch}>
            Przejdź do etapu II
          </Button>
        </div>
      ) : active === String(STAGE1) ? (
        <p className="mt-2 text-sm text-dim">
          Do końca etapu I zostało {first.total - first.learned} haseł. Etap II ({second.total}{' '}
          haseł) jest dostępny w każdej chwili.
        </p>
      ) : null}
    </Card>
  )
}
