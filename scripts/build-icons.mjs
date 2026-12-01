/**
 * Generuje ikony PWA z ikony wersji okienkowej (assets/icon-source.svg).
 *
 * Uruchomienie (jednorazowo — ikony są w repozytorium, a zmieniają się rzadko):
 *
 *   npm i --no-save sharp
 *   node scripts/build-icons.mjs
 *
 * `sharp` celowo NIE jest w package.json: to ciężka binarka potrzebna tylko
 * do tego skryptu, a każda zależność z binarkami to ryzyko dla `npm ci`
 * na Renderze.
 *
 * Wynik w `public/`:
 *   icon.svg               – kopia źródła (favicon, ekran wczytywania)
 *   icon-192.png, -512.png – kafelek z zaokrąglonymi rogami (purpose: any)
 *   icon-maskable-512.png  – pełny kwadrat bez zaokrągleń; system sam przycina
 *                            kształt, a znak (60% kafelka) mieści się w strefie
 *                            bezpiecznej 80%
 *   apple-touch-icon.png   – 180 px, pełny kwadrat: iOS sam zaokrągla rogi,
 *                            a przezroczystość zamienia na czerń
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import sharp from 'sharp'

const SRC = process.env.FISZKI_SRC ?? 'C:\\AI\\Angielski'
const source = path.join(SRC, 'assets', 'icon-source.svg')
const out = fileURLToPath(new URL('../public/', import.meta.url))

const rounded = await readFile(source, 'utf8')
const square = rounded.replace(/\srx="[^"]*"\sry="[^"]*"/, '')
if (square === rounded) throw new Error('Nie znaleziono zaokrąglenia kafelka w icon-source.svg')

async function png(svg, size, name) {
  // density: SVG ma 256 px; renderujemy od razu w docelowej rozdzielczości.
  const buffer = await sharp(Buffer.from(svg), { density: (72 * size) / 256 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toBuffer()
  await writeFile(path.join(out, name), buffer)
  console.log(`  ${name.padEnd(24)} ${buffer.length} B`)
}

await mkdir(out, { recursive: true })
await writeFile(path.join(out, 'icon.svg'), rounded)
console.log(`Źródło: ${source}`)
console.log('  icon.svg')
await png(rounded, 192, 'icon-192.png')
await png(rounded, 512, 'icon-512.png')
await png(square, 512, 'icon-maskable-512.png')
await png(square, 180, 'apple-touch-icon.png')
