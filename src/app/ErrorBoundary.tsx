import { Component, type ErrorInfo, type ReactNode } from 'react'

interface State {
  error: Error | null
}

/**
 * Granica błędu: wyjątek w rysowaniu ekranu nie może zostawić białej strony
 * bez wyjścia. Postęp jest zapisywany po każdej odpowiedzi, więc ponowne
 * wczytanie aplikacji niczego nie gubi — i to mówimy użytkownikowi.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Błąd interfejsu', error, info.componentStack)
  }

  render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="mx-auto flex h-dvh max-w-xl flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-xl font-semibold text-brand-900">Coś poszło nie tak</h1>
        <p className="text-sm text-dim">
          Aplikacja natrafiła na błąd i nie może pokazać tego ekranu. Twój postęp jest zapisywany
          po każdej odpowiedzi, więc nic nie przepadło.
        </p>
        <p className="max-w-full break-words rounded-lg bg-surface px-3 py-2 font-mono text-xs text-faint">
          {error.message}
        </p>
        <button
          type="button"
          onClick={() => window.location.assign('/')}
          className="min-h-12 rounded-full bg-brand-500 px-6 font-semibold text-white"
        >
          Wczytaj aplikację ponownie
        </button>
      </div>
    )
  }
}
