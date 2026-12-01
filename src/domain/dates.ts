/**
 * Daty jako napisy `RRRR-MM-DD` — tak jak w `progress.json`.
 *
 * `core.py` używa `datetime.date`: dni kalendarzowe bez godzin i stref.
 * `Date` w JavaScripcie to chwila w czasie, więc dodawanie dni przez czas
 * lokalny potyka się na zmianie czasu (doba ma wtedy 23 albo 25 godzin).
 * Dlatego całą arytmetykę robimy w UTC, a „dziś” użytkownika zamieniamy na
 * napis w jednym miejscu (`isoFromLocalDate`), poza logiką.
 */

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const MS_PER_DAY = 86_400_000

/** Liczba dni od epoki dla poprawnej daty ISO albo `null`. */
function dayNumber(iso: unknown): number | null {
  if (typeof iso !== 'string') return null
  const m = ISO_RE.exec(iso)
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  // Jak `date.fromisoformat`: lata 1–9999, a data musi istnieć w kalendarzu
  // (30 lutego to błąd, nie 2 marca).
  if (year < 1 || month < 1 || month > 12 || day < 1) return null
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day) // setUTCFullYear nie przesuwa lat 0–99
  date.setUTCHours(0, 0, 0, 0)
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null
  }
  return Math.round(date.getTime() / MS_PER_DAY)
}

function fromDayNumber(n: number): string {
  const date = new Date(n * MS_PER_DAY)
  const y = String(date.getUTCFullYear()).padStart(4, '0')
  const m = String(date.getUTCMonth() + 1).padStart(2, '0')
  const d = String(date.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/** Czy napis jest poprawną datą `RRRR-MM-DD` (jak `date.fromisoformat`). */
export function isIsoDate(iso: unknown): iso is string {
  return dayNumber(iso) !== null
}

/** Data przesunięta o `days` dni (ujemne — wstecz). */
export function addDays(iso: string, days: number): string {
  const n = dayNumber(iso)
  if (n === null) throw new Error(`Niepoprawna data: ${String(iso)}`)
  return fromDayNumber(n + days)
}

/** Ile dni minęło od `from` do `to` (ujemne, gdy `from` jest później). */
export function daysBetween(from: string, to: string): number {
  const a = dayNumber(from)
  const b = dayNumber(to)
  if (a === null || b === null) throw new Error(`Niepoprawna data: ${from} / ${to}`)
  return b - a
}

/** Odpowiednik `core.days_since`: brak daty lub data uszkodzona = „bardzo dawno”. */
export function daysSince(dateIso: unknown, today: string): number {
  if (!dateIso) return 10 ** 6
  const a = dayNumber(dateIso)
  const b = dayNumber(today)
  if (a === null || b === null) return 10 ** 6
  return b - a
}

/** Dzień tygodnia jak pythonowe `date.weekday()`: 0 = poniedziałek … 6 = niedziela. */
export function weekday(iso: string): number {
  const n = dayNumber(iso)
  if (n === null) throw new Error(`Niepoprawna data: ${String(iso)}`)
  // 1970-01-01 (dzień 0) był czwartkiem, czyli weekday = 3.
  return (((n + 3) % 7) + 7) % 7
}

/**
 * Lokalny dzień kalendarzowy podanej chwili. „Dziś” liczy się w strefie
 * użytkownika — tak samo jak `datetime.date.today()`.
 */
export function isoFromLocalDate(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0')
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}
