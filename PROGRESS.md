# Fiszki EN (PWA) — stan projektu

Przeglądarkowa wersja aplikacji okienkowej „Fiszki EN” (`C:\AI\Angielski`,
Python + Tkinter, wersja 1.8.0). Cel: nauka na telefonie, wystawienie na Renderze
tak jak FitPlanner — publikacja nowej wersji to sam `git push`.

**Ostatnia aktualizacja: 2026-12-01 — aplikacja jest wdrożona na Renderze
i używana na iPhonie.** Kod: `https://github.com/KonradPrywanie/fiszki-en`
(publiczne, gałąź `main`). Wdrożone: etap 1, poprawka wymowy pod iPhone'a
(potwierdzona przez Konrada) oraz tryby zadań „Odsłuch i wpisz” i „Wszystko +
gramatyka” (wypchnięte 2026-12-01; na iPhonie jeszcze niesprawdzone).
Gotowe lokalnie, czeka na push: moduł „Gramatyka”.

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

## Co jest zrobione

| Obszar | Stan |
|---|---|
| Logika z `core.py` w `src/domain/` | SM-2 z czterema ocenami, plan dnia, „już to znam”, sprawdzanie wpisanych odpowiedzi (słownik znanych form, synonimy), budowa luk, etapy i kategorie, liczniki, dziennik aktywności; **gramatyka**: `check_exercise`, `_grammar_match` (z portem `difflib`), `grammar_session`, `topic_stats`, trudność ćwiczeń |
| Silnik sesji (`src/domain/session.ts`) | przepływy z `app.py`: karta „Nowe słowo”, powrót po 3 zadaniach, „już to znam” + cofnięcie, błąd wraca na koniec, sesja dowolna / powtórka / trudne słowa, przeplatanie zadań gramatycznych (co trzecia pozycja) |
| Tryby zadań | wszystkie sześć z wersji okienkowej: Fiszki, Uzupełnianie luk, Wpisywanie, **Odsłuch i wpisz**, Mieszane, **Wszystko + gramatyka** |
| Moduł „Gramatyka” | lista 36 tematów w 7 grupach (poziom, pasek opanowania, trafność, zaległe), karta tematu („Kiedy używamy”, „Budowa” z odsłuchem przykładów, „Uważaj na to”, rozkład trudności), „Ćwicz” i „Powtórka tematu”, podsumowanie z listą „Do przemyślenia” i „Przećwicz błędy” |
| Ekrany | menu z paskiem „Ucz się: N powtórek + M nowych słów”, karta nowego słowa, fiszka z czterema ocenami i interwałem na przycisku, luka, wpisywanie i odsłuch („Trudne”/„Łatwe” po poprawnej), zadanie gramatyczne (wybierz formę / wpisz formę / popraw błąd, z pełnym zdaniem i wyjaśnieniem po odpowiedzi), podsumowanie z „Dalej z planem” i „Przećwicz błędy”, ustawienia |
| Postęp | IndexedDB (Dexie, wersja 2), pola jak w `progress.json`; osobna tabela na postęp gramatyki (jak `grammar_progress.json`); zapis po każdej odpowiedzi |
| Przenoszenie | kopia do pliku JSON i wczytanie (scal / zastąp), razem z postępem gramatyki; import `progress.json`, `grammar_progress.json` i `activity.json` z wersji okienkowej |
| Wymowa | `speechSynthesis`, wybór angielskiego głosu, tempo, „wolniej”, automatyczne czytanie do wyłączenia; bez głosu aplikacja działa i chowa przyciski |
| PWA | manifest, ikony (z ikony wersji okienkowej), service worker z trybem offline, `render.yaml`, `DEPLOY.md` |

### Testy — `npm test` (305 testów, ok. 6 s)

- **152 testy przeniesione z `tests/test_core.py`** (ze 191) pod tymi samymi nazwami
  (`describe('TestSM2')` → `it('test_progresja_interwalow')`): TestNormalizacja (4),
  TestSprawdzanieOdpowiedzi (8), TestStanSlowa (4), TestTerminy (7), TestSM2 (10),
  TestOceny (13), TestBudowaLuki (6), TestAktywnosc (5), TestKalendarzAktywnosci (8),
  TestAgregaty (6), TestBazaSlowek (10), TestEtapy (6), TestGrupowanieKategorii (3),
  TestLiterowkaCzyInneSlowo (8), TestSynonimy (3), TestPlanDnia (19),
  TestGramatykaLogika (6), TestTrudnoscCwiczen (5), TestBazaGramatyki (8),
  TestGramatykaBezPoblazania (12) oraz `test_word_id…` z TestIdentyfikatoryIZapis.
  Testy baz biegną na całych 5744 hasłach i 1296 ćwiczeniach.
