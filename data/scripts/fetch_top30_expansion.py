#!/usr/bin/env python3
"""Lumiere DB — expansão top-30 países + novelas/dramas/anime (2026-12-09).

Regras: só nomes oficiais, nunca IA. pt_br oficial quando existir, senão null.
en_us oficial quando existir e diferir do original. Sem duplicar (por QID e
por título+ano normalizado, contra o banco inteiro e dentro desta expansão).
Arquivos em data/titles/0108-*; lote 108 autorizado pelo Daniel para o
GitHub e para o app em 2026-12-11 (banco fundido de 104.070 títulos).

Fontes de popularidade:
- Filmes/séries/novelas/dramas: Wikidata, filmes/séries do país de origem
  (P495), ordenados por nº de sitelinks DESC (mesma medida `popularity`
  já usada no banco). Para os 10 países da pesquisa de top 10, os
  campeões de bilheteria/ingressos no mercado local entram primeiro
  (fonte: relatório top-10 2026-12-09, The Numbers / FilmeB-CinePOP /
  Wikipedia listas de maior bilheteria / KOBIS).
- Animes: Kitsu, ordenado por userCount DESC (popularidade de público).
"""
import glob, json, os, re, subprocess, sys, time, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTDIR = os.path.join(ROOT, "titles")
UA = "LumiereDB/1.0 (personal movie catalog; contact daniel2mt)"
LANGS = "pt|en|es|fr|de|it|ja|ko|zh|tr|th|ru|ar|hi|nl|sv|da|pl|cs|hu|el"

COUNTRIES = [
    ("Estados Unidos", "Q30"), ("Brasil", "Q155"), ("Japão", "Q17"),
    ("França", "Q142"), ("Coreia do Sul", "Q884"), ("Índia", "Q668"),
    ("Reino Unido", "Q145"), ("China", "Q148"), ("Alemanha", "Q183"),
    ("Itália", "Q38"), ("Argentina", "Q414"), ("Espanha", "Q29"),
    ("México", "Q96"), ("Canadá", "Q16"), ("Austrália", "Q408"),
    ("Rússia", "Q159"), ("Turquia", "Q43"), ("Irã", "Q794"),
    ("Tailândia", "Q869"), ("Nigéria", "Q1033"), ("Egito", "Q79"),
    ("Suécia", "Q34"), ("Dinamarca", "Q35"), ("Holanda", "Q55"),
    ("Bélgica", "Q31"), ("Suíça", "Q39"), ("Polônia", "Q36"),
    ("República Tcheca", "Q213"), ("Hungria", "Q28"), ("Grécia", "Q41"),
]
NOVELA_ORIGINS = [("Brasil", "Q155"), ("Turquia", "Q43"), ("México", "Q96"),
                  ("Colômbia", "Q739"), ("Argentina", "Q414"), ("Espanha", "Q29"),
                  ("Portugal", "Q45")]
DRAMA_ORIGINS = [("Coreia do Sul", "Q884"), ("Japão", "Q17"),
                 ("Tailândia", "Q869"), ("China", "Q148"), ("Taiwan", "Q865")]

