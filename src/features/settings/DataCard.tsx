/**
 * Karta „Dane”: kopia postępu do pliku i wczytanie pliku.
 *
 * Postęp żyje tylko w tej przeglądarce — telefon i komputer nie widzą nawzajem
 * swojego. Plik jest jedyną drogą między urządzeniami i jedynym
 * zabezpieczeniem przed utratą telefonu. Ten sam przycisk wczytuje też pliki
 * danych wersji okienkowej: `progress.json`, `grammar_progress.json`,
 * `activity.json`, `texts_progress.json` i `user_texts.json`.
 */
import { useMemo, useRef, useState, type ChangeEvent } from 'react'
import { useStore } from '@/app/StoreContext'
import type { ImportStrategy } from '@/app/store'
import { Button, Card, Notice } from '@/components/ui'
import { ImportError, parseImportFile, type ImportPayload } from '@/domain/transfer'
import { todayIso } from '@/lib/clock'
import { downloadJson, readFileAsText } from '@/lib/download'
import { plural } from '@/lib/format'

const KIND_LABEL: Record<ImportPayload['kind'], string> = {
  backup: 'kopia postępu z aplikacji przeglądarkowej',
  'desktop-progress': 'progress.json z wersji okienkowej',
  'desktop-grammar': 'grammar_progress.json (postęp gramatyki) z wersji okienkowej',
  'desktop-activity': 'activity.json (dziennik aktywności) z wersji okienkowej',
  'desktop-texts': 'texts_progress.json (wyniki czytanek) z wersji okienkowej',
  'desktop-user-texts': 'user_texts.json (własne teksty do czytania) z wersji okienkowej',
}

const words = (n: number) => `${n} ${plural(n, 'słowo', 'słowa', 'słów')}`
const textsCount = (n: number) => `${n} ${plural(n, 'tekst', 'teksty', 'tekstów')}`
/** `2026-03-16` → `16.03.2026` */
const plDate = (iso: string) => iso.split('-').reverse().join('.')

