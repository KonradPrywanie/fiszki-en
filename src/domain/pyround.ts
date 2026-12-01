/**
 * Arytmetyka zgodna z Pythonem.
 *
 * `core.py` liczy interwały przez `int(round(x))`, a współczynnik łatwości
 * przez `round(ef, 3)`. Python zaokrągla „połówki” do liczby PARZYSTEJ
 * (round half to even), JavaScript — w górę: `Math.round(2.5)` daje 3,
 * a pythonowe `round(2.5)` daje 2. To nie jest kosmetyka: dla interwału 1
 * i EF 2,5 wychodzi 2,5 dnia, więc te same odpowiedzi dawałyby w przeglądarce
 * inny termin powtórki niż w wersji okienkowej (3 dni zamiast 2).
 */

/** Pythonowe `round(x)` bez liczby miejsc: połówki do parzystej. */
export function pyRound(x: number): number {
  const floor = Math.floor(x)
  const diff = x - floor // dokładne dla liczb zmiennoprzecinkowych
  if (diff < 0.5) return floor
  if (diff > 0.5) return floor + 1
  return floor % 2 === 0 ? floor : floor + 1
}

/**
 * Pythonowe `round(x, digits)`.
 *
 * Oba języki zaokrąglają tu DOKŁADNĄ wartość liczby binarnej, a różnią się
 * tylko przy idealnej połówce (np. 2.0625 → 3 miejsca): `toFixed` bierze
 * większą, Python — parzystą. Połówkę rozpoznajemy po rozwinięciu dziesiętnym:
 * za ostatnią zachowaną cyfrą stoi wtedy „5” i same zera.
 */
export function pyRoundTo(x: number, digits: number): number {
  if (!Number.isFinite(x)) return x
  const EXTRA = 24 // dość, by odróżnić połówkę od sąsiedniej liczby binarnej
  const sign = x < 0 ? -1 : 1
  const long = Math.abs(x).toFixed(digits + EXTRA)
  const cut = long.length - EXTRA
  const tail = long.slice(cut)
  if (/^50*$/.test(tail)) {
    const kept = long.slice(0, cut)
    const lastDigit = Number(kept[kept.length - 1])
    const down = Number(kept)
    if (lastDigit % 2 === 0) return sign * down
    return sign * Number((down + 10 ** -digits).toFixed(digits))
  }
  return Number(x.toFixed(digits))
}

/**
 * Pythonowe `int(v)` dla wartości z pliku postępu: liczba → obcięcie części
 * ułamkowej, napis z liczbą całkowitą → liczba; wszystko inne → `fallback`.
 * (Python rzuciłby wyjątek; przeglądarka ma przeżyć uszkodzony wpis.)
 */
export function pyInt(v: unknown, fallback = 0): number {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.trunc(v) : fallback
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'string' && /^\s*[+-]?\d+\s*$/.test(v)) return Number(v)
  return fallback
}

/** Pythonowe `float(v)` z wartością domyślną dla śmieci. */
export function pyFloat(v: unknown, fallback: number): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    return Number.isFinite(n) ? n : fallback
  }
  return fallback
}

/** Pythonowe dzielenie całkowite `a // b` (w dół, także dla ujemnych). */
export function floorDiv(a: number, b: number): number {
  return Math.floor(a / b)
}
