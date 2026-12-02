/**
 * Statystyki — odpowiedniki `show_stats`, `_activity_card`, `show_hard_list`
 * i `show_categories` z `app.py`:
 *
 *   /statystyki             kalendarz nauki, liczniki, wykresy, trudne słowa, kategorie
 *   /statystyki/trudne      pełna lista najczęściej mylonych słów
 *   /statystyki/kategorie   postęp we wszystkich kategoriach
 *
 * Wszystko liczy się z danych zapisanych w przeglądarce; nic nie jest pobierane.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { useStore } from '@/app/StoreContext'
import { GoalRing } from '@/components/GoalRing'
import { Button, Card, Screen, TopBar } from '@/components/ui'
import {
  HEAT_WEEKS,
  WEEKDAYS,
  activityGrid,
  activityShade,
  activitySummary,
  dayBars,
  goalFraction,
  gridMonthLabels,
  heatHint,
} from '@/domain/activity'
import {
  HARD_LIST_LIMIT,
  HARD_PAGE,
  HARD_SESSION,
  categoryStats,
  hardSummary,
  hardWords,
  intervalBuckets,
  shownCategories,
  totals,
  type CategoryStat,
} from '@/domain/stats'
import { DEFAULT_LEVEL, catLabel } from '@/domain/words'
import { todayIso } from '@/lib/clock'
import { plural } from '@/lib/format'
import { speak, speechAvailable, stopSpeaking } from '@/lib/speech'
import { useKeys } from '@/lib/useKeys'

const BACK_LINK =
  'flex min-h-10 shrink-0 items-center rounded-full border border-white/25 px-4 text-sm font-semibold'

/** Odcienie kalendarza: 0 = brak nauki … 4 = cel dzienny osiągnięty. */
const HEAT = [
  'var(--color-track)',
  'var(--color-brand-100)',
  'var(--color-brand-200)',
  'var(--color-brand-400)',
  'var(--color-brand-500)',
] as const

/** Kolory słupków rozkładu interwałów: od „nowe” do „ponad 12 tygodni”. */
const BUCKET_COLORS = [
  'bg-line',
  'bg-brand-100',
  'bg-brand-200',
  'bg-brand-400',
  'bg-brand-500',
  'bg-ok-500',
] as const

function back(to: string, label: string): ReactNode {
  return (
    <Link to={to} className={BACK_LINK}>
      ‹ {label}
    </Link>
  )
}

/** Wyjście ze statystyk kończy to, co mogło zostać otwarte (np. sesję trudnych słów). */
function useCleanSlate(): void {
  const store = useStore()
  useEffect(() => {
    stopSpeaking()
    if (store.session) store.endSession()
    if (store.grammarRun) store.endRun()
    if (store.reading) store.endReading()
  }, [store])
}

