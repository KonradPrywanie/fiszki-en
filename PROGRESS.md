# Fiszki EN (PWA) — stan projektu

Przeglądarkowa wersja aplikacji okienkowej „Fiszki EN” (`C:\AI\Angielski`,
Python + Tkinter, wersja 1.8.0). Cel: nauka na telefonie, wystawienie na Renderze
tak jak FitPlanner — publikacja nowej wersji to sam `git push`.

**Ostatnia aktualizacja: 2026-12-02 — aplikacja jest wdrożona na Renderze
i używana na iPhonie.** Kod: `https://github.com/KonradPrywanie/fiszki-en`
(publiczne, gałąź `main`). Wdrożone: etap 1, poprawka wymowy pod iPhone'a
(potwierdzona przez Konrada), tryby zadań „Odsłuch i wpisz” i „Wszystko +
gramatyka”, moduł „Gramatyka” oraz moduł „Czytanie” (wypchnięte 2026-12-01; te
cztery na iPhonie jeszcze niesprawdzone). Każdy push to wdrożenie — wypychamy na
polecenie Konrada.

**Moduł „Statystyki” — zrobiony 2026-12-02, commit lokalny.** Na Renderze pojawi
się dopiero po `git push`.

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
| Logika z `core.py` w `src/domain/` | SM-2 z czterema ocenami, plan dnia, „już to znam”, sprawdzanie wpisanych odpowiedzi (słownik znanych form, synonimy), budowa luk, etapy i kategorie, liczniki, dziennik aktywności; **gramatyka**: `check_exercise`, `_grammar_match` (z portem `difflib`), `grammar_session`, `topic_stats`, trudność ćwiczeń; **czytanki** (`reading.ts`): `find_gap_candidates` z dopasowaniem form odmienionych według części mowy, `_pick_spread`, `build_text_exercise`, `build_find_exercise`, `inflect_like`, `check_find`, wyniki tekstów, `next_user_text_id` |
| Silnik sesji (`src/domain/session.ts`) | przepływy z `app.py`: karta „Nowe słowo”, powrót po 3 zadaniach, „już to znam” + cofnięcie, błąd wraca na koniec, sesja dowolna / powtórka / trudne słowa, przeplatanie zadań gramatycznych (co trzecia pozycja) |
| Tryby zadań | wszystkie sześć z wersji okienkowej: Fiszki, Uzupełnianie luk, Wpisywanie, **Odsłuch i wpisz**, Mieszane, **Wszystko + gramatyka** |
| Moduł „Gramatyka” | lista 36 tematów w 7 grupach (poziom, pasek opanowania, trafność, zaległe), karta tematu („Kiedy używamy”, „Budowa” z odsłuchem przykładów, „Uważaj na to”, rozkład trudności), „Ćwicz” i „Powtórka tematu”, podsumowanie z listą „Do przemyślenia” i „Przećwicz błędy” |
| Moduł „Czytanie” | lista 68 tekstów w grupach (gov.uk, NASA, własne) z poziomem, liczbą słów i najlepszym wynikiem; wybór rodzaju ćwiczenia; **tekst z lukami** wpisywanymi wprost w tekście (podpowiedź „?” przy luce, ukryty bank słów, wynik przy każdej luce); **„znajdź słowa w tekście”** (osiem polskich znaczeń); czytanie tekstu na głos zdanie po zdaniu; **wklejanie własnego tekstu** (zostaje w przeglądarce) i usuwanie; atrybucja źródła pod każdym tekstem. Każda luka zalicza się do powtórek swojego słowa i do dziennika aktywności |
| Moduł „Statystyki” | karta „Twoja nauka” (pierścień dziennego celu, seria dni, **kalendarz cieplny 12 tygodni** z opisem dotkniętego dnia), cztery liczniki (odpowiedzi, skuteczność, poznane słowa, dni z rzędu), **wykres odpowiedzi z 30 dni**, rozkład interwałów SM-2, trudne słowa (podsumowanie, „Przećwicz”, pełna lista po 40 z odsłuchem), postęp w kategoriach (10 najważniejszych + ekran wszystkich 41); **cel dzienny** w Ustawieniach; **„Zresetuj postęp słówek”** z kopią w przeglądarce i „Przywróć postęp sprzed resetu” |
| Ekrany | menu z paskiem „Ucz się: N powtórek + M nowych słów”, karta nowego słowa, fiszka z czterema ocenami i interwałem na przycisku, luka, wpisywanie i odsłuch („Trudne”/„Łatwe” po poprawnej), zadanie gramatyczne (wybierz formę / wpisz formę / popraw błąd, z pełnym zdaniem i wyjaśnieniem po odpowiedzi), podsumowanie z „Dalej z planem” i „Przećwicz błędy”, ustawienia |
| Postęp | IndexedDB (Dexie, wersja 3), pola jak w `progress.json`; osobne tabele na postęp gramatyki (jak `grammar_progress.json`), wyniki tekstów (jak `texts_progress.json`) i własne teksty (jak `user_texts.json`); zapis po każdej odpowiedzi |
| Przenoszenie | kopia do pliku JSON i wczytanie (scal / zastąp), razem z postępem gramatyki, wynikami czytanek i własnymi tekstami; import `progress.json`, `grammar_progress.json`, `activity.json`, `texts_progress.json` i `user_texts.json` z wersji okienkowej (plik rozpoznawany po zawartości) |
| Wymowa | `speechSynthesis`, wybór angielskiego głosu, tempo, „wolniej”, automatyczne czytanie do wyłączenia; długie teksty czytane zdanie po zdaniu, z „Zatrzymaj”; bez głosu aplikacja działa i chowa przyciski |
| PWA | manifest, ikony (z ikony wersji okienkowej), service worker z trybem offline, `render.yaml`, `DEPLOY.md` |