export function DataCard() {
  const store = useStore()
  const fileInput = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<{ name: string; payload: ImportPayload } | null>(null)
  const [message, setMessage] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)

  const reset = async () => {
    setBusy(true)
    try {
      const n = await store.resetWordProgress()
      setMessage({
        tone: 'ok',
        text:
          `Postęp słówek wykasowany (${words(n)}). Kopia sprzed resetu została w tej ` +
          'przeglądarce — „Przywróć postęp sprzed resetu” cofa tę operację.',
      })
    } catch {
      setMessage({ tone: 'warn', text: 'Nie udało się wykasować postępu. Nic nie zostało zmienione.' })
    } finally {
      setConfirmReset(false)
      setBusy(false)
    }
  }

  const restore = async () => {
    setBusy(true)
    try {
      const n = await store.restoreResetBackup()
      if (n !== null) setMessage({ tone: 'ok', text: `Postęp przywrócony: ${words(n)}.` })
    } catch {
      setMessage({ tone: 'warn', text: 'Nie udało się przywrócić postępu. Kopia sprzed resetu zostaje.' })
    } finally {
      setBusy(false)
    }
  }

  const backupName =`fiszki-en-kopia-${todayIso()}.json`
  const canShare = useMemo(() => {
    if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function') return false
    try {
      const probe = new File(['{}'], backupName, { type: 'application/json' })
      return navigator.canShare({ files: [probe] })
    } catch {
      return false
    }
  }, [backupName])

  const save = () => {
    downloadJson(backupName, store.exportBackup())
    setMessage({ tone: 'ok', text: `Kopia zapisana jako ${backupName} (folder pobranych plików).` })
  }

  const share = async () => {
    const file = new File([JSON.stringify(store.exportBackup(), null, 2)], backupName, {
      type: 'application/json',
    })
    try {
      await navigator.share({ files: [file], title: 'Fiszki EN — kopia postępu' })
    } catch (error) {
      // Zamknięcie arkusza udostępniania to nie błąd.
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setMessage({ tone: 'warn', text: 'Nie udało się udostępnić pliku. Użyj „Zapisz kopię”.' })
      }
    }
  }

  const onFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = '' // ten sam plik da się wybrać drugi raz
    if (!file) return
    setMessage(null)
    setPending(null)
    try {
      const payload = parseImportFile(await readFileAsText(file))
      setPending({ name: file.name, payload })
    } catch (error) {
      setMessage({
        tone: 'warn',
        text:
          error instanceof ImportError
            ? `${file.name}: ${error.message}`
            : `${file.name}: nie udało się odczytać pliku.`,
      })
    }
  }

  const apply = async (strategy: ImportStrategy) => {
    if (!pending) return
    setBusy(true)
    try {
      const result = await store.applyImport(pending.payload, strategy)
      const detail =
        pending.payload.progress === null
          ? pending.payload.grammar
            ? `Postęp gramatyki wczytany: ${result.grammar} ${plural(result.grammar, 'ćwiczenie', 'ćwiczenia', 'ćwiczeń')}.`
            : pending.payload.userTexts
              ? `Własne teksty wczytane. W „Czytaniu” masz ich teraz: ${result.userTexts}.`
              : pending.payload.texts
                ? `Wyniki czytanek wczytane. Teksty z wynikiem: ${result.textResults}.`
                : 'Dziennik aktywności wczytany.'
          : strategy === 'replace'
            ? `Postęp zastąpiony: ${words(result.words)}.`
            : `Postęp scalony: doszło ${result.added}, zaktualizowano ${result.updated}, ` +
              `bez zmian ${result.kept}. Razem ${words(result.words)}.`
      setMessage({ tone: 'ok', text: detail })
      setPending(null)
    } catch {
      setMessage({
        tone: 'warn',
        text: 'Nie udało się zapisać wczytanych danych. Postęp na tym urządzeniu nie został zmieniony.',
      })
    } finally {
      setBusy(false)
    }
  }

  const known = useMemo(() => {
    if (!pending?.payload.progress) return 0
    const ids = new Set(store.words.map((w) => w.id))
    let n = 0
    for (const wid of pending.payload.progress.keys()) if (ids.has(wid)) n++
    return n
  }, [pending, store.words])

  return (
    <Card className="flex flex-col gap-3 px-4 py-4">
      <h2 className="font-semibold text-ink">Dane</h2>
      <p className="text-sm text-dim">
        Postęp jest zapisany tylko w tej przeglądarce ({words(store.progress.size)}). Żeby
        przenieść go na inne urządzenie albo zabezpieczyć, zapisz kopię do pliku i wczytaj ją tam.
      </p>

      <div className="flex flex-wrap gap-2">
        <Button kind="ghost" onClick={save}>
          Zapisz kopię
        </Button>
        {canShare ? (
          <Button kind="ghost" onClick={() => void share()}>
            Udostępnij kopię…
          </Button>
        ) : null}
        <Button kind="ghost" onClick={() => fileInput.current?.click()}>
          Wczytaj plik…
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          onChange={(e) => void onFile(e)}
          className="hidden"
          aria-label="Plik z postępem"
        />
      </div>

      <p className="text-sm text-faint">
        „Wczytaj plik” przyjmuje kopię z tej aplikacji oraz pliki danych wersji okienkowej:{' '}
        <b>progress.json</b>, a także grammar_progress.json, activity.json, texts_progress.json
        i user_texts.json (każdy osobno). Leżą w folderze:
        <span className="block font-mono text-[13px]">%LOCALAPPDATA%\FiszkiEN\</span>
      </p>

      {pending ? (
        <div className="flex flex-col gap-3 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3">
          <div className="text-sm text-ink">
            <div className="font-semibold">{pending.name}</div>
            <div>To {KIND_LABEL[pending.payload.kind]}.</div>
            {pending.payload.progress ? (
              <div>
                W pliku: postęp dla {pending.payload.progress.size}{' '}
                {plural(pending.payload.progress.size, 'słowa', 'słów', 'słów')} (w bazie tej
                aplikacji: {known}).
                {pending.payload.skipped > 0
                  ? ` Pominięto ${pending.payload.skipped} ${plural(
                      pending.payload.skipped,
                      'nieczytelny wpis',
                      'nieczytelne wpisy',
                      'nieczytelnych wpisów',
                    )}.`
                  : ''}
              </div>
            ) : null}
            {pending.payload.grammar && pending.payload.grammar.size > 0 ? (
              <div>
                Gramatyka: postęp dla {pending.payload.grammar.size}{' '}
                {plural(pending.payload.grammar.size, 'ćwiczenia', 'ćwiczeń', 'ćwiczeń')}.
              </div>
            ) : null}
            {pending.payload.activity ? (
              <div>Dziennik aktywności: {pending.payload.activity.size} dni.</div>
            ) : null}
            {pending.payload.texts && pending.payload.texts.size > 0 ? (
              <div>Czytanki: wyniki dla {pending.payload.texts.size} tekstów.</div>
            ) : null}
            {pending.payload.userTexts && pending.payload.userTexts.length > 0 ? (
              <div>Własne teksty do czytania: {textsCount(pending.payload.userTexts.length)}.</div>
            ) : null}
            <div className="mt-2 text-dim">
              <b>Scal</b> — dla każdego słowa zostaje nowszy stan; nic nie ginie.{' '}
              <b>Zastąp</b> — dane z pliku wchodzą w miejsce obecnych na tym urządzeniu
              {pending.payload.kind === 'backup' ? ' (razem z ustawieniami)' : ''}; tego nie da się
              cofnąć.
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button disabled={busy} onClick={() => void apply('merge')}>
              Scal
            </Button>
            <Button kind="bad" disabled={busy} onClick={() => void apply('replace')}>
              Zastąp
            </Button>
            <Button kind="ghost" disabled={busy} onClick={() => setPending(null)}>
              Anuluj
            </Button>
          </div>
        </div>
      ) : null}

      {message ? (
        <Notice tone={message.tone} onClose={() => setMessage(null)}>
          {message.text}
        </Notice>
      ) : null}

      <div className="mt-1 flex flex-col gap-3 border-t border-line-soft pt-3">
        <h3 className="text-sm font-semibold text-ink">Reset</h3>
        {store.resetBackup ? (
          <div className="flex flex-col gap-2 rounded-xl border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-ink">
            <p>
              W tej przeglądarce jest kopia postępu sprzed resetu
              {store.resetBackup.saved ? ` z ${plDate(store.resetBackup.saved)}` : ''}:{' '}
              {words(store.resetBackup.words)}. Przywrócenie niczego nie cofa — słowa ćwiczone po
              resecie zachowują nowszy stan.
            </p>
            <Button size="sm" className="self-start" disabled={busy} onClick={() => void restore()}>
              Przywróć postęp sprzed resetu
            </Button>
          </div>
        ) : null}
        {confirmReset ? (
          <div className="flex flex-col gap-3 rounded-xl border border-bad-400 bg-bad-50 px-4 py-3 text-sm text-ink">
            <p>
              Wykasować postęp nauki słówek ({words(store.progress.size)})? Postęp gramatyki,
              wyniki czytanek i kalendarz aktywności zostają. Dotychczasowy postęp zostanie
              zachowany w kopii w tej przeglądarce i będzie można go przywrócić.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button kind="bad" size="sm" disabled={busy} onClick={() => void reset()}>
                Wykasuj postęp słówek
              </Button>
              <Button kind="ghost" size="sm" disabled={busy} onClick={() => setConfirmReset(false)}>
                Anuluj
              </Button>
            </div>
          </div>
        ) : (
          <Button
            kind="bad"
            size="sm"
            className="self-start"
            disabled={busy || store.progress.size === 0}
            onClick={() => setConfirmReset(true)}
          >
            Zresetuj postęp słówek
          </Button>
        )}
      </div>
    </Card>
  )
}
