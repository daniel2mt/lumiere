#!/usr/bin/env python3
"""Lumiere DB — batch fetcher (no API keys; official sources only).

Sources:
- Films: Wikidata SPARQL (QIDs only, cheap) + wbgetentities (labels pt/en,
  P1476 original title, P577 release date). Names are Wikidata labels —
  official recorded titles, never AI-translated.
- Series: TVMaze public API (no key). Name = original title; year = premiered.
- Anime: Kitsu public API (no key; AniList is blocked from this machine).
  Titles: canonicalTitle (romaji), en, ja; pt-BR filled later from Wikidata.

Usage: python3 fetch_batch.py <batch_no>  — writes data/titles/<batch>-*.jsonl
State (offsets) lives in data/PROGRESS.md; this script reads/writes a local
state file scripts/state.json.
"""
import glob, json, os, re, subprocess, sys, time, urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATE = os.path.join(ROOT, "scripts", "state.json")
UA = "LumiereDB/1.0 (personal movie catalog; contact daniel2mt)"

def curl(url, post=None):
    cmd = ["curl", "-s", "-g", "-m", "120", "-A", UA]
    if post is not None:
        cmd += ["-X", "POST", "--data-urlencode", "query=" + post,
                "--data-urlencode", "format=json"]
    cmd.append(url)
    for attempt in range(3):
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode == 0 and r.stdout.strip():
            return r.stdout
        time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"curl failed for {url}: {r.stderr[:300]}")

def sparql_qids(kind_qid, limit, offset):
    q = f"SELECT ?item WHERE {{ ?item wdt:P31 wd:{kind_qid} }} LIMIT {limit} OFFSET {offset}"
    out = curl("https://query.wikidata.org/sparql", post=q)
    d = json.loads(out)
    return [b["item"]["value"].rsplit("/", 1)[-1] for b in d["results"]["bindings"]]

def wb_entities(qids):
    url = ("https://www.wikidata.org/w/api.php?action=wbgetentities&ids="
           + "|".join(qids)
           # languagefallback=1 MANTIDO: ele traz rótulos pt-br como "pt"
           # (ex.: Q7301138 só tem rótulo pt-br). O que mudou (rechecagem
           # final, 2026-12-09): film_record valida o campo `language` do
           # rótulo devolvido — só aceita pt/pt-br como pt e en como en.
           # Sem validar, filmes sem rótulo pt recebiam o rótulo EN como
           # pt_br (11.824 pt_br falsos corrigidos na rechecagem).
           + "&props=labels|claims|sitelinks&languages=pt|en&languagefallback=1&format=json")
    return json.loads(curl(url))["entities"]

def film_record(e):
    labels = e.get("labels", {})
    claims = e.get("claims", {})
    # Validar `language` do rótulo devolvido: com languagefallback, um
    # rótulo de outro idioma pode vir na chave pedida (ex.: rótulo EN
    # servido como "pt" quando não há rótulo pt). Só aceitar pt/pt-br
    # como pt e en como en — ver rechecagem final, 2026-12-09.
    pt_lab = labels.get("pt") or {}
    pt = pt_lab.get("value") if pt_lab.get("language") in ("pt", "pt-br") else None
    en_lab = labels.get("en") or {}
    en = en_lab.get("value") if en_lab.get("language") == "en" else None
    orig = None
    for c in claims.get("P1476", []):
        v = c.get("mainsnak", {}).get("datavalue", {}).get("value", {})
        if isinstance(v, dict) and v.get("text"):
            orig = v["text"]
            break
    year = None
    for c in claims.get("P577", []):
        v = c.get("mainsnak", {}).get("datavalue", {}).get("value", {})
        t = v.get("time", "") if isinstance(v, dict) else ""
        if t.startswith("+") and len(t) >= 5:
            try:
                year = int(t[1:5])
            except ValueError:
                pass
            break
    original = orig or en or pt
    if not original:
        return None
    return {
        "id": "wd:" + e["id"], "type": "film", "original": original,
        # Comparação normalizada (caixa/pontuação): "I Vitelloni" não é
        # um en_us distinto de "I vitelloni" (rechecagem final, 2026-12-09:
        # 935 en_us e 11.824 pt_br redundantes/falsos corrigidos).
        "pt_br": pt if pt and norm(pt) != norm(original) else None,
        "en_us": en if en and norm(en) != norm(original) else None,
        "year": year, "source": "wikidata", "wikidata": e["id"],
        "popularity": len(e.get("sitelinks", {})),
    }


