/**
 * Moduł „Gramatyka” — odpowiedniki `show_grammar`, `show_topic`,
 * `start_grammar` i `show_grammar_summary` z `app.py`:
 *
 *   /gramatyka                      lista tematów w grupach
 *   /gramatyka/:topicId             karta tematu: kiedy używamy, budowa, typowe błędy
 *   /gramatyka/:topicId/cwiczenia   sesja z tematu i jej podsumowanie
 *
 * Ćwiczenia gramatyczne są pobierane dopiero przy pierwszym wejściu tutaj
 * (albo po wybraniu trybu „Wszystko + gramatyka”); potem działają bez sieci.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'
import { useStore } from '@/app/StoreContext'
import type { RunView } from '@/app/store'
import { Button, Card, Notice, Screen, TopBar } from '@/components/ui'
import {
  diffCounts,
  fullSentence,
  grammarRunAccuracy,
  grammarTotals,
  groupTopics,
  topicStats,
  type Topic,
} from '@/domain/grammar'
import { TaskFrame } from '@/features/session/parts'
import { todayIso } from '@/lib/clock'
import { speak, speechAvailable, stopSpeaking } from '@/lib/speech'
import { useKeys } from '@/lib/useKeys'
import { GrammarExercise } from './GrammarExercise'

const BACK_LINK =
  'flex min-h-10 shrink-0 items-center rounded-full border border-white/25 px-4 text-sm font-semibold'

/**
 * Tematy gramatyczne; przy pierwszym użyciu zleca ich pobranie. Zwraca `null`,
 * dopóki nie są gotowe — wtedy ekran pokazuje `GrammarGate`.
 */
function useTopics(): Topic[] | null {
  const store = useStore()
  useEffect(() => {
    void store.ensureGrammar()
  }, [store])
  return store.grammar
}

/** Ekran zastępczy, gdy ćwiczenia jeszcze się pobierają albo pobranie się nie udało. */
function GrammarGate({ title, back }: { title: string; back: ReactNode }) {
  const store = useStore()
  const failed = store.grammarStatus === 'error'
  return (
    <Screen top={<TopBar left={back} title={title} />}>
      {failed ? (
        <Notice tone="warn">
          Nie udało się pobrać ćwiczeń gramatycznych. Przy pierwszym wejściu potrzebne jest
          połączenie z siecią — potem gramatyka działa także bez niego.
          <button
            type="button"
            onClick={() => void store.ensureGrammar()}
            className="mt-2 block min-h-10 rounded-full border border-line bg-surface px-4 text-sm font-semibold text-brand-700"
          >
            Spróbuj ponownie
          </button>
        </Notice>
      ) : (
        <p className="py-8 text-center text-sm text-dim">Pobieram ćwiczenia gramatyczne…</p>
      )}
    </Screen>
  )
}

