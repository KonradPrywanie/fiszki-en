# -*- coding: utf-8 -*-
"""Generuje dane aplikacji z bazy wersji okienkowej (C:\\AI\\Angielski).

Uruchomienie (z katalogu projektu):

    npm run data
    python scripts/build_data.py --src "D:\\inne\\miejsce\\Angielski"

ZRODLEM PRAWDY jest folder wersji okienkowej - ten skrypt tylko z niego CZYTA:

    <src>/data/words.json     -> public/data/words.json            (zwarty JSON)
    <src>/data/grammar.json   -> public/data/grammar.json
    <src>/data/texts.json     -> public/data/texts.json
    <src>/data/grammar.json   -> public/data/lexicon-grammar.json  (same wyrazy)
    <src>/core.py             -> src/domain/__golden__/golden.json (wzorzec)

Wygenerowanych plikow NIE edytuje sie recznie - po kazdej zmianie bazy w wersji
okienkowej (nowa partia slowek, poprawka w gramatyce) uruchom skrypt jeszcze raz
i zacommituj wynik.

Dlaczego `lexicon-grammar.json`: slownik znanych form (`build_lexicon`) w wersji
okienkowej jest budowany z bazy slowek ORAZ z cwiczen gramatycznych. Zeby
sprawdzanie wpisanych odpowiedzi dzialalo identycznie, a przegladarka nie musiala
przy pierwszym wejsciu pobierac calej gramatyki (ok. 440 kB), wyciagamy z niej
tutaj same wyrazy (ok. 30 kB).

Dlaczego `golden.json`: logika w `src/domain/` jest portem `core.py` na
TypeScript. Oprocz przeniesionych testow jednostkowych porownujemy wyniki obu
implementacji na tych samych danych: skrypt uruchamia PRAWDZIWY `core.py`
i zapisuje jego odpowiedzi, a `src/domain/golden.test.ts` sprawdza, czy
TypeScript daje to samo (zaokraglenia SM-2, literowki, slownik, luki).

Wymaga Pythona 3.8+ (sama biblioteka standardowa).
"""
import argparse
import datetime
import hashlib
import json
import os
import random
import sys

# Importujemy core.py z folderu wersji okienkowej - bez zapisywania tam
# plikow .pyc (folder zrodlowy ma zostac nietkniety).
sys.dont_write_bytecode = True

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DEFAULT_SRC = os.environ.get("FISZKI_SRC", r"C:\AI\Angielski")

OUT_DATA = os.path.join(ROOT, "public", "data")
OUT_GOLDEN = os.path.join(ROOT, "src", "domain", "__golden__")

# Staly "dzisiejszy dzien" dla wzorca - core.py pyta o date systemowa, a wzorzec
# musi byc powtarzalny (ten sam wynik przy kazdym uruchomieniu skryptu).
GOLDEN_TODAY = datetime.date(2026, 3, 16)      # poniedzialek
SEED = 20261201