### Testy — `npm test` (402 testy, ok. 7 s)

- **180 testów przeniesionych z `tests/test_core.py`** (ze 191) pod tymi samymi nazwami
  (`describe('TestSM2')` → `it('test_progresja_interwalow')`): TestNormalizacja (4),
  TestSprawdzanieOdpowiedzi (8), TestStanSlowa (4), TestTerminy (7), TestSM2 (10),
  TestOceny (13), TestBudowaLuki (6), TestAktywnosc (5), TestKalendarzAktywnosci (8),
  TestAgregaty (6), TestBazaSlowek (10), TestEtapy (6), TestGrupowanieKategorii (3),
  TestLiterowkaCzyInneSlowo (8), TestSynonimy (3), TestPlanDnia (19),
  TestGramatykaLogika (6), TestTrudnoscCwiczen (5), TestBazaGramatyki (8),
  TestGramatykaBezPoblazania (12), TestCzytanie (13), TestCwiczenieOdwrotne (3),
  TestBazaTekstow (4), TestCzytanieCzescMowy (4), TestIdentyfikatorWlasnegoTekstu (4)
  oraz `test_word_id…` z TestIdentyfikatoryIZapis.
  Testy baz biegną na całych 5744 hasłach, 1296 ćwiczeniach i 68 tekstach.
- **Porównanie z prawdziwym `core.py`** (`src/domain/golden.test.ts`): skrypt danych
  uruchamia `core.py` i zapisuje jego wyniki; TypeScript musi dać to samo —
  8580 stanów SM-2, 150 łańcuchów po 40 ocen, 9232 przypadki `check_typed`,
  900 przypadków synonimów, identyczny słownik znanych form (skrót SHA-256),
  zdanie z luką dla każdego hasła, 726 operacji „trzech tygodni nauki” ze stanem
  porównanym co do pola, plan dnia, statystyki, kalendarz aktywności, a dla
  gramatyki 6155 odpowiedzi na wszystkie 1296 ćwiczeń (wzorzec, warianty, zdanie
  z błędem, literówki) oraz statystyki tematów. **Czytanki:** dla każdego z 68
  tekstów te same słowa znalezione w tych samych miejscach (cała baza, etap I,
  filtr poziomu), te same luki wybrane bez postępu, z postępem i na całej bazie,
  te same słowa w „znajdź słowa”, `inflect_like` na siatce przypadków brzegowych
  i 500 formach z tekstów, wyniki tekstów, identyfikatory własnych tekstów.
  Dystraktorów luk wzorzec nie porównuje — są losowane. **Statystyki:** reguły,
  które w wersji okienkowej siedzą w `app.py` (dobór kategorii na ekran, średnia
  trudnych słów, rozkład interwałów, podpisy miesięcy i dni kalendarza, wykres
  30 dni, wypełnienie pierścienia), skrypt danych przepisuje 1:1 i liczy na
  prawdziwym `core.py` — TypeScript musi dać to samo.
