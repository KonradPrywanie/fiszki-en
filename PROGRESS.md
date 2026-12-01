# Fiszki EN (PWA) — stan projektu

Przeglądarkowa wersja aplikacji okienkowej „Fiszki EN” (`C:\AI\Angielski`,
Python + Tkinter, wersja 1.8.0). Cel: nauka na telefonie, wystawienie na Renderze
tak jak FitPlanner — publikacja nowej wersji to sam `git push`.

**Ostatnia aktualizacja: 2026-12-01 — etap 1 jest na GitHubie, serwis na Renderze
jeszcze NIE założony.** Kod: `https://github.com/KonradPrywanie/fiszki-en`
(publiczne, gałąź `main`). Do zrobienia zostały kroki 2 i 3 z `DEPLOY.md`:
blueprint na Renderze i instalacja na telefonie.

## Zasady projektu

- **Źródłem prawdy jest wersja okienkowa.** Reguły nauki — `core.py`, zachowanie —
  `tests/test_core.py`, opis — `README.md` tamtego projektu. Tu niczego nie
  wymyślamy na nowo; gdzie przeglądarka wymusza różnicę, jest ona opisana niżej.
- **Dane generuje skrypt**: `npm run data` (`scripts/build_data.py`) czyta
  `C:\AI\Angielski\data\*.json` i zapisuje `public/data/`. Wygenerowanych plików
  nie edytuje się ręcznie. W folderze wersji okienkowej nic nie jest zmieniane.
- **Warstwy**: `src/domain/` nie importuje Reacta ani Dexie, nie woła
  `Math.random()` ani zegara — losowość (`Rng`) i dzisiejszą datę (`today`) dostaje
  od wywołującego. `src/db/` zna Dexie, `src/app/store.ts` spina logikę z zapisem,
  `src/features/` to ekrany.
- **Zmiana struktury IndexedDB = nowy blok `.version(n)`** w `src/db/db.ts`.
- Napisy interfejsu po polsku, z polskimi znakami; teksty jak w `app.py`.

## Co jest zrobione (etap 1)

| Obszar | Stan |
|---|---|
| Logika z `core.py` w `src/domain/` | SM-2 z czterema ocenami, plan dnia, „już to znam”, sprawdzanie wpisanych odpowiedzi (słownik znanych form, synonimy), budowa luk, etapy i kategorie, liczniki, dziennik aktywności |
| Silnik sesji (`src/domain/session.ts`) | przepływy z `app.py`: karta „Nowe słowo”, powrót po 3 zadaniach, „już to znam” + cofnięcie, błąd wraca na koniec, sesja dowolna / powtórka / trudne słowa |
| Ekrany | menu z paskiem „Ucz się: N powtórek + M nowych słów”, karta nowego słowa, fiszka z czterema ocenami i interwałem na przycisku, luka, wpisywanie („Trudne”/„Łatwe” po poprawnej), podsumowanie z „Dalej z planem” i „Przećwicz błędy”, ustawienia |
| Postęp | IndexedDB (Dexie), pola jak w `progress.json`; zapis po każdej odpowiedzi |
| Przenoszenie | kopia do pliku JSON i wczytanie (scal / zastąp); import `progress.json` i `activity.json` z wersji okienkowej |
| Wymowa | `speechSynthesis`, wybór angielskiego głosu, tempo, „wolniej”, automatyczne czytanie do wyłączenia; bez głosu aplikacja działa i chowa przyciski |
| PWA | manifest, ikony (z ikony wersji okienkowej), service worker z trybem offline, `render.yaml`, `DEPLOY.md` |

### Testy — `npm test` (226 testów, ok. 5 s)

- **121 testów przeniesionych z `tests/test_core.py`** (ze 191) pod tymi samymi nazwami
  (`describe('TestSM2')` → `it('test_progresja_interwalow')`): TestNormalizacja (4),
  TestSprawdzanieOdpowiedzi (8), TestStanSlowa (4), TestTerminy (7), TestSM2 (10),
  TestOceny (13), TestBudowaLuki (6), TestAktywnosc (5), TestKalendarzAktywnosci (8),
  TestAgregaty (6), TestBazaSlowek (10), TestEtapy (6), TestGrupowanieKategorii (3),
  TestLiterowkaCzyInneSlowo (8), TestSynonimy (3), TestPlanDnia (19) oraz
  `test_word_id…` z TestIdentyfikatoryIZapis. Testy bazy biegną na całych 5744 hasłach.
- **Porównanie z prawdziwym `core.py`** (`src/domain/golden.test.ts`): skrypt danych
  uruchamia `core.py` i zapisuje jego wyniki; TypeScript musi dać to samo —
  8580 stanów SM-2, 150 łańcuchów po 40 ocen, 9232 przypadki `check_typed`,
  900 przypadków synonimów, identyczny słownik znanych form (skrót SHA-256),
  zdanie z luką dla każdego hasła, 726 operacji „trzech tygodni nauki” ze stanem
  porównanym co do pola, plan dnia, statystyki, kalendarz aktywności.
