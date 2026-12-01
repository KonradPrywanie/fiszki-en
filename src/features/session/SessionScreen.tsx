/**
 * Ekran sesji: pokazuje bieżące zadanie albo podsumowanie.
 *
 * Kolejka zadań żyje w magazynie stanu (`store.session`), a nie w adresie —
 * wejście na `/sesja` bez rozpoczętej sesji (np. po odświeżeniu strony) wraca
 * do menu. Postęp jest wtedy bezpieczny: każda odpowiedź jest zapisywana od
 * razu, a plan dnia wylicza się na nowo z tego, co zostało.
 */
import { useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router'
import { useStore } from '@/app/StoreContext'
import type { View } from '@/app/store'
import { Button, Card } from '@/components/ui'
import { sessionAccuracy } from '@/domain/session'
import { intervalBuckets, poolStats } from '@/domain/stats'
import { todayIso } from '@/lib/clock'
import { planParts } from '@/lib/format'
import { stopSpeaking } from '@/lib/speech'
import { useKeys } from '@/lib/useKeys'
import { SessionFrame } from './parts'
import { FlashcardTask, GapTask, GrammarTask, IntroTask, TypingTask } from './tasks'

export function SessionScreen() {
  const store = useStore()
  const navigate = useNavigate()
  const view = store.view

  useEffect(() => {
    if (!view) navigate('/', { replace: true })
  }, [view, navigate])

  if (!view) return null
  // `key` = numer ekranu: każde zadanie zaczyna z czystym stanem (odsłonięcie,
  // wybrana opcja, wpisany tekst), nawet gdy to samo słowo wraca drugi raz.
  switch (view.type) {
    case 'intro':
      return <IntroTask key={view.seq} view={view} />
    case 'flashcard':
      return <FlashcardTask key={view.seq} view={view} />
    case 'gap':
      return <GapTask key={view.seq} view={view} />
    case 'typing':
      return <TypingTask key={view.seq} view={view} />
    case 'grammar':
      return <GrammarTask key={view.seq} view={view} />
    case 'summary':
      return <SummaryView key={view.seq} view={view} />
  }
}

function SummaryView({ view }: { view: Extract<View, { type: 'summary' }> }) {
  const store = useStore()
  const navigate = useNavigate()
  const session = store.session

  const data = useMemo(() => {
    const today = todayIso()
    // Po sesji z planu dnia: ile jeszcze zostało na dziś.
    const plan = session?.kind === 'plan' ? store.plan() : null
    return {
      stats: poolStats(store.pool, store.progress, today),
      buckets: intervalBuckets(store.pool, store.progress),
      plan: plan && {
        done: plan.done,
        more: planParts(plan.reviews.length, plan.new.length),
      },
    }
    // Liczone raz dla tego ekranu podsumowania.
  }, [store, session])

  const home = () => {
    stopSpeaking()
    store.endSession()
    navigate('/')
  }
  const more = data.plan && !data.plan.done ? data.plan.more : null
  const continuePlan = () => {
    if (!store.startPlan()) home()
  }
  useKeys({ enter: more ? continuePlan : home })

  if (!session) return null
  const pct = sessionAccuracy(session)
  const missed = session.missed.length
  const maxCount = Math.max(1, ...data.buckets.map((b) => b.count))

  return (
    <SessionFrame
      view={view}
      subtitle=""
      footer={
        <div className="flex flex-col gap-2">
          {more ? (
            <>
              <Button className="w-full" onClick={continuePlan}>
                Dalej z planem
              </Button>
              <Button kind="ghost" className="w-full" onClick={home}>
                Powrót do menu
              </Button>
            </>
          ) : (
            <Button className="w-full" onClick={home}>
              Powrót do menu
            </Button>
          )}
          {missed > 0 ? (
            <Button kind="bad" className="w-full" onClick={() => store.practiceMissed()}>
              Przećwicz błędy ({missed})
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="flex flex-col items-center gap-2 pt-2 text-center">
        <Donut pct={pct} />
        <h1 className="mt-2 text-2xl font-semibold text-brand-900">Koniec sesji</h1>
        <p className="text-[15px] text-dim">
          Poprawne odpowiedzi: {session.correctCount} / {session.answeredCount}
        </p>
        <p className="text-[15px] text-dim">
          Opanowane w wyborze: {data.stats.learned} / {data.stats.total}
        </p>
        {data.plan?.done ? (
          <p className="mt-1 font-semibold text-ok-600">✓ Plan na dziś wykonany</p>
        ) : more ? (
          <p className="mt-1 text-[15px] text-dim">W planie na dziś zostało: {more}</p>
        ) : null}
      </div>

      <Card className="px-4 py-4">
        <h2 className="mb-3 text-sm font-semibold text-ink">
          Rozkład według interwału powtórki (SM-2)
        </h2>
        <div className="flex flex-col gap-2">
          {data.buckets.map((bucket) => (
            <div key={bucket.label} className="flex items-center gap-2 text-sm">
              <span className="w-20 shrink-0 text-dim">{bucket.label}</span>
              <span className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-track">
                <span
                  className="block h-full rounded-full bg-brand-400"
                  style={{ width: `${(100 * bucket.count) / maxCount}%` }}
                />
              </span>
              <span className="w-12 shrink-0 text-right tabular-nums text-ink">{bucket.count}</span>
            </div>
          ))}
        </div>
      </Card>
    </SessionFrame>
  )
}

/** Pierścień ze skutecznością sesji. */
function Donut({ pct }: { pct: number }) {
  const radius = 54
  const circumference = 2 * Math.PI * radius
  return (
    <svg viewBox="0 0 140 140" className="h-36 w-36" role="img" aria-label={`Skuteczność ${pct}%`}>
      <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--color-track)" strokeWidth="14" />
      {pct > 0 ? (
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke="var(--color-brand-500)"
          strokeWidth="14"
          strokeLinecap="butt"
          strokeDasharray={`${(pct / 100) * circumference} ${circumference}`}
          transform="rotate(-90 70 70)"
        />
      ) : null}
      <text x="70" y="70" textAnchor="middle" className="fill-brand-900 text-[30px] font-semibold">
        {pct}%
      </text>
      <text x="70" y="92" textAnchor="middle" className="fill-dim text-[11px]">
        skuteczność
      </text>
    </svg>
  )
}