- **Własne**: silnik sesji z przeplataniem gramatyki (29), import/kopia/ustawienia
  razem z czytankami (32), magazyn stanu z IndexedDB — w tym odświeżenie strony
  w środku sesji, oba nowe tryby, sesja z tematu gramatycznego, moduł „Czytanie”,
  aktualizacje bazy 1 → 2 → 3 oraz reset postępu z przywróceniem (40), pomocnicy
  ekranu Statystyk (6), lista tematów i sesja z tematu (6), pomocnicy
  czytanek: wybór luk, wklejanie tekstu, scalanie przy imporcie (24), wymowa na
  atrapie syntezatora, która zachowuje się jak iPhone, razem z czytaniem długiego
  tekstu (27).

**Nieprzeniesione** (nie mają odpowiednika w przeglądarce): TestWymowaBezpieczenstwo
(PowerShell); TestOchronaPlikowDanych i reszta TestIdentyfikatoryIZapis (pliki na
dysku — odpowiednikiem są testy importu w `transfer.test.ts` i zapisu w
`store.test.ts`).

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

### Sprawdzone ręcznie 2026-12-01 — moduł „Czytanie”

Edge bez okna, rozmiar telefonu wymuszony (375×812), build produkcyjny z service
workerem; 18 zrzutów ekranu, żaden element nie wychodzi poza ekran, konsola czysta:

- `texts.json` nie jest pobierany przy starcie, dopiero po wejściu w „Czytanie”;
  lista: gov.uk 60 tekstów, NASA 8;
- **luki:** tekst „Fleet of spy drones…” dostaje 11 luk; podpowiedź przy luce
  i bank słów; jedna luka źle, jedna pusta, dziewięć dobrze (ostatnia WIELKIMI
  literami) → pierwsze „Sprawdź” ostrzega o pustej luce, „Sprawdź mimo to” daje
  „9 / 11 poprawnych (81%)”, pola zielone i czerwone z poprawną odpowiedzią obok;
  na liście „przeczytany 1×, najlepszy wynik 81%”;
- **znajdź słowa:** osiem znaczeń, „0 / 8 znalezionych (0%)”, „Jeszcze raz” daje
  czyste pola;
- **własny tekst:** za krótki → komunikat; poprawny → zapis, od razu ćwiczenie
  (5 luk), grupa „Twoje wklejone teksty” na górze listy; usunięcie z potwierdzeniem;
- **bez sieci** (serwer wyłączony, strona odświeżona): lista 68 tekstów i własny
  tekst z pamięci, wynik zachowany, własny tekst da się otworzyć;
- menu: „Dziś: 19 odpowiedzi” (11 luk + 8 słów), karta „Czytanie” z licznikiem;
- **czytanie na głos:** 14 zdań w kolejce syntezatora (najdłuższe 236 znaków),
  „Zatrzymaj czytanie” ucisza, „Wolniej” czyta w tempie 0,55, wyjście z tekstu ucisza.

**Niesprawdzone:** moduł na iPhonie — przede wszystkim pola wpisywane w środku
tekstu z klawiaturą ekranową (przejście „dalej” między lukami, przewijanie do pola)
oraz czytanie całego tekstu na głos (kolejka kilkunastu zdań na iOS).

### Sprawdzone ręcznie 2026-12-01 — moduł „Statystyki”

Edge bez okna, rozmiar telefonu wymuszony (375×812), build produkcyjny. Dane
wstawione wprost do IndexedDB: 53 dni nauki z 11 tygodni (1228 odpowiedzi) i 150
słów z historią, w tym 81 z błędami. 11 zrzutów, nic nie wychodzi poza ekran,
konsola czysta:

- menu: karta „Twoja nauka” z pierścieniem „12 z 20”, „Seria: 4 dni z rzędu”;
- statystyki: kalendarz ma 79 pól (12 tygodni do dziś), podpisy „paź”, „lis”;
  dotknięcie dnia → „28.11 — 32 odpowiedzi”; „Najlepszy dzień: 43 odp. · Dni
  z nauką: 53 · Razem odpowiedzi: 1228”; liczniki 786 / 68% / 150 / 4;
