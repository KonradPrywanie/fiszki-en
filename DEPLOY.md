# Wdrożenie na Render i aktualizacje

Fiszki EN w wersji przeglądarkowej to aplikacja **statyczna** — cała logika działa
w przeglądarce, postęp siedzi w IndexedDB, nie ma backendu ani bazy po stronie
serwera. Wystarczy serwis *Static Site* na Renderze: **bezpłatny** i **po HTTPS**.

HTTPS jest warunkiem koniecznym, nie wygodą: bez niego przeglądarka nie zarejestruje
service workera, więc na iPhonie nie zadziała ani tryb offline, ani instalacja PWA na
ekranie głównym.

**Stan przygotowania** (sprawdzone 2026-12-01):

| | |
|---|---|
| `render.yaml` | ✅ gotowy blueprint (serwis `fiszki-en`) |
| `package-lock.json` spójny z `package.json` | ✅ `npm ci` przejdzie |
| Binarki dla Linuksa w lockfile | ✅ esbuild, rollup, tailwind-oxide, lightningcss |
| Sekrety w repozytorium | ✅ brak — aplikacja nie ma kluczy API |
| Tożsamość Gita | ✅ ustawiona **lokalnie w repo** (nie globalnie) |
| Repozytorium Gita | ✅ gałąź `main`, pierwszy commit lokalny |
| Zdalne `origin` | ✅ `https://github.com/KonradPrywanie/fiszki-en.git` (publiczne) |
| Wypchnięte na GitHub | ✅ 2026-12-01 — `main` istnieje w zdalnym repozytorium |
| Poświadczenia do pusha | ✅ zapamiętane — `git push` nie pytał o logowanie |
| Serwis na Renderze | ✅ założony z blueprintu 2026-12-01 (serwis `fiszki-en`; adres w panelu Rendera) |
| Instalacja na iPhonie | ✅ działa, razem z wymową (potwierdzone 2026-12-01) |

**Kolejne wersje publikuje się jednym poleceniem** — patrz „Aktualizacje" niżej.
Kroki 1–3 są już zrobione i zostają jako instrukcja na wypadek odtwarzania
wdrożenia od zera.

---

## Zanim wypchniesz pierwszy raz — co stanie się jawne

Przeczytaj to raz, przed krokiem 1. Tego nie da się potem cofnąć jednym kliknięciem.

**Decyzja (2026-12-01): repozytorium publiczne** — tak jak FitPlanner i FITKonrad.
Jawne będą więc: kod, historia zmian, baza słówek i adres e-mail z commitów.

1. **Baza słówek będzie publiczna niezależnie od rodzaju repozytorium.** Aplikacja
   pobiera ją z adresu `https://…onrender.com/data/words.json` — każdy, kto zna adres
   serwisu, może ten plik ściągnąć (5744 hasła z przykładami). To samo dotyczy
   `grammar.json` i `texts.json`. Tak działa każda aplikacja bez logowania.
2. **Repozytorium publiczne** (tak jak FitPlanner i FITKonrad) dodatkowo pokazuje
   cały kod, historię zmian i **adres e-mail z commitów**.
3. **Repozytorium prywatne** ukrywa kod i historię — ale nie pliki z punktu 1. Render
   potrafi budować z prywatnych repozytoriów (dostaje dostęp przez aplikację GitHuba);
   na tym koncie nie było to jeszcze sprawdzane, bo oba dotychczasowe są publiczne.

Postęp nauki nie jest częścią żadnego z tych punktów: nie opuszcza urządzenia.

Jeśli nie chcesz pokazywać prywatnego adresu w commitach, GitHub daje zamiennik
`ID+login@users.noreply.github.com` (Settings → Emails). Zmień go **przed** pushem:

```bash
git -C "C:\AI\Claude\FiszkiPWA" config user.email "ID+KonradPrywanie@users.noreply.github.com"
git -C "C:\AI\Claude\FiszkiPWA" commit --amend --reset-author --no-edit
```

## Co już jest zrobione

Repozytorium jest zainicjowane i zacommitowane. Tożsamość ustawiono **lokalnie
w tym repo**, nie globalnie:

```
Konrad Karabacz <konrad.karabacz@gmail.com>
```

Powód lokalnego zakresu: to maszyna z adresem służbowym, a prywatny adres nie
powinien wchodzić do firmowych repozytoriów.

Do repozytorium NIE weszły: `node_modules/`, `dist/`, `dev-dist/`, `*.tsbuildinfo`
ani `.claude/`. Weszły natomiast **wygenerowane dane** (`public/data/*.json`) —
Render nie ma dostępu do folderu wersji okienkowej, więc musi dostać gotowe pliki.

## Krok 1 — wypchnij na GitHub

*Zrobione 2026-12-01.*

Załóż na koncie `KonradPrywanie` repozytorium **`fiszki-en`** — **publiczne** i
**puste**: bez README, bez .gitignore i bez licencji, inaczej push się odbije.
Algorytm skrótów zostaw na **SHA-1** — lokalne repozytorium jest w SHA-1, a tego
ustawienia nie da się zmienić po utworzeniu.
Zdalne `origin` jest już ustawione, więc potem wystarczy:

```bash
git -C "C:\AI\Claude\FiszkiPWA" push -u origin main
```

Według `DEPLOY.md` FitPlannera poświadczenia do GitHuba są na tym komputerze
zapamiętane i push nie pyta o logowanie; gdyby Git jednak poprosił, otworzy okno
przeglądarki.

## Krok 2 — Render