- **Własne**: silnik sesji (18), import/kopia/ustawienia (20), magazyn stanu
  z IndexedDB — w tym odświeżenie strony w środku sesji (10), wymowa na atrapie
  syntezatora, która zachowuje się jak iPhone (20).

**Nieprzeniesione** (dotyczą kolejnych etapów albo plików na dysku): TestCzytanie,
TestCwiczenieOdwrotne, TestBazaTekstow, TestCzytanieCzescMowy,
TestIdentyfikatorWlasnegoTekstu (czytanki); TestGramatykaLogika, TestTrudnoscCwiczen,
TestBazaGramatyki, TestGramatykaBezPoblazania (gramatyka); TestWymowaBezpieczenstwo
(PowerShell — nie dotyczy); TestOchronaPlikowDanych i reszta TestIdentyfikatoryIZapis
(pliki — odpowiednikiem są testy importu w `transfer.test.ts` i zapisu w `store.test.ts`).

### Sprawdzone ręcznie 2026-12-01

W przeglądarce wbudowanej w aplikację Claude, szerokość telefonu (375 px),
na buildzie produkcyjnym (`npm run build` + `npm run preview`):

- cały plan dnia: karty nowych słów → „Uczę się” → sprawdzenie po trzech innych
  zadaniach; „Już to znam” (interwał 42 dni, słowo zastępcze dochodzi do sesji)
  i cofnięcie (wiersz znika z IndexedDB, karta wraca);
- fiszka (cztery oceny z interwałami), luka (podpowiedź, poprawna odpowiedź,
  „Łatwe” zmienia ocenę: interwał 1 → 4), wpisywanie („przestepca” bez ogonków
  zaliczone, „Trudne” obniża EF; zła odpowiedź → „Błąd” i powrót słowa);
- odświeżenie strony w środku sesji: wraca menu, 5 odpowiedzi zostaje, plan liczy
  „1 powtórka + 5 nowych słów”;
- podsumowanie: „W planie na dziś zostało: 6 nowych słów” → „Dalej z planem” →
  „✓ Plan na dziś wykonany”; po kolejnym odświeżeniu to samo i „Dodatkowe nowe słowa (+20)”;
- ustawienia zapisują się od razu; kopia (treść pliku przechwycona, bez zapisu na
  dysk) i import `progress.json` (plik podstawiony skryptem) — scalenie 2 nowych,
  1 bez zmian;
- szeroki ekran: kolumna 576 px, skróty klawiaturowe (Spacja, strzałki).

W Edge bez okna (headless), skryptem: service worker aktywny, w cache 12 plików
z bazą słówek, **po wyłączeniu serwera** aplikacja wstaje z cache razem z bazą
i postępem; `grammar.json` i `texts.json` nie są pobierane przy pierwszym wejściu.

**Niesprawdzone** — wymaga wdrożenia po HTTPS albo prawdziwego urządzenia:
instalacja na iPhonie i Androidzie, zachowanie klawiatury ekranowej, angielska
wymowa na telefonie (w przeglądarce wbudowanej są tylko polskie głosy, więc nie
dało się jej odsłuchać; Edge zgłasza kilkadziesiąt angielskich), przycisk
„Udostępnij kopię…” (Web Share), faktyczny zapis pobieranego pliku kopii,
build na Renderze.

### Zgłoszenie po wdrożeniu: na iPhonie cisza po naciśnięciu „Wymowa” (2026-12-01)

**Stan: poprawka w kodzie, na iPhonie jeszcze NIEPOTWIERDZONA** — nie ma jak
uruchomić WebKita z iOS na tym komputerze.

- **Objaw:** przyciski są, po naciśnięciu nic nie słychać. W Chrome i Edge na
  komputerze ta sama wersja czytała poprawnie (sprawdzone zdarzeniami `start`/`end`).
- **Przyczyna (wniosek z zachowania WebKita, nie pomiar na urządzeniu):** aplikacja
  przed każdym odczytem wołała `cancel()` i od razu `speak()`. Na iOS anulowanie
  dociera do systemu z opóźnieniem i kasuje także odczyt zlecony zaraz po nim.
- **Poprawka (`src/lib/speech.ts`):** bez `cancel()`, gdy nic nie mówi; przy
  przerwaniu — `cancel()`, czekanie na ciszę, dopiero potem `speak()`. Do tego
  odblokowanie mowy przy pierwszym dotknięciu (iOS odrzuca odczyt wołany z kodu,
  np. automatyczne czytanie nowej karty) i tryb „Automatycznie” bez wskazywania
  głosu — sam język `en-US`, głos wybiera system (lista głosów Apple zaczyna się
  od głosów-zabawek: „Albert”, „Bad News”…).
- **Diagnostyka dla użytkownika:** *Ustawienia → Wymowa → 🔊 Posłuchaj* pokazuje
  teraz, co przeglądarka zrobiła z prośbą: „czyta próbkę”, „odczytała”, kod błędu
  albo „nie zaczęła czytać”. Jeśli pokaże „odczytała”, a nic nie słychać — to
  głośność albo przełącznik wyciszenia iPhone'a, nie aplikacja.
