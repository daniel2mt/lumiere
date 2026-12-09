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
import glob, json, os, subprocess, sys, time, urllib.parse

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
           + "&props=labels|claims&languages=pt|en&languagefallback=1&format=json")
    return json.loads(curl(url))["entities"]

def film_record(e):
    labels = e.get("labels", {})
    claims = e.get("claims", {})
    pt = labels.get("pt", {}).get("value")
    en = labels.get("en", {}).get("value")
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
        "pt_br": pt if pt and pt != original else None,
        "en_us": en if en and en != original else None,
        "year": year, "source": "wikidata", "wikidata": e["id"],
    }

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
                "pt_br": None, "en_us": name if s.get("language") == "English" else None,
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
