# Fiszki EN — wersja przeglądarkowa (PWA)

Nauka angielskiego A2–C1 na telefonie: plan dnia z powtórkami SM-2, karty nowych
słów, fiszki, uzupełnianie luk, wpisywanie, odsłuch, gramatyka (36 tematów
z objaśnieniami i ćwiczeniami), czytanie (68 tekstów z lukami ze słówek z bazy
i własne, wklejone teksty) oraz statystyki z kalendarzem nauki i celem dziennym.
To przeglądarkowa wersja aplikacji
okienkowej „Fiszki EN” (`C:\AI\Angielski`) — te same reguły nauki i ta sama baza
5744 haseł, ale bez instalowania: działa w Safari / Chrome, da się dodać do ekranu
głównego i używać bez sieci.

- **Stan projektu, różnice wobec wersji okienkowej i kolejne kroki:** [PROGRESS.md](PROGRESS.md)
- **Wdrożenie na Render i publikowanie zmian:** [DEPLOY.md](DEPLOY.md)

## Uruchomienie

```bash
npm install
npm run dev        # serwer deweloperski
npm test           # 402 testy, w tym porównanie z core.py wersji okienkowej
npm run build      # build produkcyjny do dist/
npm run preview    # podgląd builda (z service workerem) na http://localhost:4173
```

Wymaga Node 22 lub 24. Skrypt danych dodatkowo Pythona 3.8+.

## Skąd dane

`public/data/` generuje `npm run data` (`scripts/build_data.py`) z folderu wersji
okienkowej — tam jest źródło prawdy i tam dodaje się słówka. Skrypt tylko czyta.
Wygenerowanych plików nie edytuje się ręcznie.

| Plik | Co to | Kiedy pobierany |
|---|---|---|
| `words.json` | 5744 hasła (ok. 295 kB po kompresji) | przy pierwszym wejściu; potem z cache, także offline |
| `lexicon-grammar.json` | wyrazy z ćwiczeń gramatycznych — do odróżniania literówki od innego słowa | jak wyżej |
| `grammar.json` | 36 tematów, 1296 ćwiczeń (ok. 75 kB po kompresji) | dopiero po wejściu w „Gramatykę” albo wybraniu trybu „Wszystko + gramatyka”; potem z cache, także offline |
| `texts.json` | 68 tekstów do czytania (ok. 47 kB po kompresji) | dopiero po wejściu w „Czytanie”; potem z cache, także offline |
| `meta.json` | liczniki i skróty plików źródłowych | tylko w testach |

## Układ kodu

```
src/domain/     logika — port core.py; bez Reacta, Dexie, zegara i Math.random()
src/db/         IndexedDB (Dexie): postęp słówek i gramatyki, aktywność, ustawienia,
                wyniki tekstów, własne teksty
src/app/        magazyn stanu (store.ts) — spina logikę z zapisem; App, granica błędu
src/features/   ekrany: home, session, grammar, reading, stats, settings
src/lib/        wymowa (Web Speech API), formatowanie napisów, pliki, skróty klawiaturowe
scripts/        build_data.py (dane + wzorzec testów), build-icons.mjs (ikony)
```

## Dane użytkownika

Postęp nauki i teksty wklejone w „Czytaniu” są zapisane wyłącznie w przeglądarce
(IndexedDB) i nigdzie nie są wysyłane. Między urządzeniami przenosi je plik:
*Ustawienia → Dane*. Ten sam ekran wczytuje pliki danych wersji okienkowej
(`progress.json`, `grammar_progress.json`, `activity.json`, `texts_progress.json`,
`user_texts.json`).

## Licencje danych

- Baza słówek i ćwiczenia gramatyczne — własne, z wersji okienkowej.
- Teksty do czytania (`texts.json`): **gov.uk** — *Contains public sector information
  licensed under the Open Government Licence v3.0*; **NASA** — domena publiczna.
  Źródło i licencja każdego tekstu są w jego polach `source`, `credit` i `url`;
  aplikacja pokazuje je pod każdym tekstem.