- wykres 30 dni: „Maksimum: 43 odp./dzień · suma: 458”, dotknięcie słupka →
  „30.11 — 33 odpowiedzi”; rozkład interwałów sumuje się do 3124 (cały etap I);
- trudne słowa: „Najczęściej mylone: junction (5 bł.) · średni wynik: 54%”,
  lista 81 słów po 40 („Pokaż więcej (40)”), „Przećwicz pierwsze 25” → sesja
  „Zadanie 1 / 25”; kategorie: „pokazane 10 z 41”, ekran wszystkich 41;
- cel dzienny 20 → 10 w Ustawieniach: karta w menu pokazuje „Cel dzienny osiągnięty!”;
- reset: potwierdzenie z liczbą słów → postęp 0, aktywność nietknięta (53 dni),
  kopia 150 słów w tabeli `kv`; po odświeżeniu strony „Przywróć postęp sprzed
  resetu” → 150 słów z powrotem, kopia usunięta.

**Niesprawdzone:** moduł na iPhonie (trafianie palcem w pola kalendarza i słupki).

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
| teksty do czytania pobierane dopiero po wejściu w „Czytanie” | 47 kB po kompresji, których pierwsze wejście nie potrzebuje; potem działają offline. Własne teksty są w przeglądarce od razu |
| po otwarciu tekstu żadne pole nie dostaje fokusu | okienkowa ustawia kursor w pierwszej luce; na telefonie klawiatura zasłoniłaby tekst, który najpierw trzeba przeczytać |
| Enter w luce przechodzi do następnej luki | okienkowa: Enter sprawdza, Tab przechodzi dalej; klawiatura telefonu nie ma Tab, a przypadkowe sprawdzenie zapisałoby błędy we wszystkich pustych lukach. Enter poza polem nadal sprawdza |
| „Sprawdź” przy pustych polach wymaga drugiego dotknięcia („Sprawdź mimo to”) | pusta luka liczy się jako błąd i wraca do powtórek — tak samo jak w okienkowej, ale tam trudniej o przypadkowe kliknięcie |
| wynik tekstu i przyciski w przypiętym dole ekranu | tekst jest długi; wynik ma być widoczny bez przewijania |
| podpowiedź luki do 40 znaków, znaczenia w „znajdź słowa” w całości | okienkowa ucina do 34 i 40 znaków, bo ma kolumny o stałej szerokości |
| czytanie tekstu zdanie po zdaniu, z przyciskiem „Zatrzymaj czytanie” | Chrome urywa jeden długi odczyt głosem sieciowym po kilkunastu sekundach; dwuminutowy tekst trzeba też móc przerwać |
| pod tekstem, obok atrybucji, odnośnik „tekst źródłowy” | pole `url` jest w danych; okienkowa pokazuje samą atrybucję |
| nagłówek grupy „Teksty popularnonaukowe NASA (domena publiczna)” | okienkowa pokazuje surowy klucz `nasa` (patrz spostrzeżenia niżej) |
| usunięcie własnego tekstu potwierdza się w wierszu listy | zamiast okienka dialogowego |
| import „Scal” rozpoznaje własne teksty po treści | numeracja `user_N` jest osobna na każdym urządzeniu; ten sam numer może znaczyć inny tekst — wtedy tekst z pliku dostaje nowy numer razem ze swoim wynikiem |
| pełny kalendarz nauki jest na ekranie Statystyk; w menu sama karta z pierścieniem i serią | okienkowa pokazuje kalendarz w menu; menu na telefonie jest już długie, a karta prowadzi do statystyk jednym dotknięciem |
| dzień w kalendarzu i słupek wykresu opisują się po dotknięciu | okienkowa: po najechaniu myszą; liczby nad każdym z 30 słupków nie mieszczą się na szerokości telefonu |
| postęp w kategoriach jako lista (nazwa, pasek, liczby pod spodem) | tabela z sześcioma kolumnami nie mieści się na telefonie; liczby te same |
| „Cel dzienny” w Ustawieniach (karta „Plan dnia”) | w okienkowej jest na ekranie Statystyk, w „Ustawieniach aplikacji”; tu wszystkie ustawienia są na jednym ekranie |
| „Zresetuj postęp słówek” w *Ustawienia → Dane*, z przyciskiem „Przywróć postęp sprzed resetu” | okienkowa ma reset na dole Statystyk i zostawia plik `progress.json.przed-resetem`, który trzeba przywrócić ręcznie; w przeglądarce kopia leży w IndexedDB, więc musi mieć przycisk |
| kopia sprzed resetu jest uzupełniana, nie nadpisywana | dwa resety z rzędu w okienkowej nadpisują plik kopii prawie pustym postępem (patrz spostrzeżenia) |
| przywrócenie scala kopię z bieżącym postępem (nowszy stan wygrywa) | słowa ćwiczone po resecie nie tracą świeższej historii |
| brak: rozmiar interfejsu | w przeglądarce robi to powiększenie strony i ustawienia systemu |

