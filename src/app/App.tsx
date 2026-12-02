import { Navigate, Route, Routes } from 'react-router'
import {
  GrammarListScreen,
  GrammarRunScreen,
  TopicScreen,
} from '@/features/grammar/GrammarScreens'
import { HomeScreen } from '@/features/home/HomeScreen'
import {
  PasteTextScreen,
  ReadingListScreen,
  ReadingTextScreen,
} from '@/features/reading/ReadingScreens'
import { SessionScreen } from '@/features/session/SessionScreen'
import { SettingsScreen } from '@/features/settings/SettingsScreen'
import { CategoriesScreen, HardListScreen, StatsScreen } from '@/features/stats/StatsScreens'
import { useStore } from './StoreContext'

export function App() {
  const store = useStore()

  if (store.phase === 'loading') {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 bg-brand-900 text-white">
        <img src="/icon.svg" alt="" className="h-20 w-20 rounded-2xl" />
        <p className="text-sm text-brand-200">Wczytywanie bazy słówek…</p>
      </div>
    )
  }

  if (store.phase === 'error') {
    return (
      <div className="mx-auto flex h-dvh max-w-xl flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-xl font-semibold text-brand-900">Nie udało się wczytać bazy słówek</h1>
        <p className="text-sm text-dim">
          Przy pierwszym uruchomieniu aplikacja musi pobrać bazę z sieci. Potem działa także bez
          połączenia.
        </p>
        <p className="max-w-full break-words rounded-lg bg-surface px-3 py-2 font-mono text-xs text-faint">
          {store.loadError}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-12 rounded-full bg-brand-500 px-6 font-semibold text-white"
        >
          Spróbuj ponownie
        </button>
      </div>
    )
  }

  return (
    <Routes>
      <Route path="/" element={<HomeScreen />} />
      <Route path="/sesja" element={<SessionScreen />} />
      <Route path="/gramatyka" element={<GrammarListScreen />} />
      <Route path="/gramatyka/:topicId" element={<TopicScreen />} />
      <Route path="/gramatyka/:topicId/cwiczenia" element={<GrammarRunScreen />} />
      <Route path="/czytanie" element={<ReadingListScreen />} />
      <Route path="/czytanie/nowy" element={<PasteTextScreen />} />
      <Route path="/czytanie/tekst/:textId" element={<ReadingTextScreen />} />
      <Route path="/statystyki" element={<StatsScreen />} />
      <Route path="/statystyki/trudne" element={<HardListScreen />} />
      <Route path="/statystyki/kategorie" element={<CategoriesScreen />} />
      <Route path="/ustawienia" element={<SettingsScreen />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
