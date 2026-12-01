import { useEffect, useRef } from 'react'

type Handlers = Record<string, (() => void) | undefined | null | false>

/**
 * Skróty klawiaturowe ekranu — te same co w wersji okienkowej (Spacja, strzałki,
 * 1–5, T/L, Z…). Na telefonie nie mają znaczenia; w przeglądarce na komputerze
 * pozwalają przejść sesję bez myszy.
 *
 * Klucze: `e.key` małymi literami (`'enter'`, `' '`, `'arrowleft'`, `'z'`,
 * `'1'`), z przedrostkiem `ctrl+` dla kombinacji z Ctrl.
 *
 * Zwykłe litery wpisywane w pole tekstowe NIE uruchamiają skrótów — inaczej
 * „p” w odpowiedzi odtwarzałoby wymowę. Kombinacje z Ctrl działają wszędzie.
 */
export function useKeys(handlers: Handlers): void {
  const ref = useRef(handlers)
  ref.current = handlers

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.metaKey || event.repeat) return
      const target = event.target instanceof HTMLElement ? event.target : null
      const tag = target?.tagName
      const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
      let key = event.key.toLowerCase()
      if (event.ctrlKey) key = `ctrl+${key}`
      if (inField && !event.ctrlKey) return
      // Enter i spacja na przycisku z fokusem i tak go klikają — bez dublowania.
      if (tag === 'BUTTON' && (key === 'enter' || key === ' ')) return
      const handler = ref.current[key]
      if (handler) {
        event.preventDefault()
        handler()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
