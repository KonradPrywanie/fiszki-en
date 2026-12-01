// `defineConfig` z 'vitest/config', nie z 'vite' — tylko ten wariant
// zna sekcję `test`.
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { readFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

const pkg = JSON.parse(
  readFileSync(fileURLToPath(new URL('./package.json', import.meta.url)), 'utf8'),
) as { version: string }

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // Numer wersji z package.json, pokazywany na dole ekranu Ustawień.
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Ikony z `public/` łapie `globPatterns` niżej; dopisanie ich drugi raz
      // (`includeAssets`, ikony z manifestu) dublowało wpisy w precache.
      includeManifestIcons: false,
      manifest: {
        name: 'Fiszki EN',
        short_name: 'Fiszki EN',
        description: 'Nauka angielskiego A2–C1: fiszki, luki i wpisywanie z powtórkami SM-2',
        lang: 'pl',
        theme_color: '#1b2050',
        background_color: '#f3f5f8',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // App-shell offline-first. Postęp żyje w IndexedDB, więc service worker
        // cache'uje tylko statyki — nie ma tu nic do zsynchronizowania.
        //
        // Z danych do precache trafia WYŁĄCZNIE to, czego potrzebuje nauka
        // słówek: baza haseł i lista wyrazów z gramatyki dla słownika znanych
        // form. Gramatyka i czytanki (razem ok. 600 kB) nie są pobierane przy
        // pierwszym wejściu — patrz `runtimeCaching` niżej.
        globPatterns: [
          '**/*.{js,css,html,svg,png,woff2}',
          'data/words.json',
          'data/lexicon-grammar.json',
        ],
        // Baza słówek ma ok. 1,5 MB; domyślny limit precache to 2 MiB.
        // Zapas, żeby kolejna partia haseł nie wypadła po cichu z trybu offline.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: '/index.html',
        runtimeCaching: [
          {
            // Gramatyka i czytanki: pobierane dopiero, gdy ekran o nie poprosi,
            // i od tej chwili dostępne offline. Świeża wersja dociąga się w tle.
            urlPattern: /\/data\/(?:grammar|texts)\.json$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'fiszki-dane-leniwe' },
          },
        ],
      },
    }),
  ],
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    setupFiles: ['src/test/setup.ts'],
    // Testy na całej bazie (5744 hasła, porównania każdy z każdym) trwają
    // po kilka sekund — domyślne 5 s bywa za mało na wolniejszej maszynie.
    testTimeout: 60_000,
  },
})