# Box-office top 10 no mercado local (pesquisa 2026-12-09) — (título, ano)
BOX_OFFICE = {
    "Estados Unidos": [("Spider-Man: Brand New Day", 2026), ("Star Wars: The Force Awakens", 2015), ("Avengers: Endgame", 2019), ("Spider-Man: No Way Home", 2021), ("Avatar", 2009), ("Top Gun: Maverick", 2022), ("Black Panther", 2018), ("Avatar: The Way of Water", 2022), ("Avengers: Infinity War", 2018), ("Titanic", 1997)],
    "Brasil": [("Inside Out 2", 2024), ("Avengers: Endgame", 2019), ("Titanic", 1997), ("Spider-Man: Brand New Day", 2026), ("Spider-Man: No Way Home", 2021), ("The Lion King", 2019), ("Avengers: Infinity War", 2018), ("Jaws", 1975), ("Nothing to Lose", 2018), ("Avatar: The Way of Water", 2022)],
    "Japão": [("Demon Slayer: Mugen Train", 2020), ("Demon Slayer: Infinity Castle", 2025), ("Spirited Away", 2001), ("Titanic", 1997), ("Frozen", 2013), ("Your Name", 2016), ("Princess Mononoke", 1997), ("Kokuho", 2025), ("One Piece Film: Red", 2022), ("Harry Potter and the Philosopher's Stone", 2001)],
    "França": [("Titanic", 1997), ("Bienvenue chez les Ch'tis", 2008), ("The Intouchables", 2011), ("Snow White and the Seven Dwarfs", 1937), ("La Grande Vadrouille", 1966), ("Gone with the Wind", 1939), ("Avatar", 2009), ("Asterix & Obelix: Mission Cleopatra", 2002), ("Once Upon a Time in the West", 1968), ("The Jungle Book", 1967)],
    "Coreia do Sul": [("The Admiral: Roaring Currents", 2014), ("The King's Warden", 2026), ("Extreme Job", 2019), ("Along with the Gods: The Two Worlds", 2017), ("Ode to My Father", 2014), ("Avengers: Endgame", 2019), ("Frozen 2", 2019), ("Avatar", 2009), ("Veteran", 2015), ("12.12: The Day", 2023)],
    "Índia": [("Baahubali 2: The Conclusion", 2017), ("Pushpa 2: The Rule", 2024), ("Dhurandhar: The Revenge", 2026), ("Ramayana", 2026), ("Dhurandhar", 2025), ("KGF: Chapter 2", 2022), ("RRR", 2022), ("Kalki 2898 AD", 2024), ("Jawan", 2023), ("Stree 2", 2024)],
    "Reino Unido": [("Star Wars: The Force Awakens", 2015), ("Skyfall", 2012), ("Spider-Man: Brand New Day", 2026), ("No Time to Die", 2021), ("Spider-Man: No Way Home", 2021), ("Avatar", 2009), ("Barbie", 2023), ("Spectre", 2015), ("Avengers: Endgame", 2019), ("The Odyssey", 2026)],
    "China": [("Ne Zha 2", 2025), ("The Battle at Lake Changjin", 2021), ("Wolf Warrior 2", 2017), ("Hi, Mom", 2021), ("Ne Zha", 2019), ("The Wandering Earth", 2019), ("Zootopia 2", 2025), ("Full River Red", 2023), ("Detective Chinatown 3", 2021), ("Pegasus 3", 2026)],
    "Alemanha": [("The Jungle Book", 1967), ("Titanic", 1997), ("Once Upon a Time in the West", 1968), ("Doctor Zhivago", 1965), ("Harry Potter and the Philosopher's Stone", 2001), ("Trinity Is Still My Name", 1971), ("The Lord of the Rings: The Fellowship of the Ring", 2001), ("The Lion King", 1994), ("Der Schuh des Manitu", 2001), ("Avatar", 2009)],
    "Itália": [("Buen Camino", 2025), ("Avatar", 2009), ("Quo vado?", 2016), ("The Odyssey", 2026), ("Sole a catinelle", 2013), ("Titanic", 1997), ("Inside Out 2", 2024), ("Tolo Tolo", 2020), ("Avatar: The Way of Water", 2022), ("What a Beautiful Day", 2011)],
}

def curl(url, post=None):
    cmd = ["curl", "-s", "-g", "-m", "120", "-A", UA]
    if post is not None:
        cmd += ["-X", "POST", "--data-urlencode", "query=" + post,
                "--data-urlencode", "format=json"]
    cmd.append(url)
    for a in range(3):
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout
        time.sleep(5 * (a + 1))
    raise RuntimeError(f"curl falhou: {url[:120]}")

def sparql(q):
    for a in range(5):
        try:
            out = curl("https://query.wikidata.org/sparql", post=q)
            return json.loads(out)
        except Exception:
            time.sleep(15 * (a + 1))
    raise RuntimeError("sparql falhou após 5 tentativas")

def norm(s):
    return re.sub(r"\W+", "", (s or "").lower())

def wb_entities(qids):
    url = ("https://www.wikidata.org/w/api.php?action=wbgetentities&ids="
           + "|".join(qids)
           + "&props=labels|claims|sitelinks&languages=" + LANGS
           + "&languagefallback=1&format=json")
    return json.loads(curl(url))["entities"]

def year_from(claims):
    for prop in ("P577", "P571", "P580"):
        for c in claims.get(prop, []):
            v = c.get("mainsnak", {}).get("datavalue", {}).get("value", {})
            t = v.get("time", "") if isinstance(v, dict) else ""
            if t.startswith("+") and len(t) >= 5:
                try:
                    return int(t[1:5])
                except ValueError:
                    pass
    return None

def label(e, lang):
    lab = (e.get("labels") or {}).get(lang) or {}
    return lab.get("value") if lab.get("language") == lang else None

def generic_record(e, rtype):
    labels = e.get("labels", {})
    claims = e.get("claims", {})
    pt = label(e, "pt")
    en = label(e, "en")
    orig = None
    for c in claims.get("P1476", []):
        v = c.get("mainsnak", {}).get("datavalue", {}).get("value", {})
        if isinstance(v, dict) and v.get("text"):
            orig = v["text"]
            break
    if not orig:
        # rótulo no idioma original: tenta pt/es/en/ja/ko/zh/tr na ordem
        for lang in ("pt", "es", "en", "ja", "ko", "zh", "tr", "fr", "de", "it"):
            v = label(e, lang)
            if v:
                orig = v
                break
    if not orig:
        return None
    rec = {"id": "wd:" + e["id"], "type": rtype, "original": orig,
           "pt_br": pt if pt and norm(pt) != norm(orig) else None,
           "en_us": en if en and norm(en) != norm(orig) else None,
           "year": year_from(claims), "source": "wikidata", "wikidata": e["id"],
           "popularity": len(e.get("sitelinks", {}))}
    if rec["pt_br"]:
        rec["pt_br_source"] = "wikidata"
    return rec