- **Jeśli po wdrożeniu poprawki nadal jest cisza:** poprosić o treść tej linijki
  z iPhone'a — od niej zależy dalszy kierunek.

## Świadome różnice wobec wersji okienkowej

| Różnica | Powód |
|---|---|
| `today` i `rng` są parametrami funkcji | zasada warstwy `domain/`; testy są powtarzalne |
| `pyRound` / `pyRoundTo` zamiast `Math.round` | Python zaokrągla połówki do parzystej (`round(2.5) == 2`); bez tego interwały różniłyby się od okienkowych |
| luka szukana bez „lookbehind” | starsze Safari na iOS (< 16.4) nie zna tej składni |
| słownik znanych form z `lexicon-grammar.json` | żeby pierwsze wejście nie pobierało całej gramatyki; wynik identyczny (test) |
| zapis po każdej odpowiedzi, bez opóźnienia | okienkowa zbiera zapisy ze względu na antywirus; IndexedDB tego nie wymaga, a telefon potrafi zabić kartę w każdej chwili |
| na fiszce PL→EN wymowa dopiero po odsłonięciu | okienkowa pokazuje przycisk od razu, co zdradza odpowiedź |
| „Nie znam” ma podpis „dziś” | cztery przyciski w rzędzie są dwuwierszowe; podpis jest zgodny z regułą (powtórka jeszcze dziś) |
| ustawienia na jednym ekranie | w okienkowej są w menu i w Statystykach; na telefonie jeden ekran |
| komunikaty w treści ekranu | zamiast okienek dialogowych |
| „Czytaj słowo automatycznie” (nowe) | na telefonie w miejscu publicznym trzeba móc wyłączyć głos |
| brak: tryby „Odsłuch i wpisz” i „Wszystko + gramatyka”, cel dzienny, rozmiar interfejsu | kolejne etapy; ustawienie z pliku wraca do „Mieszane” |

## Kolejne kroki (poza etapem 1)

Kolejność według przydatności na telefonie. Każdy krok: najpierw logika z testami
przeniesionymi z `test_core.py`, potem ekran.

1. **Wdrożenie** — repozytorium i pierwszy push są zrobione (2026-12-01). Zostaje:
   blueprint na Renderze, instalacja na iPhonie i sprawdzenie listy „Niesprawdzone” wyżej.
2. **Gramatyka** — `check_exercise`, `_grammar_match`, `grammar_session`,
   `shuffled_options`, `topic_stats`; ekrany listy tematów, karty tematu, trzech
   typów zadań i podsumowania; własny postęp (nowa tabela → `.version(2)`).
   Dane już są: `public/data/grammar.json` (pobierane dopiero na żądanie).
   Tryb „Wszystko + gramatyka” dochodzi razem z tym krokiem.
3. **Czytanki** — `find_gap_candidates`, `build_text_exercise`,
   `build_find_exercise`, `inflect_like`; ekran z lukami w tekście i „znajdź słowa”.
   **Atrybucja z pola `credit` musi być widoczna przy każdym tekście gov.uk (OGL v3).**
   Wklejanie własnych tekstów (zostają na urządzeniu).
4. **Tryb „Odsłuch i wpisz”** — gotowy `check_typed`, brakuje ekranu; tylko gdy
   przeglądarka ma angielski głos.
5. **Statystyki z kalendarzem** — siatka 12 tygodni, cel dzienny, wykres 30 dni,
   lista trudnych słów, postęp w kategoriach. Logika (`activity.ts`, `stats.ts`)
   jest już przeniesiona i przetestowana; aktywność zapisuje się od pierwszego dnia.
   Tu także „Zresetuj postęp słówek” (z automatyczną kopią przed).
6. **Przeglądarka i edycja bazy słówek** — wyszukiwanie, własne słówka, edycje
   i usunięcia (odpowiedniki `user_words.json` i `overrides.json`), import CSV.

Drobniejsze, do rozważenia przy okazji:

- eksport postępu w kształcie `progress.json` dla wersji okienkowej (dziś da się
  tylko z okienkowej do przeglądarki; pole `progress` kopii ma już właściwy kształt);
- przypomnienie o kopii, gdy ostatnia jest starsza niż np. dwa tygodnie;
- komunikat „jest nowa wersja” zamiast cichej aktualizacji przy następnym otwarciu;
- ciemny motyw.

## Jak co zrobić

| Zadanie | Polecenie |
|---|---|
| testy | `npm test` |
| build i podgląd produkcyjny | `npm run build` i `npm run preview` (port 4173) |
| serwer deweloperski | `npm run dev` |
| nowa partia słówek z wersji okienkowej | `npm run data`, potem `npm test` |
| ikony (po zmianie `icon-source.svg`) | `npm i --no-save sharp` i `node scripts/build-icons.mjs` |
| publikacja | patrz `DEPLOY.md` |

Service workera nie da się sprawdzić w przeglądarce wbudowanej w aplikację Claude
(rejestracja kończy się błędem pobrania skryptu) — do tego zwykły Chrome/Edge
na `npm run preview` albo wdrożona wersja.
