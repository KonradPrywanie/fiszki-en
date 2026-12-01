import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react'
import type { AppStore } from './store'

const StoreContext = createContext<AppStore | null>(null)

export function StoreProvider({ store, children }: { store: AppStore; children: ReactNode }) {
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
}

/**
 * Magazyn stanu aplikacji. Komponent, który go używa, odrysowuje się po każdej
 * zmianie (odpowiedź, ustawienie, nowy ekran sesji).
 */
export function useStore(): AppStore {
  const store = useContext(StoreContext)
  if (!store) throw new Error('Brak StoreProvider')
  useSyncExternalStore(store.subscribe, store.getVersion)
  return store
}
