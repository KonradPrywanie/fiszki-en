/**
 * Trwałość danych w PWA.
 *
 * Safari usuwa dane witryn nieużywanych 7 dni. Instalacja na ekran główny to
 * wyłącza, ale nie polegamy na tym: prosimy o trwały magazyn.
 *
 * To NIE jest substytut kopii. Dane tylko na urządzeniu oznaczają, że zgubiony
 * telefon = utrata postępu. „Zapisz kopię” w Ustawieniach jest jedynym realnym
 * zabezpieczeniem.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  if (!('storage' in navigator) || typeof navigator.storage.persist !== 'function') return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}