- **Porównanie z prawdziwym `core.py`** (`src/domain/golden.test.ts`): skrypt danych
  uruchamia `core.py` i zapisuje jego wyniki; TypeScript musi dać to samo —
  8580 stanów SM-2, 150 łańcuchów po 40 ocen, 9232 przypadki `check_typed`,
  900 przypadków synonimów, identyczny słownik znanych form (skrót SHA-256),
  zdanie z luką dla każdego hasła, 726 operacji „trzech tygodni nauki” ze stanem
  porównanym co do pola, plan dnia, statystyki, kalendarz aktywności, a dla
  gramatyki 6155 odpowiedzi na wszystkie 1296 ćwiczeń (wzorzec, warianty, zdanie
  z błędem, literówki) oraz statystyki tematów.
- **Własne**: silnik sesji z przeplataniem gramatyki (29), import/kopia/ustawienia
  (26), magazyn stanu z IndexedDB — w tym odświeżenie strony w środku sesji, oba
  nowe tryby, sesja z tematu gramatycznego i aktualizacja bazy z wersji 1 do 2
  (27), lista tematów i sesja z tematu (6), wymowa na atrapie syntezatora, która
  zachowuje się jak iPhone (20).

**Nieprzeniesione** (dotyczą kolejnych etapów albo plików na dysku): TestCzytanie,
TestCwiczenieOdwrotne, TestBazaTekstow, TestCzytanieCzescMowy,
TestIdentyfikatorWlasnegoTekstu (czytanki); TestWymowaBezpieczenstwo (PowerShell —
nie dotyczy); TestOchronaPlikowDanych i reszta TestIdentyfikatoryIZapis (pliki —
odpowiednikiem są testy importu w `transfer.test.ts` i zapisu w `store.test.ts`).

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

### Sprawdzone ręcznie 2026-12-01 — tryby „Odsłuch i wpisz” i „Wszystko + gramatyka”

W przeglądarce wbudowanej (375 px, build produkcyjny, synteza mowy podmieniona na
zapis tego, co aplikacja chciała przeczytać):

- **Wszystko + gramatyka:** wybór trybu pobiera `grammar.json` (wcześniej nie jest
  pobierany); plan dnia ma 10 słów + 3 zadania gramatyczne, pierwsze jako czwarta
  pozycja; „wpisz formę” (dobra odpowiedź → wiersz w tabeli `grammar`, pełne zdanie
  i wyjaśnienie; zła → „Poprawnie: …”, zadanie nie wraca), „wybierz formę” (zła
  opcja czerwona, dobra zielona), „popraw błąd” („Wstaw zdanie do poprawienia”,
  zdanie bez poprawki → błąd); podsumowanie 11 / 13.
- **Odsłuch i wpisz:** słowa nie widać, aplikacja zleca jego odczyt przy starcie
  zadania; „tabel” za „table” zaliczone (literówka jak w wersji okienkowej), po
  odpowiedzi słowo, przykład i „PL: stolik”; w Ustawieniach znika „Kierunek”.
- **Aktualizacja bazy:** przeglądarka z bazą w wersji 1 otworzyła nową wersję bez
  utraty danych (tabela `grammar` doszła).

W Edge bez okna: po wybraniu trybu gramatyka trafia do cache service workera
i **po wyłączeniu serwera** sesja nadal dostaje zadania gramatyczne.

**Niesprawdzone:** oba tryby na iPhonie (odsłuch zależy od angielskiego głosu
i odblokowania mowy — mechanizm ten sam co w potwierdzonej poprawce wymowy;
klawiatura ekranowa przy „popraw błąd”).

### Sprawdzone ręcznie 2026-12-01 — moduł „Gramatyka”

- **Przeglądarka wbudowana (375 px):** karta „Gramatyka” w menu → lista 36 tematów
  w 7 grupach (`grammar.json` pobiera się dopiero tutaj) → karta tematu → „Ćwicz
  (15 zadań)” → 15 zadań z nagłówkiem „‹ Temat” i licznikami → podsumowanie
  „1 / 15 poprawnych (6%)” z listą „Do przemyślenia” → 15 wierszy w tabeli `grammar`.