def norm(s):
    """Normaliza p/ comparar títulos: minúsculas, sem pontuação/espaço;
    mantém letras de todos os alfabetos (rechecagem final, 2026-12-09)."""
    return re.sub(r"[^\w]", "", (s or "").lower())

def load_seen_ids():
    seen = set()
    for path in glob.glob(os.path.join(ROOT, "titles", "*.jsonl")):
        try:
            with open(path, encoding="utf-8") as f:
                for line in f:
                    try:
                        seen.add(json.loads(line)["id"])
                    except (json.JSONDecodeError, KeyError):
                        pass
        except OSError:
            pass
    return seen

def dedup(records, seen):
    out = []
    for r in records:
        if r["id"] in seen:
            continue
        seen.add(r["id"])
        out.append(r)
    return out

def main():
    batch = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    seen = load_seen_ids()
    state = json.load(open(STATE)) if os.path.exists(STATE) else {
        "film_offset": 0, "tvmaze_page": 0, "kitsu_offset": 0, "total_titles": 0}
    outdir = os.path.join(ROOT, "titles")
    os.makedirs(outdir, exist_ok=True)
    made = 0

    # --- Films: 500 QIDs via SPARQL, enriched via wbgetentities (50/call) ---
    qids = sparql_qids("Q11424", 500, state["film_offset"])
    films = []
    for i in range(0, len(qids), 50):
        ents = wb_entities(qids[i:i + 50])
        for q in qids[i:i + 50]:
            if q in ents:
                r = film_record(ents[q])
                if r:
                    films.append(r)
        time.sleep(1)
    films = dedup(films, seen)
    with open(os.path.join(outdir, f"{batch:04d}-films.jsonl"), "w", encoding="utf-8") as f:
        for r in films:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    state["film_offset"] += len(qids)
    made += len(films)
    print(f"films: {len(films)} (offset now {state['film_offset']})")

    # --- Series: TVMaze pages (250/page), 2 pages ---
    series = []
    for _ in range(2):
        shows = json.loads(curl(f"https://api.tvmaze.com/shows?page={state['tvmaze_page']}"))
        state["tvmaze_page"] += 1
        for s in shows:
            name = s.get("name")
            if not name:
                continue
            year = None
            if s.get("premiered"):
                try:
                    year = int(s["premiered"][:4])
                except ValueError:
                    pass
            series.append({
                "id": f"tvmaze:{s['id']}", "type": "series", "original": name,
                # en_us é sempre null p/ séries: o TVMaze só dá o nome
                # original, não um título inglês separado; antes o script
                # copiava o nome p/ en_us quando language==English
                # (30.283 redundantes, corrigidos na rechecagem, 2026-12-09).
                "pt_br": None, "en_us": None,
                "year": year, "source": "tvmaze", "tvmaze": s["id"],
                "language": s.get("language"), "genres": s.get("genres") or [],
            })
        time.sleep(1)
    series = dedup(series, seen)
    with open(os.path.join(outdir, f"{batch:04d}-series.jsonl"), "w", encoding="utf-8") as f:
        for r in series:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    made += len(series)
    print(f"series: {len(series)} (page now {state['tvmaze_page']})")

    # --- Anime: Kitsu, 100 titles ---
    anime = []
    url = ("https://kitsu.io/api/edge/anime?sort=-userCount"
           f"&page[limit]=20&page[offset]={state['kitsu_offset']}")
    for _ in range(5):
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
            anime.append({
                "id": f"kitsu:{item['id']}", "type": "anime", "original": original,
                "pt_br": None,
                "en_us": t.get("en") if t.get("en") != original else None,
                "ja": t.get("ja_jp"), "year": year,
                "source": "kitsu", "kitsu": item["id"],
            })
        nxt = (d.get("links") or {}).get("next")
        if not nxt:
            break
        url = nxt
        time.sleep(1)
    anime = dedup(anime, seen)
    with open(os.path.join(outdir, f"{batch:04d}-anime.jsonl"), "w", encoding="utf-8") as f:
        for r in anime:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    state["kitsu_offset"] += len(anime)
    made += len(anime)
    print(f"anime: {len(anime)} (offset now {state['kitsu_offset']})")

    state["total_titles"] += made
    json.dump(state, open(STATE, "w"), indent=2)
    print(f"batch {batch}: {made} titles, total {state['total_titles']}")

if __name__ == "__main__":
    main()
