/**
 * Pobieranie i wczytywanie plików w przeglądarce.
 *
 * Wydzielone z logiki kopii, bo dotyka DOM — dzięki temu `domain/transfer.ts`
 * da się testować w Node bez atrapy przeglądarki.
 */
export function downloadJson(fileName: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  })
  const url = URL.createObjectURL(blob)
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    anchor.rel = 'noopener'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
  } finally {
    // Zwolnienie od razu jest bezpieczne — kliknięcie już przechwyciło URL.
    URL.revokeObjectURL(url)
  }
}

/** Wczytuje plik wskazany przez użytkownika jako tekst. */
export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('Nie udało się odczytać pliku.'))
    reader.readAsText(file)
  })
}