def sha256_text(text):
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def read_json(path):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def write_json(path, data):
    """Zwarty JSON, LF, UTF-8 bez BOM. Zapis tylko gdy tresc sie zmienila."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n"
    old = None
    if os.path.exists(path):
        with open(path, "r", encoding="utf-8", newline="") as f:
            old = f.read()
    if old != text:
        with open(path, "w", encoding="utf-8", newline="\n") as f:
            f.write(text)
    return len(text.encode("utf-8")), old != text


# --------------------------------------------------------------------------
# Kontrola danych zrodlowych - lepiej zatrzymac sie tutaj niz wypchnac
# zepsuta baze do przegladarki
# --------------------------------------------------------------------------
def check_words(core, words):
    problems = []
    seen = set()
    for i, w in enumerate(words):
        tag = "#{} {!r}".format(i, w.get("en") if isinstance(w, dict) else w)
        if not isinstance(w, dict):
            problems.append(tag + ": wpis nie jest obiektem")
            continue
        if sorted(w) != sorted(core.WORD_KEYS):
            problems.append(tag + ": pola {}".format(sorted(w)))
            continue
        if w["pos"] not in core.POS_CHOICES or w["level"] not in core.LEVELS:
            problems.append(tag + ": pos/level {}/{}".format(w["pos"], w["level"]))
        if w["stage"] not in core.STAGES:
            problems.append(tag + ": stage {!r}".format(w["stage"]))
        if not w["pl"] or not all(isinstance(p, str) and p.strip() for p in w["pl"]):
            problems.append(tag + ": puste tlumaczenie")
        wid = core.word_id(w)
        if wid in seen:
            problems.append(tag + ": duplikat id " + wid)
        seen.add(wid)
    return problems


# --------------------------------------------------------------------------
# Wzorzec z prawdziwego core.py
# --------------------------------------------------------------------------
class _Clock(object):
    """Podmienia zegar w core.py: datetime.date.today() zwraca ustawiony dzien."""

    def __init__(self, core):
        outer = self
        self.day = GOLDEN_TODAY

        class FakeDate(datetime.date):
            @classmethod
            def today(cls):
                d = outer.day
                return cls(d.year, d.month, d.day)

        class FakeDatetimeModule(object):
            date = FakeDate
            timedelta = datetime.timedelta
            datetime = datetime.datetime

        core.datetime = FakeDatetimeModule

    def set(self, offset):
        self.day = GOLDEN_TODAY + datetime.timedelta(days=offset)


def golden_round():
    xs = [0.0, 0.5, 1.5, 2.5, 3.5, 4.5, 7.5, 12.5, 0.49999999999999994, 2.4999999999999996,
          2.5000000000000004, 1.2, 3.6, 4.8, 6.0, 37.5, 38.5, 364.5, 365.5, 474.5, 1e15 + 0.5]
    r3 = [2.5, 2.36, 2.18, 1.3, 2.0625, 2.1875, 2.3125, 2.4375, 1.0005, 2.6745, 2.675,
          2.1799999999999997, 2.0400000000000005, 1.9600000000000002, 2.2199999999999998,
          0.0005, 0.0015, 0.0025, 1.3125, 1.4375, 2.9999, 2.99951, 3.0, 2.55, 2.6, 2.4500000000000006]
    return {
        "int": [[x, int(round(x))] for x in xs],
        "three": [[x, round(x, 3)] for x in r3],
    }


def golden_sm2(core):
    ivls = list(range(0, 31)) + [38, 45, 60, 100, 120, 250, 364, 365]
    reps = [0, 1, 2, 3, 5]
    efs = [1.3, 1.36, 1.5, 1.86, 2.0, 2.18, 2.36, 2.5, 2.6, 2.7, 3.0]
    grades = list(core.GRADES)
    out = []
    for ivl in ivls:
        for rep in reps:
            for ef in efs:
                for g in grades:
                    out.append(list(core.sm2_next(ivl, rep, ef, g)))
    # Lancuchy ocen: wylapuja roznice, ktore narastaja w EF przez wiele krokow.
    rnd = random.Random(SEED)
    chains = []
    letters = {"a": "again", "h": "hard", "g": "good", "e": "easy"}
    for _ in range(150):
        seq = "".join(rnd.choice("ahgggggee") for _ in range(40))
        ivl, rep, ef = 0, 0, core.SM2_DEFAULT_EF
        steps = []
        for ch in seq:
            ivl, rep, ef = core.sm2_next(ivl, rep, ef, letters[ch])
            steps.append([ivl, rep, ef])
        chains.append({"grades": seq, "steps": steps})
    return {"ivls": ivls, "reps": reps, "efs": efs, "grades": grades, "out": out,
            "chains": chains}


def _typos(word, rnd):
    """Kilka znieksztalcen wyrazu: brak litery, nadmiar, podmiana, zamiana sasiednich."""
    out = []
    n = len(word)
    if n < 2:
        return out
    i = rnd.randrange(n)
    out.append(word[:i] + word[i + 1:])                                   # brak
    i = rnd.randrange(n + 1)
    out.append(word[:i] + rnd.choice("aeiorstln") + word[i:])             # nadmiar
    i = rnd.randrange(n)
    out.append(word[:i] + rnd.choice("aeioustrnlcd") + word[i + 1:])      # podmiana
    i = rnd.randrange(n - 1)
    out.append(word[:i] + word[i + 1] + word[i] + word[i + 2:])           # zamiana
    i = rnd.randrange(n)
    j = rnd.randrange(n)
    two = list(word)
    two[i], two[j] = "x", "q"
    out.append("".join(two))                                              # dwa bledy
    return out


def golden_typed(core, words, lex):
    rnd = random.Random(SEED + 1)
    cases = []

    def add(typed, expected):
        cases.append([typed, expected,
                      bool(core.check_typed(typed, expected, lex)),
                      bool(core.check_typed(typed, expected))])

    sample = rnd.sample(range(len(words)), 700)
    for idx in sample:
        w = words[idx]
        en = w["en"]
        for t in _typos(en, rnd):
            add(t, [en])
        add("the " + en, [en])
        add(en.upper() + ".", [en])
        pl = list(w["pl"])
        for p in pl:
            add(core.fold_diacritics(p), pl)
            for t in _typos(p, rnd)[:3]:
                add(t, pl)
            if "(" in p:
                add(core._PAREN_RE.sub(" ", p), pl)
                add(p.replace("(", " ").replace(")", " "), pl)

    # Hasla bazy, ktore roznia sie od siebie jedna litera - "literowka" jest tu
    # innym istniejacym slowem i NIE moze byc wybaczona.
    ens = sorted({w["en"].lower() for w in words if " " not in w["en"] and len(w["en"]) >= 4})
    by_len = {}
    for e in ens:
        by_len.setdefault(len(e), []).append(e)
    near = []
    for e in ens:
        for other in by_len.get(len(e), []) + by_len.get(len(e) + 1, []):
            if other != e and (core._within_one(e, other) or core._one_transposition(e, other)):
                near.append((e, other))
    rnd.shuffle(near)
    for a, b in near[:400]:
        add(a, [b])
        add(b, [a])

    for typed, expected in (
            ("affect", ["effect"]), ("quite", ["quiet"]), ("than", ["then"]),
            ("efect", ["effect"]), ("recieve", ["receive"]), ("freind", ["friend"]),
            ("invoices", ["invoice"]), ("parent", ["parents"]), ("", ["invoice"]),
            ("   ", ["invoice"]), ("teh", ["the"]), ("cat", ["cot"]),
            ("ksiazka", ["książka"]), ("zolw", ["żółw"]), ("KSIĄŻKA", ["książka"]),
            ("zwalniać", ["zwalniać (z pracy)"]), ("z pracy", ["zwalniać (z pracy)"]),
            ("zwalniac z pracy", ["zwalniać (z pracy)"]), ("a", ["a"]), ("the", ["the"]),
            ("an invoice!", ["invoice"]), ("don’t", ["don't"]), ("its", ["it's"]),
            ("ice cream", ["ice-cream"]), ("icecream", ["ice cream"]),
            ("well known", ["well-known"]), ("to go", ["go"]), ("the the", ["the"])):
        add(typed, expected)
    return cases


def golden_synonyms(core, words, pl_index):
    rnd = random.Random(SEED + 2)
    cases = []
    idxs = list(range(len(words)))
    rnd.shuffle(idxs)
    for idx in idxs:
        w = words[idx]
        others = set()
        for p in w["pl"]:
            for v in core._answer_variants(p):
                others |= pl_index.get(v, set())
        own = core._norm(w["en"])
        others.discard(own)
        if not others:
            continue
        other = sorted(others)[0]
        for typed in (other, "the " + other, other.upper(), w["en"], "zupelnie inne", ""):
            cases.append([typed, idx, core.synonym_answer(typed, w, pl_index)])
        if len(cases) >= 900:
            break
    return cases


def golden_variants(core, words):
    rnd = random.Random(SEED + 3)
    raws = []
    for w in words:
        for s in [w["en"]] + list(w["pl"]):
            if "(" in s or "'" in s or "-" in s or s.split()[0].lower() in ("a", "an", "the"):
                raws.append(s)
    rnd.shuffle(raws)
    raws = raws[:400] + ["", "  ", "a", "the", "The (old) house", "(tylko nawias)",
                         "to be (am, is, are)", "A.", "an  apple ", "’quoted’", "ĄĆĘ ŁŃÓ"]
    return [[s, sorted(core._answer_variants(s))] for s in raws]


def golden_normalize(core):
    samples = ["  Faktura  ", "invoice.", '"Don\'t!"', "a   b", "   ", "ŻÓŁW i gęś",
               "the UK’s", "café", "naïve", "(test)", "..!?;:", "tab\there", "nb\u00a0sp",
               "Über", "x\u2009y", "line\nbreak", "\ufefffeff", "it`s", "´acute´", "İstanbul",
               "ΑΣ", "Straße", "ǅ"]
    return [[s, core.normalize_answer(s), core.fold_diacritics(s), core._norm(s)]
            for s in samples]


def golden_gaps(core, words):
    sentences = []
    for w in words:
        item = core.build_gap(w, [], 1)
        sentences.append(item["sentence"] if item else "<NONE>")
    return {"count": len(sentences),
            "sha256": sha256_text("\n".join(sentences)),
            "sample": [[i, sentences[i]] for i in range(0, len(sentences), 97)]}


def golden_history(core, clock, words):
    """Symulacja kilkunastu dni nauki na prawdziwym core.py.

    Zapisujemy kolejne operacje i stan koncowy; test w TypeScripcie odtwarza
    te same operacje i porownuje stan co do pola, a potem agregaty.
    """
    rnd = random.Random(SEED + 4)
    pool = words[:600]
    progress = {}
    ops = []
    for day in range(-20, 1):
        clock.set(day)
        seen_ids = [wid for wid in progress]
        todo = rnd.sample(range(len(pool)), 14)
        if seen_ids:
            back = rnd.sample(seen_ids, min(len(seen_ids), 22))
            todo += [next(i for i, w in enumerate(pool) if w["id"] == wid) for wid in back]
        for i in todo:
            wid = pool[i]["id"]
            roll = rnd.random()
            if roll < 0.08 and wid not in progress:
                ivl = rnd.randint(1, 400)
                core.mark_known(progress, wid, ivl=ivl)
                ops.append([day, "known", i, ivl])
            else:
                grade = rnd.choice(["again", "hard", "good", "good", "good", "easy",
                                    True, False])
                core.record_answer(progress, wid, grade)
                ops.append([day, "answer", i, grade])
    clock.set(0)
    plan = core.daily_plan(pool, progress, new_per_day=10, session_len=15)
    hard = core.hard_words(pool, progress, limit=25)

    # Ekran Statystyk - reguly z app.py (_build_stats, _sm2_chart), przepisane tu
    # 1:1, bo nie ma ich w core.py: dobor kategorii, srednia trudnych slow,
    # rozklad interwalow.
    cstats = core.category_stats(pool, progress)
    started = [r for r in cstats if r["seen"]]
    started.sort(key=lambda r: (-r["due"], -r["seen"]))
    hard_all = core.hard_words(pool, progress, limit=200)
    buckets = [(0, 0), (1, 1), (2, 6), (7, 21), (22, 84), (85, 10 ** 6)]
    counts = [0] * len(buckets)
    for w in pool:
        st = progress.get(w["id"])
        if not isinstance(st, dict):
            counts[0] += 1
            continue
        ivl = int(st.get("ivl", 0))
        for bi, (lo, hi) in enumerate(buckets):
            if lo <= ivl <= hi:
                counts[bi] += 1
                break
    stats_view = {
        "shown_cats": {str(n): [r["cat"] for r in (started or cstats)[:n]] for n in (1, 2, 3, 10)},
        "shown_cats_fresh": [r["cat"] for r in
                             ([] or core.category_stats(pool, {}))[:10]],
        "hard_count": len(hard_all),
        "hard_worst": hard_all[0]["word"]["id"] if hard_all else None,
        "hard_avg": sum(r["acc"] for r in hard_all) // len(hard_all) if hard_all else None,
        "buckets": counts,
    }
    return {
        "stats_view": stats_view,
        "today": GOLDEN_TODAY.isoformat(),
        "pool": len(pool),
        "ops": ops,
        "progress": progress,
        "totals": core.totals(progress),
        "new_today": core.new_today(progress),
        "reviewed_today": core.reviewed_today(progress),
        "reviewed_today_pool100": core.reviewed_today(progress, {w["id"] for w in pool[:100]}),
        "known_count": core.known_count(progress),
        "hard_words": [[r["word"]["id"], r["wrong"], r["correct"], r["acc"]] for r in hard],
        "category_stats": core.category_stats(pool, progress),
        "stage_stats": {str(k): v for k, v in core.stage_stats(pool, progress).items()},
        "due_ids": sorted(w["id"] for w in pool if core.is_due(progress, w["id"])
                          and core.seen(progress, w["id"])),
        "learned_ids": sorted(w["id"] for w in pool if core.is_learned(progress, w["id"])),
        "plan": {
            "review_dues": [progress[w["id"]].get("due") or "" for w in plan["reviews"]],
            "review_ids": sorted(w["id"] for w in plan["reviews"]),
            "new_count": len(plan["new"]),
            "new_levels": [w["level"] for w in plan["new"]],
            "new_done": plan["new_done"],
            "unseen": plan["unseen"],
            "session_len": len(plan["session"]),
            "done": plan["done"],
        },
        "next_intervals": {w["id"]: core.next_intervals(progress, w["id"])
                           for w in pool[:60]},
    }


def golden_grammar(core, clock, grammar_raw, lex):
    """Sprawdzanie cwiczen gramatycznych na calej bazie + statystyki tematow.

    Dla kazdego cwiczenia: odpowiedz wzorcowa, warianty z `accept`, zdanie
    z bledem (zadania "popraw blad") i kilka znieksztalcen - z wynikiem
    prawdziwego check_exercise.
    """
    rnd = random.Random(SEED + 6)
    topics = json.loads(json.dumps(grammar_raw))          # kopia - zrodla nie ruszamy
    for t in topics:
        for i, ex in enumerate(t.get("exercises") or []):
            ex["id"] = "{}#{}".format(t.get("id", "?"), i)
            ex["topic"] = t.get("id", "?")

    cases = []
    for t in topics:
        for ex in t["exercises"]:
            answer = ex["answer"]
            givens = [answer]
            if ex["type"] == "choice":
                givens += [o for o in ex.get("options") or [] if o != answer][:1]
                givens.append(answer + " ")
            else:
                givens += list(ex.get("accept") or [])[:1]
                if ex["type"] == "fix":
                    givens.append(ex["q"])
                givens.append(answer.upper().rstrip(".!?"))
                words = answer.split()
                wi = rnd.randrange(len(words))
                for typo in _typos(words[wi], rnd)[:3]:
                    givens.append(" ".join(words[:wi] + [typo] + words[wi + 1:]))
                if len(words) > 1:
                    givens.append(" ".join(words[:wi] + words[wi + 1:]))
            cases.append([[g, 1 if core.check_exercise(ex, g, lex) else 0]
                          for g in dict.fromkeys(givens)])

    # Kilka dni odpowiedzi na cwiczenia pierwszych tematow -> statystyki tematow.
    progress = {}
    ops = []
    for day in range(-9, 1):
        clock.set(day)
        for _ in range(30):
            ti = rnd.randrange(6)
            ei = rnd.randrange(len(topics[ti]["exercises"]))
            ok = rnd.random() < 0.7
            core.record_answer(progress, topics[ti]["exercises"][ei]["id"], ok)
            ops.append([day, ti, ei, ok])
    clock.set(0)
    return {
        "cases": cases,
        "count": sum(len(row) for row in cases),
        "ops": ops,
        "topic_stats": [core.topic_stats(t, progress) for t in topics[:8]],
        "diff_counts": [core.diff_counts(t) for t in topics],
        "due_only_ids": [sorted(e["id"] for e in core.grammar_session(t, progress, limit=99,
                                                                    only_due=True))
                         for t in topics[:6]],
        "full": [[ti, ei, core.gap_filled(ex["q"], ex["answer"])]
                 for ti, t in enumerate(topics) for ei, ex in enumerate(t["exercises"])
                 if ex["type"] != "fix" and ei % 9 == 0],
    }


def golden_activity(core, clock):
    clock.set(0)
    rnd = random.Random(SEED + 5)
    activity = {}
    for back in range(0, 120):
        if rnd.random() < 0.55 or back in (0, 1, 2):
            d = GOLDEN_TODAY - datetime.timedelta(days=back)
            activity[d.isoformat()] = rnd.randint(1, 60)
    grid = core.activity_grid(activity, weeks=12)
    summary = core.activity_summary(activity, weeks=12)

    # Podpisy kalendarza i wykresu 30 dni - reguly z app.py (_activity_card,
    # _heat_hint, _activity_bars), przepisane tu 1:1.
    months = ("sty", "lut", "mar", "kwi", "maj", "cze",
              "lip", "sie", "wrz", "paź", "lis", "gru")
    month_labels = []
    for col in grid:
        first = next((it for it in col if it), None)
        month_labels.append(months[first[0].month - 1] if first and first[0].day <= 7 else None)
    hints = []
    for col in grid[::3]:
        for it in col[::2]:
            if it:
                day, cnt = it
                hints.append([day.isoformat(), cnt, "{}.{:02d}  —  {} {}".format(
                    day.day, day.month, cnt, "odpowiedzi" if cnt != 1 else "odpowiedź")])
    hints.append(["2026-01-05", 1, "5.01  —  1 odpowiedź"])
    days30 = core.last_days_counts(activity, 30)
    bars = {
        "labels": ["{}.{}".format(d.day, d.month) if i % 5 == 0 or i == len(days30) - 1 else None
                   for i, (d, _) in enumerate(days30)],
        "counts": [c for _, c in days30],
        "max": max([c for _, c in days30] + [1]),
        "sum": sum(c for _, c in days30),
        "empty_max": max([c for _, c in core.last_days_counts({}, 30)] + [1]),
    }
    done = summary["today"]
    return {
        "month_labels": month_labels,
        "hints": hints,
        "bars": bars,
        "goal_fracs": [[d, g, min(1.0, d / max(1, g))] for g in (10, 20, 30, 50, 0)
                       for d in (0, 1, 7, done, 20, 49, 50, 120)],
        "today": GOLDEN_TODAY.isoformat(),
        "activity": activity,
        "streak": core.current_streak(activity),
        "last7": [[d.isoformat(), n] for d, n in core.last_days_counts(activity, 7)],
        "grid": [[None if c is None else [c[0].isoformat(), c[1]] for c in col]
                 for col in grid],
        "summary": dict(summary, best_day=summary["best_day"].isoformat()
                        if summary["best_day"] else None),
        "shades": [[n, goal, core.activity_shade(n, goal)]
                   for goal in (0, None, 10, 20, 30, 50) for n in (0, 1, 3, 5, 6, 9, 12, 20, 50)],
    }


def reading_state(core, index):
    """Stan slowa do wzorca czytanek, wyliczany z numeru hasla w bazie.

    Ta sama regula jest w `golden.test.ts` - dzieki temu postepu nie trzeba
    zapisywac we wzorcu. Piec przypadkow pokrywa wszystkie kombinacje
    "opanowane" x "do powtorki", od ktorych zalezy wybor luk.
    """
    k = (index * 7919) % 10
    if k < 3:
        return None                                   # slowo nowe
    ivl, due = ((30, 12), (30, 12), (4, -1), (4, -1), (25, 0), (6, 3), (6, 3))[k - 3]
    st = core.new_state()
    st.update(ivl=ivl, rep=2, correct=2,
              last=(GOLDEN_TODAY - datetime.timedelta(days=1)).isoformat(),
              due=(GOLDEN_TODAY + datetime.timedelta(days=due)).isoformat())
    return st


def golden_reading(core, clock, words, texts):
    """Czytanki: slowa znalezione w kazdym tekscie, wybor luk, formy dystraktorow.

    Dystraktorow nie porownujemy (sa losowane) - tylko to, co wynika z samego
    tekstu, bazy i postepu: ktore slowa zostaly znalezione i ktore wybrane.
    """
    clock.set(0)
    rnd = random.Random(SEED + 7)
    stage1 = [w for w in words if core.word_stage(w) == core.STAGE1]
    progress = {}
    for i, w in enumerate(words):
        st = reading_state(core, i)
        if st is not None:
            progress[w["id"]] = st

    def cand_sha(cands):
        return sha256_text("\n".join("{}\t{}\t{}\t{}".format(
            g["start"], g["end"], g["text"], g["word"]["id"]) for g in cands))

    def gap_rows(ex):
        """[pozycja w tekscie, forma z tekstu, id hasla] dla kazdej luki."""
        rows, pos = [], 0
        for kind, value in ex["parts"]:
            if kind == "text":
                pos += len(value)
            else:
                g = ex["gaps"][value]
                rows.append([pos, g["answer"], g["word"]["id"]])
                pos += len(g["answer"])
        return rows

    rows = []
    inflected = []
    for t in texts:
        body = t["body"]
        cands = core.find_gap_candidates(body, words)
        cands1 = core.find_gap_candidates(body, stage1)
        # Liczba luk: regula z app.py (start_text) - jedna na 25 slow, 5-12.
        max_gaps = min(12, max(5, len(body.split()) // 25))
        rows.append({
            "id": t["id"],
            "words": len(body.split()),
            "max_gaps": max_gaps,
            "cands": len(cands), "cands_sha": cand_sha(cands),
            "cands1": len(cands1), "cands1_sha": cand_sha(cands1),
            "cands_b2": len(core.find_gap_candidates(body, words, None, "B2")),
            "gaps_none": gap_rows(core.build_text_exercise(t, stage1, None, max_gaps=max_gaps)),
            "gaps_prog": gap_rows(core.build_text_exercise(t, stage1, progress,
                                                           max_gaps=max_gaps)),
            "gaps_all8": gap_rows(core.build_text_exercise(t, words, {}, max_gaps=8)),
            "find_prog": [[x["pl"], x["answer"], x["word"]["id"]] for x in
                          core.build_find_exercise(t, stage1, progress, count=8)["targets"]],
        })
        inflected += [(g["word"]["en"], g["text"]) for g in cands
                      if g["text"].lower() != g["word"]["en"].lower()]

    # inflect_like: siatka przypadkow brzegowych + formy odmienione z tekstow.
    distractors = ["carry", "play", "box", "watch", "wish", "buzz", "go", "make", "agree",
                   "see", "Tidy", "y", "a", "class", "die", "stay", "study", "PLAN", "free"]
    grid = []
    for b in ["study", "play", "announce", "plan", "stop", "cost", "go", "watch", "agree",
              "tie", "be", "ox", "Carry"]:
        answers = [b, b.upper(), b + "s", b + "es", b[:-1] + "ies", b + "ed", b + "d",
                   b[:-1] + "ied", b + "ing", b[:-1] + "ing", b + b[-1] + "ing",
                   b + b[-1] + "ed", "went", b + "er"]
        for a in dict.fromkeys(answers):
            grid.append([b, a, [core.inflect_like(d, b, a) for d in distractors]])
    all_en = [w["en"] for w in words]
    real = []
    pairs = sorted(set(inflected))
    for base, answer in rnd.sample(pairs, min(500, len(pairs))):
        other = rnd.choice(all_en)
        real.append([other, base, answer, core.inflect_like(other, base, answer)])

    # Wyniki tekstow: kilka dni czytania, takze z zerowa liczba luk.
    tprog = {}
    ops = []
    ids = ["fleet_of_spy_drones", "user_1", "user_2", "t"]
    for day in range(-6, 1):
        clock.set(day)
        for _ in range(4):
            tid = rnd.choice(ids)
            total = rnd.choice([0, 3, 5, 7, 8, 12])
            correct = rnd.randint(0, total)
            core.record_text_result(tprog, tid, correct, total)
            ops.append([day, tid, correct, total])
    clock.set(0)

    id_cases = []
    for text_ids, result_ids in (
            ([], []), (["user_2"], []), ([], ["user_4"]), (["fleet", "user_x", None], []),
            (["user_9", "user_10"], ["user_3"]), (["user_007"], []), (["xuser_5", "user_5a"], []),
            (["user_1"], ["user_12", "t"])):
        got = core.next_user_text_id([{"id": i} if i is not None else {} for i in text_ids],
                                     {i: {"done": 1} for i in result_ids})
        id_cases.append([text_ids, result_ids, got])

    return {
        "today": GOLDEN_TODAY.isoformat(),
        "stage1": len(stage1),
        "texts": rows,
        "inflect_distractors": distractors,
        "inflect_grid": grid,
        "inflect_real": real,
        "result_ops": ops,
        "results": tprog,
        "stats": {tid: core.text_stats({"id": tid}, tprog) for tid in ids + ["brak"]},
        "next_ids": id_cases,
    }


def build_golden(core, words_raw, grammar_raw, texts):
    words = [core._prep(dict(w), core.word_id(w), "base") for w in words_raw]
    lex = core.build_lexicon(words, grammar_raw)
    lex_words = core.build_lexicon(words)
    pl_index = core.build_pl_index(words)
    clock = _Clock(core)

    return {
        "round": golden_round(),
        "sm2": golden_sm2(core),
        "normalize": golden_normalize(core),
        "variants": golden_variants(core, words),
        "typed": golden_typed(core, words, lex),
        "synonyms": golden_synonyms(core, words, pl_index),
        "lexicon": {
            "size": len(lex), "sha256": sha256_text("\n".join(sorted(lex))),
            "size_words_only": len(lex_words),
            "sha256_words_only": sha256_text("\n".join(sorted(lex_words))),
        },
        "pl_index": {
            "size": len(pl_index),
            "sha256": sha256_text("\n".join(
                "{}\t{}".format(k, ",".join(sorted(v))) for k, v in sorted(pl_index.items()))),
        },
        "words": {
            "count": len(words),
            "ids_sha256": sha256_text("\n".join(w["id"] for w in words)),
            "stage_rule": "".join(str(core.word_stage(dict(w, stage=None))) for w in words_raw),
        },
        "gaps": golden_gaps(core, words),
        "history": golden_history(core, clock, words),
        "activity": golden_activity(core, clock),
        "grammar": golden_grammar(core, clock, grammar_raw, lex),
        "reading": golden_reading(core, clock, words, texts),
        "forecast":[[u, n, list(core.plan_forecast(u, n))]
                     for u in (0, 1, 9, 10, 11, 101, 3000, 5744) for n in (0, 5, 10, 15, 20)],
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--src", default=DEFAULT_SRC,
                    help="folder wersji okienkowej (domyslnie %(default)s)")
    args = ap.parse_args()
    src = os.path.abspath(args.src)
    data_dir = os.path.join(src, "data")
    for name in ("core.py", os.path.join("data", "words.json"),
                 os.path.join("data", "grammar.json"), os.path.join("data", "texts.json")):
        if not os.path.exists(os.path.join(src, name)):
            sys.exit("Brak pliku zrodlowego: {}".format(os.path.join(src, name)))

    sys.path.insert(0, src)
    import core  # noqa: E402  (prawdziwy core.py wersji okienkowej)

    words = read_json(os.path.join(data_dir, "words.json"))
    grammar = read_json(os.path.join(data_dir, "grammar.json"))
    texts = read_json(os.path.join(data_dir, "texts.json"))

    problems = check_words(core, words)
    if problems:
        sys.exit("Baza slowek ma bledy - nic nie zapisano:\n  " + "\n  ".join(problems[:30]))

    heads = set()
    for topic in grammar:
        for ex in topic.get("exercises") or []:
            for part in [ex.get("q", ""), ex.get("answer", "")] + \
                    list(ex.get("accept") or []) + list(ex.get("options") or []):
                heads.update(core._lex_tokens(part))

    meta = {
        "app_version_source": core.APP_VERSION,
        "source": {name: sha256_file(os.path.join(data_dir, name))
                   for name in ("words.json", "grammar.json", "texts.json")},
        "counts": {
            "words": len(words),
            "categories": len({w["cat"] for w in words}),
            "grammar_topics": len(grammar),
            "grammar_exercises": sum(len(t.get("exercises") or []) for t in grammar),
            "texts": len(texts),
            "grammar_heads": len(heads),
        },
    }

    report = []
    for name, data in (("words.json", words), ("grammar.json", grammar),
                       ("texts.json", texts), ("lexicon-grammar.json", sorted(heads)),
                       ("meta.json", meta)):
        size, changed = write_json(os.path.join(OUT_DATA, name), data)
        report.append((os.path.join("public", "data", name), size, changed))

    golden = build_golden(core, words, grammar, texts)
    golden["meta"] = meta
    size, changed = write_json(os.path.join(OUT_GOLDEN, "golden.json"), golden)
    report.append((os.path.join("src", "domain", "__golden__", "golden.json"), size, changed))

    print("Zrodlo: {}  (Fiszki EN {})".format(src, core.APP_VERSION))
    print("Hasel: {counts[words]}, kategorii: {counts[categories]}, tematow gramatyki: "
          "{counts[grammar_topics]} ({counts[grammar_exercises]} cwiczen), tekstow: "
          "{counts[texts]}".format(counts=meta["counts"]))
    for path, size, changed in report:
        print("  {:<44} {:>9} B  {}".format(path, size, "zmieniony" if changed else "bez zmian"))


if __name__ == "__main__":
    main()