// ---------------------------------------------------------------------------
// Ekran główny statystyk
// ---------------------------------------------------------------------------
export function StatsScreen() {
  const store = useStore()
  const navigate = useNavigate()
  const version = store.getVersion()
  const today = todayIso()
  const goal = store.settings.daily_goal
  useCleanSlate()
  useKeys({ enter: () => navigate('/') })

  const data = useMemo(() => {
    const cstats = categoryStats(store.words, store.progress, today)
    const hard = hardWords(store.words, store.progress, { limit: HARD_LIST_LIMIT })
    return {
      tot: totals(store.progress),
      summary: activitySummary(store.activity, today, HEAT_WEEKS),
      cstats,
      shown: shownCategories(cstats),
      hard,
      hardInfo: hardSummary(hard),
      buckets: intervalBuckets(store.pool, store.progress),
    }
    // `version` zmienia się po każdej odpowiedzi i zmianie ustawień.
  }, [store, version, today])

  const { tot, summary, hard, hardInfo } = data
  const tiles: Array<[value: string, caption: string, tone: string]> = [
    [String(tot.answered), 'Wszystkich odpowiedzi', 'text-brand-900'],
    [`${tot.accuracy}%`, 'Skuteczność', 'text-ok-600'],
    [String(tot.seen), 'Poznanych słów', 'text-brand-500'],
    [String(summary.streak), 'Dni z rzędu', 'text-ok-600'],
  ]

  const practiceHard = () => {
    if (store.startHard()) navigate('/sesja')
  }

  return (
    <Screen top={<TopBar left={back('/', 'Menu')} title="Statystyki" />}>
      <div className="flex flex-col gap-3">
        <ActivityCard />

        <div className="grid grid-cols-2 gap-2">
          {tiles.map(([value, caption, tone]) => (
            <Card key={caption} className="px-4 py-2">
              <div className={`text-2xl font-semibold tabular-nums ${tone}`}>{value}</div>
              <div className="text-xs leading-tight text-dim">{caption}</div>
            </Card>
          ))}
        </div>

        <Card className="px-4 py-3">
          <h2 className="font-semibold text-ink">Odpowiedzi dziennie (ostatnie 30 dni)</h2>
          <DayBarsChart />
        </Card>

        <Card className="px-4 py-3">
          <h2 className="font-semibold text-ink">Rozkład interwałów powtórek (SM-2)</h2>
          <p className="mt-1 text-xs text-faint">Słowa z bieżącego wyboru (etap, kategoria, poziom).</p>
          <IntervalChart buckets={data.buckets} />
        </Card>

        <Card className="px-4 py-3">
          <h2 className="font-semibold text-ink">Trudne słowa (najczęściej mylone)</h2>
          {hardInfo ? (
            <>
              <p className="mt-1 text-sm text-dim">
                Najczęściej mylone: <span lang="en" className="font-semibold text-ink">{hardInfo.worst.word.en}</span>{' '}
                ({hardInfo.worst.wrong} bł.) · średni wynik na tej liście: {hardInfo.avgAcc}%
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={practiceHard}>
                  Przećwicz ({Math.min(HARD_SESSION, hard.length)})
                </Button>
                <Link
                  to="/statystyki/trudne"
                  className="inline-flex min-h-10 items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold text-brand-700 active:bg-brand-50"
                >
                  Pokaż listę ({hard.length})
                </Link>
              </div>
            </>
          ) : (
            <p className="mt-1 text-sm text-dim">Brak błędów — nie ma jeszcze czego powtarzać.</p>
          )}
        </Card>

        <Card className="px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 className="font-semibold text-ink">Postęp w kategoriach</h2>
            {data.shown.length < data.cstats.length ? (
              <span className="text-xs text-faint">
                pokazane {data.shown.length} z {data.cstats.length}
              </span>
            ) : null}
          </div>
          <CategoryList rows={data.shown} />
          {data.shown.length < data.cstats.length ? (
            <Link
              to="/statystyki/kategorie"
              className="mt-3 inline-flex min-h-10 items-center rounded-full border border-line bg-surface px-4 text-sm font-semibold text-brand-700 active:bg-brand-50"
            >
              Pokaż wszystkie kategorie
            </Link>
          ) : null}
        </Card>

        <p className="px-1 pb-2 text-xs text-faint">
          Powtórki układa algorytm SM-2. Cel dzienny ({goal}{' '}
          {plural(goal, 'odpowiedź', 'odpowiedzi', 'odpowiedzi')}) i limit nowych słów zmienisz
          w{' '}
          <Link to="/ustawienia" className="underline">
            Ustawieniach
          </Link>
          .
        </p>
      </div>
    </Screen>
  )
}

// ---------------------------------------------------------------------------
// Karta „Twoja nauka”: pierścień celu + kalendarz cieplny
// ---------------------------------------------------------------------------
const CELL = 14
const GAP = 3
const LABEL_W = 22