def load_existing():
    ids, titles = set(), set()
    for path in glob.glob(os.path.join(ROOT, "titles", "*.jsonl")):
        with open(path, encoding="utf-8") as f:
            for line in f:
                try:
                    r = json.loads(line)
                except json.JSONDecodeError:
                    continue
                if r.get("wikidata"):
                    ids.add(r["wikidata"])
                if r.get("id"):
                    ids.add(r["id"])
                for k in ("original", "pt_br", "en_us", "ja"):
                    if r.get(k):
                        titles.add((norm(r[k]), r.get("year")))
    return ids, titles

def top_qids_by_country(kind_qid, country_qid, limit=120, extra_filter=""):
    q = (f"SELECT ?item ?n WHERE {{ ?item wdt:P31 wd:{kind_qid}; "
         f"wdt:P495 wd:{country_qid}. {extra_filter} "
         f"?item wikibase:sitelinks ?n. }} ORDER BY DESC(?n) LIMIT {limit}")
    d = sparql(q)
    time.sleep(3)
    return [b["item"]["value"].rsplit("/", 1)[-1]
            for b in d["results"]["bindings"]]

def fetch_records(qids, rtype):
    out = []
    for i in range(0, len(qids), 50):
        ents = wb_entities(qids[i:i + 50])
        for q in qids[i:i + 50]:
            if q in ents:
                r = generic_record(ents[q], rtype)
                if r:
                    out.append(r)
        time.sleep(0.5)
    return out

def search_qid(title, year):
    url = ("https://www.wikidata.org/w/api.php?action=wbsearchentities"
           "&search=" + urllib.parse.quote(title) + "&language=en&format=json")
    try:
        d = json.loads(curl(url))
    except Exception:
        return None
    for hit in d.get("search", [])[:3]:
        qid = hit["id"]
        ents = wb_entities([qid])
        if qid in ents:
            y = year_from(ents[qid].get("claims", {}))
            if y == year:
                return qid
    return None