1. [dashboard.render.com](https://dashboard.render.com) → **New** → **Blueprint**.
2. Wskaż repozytorium `fiszki-en`. Render odczyta `render.yaml` i sam ustawi: serwis
   statyczny, `npm ci && npm run build`, katalog `dist`, przepisanie `/*` →
   `/index.html`, nagłówki cache i automatyczne wdrażanie.
3. **Apply**. Pierwszy build ok. 2–3 minuty.
4. Dostaniesz adres `https://fiszki-en.onrender.com` — albo z losowym przyrostkiem
   (`fiszki-en-xxxx`), jeśli nazwa jest już zajęta. Nazwy serwisów są wspólne dla
   wszystkich użytkowników Rendera.

Jeśli build padnie na wersji Node, w ustawieniach serwisu dodaj zmienną
`NODE_VERSION` = `22`. Plik `.node-version` prosi o Node 24 (na nim projekt jest
budowany lokalnie), ale aplikacja buduje się też na 22.

Bez blueprintu: **New → Static Site**, ręcznie `npm ci && npm run build` i `dist`,
a potem **koniecznie** reguła *Rewrite* `/*` → `/index.html` w zakładce
Redirects/Rewrites. Bez niej odświeżenie strony na `/ustawienia` zwróci 404.

## Krok 3 — instalacja na telefonie

**iPhone**
1. Otwórz adres w **Safari** — na iOS tylko Safari instaluje PWA.
2. **Udostępnij** → **Dodaj do ekranu głównego**.
3. Uruchom z ikony: powinno otworzyć się bez paska adresu.
4. Test offline: tryb samolotowy i ponowne uruchomienie z ikony.

**Android (Chrome)**: menu ⋮ → **Zainstaluj aplikację**.

Po instalacji sprawdź w Ustawieniach aplikacji listę **Głos** — powinny być na niej
angielskie głosy systemu. Jeśli jest pusta, głosy dodaje się w ustawieniach telefonu
(iOS: *Dostępność → Treść mówiona → Głosy*; Android: *Zamiana tekstu na mowę*).

---

## Aktualizacje — publikowanie nowych wersji

Adres się nie zmienia, więc każde urządzenie dostaje nową wersję samo.

```bash
cd "C:\AI\Claude\FiszkiPWA" && git add -A && git commit -m "opis zmiany" && git push
```

Render sam wykryje push, przebuduje i podmieni wersję. Postęp widać w zakładce
**Events** serwisu.

### Nowa partia słówek (albo poprawka w gramatyce / czytankach)

Źródłem prawdy jest folder wersji okienkowej `C:\AI\Angielski\data`. Po zmianie tam:

```bash
cd "C:\AI\Claude\FiszkiPWA" && npm run data && npm test
```

`npm run data` przepisuje `public/data/*.json` i wzorzec testów
(`src/domain/__golden__/golden.json`); potem commit i push jak wyżej. Jeśli o tym
zapomnisz, przypomni test „wygenerowane dane są aktualne względem źródła”.

**Postęp użytkownika przeżywa aktualizację bazy**: jest przypięty do identyfikatora
hasła (`kategoria:część_mowy:słowo`), nie do pozycji w pliku. Zmiana kategorii albo
pisowni hasła w wersji okienkowej tworzy z punktu widzenia postępu nowe słowo —
tak samo jak tam.

### Zanim wypchniesz — sprawdź lokalnie

Zajmuje kilkanaście sekund i wyłapuje rzeczy, których dev server nie pokazuje:

```bash
npm --prefix "C:\AI\Claude\FiszkiPWA" test
npm --prefix "C:\AI\Claude\FiszkiPWA" run build
npm --prefix "C:\AI\Claude\FiszkiPWA" run preview
```

### Jak aktualizacja dociera do zainstalowanej PWA

Service worker jest w trybie `autoUpdate`, a `sw.js` ma wyłączony cache, więc
przeglądarka sprawdza nową wersję przy każdym otwarciu. W praktyce: **pierwsze
otwarcie po wdrożeniu może jeszcze pokazać starą wersję**, nowa wchodzi przy
następnym. To normalne zachowanie service workera, nie błąd.

Jeśli chcesz wymusić od razu: zamknij aplikację całkowicie (przesuń w górę
w przełączniku aplikacji) i otwórz ponownie.

### Cofnięcie nieudanej wersji

Render trzyma historię wdrożeń. W zakładce **Events** wybierz starsze wdrożenie
i **Redeploy** — nie trzeba niczego cofać w Gicie.

---

## O czym warto wiedzieć

**Adres jest publiczny.** Każdy, kto zna link, otworzy aplikację — ale zobaczy pustą
naukę od zera, bo postęp nie opuszcza urządzenia. Nie ma kont ani serwera. Zamknięcie
dostępu hasłem jest u Rendera funkcją płatną.

**Postęp jest per przeglądarka, nie per konto.** To, czego nauczysz się na telefonie,
nie pojawi się na komputerze i odwrotnie. Między urządzeniami przenosi go plik:
*Ustawienia → Dane → Zapisz kopię* na jednym i *Wczytaj plik → Scal* na drugim.
Scalanie bierze dla każdego słowa nowszy stan, więc można je powtarzać w obie strony.

**Postęp z wersji okienkowej** wczytuje ten sam przycisk: plik
`%LOCALAPPDATA%\FiszkiEN\progress.json`. W drugą stronę (z przeglądarki do wersji
okienkowej) nie ma jeszcze drogi — patrz `PROGRESS.md`.

**Kopia to jedyne zabezpieczenie.** Zgubiony telefon albo wyczyszczone dane
przeglądarki = utrata postępu. Safari usuwa dane stron nieużywanych przez 7 dni,
o ile aplikacja nie jest zainstalowana na ekranie głównym; instalacja to wyłącza.

**Aktualizacja kodu NIE usuwa postępu.** IndexedDB przeżywa wdrożenie. Jedyny
wyjątek to zmiana struktury bazy bez migracji — dlatego każda zmiana tabel wymaga
nowego bloku `.version(n).stores(...)` w `src/db/db.ts`, nigdy edycji wersji już
wydanej.

**Darmowy plan** dla serwisów statycznych nie usypia (to dotyczy tylko serwisów
z własnym serwerem), więc aplikacja odpowiada od razu. Limity planu Hobby są wspólne
dla wszystkich Twoich serwisów statycznych na koncie.

**Teksty do czytania** (`public/data/texts.json`) pochodzą z gov.uk (Open Government
Licence v3.0 — wymaga podania źródła) i z NASA (domena publiczna). Każdy tekst ma
w pliku pole `credit` i `url`. Ekran czytanek, który pokaże atrybucję przy tekście,
to kolejny etap — do tego czasu aplikacja tych tekstów nie wyświetla ani nie pobiera.
