import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import { App } from './app/App'
import { ErrorBoundary } from './app/ErrorBoundary'
import { StoreProvider } from './app/StoreContext'
import { AppStore } from './app/store'
import { db } from './db/db'
import { requestPersistentStorage } from './db/persist'
import { todayIso } from './lib/clock'
import { installSpeechUnlock, speechAvailable } from './lib/speech'
import './styles.css'

async function fetchJson(url: string): Promise<unknown> {
  let response: Response
  try {
    response = await fetch(url)
  } catch {
    throw new Error(`Brak połączenia z siecią (nie udało się pobrać ${url}).`)
  }
  if (!response.ok) throw new Error(`Serwer odpowiedział ${response.status} dla ${url}.`)
  return response.json()
}

// Jedyne miejsce, w którym aplikacja sięga po zegar i losowość — logika
// w `domain/` dostaje je stąd.
const store = new AppStore({
  db,
  rng: Math.random,
  today: todayIso,
  fetchJson,
  canSpeak: speechAvailable,
})
void store.init()

// Aplikacja zostawiona na noc: po powrocie „dziś” jest już innym dniem,
// więc plan dnia i liczniki trzeba policzyć od nowa.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') store.refresh()
})

// iPhone pozwala czytać na głos dopiero po dotknięciu ekranu — pierwsze
// dotknięcie odblokowuje wymowę na resztę wizyty (patrz `lib/speech.ts`).
installSpeechUnlock()

// Prosimy o trwały magazyn od razu — im wcześniej, tym większa szansa,
// że przeglądarka zgodzi się bez pytania użytkownika.
void requestPersistentStorage().catch(() => false)

const rootEl = document.getElementById('root')
if (!rootEl) throw new Error('Brak elementu #root')

createRoot(rootEl).render(
  <StrictMode>
    {/* Granica NA ZEWNĄTRZ routera: błąd w rysowaniu ekranu nie może
        zostawić białej strony bez wyjścia — patrz `ErrorBoundary`. */}
    <ErrorBoundary>
      <StoreProvider store={store}>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </StoreProvider>
    </ErrorBoundary>
  </StrictMode>,
)