def main():
    seen_ids, seen_titles = load_existing()
    print(f"banco atual: {len(seen_titles)} chaves título+ano, {len(seen_ids)} ids", flush=True)
    stats = {}

    def write_now(fname, recs):
        os.makedirs(OUTDIR, exist_ok=True)
        path = os.path.join(OUTDIR, fname)
        with open(path, "w", encoding="utf-8") as f:
            for r in recs:
                f.write(json.dumps(r, ensure_ascii=False) + "\n")
        json.dump(stats, open(os.path.join(ROOT, "scripts", "top30_expansion_stats.json"), "w"),
                  ensure_ascii=False, indent=2)
        print(f"{fname}: {len(recs)} registros gravados", flush=True)

    def process_list(name, records, rtype):
        """records já ordenados por prioridade; retorna (novos, já_tinham)."""
        new, already = [], 0
        for r in records:
            keys = [(norm(r["original"]), r.get("year"))]
            if r.get("pt_br"):
                keys.append((norm(r["pt_br"]), r.get("year")))
            if r.get("en_us"):
                keys.append((norm(r["en_us"]), r.get("year")))
            if r["id"] in seen_ids or r.get("wikidata") in seen_ids or any(k in seen_titles for k in keys):
                already += 1
                continue
            new.append(r)
            seen_ids.add(r["id"])
            if r.get("wikidata"):
                seen_ids.add(r["wikidata"])
            for k in keys:
                seen_titles.add(k)
        stats[name] = {"novos": len(new), "já_tinham": already}
        return new

    # ---------- FILMES: top 80 por país ----------
    films_new = []
    films_done = os.path.join(OUTDIR, "0108-films-top30.jsonl")
    if os.path.exists(films_done):
        print("filmes: arquivo 0108 já existe, pulando seção", flush=True)
        with open(films_done, encoding="utf-8") as f:
            films_new = [json.loads(l) for l in f if l.strip()]
    else:
     for country, cq in COUNTRIES:
        qids = top_qids_by_country("Q11424", cq, 120)
        recs = fetch_records(qids, "film")
        # box-office do mercado local entra primeiro
        bo = []
        for title, year in BOX_OFFICE.get(country, []):
            qid = search_qid(title, year)
            if qid:
                rr = fetch_records([qid], "film")
                bo.extend(rr)
            time.sleep(0.3)
        merged, seen_q = [], set()
        for r in bo + recs:
            if r["wikidata"] in seen_q:
                continue
            seen_q.add(r["wikidata"])
            merged.append(r)
        new = process_list(f"filme:{country}", merged[:80], "film")
        films_new.extend(new)
        print(f"filmes {country}: {len(merged[:80])} na lista, {len(new)} novos", flush=True)
    write_now("0108-films-top30.jsonl", films_new)

    # ---------- NOVELAS por origem ----------
    novelas_new = []
    for country, cq in NOVELA_ORIGINS:
        q = (f"SELECT ?item ?n WHERE {{ ?item wdt:P31 wd:Q5398426; "
             f"wdt:P136 wd:Q23745; wdt:P495 wd:{cq}. ?item wikibase:sitelinks ?n. }} "
             f"ORDER BY DESC(?n) LIMIT 120")
        d = sparql(q)
        time.sleep(3)
        qids = [b["item"]["value"].rsplit("/", 1)[-1] for b in d["results"]["bindings"]]
        recs = fetch_records(qids, "novela")
        new = process_list(f"novela:{country}", recs[:80], "novela")
        novelas_new.extend(new)
        print(f"novelas {country}: {len(recs[:80])} na lista, {len(new)} novas", flush=True)
    write_now("0108-novelas-origens.jsonl", novelas_new)

    # ---------- DRAMAS por origem (antes das séries, para classificar certo) ----------
    dramas_new = []
    for country, cq in DRAMA_ORIGINS:
        qids = top_qids_by_country("Q5398426", cq, 120,
                                   "FILTER NOT EXISTS { ?item wdt:P136 wd:Q23745. }")
        recs = fetch_records(qids, "drama")
        new = process_list(f"drama:{country}", recs[:80], "drama")
        dramas_new.extend(new)
        print(f"dramas {country}: {len(recs[:80])} na lista, {len(new)} novos", flush=True)
    write_now("0108-dramas-origens.jsonl", dramas_new)

    # ---------- SÉRIES: top 80 por país ----------
    series_new = []
    for country, cq in COUNTRIES:
        qids = top_qids_by_country("Q5398426", cq, 120,
                                   "FILTER NOT EXISTS { ?item wdt:P136 wd:Q23745. }")
        recs = fetch_records(qids, "series")
        new = process_list(f"série:{country}", recs[:80], "series")
        series_new.extend(new)
        print(f"séries {country}: {len(recs[:80])} na lista, {len(new)} novas", flush=True)
    write_now("0108-series-top30.jsonl", series_new)

    # ---------- ANIMES: top 1000 do Kitsu ----------
    anime_new = []
    url = "https://kitsu.io/api/edge/anime?sort=-userCount&page[limit]=20&page[offset]=0"
    fetched = 0
    while url and fetched < 1000:
        d = json.loads(curl(url))
        for item in d.get("data", []):
            a = item["attributes"]
            t = a.get("titles", {}) or {}
            original = t.get("en_jp") or t.get("en") or t.get("ja_jp")
            if not original:
                continue
            year = None
            if a.get("startDate"):
                try:
                    year = int(a["startDate"][:4])
                except ValueError:
                    pass
            rec = {"id": f"kitsu:{item['id']}", "type": "anime",
                   "original": original, "pt_br": None,
                   "en_us": t.get("en") if t.get("en") != original else None,
                   "ja": t.get("ja_jp"), "year": year,
                   "source": "kitsu", "kitsu": item["id"],
                   "popularity": a.get("userCount")}
            fetched += 1
            keys = [(norm(original), year)]
            if rec.get("en_us"):
                keys.append((norm(rec["en_us"]), year))
            if rec.get("ja"):
                keys.append((norm(rec["ja"]), year))
            if rec["id"] in seen_ids or any(k in seen_titles for k in keys):
                stats.setdefault("anime:top1000", {"novos": 0, "já_tinham": 0})
                stats["anime:top1000"]["já_tinham"] += 1
                continue
            anime_new.append(rec)
            seen_ids.add(rec["id"])
            for k in keys:
                seen_titles.add(k)
            stats.setdefault("anime:top1000", {"novos": 0, "já_tinham": 0})
            stats["anime:top1000"]["novos"] += 1
        url = (d.get("links") or {}).get("next")
        time.sleep(0.5)
    print(f"animes top1000: {fetched} verificados, {len(anime_new)} novos", flush=True)

    # ---------- gravar animes ----------
    write_now("0108-anime-top1000.jsonl", anime_new)
    total_new = len(films_new) + len(novelas_new) + len(dramas_new) + len(series_new) + len(anime_new)
    print(f"TOTAL NOVOS: {total_new} (filmes {len(films_new)}, novelas {len(novelas_new)}, "
          f"dramas {len(dramas_new)}, séries {len(series_new)}, animes {len(anime_new)})", flush=True)

if __name__ == "__main__":
    main()