// ---------------------------------------------------------------------------
// Lista tematów
// ---------------------------------------------------------------------------
export function GrammarListScreen() {
  const store = useStore()
  const topics = useTopics()
  const version = store.getVersion()
  const today = todayIso()
  const back = (
    <Link to="/" className={BACK_LINK}>
      ‹ Menu
    </Link>
  )

  useEffect(() => {
    if (store.grammarRun) store.endRun()
  }, [store])

  const data = useMemo(() => {
    if (!topics) return null
    return {
      totals: grammarTotals(topics, store.grammarProgress, today),
      groups: groupTopics(topics).map(
        ([name, list]) =>
          [name, list.map((t) => ({ topic: t, st: topicStats(t, store.grammarProgress, today) }))] as const,
      ),
    }
    // `version` zmienia się po każdej odpowiedzi.
  }, [topics, store, version, today])

  if (!topics || !data) return <GrammarGate title="Gramatyka" back={back} />
  const { totals } = data

  return (
    <Screen top={<TopBar left={back} title="Gramatyka" />}>
      <div className="flex flex-col gap-3">
        <p className="px-1 text-sm text-dim">
          {totals.topics} tematów · {totals.total} zadań · opanowane {totals.learned} · do
          powtórki {totals.due}
        </p>
        {data.groups.map(([name, rows]) => (
          <Card key={name} className="px-4 py-3">
            <h2 className="mb-1 font-semibold text-brand-900">{name}</h2>
            <ul className="divide-y divide-line-soft">
              {rows.map(({ topic, st }) => {
                const info = [`${st.learned}/${st.total} opanowane`]
                if (st.correct || st.wrong) info.push(`${st.accuracy}% trafień`)
                if (st.due) info.push(`${st.due} do powtórki`)
                const frac = st.total ? st.learned / st.total : 0
                return (
                  <li key={topic.id}>
                    <Link
                      to={`/gramatyka/${topic.id}`}
                      className="flex min-h-14 items-center gap-3 py-2 active:bg-brand-50"
                    >
                      <span className="w-9 shrink-0 rounded-full bg-brand-100 py-0.5 text-center text-[11px] font-bold text-brand-800">
                        {topic.level}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold leading-snug text-ink">{topic.title}</span>
                        <span className="mt-1 flex items-center gap-2">
                          <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-line-soft">
                            <span
                              className="block h-full rounded-full bg-ok-500"
                              style={{ width: `${Math.round(frac * 100)}%` }}
                            />
                          </span>
                          <span className="text-xs text-dim">{info.join(' · ')}</span>
                        </span>
                      </span>
                      <span aria-hidden className="shrink-0 text-xl text-faint">
                        ›
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </Card>
        ))}
      </div>
    </Screen>
  )
}

// ---------------------------------------------------------------------------
// Karta tematu
// ---------------------------------------------------------------------------
export function TopicScreen() {
  const store = useStore()
  const navigate = useNavigate()
  const { topicId = '' } = useParams()
  const topics = useTopics()
  const [notice, setNotice] = useState<string | null>(null)
  const version = store.getVersion()
  const today = todayIso()
  const back = (
    <Link to="/gramatyka" className={BACK_LINK}>
      ‹ Gramatyka
    </Link>
  )

  useEffect(() => {
    if (store.grammarRun) store.endRun()
  }, [store])

  const topic = topics?.find((t) => t.id === topicId) ?? null
  const st = useMemo(
    () => (topic ? topicStats(topic, store.grammarProgress, today) : null),
    // `version` zmienia się po każdej odpowiedzi.
    [topic, store, version, today],
  )

  const start = (onlyDue: boolean) => {
    if (store.startTopic(topicId, onlyDue)) navigate(`/gramatyka/${topicId}/cwiczenia`)
    else setNotice('Nie ma teraz zadań do powtórki w tym temacie.')
  }
  useKeys({ enter: topic ? () => start(false) : null })

  if (!topics) return <GrammarGate title="Gramatyka" back={back} />
  if (!topic || !st) return <Navigate to="/gramatyka" replace />

  const dc = diffCounts(topic)
  const count = Math.min(store.settings.session_len, st.total)
  const canSpeak = speechAvailable()

  return (
    <Screen
      // Tytuł tematu stoi w treści, w całości — w pasku byłby ucinany
      // („Modalne przeszłe: must have / should have / could have”).
      top={<TopBar left={back} title="Temat" />}
      footer={
        <div className="flex flex-col gap-2">
          <Button className="w-full" onClick={() => start(false)}>
            Ćwicz ({count} zadań)
          </Button>
          {st.due > 0 ? (
            <Button kind="ghost" className="w-full" onClick={() => start(true)}>
              Powtórka tematu ({st.due})
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="px-1">
          <h1 className="text-xl font-semibold leading-snug text-brand-900">{topic.title}</h1>
          <p className="mt-1 text-sm text-dim">
            {topic.group} · {topic.level} · {st.learned}/{st.total} opanowane · {st.accuracy}% trafień
          </p>
        </div>
        {notice ? <Notice onClose={() => setNotice(null)}>{notice}</Notice> : null}

        <Card className="px-4 py-3">
          <h2 className="font-semibold text-ink">Kiedy używamy</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-ink">{topic.summary}</p>
        </Card>

        <Card className="px-4 py-3">
          <h2 className="font-semibold text-ink">Budowa</h2>
          <ul className="mt-1 divide-y divide-line-soft">
            {(topic.forms ?? []).map((form, i) => {
              const [label = '', pattern = '', example = ''] = form
              return (
                <li key={i} className="py-3">
                  <div className="text-xs uppercase tracking-wide text-faint">{label}</div>
                  <div className="mt-1 font-semibold leading-snug text-brand-700">{pattern}</div>
                  {example ? (
                    <div className="mt-1 flex items-start gap-2">
                      <p lang="en" className="min-w-0 flex-1 text-[15px] italic leading-relaxed text-ink">
                        {example}
                      </p>
                      {canSpeak ? (
                        <button
                          type="button"
                          onClick={() => speak(example, store.settings)}
                          aria-label={`Odsłuchaj przykład: ${label}`}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-line bg-surface active:bg-brand-50"
                        >
                          🔊
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              )
            })}
          </ul>
        </Card>

        {(topic.pitfalls ?? []).length > 0 ? (
          <Card className="px-4 py-3">
            <h2 className="font-semibold text-bad-500">Uważaj na to</h2>
            <ul className="mt-2 flex flex-col gap-2">
              {(topic.pitfalls ?? []).map((pitfall, i) => (
                <li key={i} className="flex gap-2 text-[15px] leading-relaxed text-ink">
                  <span aria-hidden className="text-bad-500">
                    •
                  </span>
                  <span className="min-w-0">{pitfall}</span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}

        <p className="px-1 text-sm text-dim">
          Zadania: {st.total} łącznie · łatwe {dc.easy} · średnie {dc.medium} · trudne {dc.hard}{' '}
          (sesja układana od łatwych)
        </p>
      </div>
    </Screen>
  )
}

// ---------------------------------------------------------------------------
// Sesja z tematu i podsumowanie
// ---------------------------------------------------------------------------
export function GrammarRunScreen() {
  const store = useStore()
  const { topicId = '' } = useParams()
  const view = store.runView
  // Bez rozpoczętej sesji (np. po odświeżeniu strony) wracamy na kartę tematu.
  // Odpowiedzi są już zapisane — każda trafia do bazy od razu.
  if (!view) return <Navigate to={`/gramatyka/${topicId}`} replace />
  return view.type === 'exercise' ? (
    <RunExercise key={view.seq} view={view} />
  ) : (
    <RunSummary key={view.seq} view={view} />
  )
}

function useRunExit(topicId: string): () => void {
  const store = useStore()
  const navigate = useNavigate()
  return () => {
    stopSpeaking()
    store.endRun()
    navigate(`/gramatyka/${topicId}`)
  }
}

function RunExercise({ view }: { view: Extract<RunView, { type: 'exercise' }> }) {
  const store = useStore()
  const exit = useRunExit(view.topic.id)
  return (
    <GrammarExercise
      ex={view.ex}
      options={view.options}
      onAnswer={(given) => store.answerRun(given)}
      onNext={() => store.advanceRun()}
      frame={({ kind, badge, footer, body }) => (
        <TaskFrame
          exitLabel="‹ Temat"
          onExit={exit}
          counters={`Zadanie ${view.taskNo} / ${view.taskCount} · Wynik ${view.correct} / ${view.answered}`}
          subtitle={`${view.topic.title} · ${kind}`}
          badge={badge}
          footer={footer}
        >
          {body}
        </TaskFrame>
      )}
    />
  )
}

function RunSummary({ view }: { view: Extract<RunView, { type: 'summary' }> }) {
  const store = useStore()
  const navigate = useNavigate()
  const exit = useRunExit(view.topic.id)
  const run = store.grammarRun
  useKeys({ enter: exit })
  if (!run) return null
  const total = run.items.length
  const missed = run.missed

  return (
    <TaskFrame
      exitLabel="‹ Temat"
      onExit={exit}
      counters={null}
      subtitle=""
      footer={
        <div className="flex flex-col gap-2">
          <Button className="w-full" onClick={exit}>
            Wróć do tematu
          </Button>
          {missed.length > 0 ? (
            <Button kind="bad" className="w-full" onClick={() => store.practiceRunMissed()}>
              Przećwicz błędy ({missed.length})
            </Button>
          ) : null}
          <Button
            kind="ghost"
            className="w-full"
            onClick={() => {
              stopSpeaking()
              store.endRun()
              navigate('/gramatyka')
            }}
          >
            Lista tematów
          </Button>
        </div>
      }
    >
      <div className="px-1 pt-2">
        <h1 className="text-2xl font-semibold text-brand-900">Koniec ćwiczeń</h1>
        <p className="mt-2 text-[15px] text-dim">
          {view.topic.title} · {run.correct} / {total} poprawnych ({grammarRunAccuracy(run)}%)
        </p>
      </div>
      {missed.length > 0 ? (
        <Card className="px-4 py-3">
          <h2 className="font-semibold text-ink">Do przemyślenia</h2>
          <ul className="mt-2 flex flex-col gap-3">
            {missed.map((ex) => (
              <li key={ex.id}>
                <p lang="en" className="font-semibold leading-snug text-ink">
                  {fullSentence(ex)}
                </p>
                {ex.why ? <p className="mt-1 text-sm leading-relaxed text-dim">{ex.why}</p> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </TaskFrame>
  )
}