function ActivityCard() {
  const store = useStore()
  const version = store.getVersion()
  const today = todayIso()
  const goal = store.settings.daily_goal
  const [picked, setPicked] = useState<string | null>(null)

  const { grid, months, summary } = useMemo(() => {
    const cells = activityGrid(store.activity, today, HEAT_WEEKS)
    return {
      grid: cells,
      months: gridMonthLabels(cells),
      summary: activitySummary(store.activity, today, HEAT_WEEKS),
    }
  }, [store, version, today])

  const reached = goalFraction(summary.today, goal) >= 1
  const width = LABEL_W + HEAT_WEEKS * (CELL + GAP)
  const height = 7 * (CELL + GAP) + 14
  const hint = picked ? heatHint(picked, store.activity.get(picked) ?? 0) : null

  return (
    <Card className="px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-semibold text-ink">Twoja nauka</h2>
        <span className={`text-sm font-semibold ${summary.streak ? 'text-ok-600' : 'text-faint'}`}>
          {summary.streak
            ? `Seria: ${summary.streak} ${summary.streak === 1 ? 'dzień' : 'dni'} z rzędu`
            : 'Zacznij serię dzisiaj'}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-5">
        <div className="flex flex-col items-center gap-1">
          <GoalRing done={summary.today} goal={goal} />
          <span className={`text-xs ${reached ? 'font-semibold text-ok-600' : 'text-dim'}`}>
            {reached ? 'cel osiągnięty!' : 'dzisiaj'}
          </span>
        </div>
        <ul className="flex min-w-0 flex-col gap-1 text-sm text-dim">
          <li>Najlepszy dzień: {summary.bestCount} odp.</li>
          <li>Dni z nauką: {summary.days}</li>
          <li>Razem odpowiedzi: {summary.total}</li>
        </ul>
      </div>

      <div className="mt-4">
        <div className="min-w-0">
          {/* Siatka rozciąga się na szerokość karty: większe pola łatwiej trafić palcem. */}
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full max-w-[360px]"
            role="img"
            aria-label={`Kalendarz nauki z ostatnich ${HEAT_WEEKS} tygodni: ${summary.days} dni z nauką, razem ${summary.total} odpowiedzi`}
          >
            {WEEKDAYS.map((name, r) =>
              r % 2 === 0 ? (
                <text key={name} x="0" y={r * (CELL + GAP) + CELL - 3} className="fill-faint text-[9px]">
                  {name}
                </text>
              ) : null,
            )}
            {grid.map((col, c) =>
              col.map((cell, r) => {
                if (!cell) return null
                const [day, count] = cell
                return (
                  <rect
                    key={day}
                    x={LABEL_W + c * (CELL + GAP)}
                    y={r * (CELL + GAP)}
                    width={CELL}
                    height={CELL}
                    rx="3"
                    fill={HEAT[activityShade(count, goal)]}
                    stroke={picked === day ? 'var(--color-brand-900)' : 'none'}
                    strokeWidth="1.5"
                    onClick={() => setPicked(day)}
                    onMouseEnter={() => setPicked(day)}
                  />
                )
              }),
            )}
            {months.map((label, c) =>
              label ? (
                <text
                  key={c}
                  x={LABEL_W + c * (CELL + GAP)}
                  y={7 * (CELL + GAP) + 9}
                  className="fill-faint text-[9px]"
                >
                  {label}
                </text>
              ) : null,
            )}
          </svg>
          <p role="status" className="mt-1 text-xs text-dim">
            {hint ?? `ostatnie ${HEAT_WEEKS} tygodni — dotknij dnia, żeby zobaczyć liczbę odpowiedzi`}
          </p>
        </div>
      </div>

      <p className="mt-2 flex items-center gap-1 text-xs text-faint" aria-hidden>
        mniej
        {HEAT.map((color) => (
          <span key={color} className="inline-block h-3 w-3 rounded-[3px]" style={{ background: color }} />
        ))}
        więcej
      </p>
    </Card>
  )
}

