/**
 * Fragment pythonowego `difflib.SequenceMatcher` — tyle, ile potrzebuje
 * sprawdzanie gramatyki: `get_opcodes()` dla dwóch list wyrazów, bez „śmieci”
 * (`isjunk=None`, `autojunk=False`).
 *
 * `core._grammar_match` używa go w zadaniach „popraw błąd”, żeby ustalić,
 * KTÓRE wyrazy poprawnego zdania różnią się od błędnego — w nich literówka nie
 * jest wybaczana. Wynik musi być ten sam co w Pythonie, więc algorytm jest
 * przeniesiony krok po kroku (najdłuższy wspólny blok, potem rekurencyjnie na
 * lewo i prawo od niego), a nie zastąpiony innym diffem: różne algorytmy
 * potrafią inaczej dopasować powtarzające się wyrazy.
 */

type Match = [i: number, j: number, size: number]

export type OpcodeTag = 'replace' | 'delete' | 'insert' | 'equal'
export type Opcode = [tag: OpcodeTag, i1: number, i2: number, j1: number, j2: number]

function findLongestMatch(
  a: readonly string[],
  b: readonly string[],
  b2j: ReadonlyMap<string, number[]>,
  alo: number,
  ahi: number,
  blo: number,
  bhi: number,
): Match {
  let besti = alo
  let bestj = blo
  let bestsize = 0
  // j2len[j] = długość najdłuższego wspólnego ciągu kończącego się na a[i-1] i b[j]
  let j2len = new Map<number, number>()
  for (let i = alo; i < ahi; i++) {
    const newj2len = new Map<number, number>()
    for (const j of b2j.get(a[i] as string) ?? []) {
      if (j < blo) continue
      if (j >= bhi) break
      const k = (j2len.get(j - 1) ?? 0) + 1
      newj2len.set(j, k)
      if (k > bestsize) {
        besti = i - k + 1
        bestj = j - k + 1
        bestsize = k
      }
    }
    j2len = newj2len
  }
  // Rozszerzanie bloku w obie strony. Bez „śmieci” niczego nie zmienia, ale
  // zostaje dla wierności oryginałowi.
  while (besti > alo && bestj > blo && a[besti - 1] === b[bestj - 1]) {
    besti--
    bestj--
    bestsize++
  }
  while (
    besti + bestsize < ahi &&
    bestj + bestsize < bhi &&
    a[besti + bestsize] === b[bestj + bestsize]
  ) {
    bestsize++
  }
  return [besti, bestj, bestsize]
}

function matchingBlocks(a: readonly string[], b: readonly string[]): Match[] {
  const b2j = new Map<string, number[]>()
  b.forEach((elt, j) => {
    const indices = b2j.get(elt)
    if (indices) indices.push(j)
    else b2j.set(elt, [j])
  })

  const queue: Array<[number, number, number, number]> = [[0, a.length, 0, b.length]]
  const blocks: Match[] = []
  while (queue.length) {
    const [alo, ahi, blo, bhi] = queue.pop() as [number, number, number, number]
    const match = findLongestMatch(a, b, b2j, alo, ahi, blo, bhi)
    const [i, j, k] = match
    if (k) {
      blocks.push(match)
      if (alo < i && blo < j) queue.push([alo, i, blo, j])
      if (i + k < ahi && j + k < bhi) queue.push([i + k, ahi, j + k, bhi])
    }
  }
  blocks.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2])

  // Sąsiadujące bloki sklejamy w jeden.
  const out: Match[] = []
  let [i1, j1, k1] = [0, 0, 0]
  for (const [i2, j2, k2] of blocks) {
    if (i1 + k1 === i2 && j1 + k1 === j2) {
      k1 += k2
    } else {
      if (k1) out.push([i1, j1, k1])
      ;[i1, j1, k1] = [i2, j2, k2]
    }
  }
  if (k1) out.push([i1, j1, k1])
  out.push([a.length, b.length, 0])
  return out
}

/** Odpowiednik `SequenceMatcher(None, a, b, autojunk=False).get_opcodes()`. */
export function opcodes(a: readonly string[], b: readonly string[]): Opcode[] {
  const out: Opcode[] = []
  let i = 0
  let j = 0
  for (const [ai, bj, size] of matchingBlocks(a, b)) {
    let tag: OpcodeTag | null = null
    if (i < ai && j < bj) tag = 'replace'
    else if (i < ai) tag = 'delete'
    else if (j < bj) tag = 'insert'
    if (tag) out.push([tag, i, ai, j, bj])
    i = ai + size
    j = bj + size
    if (size) out.push(['equal', ai, i, bj, j])
  }
  return out
}