- **Edge bez okna, rozmiar telefonu wymuszony (375×812):** dziewięć zrzutów (menu,
  lista, karta tematu góra i dół, zadanie, po odpowiedzi, podsumowanie góra i dół,
  karta po sesji) — żaden element nie wychodzi poza ekran; po sesji na karcie
  pojawia się „Powtórka tematu (15)”.
- Zrzuty z przeglądarki wbudowanej bywały ucięte z prawej, gdy panel miał inną
  szerokość — to cecha panelu, nie układu (pomiary DOM: brak przewijania w poziomie).

**Niesprawdzone:** moduł na iPhonie.

### Zgłoszenie po wdrożeniu: na iPhonie cisza po naciśnięciu „Wymowa” (2026-12-01)

**Stan: poprawka wdrożona i POTWIERDZONA przez Konrada na iPhonie (2026-12-01).**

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
| „Czytaj słowo automatycznie” (nowe) | na telefonie w miejscu publicznym trzeba móc wyłączyć głos; nie dotyczy odsłuchu — tam słowo jest czytane zawsze |
| gramatyka pobierana dopiero po wybraniu trybu „Wszystko + gramatyka” | pierwsze wejście nie pobiera 75 kB, których większość osób od razu nie użyje; potem działa offline |
| „Kierunek” widoczny także w trybie „Wszystko + gramatyka” | słowa są tam fiszkami, więc kierunek ma znaczenie (okienkowa chowa to ustawienie, choć z niego korzysta) |
| przycisk „Wstaw zdanie do poprawienia” w zadaniu „popraw błąd” | przepisywanie całego zdania na klawiaturze telefonu; pole startuje puste jak w okienkowej, a zdanie wstawione bez poprawki i tak nie przechodzi |
| jedna odpowiedź na ekran pilnowana w magazynie stanu (`markAnswered`) | okienkowa blokuje to widżetami; tu ekran po odpowiedzi zostaje, a sesja wskazuje już następne zadanie |
| na liście tematów cały wiersz otwiera temat (bez przycisku „Otwórz”) | większy cel dotyku; informacje te same: poziom, pasek, opanowane, trafność, zaległe |
| tytuł tematu w treści karty, w pasku napis „Temat” | długie tytuły byłyby w pasku ucinane |
| wejście do gramatyki z karty w menu, nie z paska akcji | pasek na dole zostaje dla sesji słówek; na wąskim ekranie nie mieści siedmiu przycisków |
| brak: cel dzienny, rozmiar interfejsu | kolejne etapy |

## Spostrzeżenia o wersji okienkowej (przeniesione wiernie, do decyzji)

Dwie rzeczy wyglądają na niezamierzone, ale przeglądarka zachowuje się tu tak samo
jak wersja okienkowa — zmiana powinna zacząć się tam:

1. **„Wszystko + gramatyka” pokazuje słowa wyłącznie jako fiszki.** `_mode_for`
   zwraca `"everything"`, a `next_item` nie zna takiego rodzaju zadania i wpada
   w gałąź fiszki. Nazwa trybu sugeruje mieszankę fiszek, luk i wpisywania.
2. **Pełne zdanie po zadaniu „wpisz formę” zawiera podpowiedź z nawiasu** —
   „The email will be sent (send) tomorrow.” — i tak jest też czytane na głos.

## Kolejne kroki (poza etapem 1)

Kolejność według przydatności na telefonie. Każdy krok: najpierw logika z testami
przeniesionymi z `test_core.py`, potem ekran.

1. ~~Wdrożenie~~ — zrobione 2026-12-01 (GitHub, Render, iPhone).
2. ~~Tryby „Odsłuch i wpisz” i „Wszystko + gramatyka”~~ — zrobione i wypchnięte
   2026-12-01 (logika gramatyki, zadania w sesji, postęp, kopia).
3. ~~Moduł „Gramatyka”~~ — zrobione 2026-12-01 (lista tematów, karta tematu, sesja
   z tematu, podsumowanie). Czeka na push.
4. **Czytanki** — `find_gap_candidates`, `build_text_exercise`,
   `build_find_exercise`, `inflect_like`; ekran z lukami w tekście i „znajdź słowa”.
   **Atrybucja z pola `credit` musi być widoczna przy każdym tekście gov.uk (OGL v3).**
   Wklejanie własnych tekstów (zostają na urządzeniu).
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
