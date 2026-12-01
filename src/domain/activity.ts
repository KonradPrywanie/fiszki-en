/**
 * Dziennik aktywności (data → liczba odpowiedzi) — port `core.py`.
 *
 * W pierwszym etapie aplikacja tylko ZAPISUJE aktywność i pokazuje serię dni;
 * kalendarz cieplny (ekran Statystyk) to kolejny etap. Logika siatki jest już
 * przeniesiona i sprawdzona testami, żeby tamten etap był samym interfejsem.
 */
import { addDays, weekday } from './dates'
import type { Activity } from './types'

export const DEFAULT_DAILY_GOAL = 20

function count(activity: Activity, day: string): number {
  const val = activity.get(day)
  return typeof val === 'number' && Number.isFinite(val) ? Math.trunc(val) : 0
}

/** Dolicza `n` odpowiedzi do dzisiejszego dnia (odpowiednik `App._mark_activity`). */
export function markActivity(activity: Activity, today: string, n = 1): number {
  const next = count(activity, today) + Math.max(1, Math.trunc(n))
  activity.set(today, next)
  return next
}

/** Liczba kolejnych dni z aktywnością, kończąca się dziś lub wczoraj. */
export function currentStreak(activity: Activity, today: string): number {
  let d = today
  if (!activity.has(today)) {
    d = addDays(today, -1)
    if (!activity.has(d)) return 0
  }
  let streak = 0
  while (activity.has(d)) {
    streak++
    d = addDays(d, -1)
  }
  return streak
}

/** Lista [data, liczba odpowiedzi] dla ostatnich `n` dni, od najstarszego. */
export function lastDaysCounts(
  activity: Activity,
  today: string,
  n = 30,
): Array<[day: string, count: number]> {
  const out: Array<[string, number]> = []
  for (let i = n - 1; i >= 0; i--) {
    const d = addDays(today, -i)
    out.push([d, count(activity, d)])
  }
  return out
}

export type GridCell = [day: string, count: number] | null

/**
 * Siatka aktywności: lista tygodni, każdy to 7 pól (poniedziałek…niedziela).
 *
 * Każde pole to [data, liczba odpowiedzi] albo `null` dla dni po dzisiejszym.
 * Ostatnia kolumna kończy się na bieżącym tygodniu.
 */
export function activityGrid(activity: Activity, today: string, weeks = 12): GridCell[][] {
  const end = addDays(today, 6 - weekday(today)) // niedziela tego tygodnia
  const start = addDays(end, -(weeks * 7 - 1))
  const out: GridCell[][] = []
  for (let w = 0; w < weeks; w++) {
    const col: GridCell[] = []
    for (let d = 0; d < 7; d++) {
      const day = addDays(start, w * 7 + d)
      col.push(day > today ? null : [day, count(activity, day)])
    }
    out.push(col)
  }
  return out
}

export interface ActivitySummary {
  today: number
  bestCount: number
  bestDay: string | null
  total: number
  days: number
  streak: number
}

/** Podsumowanie aktywności: dziś, najlepszy dzień, suma, liczba dni nauki. */
export function activitySummary(activity: Activity, today: string, weeks = 12): ActivitySummary {
  const cells: Array<[string, number]> = []
  for (const col of activityGrid(activity, today, weeks)) {
    for (const c of col) if (c) cells.push(c)
  }
  // Jak pythonowe `max(...)`: przy remisie wygrywa pierwszy napotkany dzień.
  let best: [string, number] | null = null
  for (const c of cells) if (best === null || c[1] > best[1]) best = c
  return {
    today: count(activity, today),
    bestCount: best ? best[1] : 0,
    bestDay: best ? best[0] : null,
    total: cells.reduce((sum, c) => sum + c[1], 0),
    days: cells.filter((c) => c[1] > 0).length,
    streak: currentStreak(activity, today),
  }
}

/**
 * Numer odcienia 0–4 dla liczby odpowiedzi w danym dniu.
 *
 * Progi są powiązane z celem dziennym: 0 = brak nauki, 4 = cel osiągnięty.
 */
export function activityShade(n: number, goal: number | null | undefined): 0 | 1 | 2 | 3 | 4 {
  if (n <= 0) return 0
  const g = Math.max(1, Math.trunc(goal || DEFAULT_DAILY_GOAL))
  if (n >= g) return 4
  if (n >= g * 0.6) return 3
  if (n >= g * 0.3) return 2
  return 1
}
