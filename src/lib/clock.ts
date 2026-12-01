/**
 * Zegar aplikacji. Jedyne miejsce, które pyta o bieżącą datę — logika
 * w `domain/` dostaje „dziś” jako parametr.
 */
import { isoFromLocalDate } from '@/domain/dates'

/** Dzisiejszy dzień w strefie użytkownika, `RRRR-MM-DD`. */
export function todayIso(): string {
  return isoFromLocalDate(new Date())
}