// ---------------------------------------------------------------------------
// Wykres: odpowiedzi dziennie
// ---------------------------------------------------------------------------
function DayBarsChart() {
  const store = useStore()
  const version = store.getVersion()
  const today = todayIso()
  const data = useMemo(() => dayBars(store.activity, today, 30), [store, version, today])
  const [picked, setPicked] = useState<number | null>(null)

  const pitch = 10
  const barW = 7
  const chartH = 90
  const top = 14
  // Margines z lewej i z prawej: podpis daty jest szerszy niż słupek, więc
  // pierwsza i ostatnia data byłyby ucięte na krawędzi rysunku.
  const left = 9
  const width = left + data.bars.length * pitch - (pitch - barW) + left
  const height = top + chartH + 16
  const chosen = picked !== null ? data.bars[picked] : null

  return (
    <>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mt-2 w-full"
        role="img"
        aria-label={`Odpowiedzi dziennie w ostatnich 30 dniach: maksimum ${data.max}, suma ${data.sum}`}
      >
        {data.bars.map((bar, i) => {
          const x = left + i * pitch
          const h = bar.count ? Math.max(2, (bar.count / data.max) * chartH) : 2
          const y = top + chartH - h
          return (
            <g key={bar.day} onClick={() => setPicked(i)} onMouseEnter={() => setPicked(i)}>
              {/* Niewidoczny prostokąt na całą wysokość — cel dotyku. */}
              <rect x={x - 1.5} y="0" width={pitch} height={height} fill="transparent" />
              <rect
                x={x}
                y={y}
                width={barW}
                height={h}
                rx="2"
                fill={
                  bar.count
                    ? picked === i
                      ? 'var(--color-brand-700)'
                      : 'var(--color-brand-500)'
                    : 'var(--color-line-soft)'
                }
              />
              {picked === i && bar.count ? (
                <text x={x + barW / 2} y={y - 3} textAnchor="middle" className="fill-dim text-[8px]">
                  {bar.count}
                </text>
              ) : null}
              {bar.label ? (
                <text
                  x={x + barW / 2}
                  y={top + chartH + 11}
                  textAnchor="middle"
                  className="fill-faint text-[8px]"
                >
                  {bar.label}
                </text>
              ) : null}
            </g>
          )
        })}
      </svg>
      <p role="status" className="mt-1 text-xs text-dim">
        {chosen
          ? heatHint(chosen.day, chosen.count)
          : `Maksimum: ${data.max} odp./dzień · suma: ${data.sum}`}
      </p>
    </>
  )
}