## Spostrzeżenia o wersji okienkowej (przeniesione wiernie, do decyzji)

Dwie rzeczy wyglądają na niezamierzone, ale przeglądarka zachowuje się tu tak samo
jak wersja okienkowa — zmiana powinna zacząć się tam:

1. **„Wszystko + gramatyka” pokazuje słowa wyłącznie jako fiszki.** `_mode_for`
   zwraca `"everything"`, a `next_item` nie zna takiego rodzaju zadania i wpada
   w gałąź fiszki. Nazwa trybu sugeruje mieszankę fiszek, luk i wpisywania.
2. **Pełne zdanie po zadaniu „wpisz formę” zawiera podpowiedź z nawiasu** —
   „The email will be sent (send) tomorrow.” — i tak jest też czytane na głos.

Dwie kolejne z czytanek (pierwsza tu poprawiona, druga przeniesiona wiernie):

3. **Grupa tekstów NASA ma w wersji okienkowej nagłówek `nasa`** — słownik `names`
   w `show_reading` zna tylko `gov.uk`, `own` i `user`. Tu grupa ma polski nagłówek.
4. **Wklejony tekst traci podział na akapity** — `_save_pasted` skleja całość
   w jeden akapit (`" ".join(text.split())`). Przeglądarka robi to samo, żeby luki
   wypadały w tych samych miejscach; na telefonie długi tekst bez akapitów czyta
   się gorzej, więc warto to kiedyś zmienić w obu wersjach.
5. **Forma z tekstu trafia do hasła o tej samej pisowni, nie o tym znaczeniu** —
   „intelligence gathering” daje lukę z podpowiedzią „spotkanie towarzyskie”
   (hasło `gathering`). To ograniczenie silnika (dopasowanie po formie i części
   mowy, bez rozumienia zdania), wspólne dla obu wersji.

Dwie ze statystyk:

6. **„Do powtórki” w tabeli kategorii liczy także słowa nowe** — `category_stats`
   używa `is_due`, które dla nigdy nie ćwiczonego słowa zwraca prawdę. Kategoria
   z 268 hasłami i 7 poznanymi pokazuje „do powtórki 263”. Przeniesione wiernie;
   menu liczy to inaczej („Powtórka dziś” = tylko słowa już ćwiczone).
7. **Drugi reset z rzędu nadpisuje kopię sprzed resetu** — `backup_copy` zapisuje
   zawsze ten sam plik `progress.json.przed-resetem`, więc po dwóch resetach
   zostaje w nim (prawie) pusty postęp. Tu kopia jest uzupełniana.

## Kolejne kroki (poza etapem 1)

Kolejność według przydatności na telefonie. Każdy krok: najpierw logika z testami
przeniesionymi z `test_core.py`, potem ekran.

1. ~~Wdrożenie~~ — zrobione 2026-12-01 (GitHub, Render, iPhone).
2. ~~Tryby „Odsłuch i wpisz” i „Wszystko + gramatyka”~~ — zrobione i wypchnięte
   2026-12-01 (logika gramatyki, zadania w sesji, postęp, kopia).
3. ~~Moduł „Gramatyka”~~ — zrobione i wypchnięte 2026-12-01 (lista tematów, karta
   tematu, sesja z tematu, podsumowanie).
4. ~~Czytanki~~ — zrobione i wypchnięte 2026-12-01 (silnik luk, „znajdź słowa”,
   własne teksty, wyniki, kopia i import; atrybucja z pola `credit` pod każdym tekstem).
5. ~~Statystyki z kalendarzem~~ — zrobione 2026-12-02, commit lokalny (kalendarz
   12 tygodni, cel dzienny, wykres 30 dni, trudne słowa, kategorie, reset z kopią).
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