// ---------------------------------------------------------------------------
// Wykres: rozkład interwałów
// ---------------------------------------------------------------------------
function IntervalChart({ buckets }: { buckets: ReadonlyArray<{ label: string; count: number }> }) {
  const max = Math.max(1, ...buckets.map((b) => b.count))
  return (
    <div className="mt-3 grid grid-cols-6 items-end gap-1.5">
      {buckets.map((bucket, i) => (
        <div key={bucket.label} className="flex min-w-0 flex-col items-center gap-1">
          <span className="text-xs tabular-nums text-dim">{bucket.count}</span>
          <div className="flex h-20 w-full items-end">
            <div
              className={`w-full rounded-t-[3px] ${BUCKET_COLORS[i] ?? 'bg-brand-500'}`}
              style={{ height: `${Math.max(bucket.count ? 3 : 0, (bucket.count / max) * 100)}%` }}
            />
          </div>
          <span className="text-center text-[10px] leading-tight text-dim">{bucket.label}</span>
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Kategorie
// ---------------------------------------------------------------------------
function CategoryList({ rows }: { rows: readonly CategoryStat[] }) {
  return (
    <ul className="mt-1 divide-y divide-line-soft">
      {rows.map((row) => {
        const frac = row.total ? row.learned / row.total : 0
        return (
          <li key={row.cat} className="py-2">
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 break-words font-semibold text-ink">{catLabel(row.cat)}</span>
              <span className={`shrink-0 text-sm tabular-nums ${row.learned ? 'text-ok-600' : 'text-dim'}`}>
                opanowane {row.learned} / {row.total}
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-track">
              {frac > 0 ? (
                <div
                  className="h-full rounded-full bg-ok-500"
                  style={{ width: `${Math.max(3, frac * 100)}%` }}
                />
              ) : null}
            </div>
            <div className="mt-1 text-xs text-dim">
              poznane {row.seen} · do powtórki {row.due}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

export function CategoriesScreen() {
  const store = useStore()
  const navigate = useNavigate()
  const version = store.getVersion()
  const today = todayIso()
  const rows = useMemo(
    () => categoryStats(store.words, store.progress, today),
    [store, version, today],
  )
  useKeys({ enter: () => navigate('/statystyki') })

  return (
    <Screen top={<TopBar left={back('/statystyki', 'Statystyki')} title="Kategorie" />}>
      <div className="flex flex-col gap-3">
        <p className="px-1 text-sm text-dim">
          Postęp w kategoriach · {rows.length} {plural(rows.length, 'kategoria', 'kategorie', 'kategorii')}{' '}
          (cała baza, od największej)
        </p>
        <Card className="px-4 py-1">
          <CategoryList rows={rows} />
        </Card>
      </div>
    </Screen>
  )
}

// ---------------------------------------------------------------------------
// Trudne słowa — pełna lista
// ---------------------------------------------------------------------------
export function HardListScreen() {
  const store = useStore()
  const navigate = useNavigate()
  const version = store.getVersion()
  const [pages, setPages] = useState(1)
  useCleanSlate()
  useKeys({ enter: () => navigate('/statystyki') })

  const hard = useMemo(
    () => hardWords(store.words, store.progress, { limit: HARD_LIST_LIMIT }),
    [store, version],
  )
  const shown = hard.slice(0, pages * HARD_PAGE)
  const left = hard.length - shown.length
  const canSpeak = speechAvailable()

  return (
    <Screen
      top={<TopBar left={back('/statystyki', 'Statystyki')} title="Trudne słowa" />}
      footer={
        hard.length > 0 ? (
          <Button
            className="w-full"
            onClick={() => {
              if (store.startHard()) navigate('/sesja')
            }}
          >
            Przećwicz pierwsze {Math.min(HARD_SESSION, hard.length)}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        {hard.length === 0 ? (
          <p className="py-4 text-sm text-dim">Brak słów z błędami.</p>
        ) : (
          <>
            <p className="px-1 text-sm text-dim">
              {hard.length} {plural(hard.length, 'słowo', 'słowa', 'słów')} z błędami · sortowane od
              najczęściej mylonych
            </p>
            <Card className="px-4 py-1">
              <ul className="divide-y divide-line-soft">
                {shown.map((row) => (
                  <li key={row.word.id} className="flex items-center gap-3 py-2">
                    <div className="min-w-0 flex-1">
                      <div lang="en" className="break-words font-semibold text-brand-900">
                        {row.word.en}
                      </div>
                      <div className="break-words text-sm text-ink">{row.word.pl.join(', ')}</div>
                      <div className="mt-0.5 text-xs text-dim">
                        <span className={row.acc < 50 ? 'font-semibold text-bad-500' : ''}>
                          {row.wrong} bł. / {row.correct} popr. ({row.acc}%)
                        </span>{' '}
                        · {catLabel(row.word.cat)} · {row.word.level || DEFAULT_LEVEL}
                      </div>
                    </div>
                    {canSpeak ? (
                      <button
                        type="button"
                        onClick={() => speak(row.word.en, store.settings)}
                        aria-label={`Wymowa: ${row.word.en}`}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface active:bg-brand-50"
                      >
                        🔊
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Card>
            {left > 0 ? (
              <Button kind="ghost" className="self-center" onClick={() => setPages(pages + 1)}>
                Pokaż więcej ({Math.min(HARD_PAGE, left)})
              </Button>
            ) : null}
          </>
        )}
      </div>
    </Screen>
  )
}
