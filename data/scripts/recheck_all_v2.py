#!/usr/bin/env python3
"""Rechecagem final v2 — SPARQL com rótulos pt E pt-br (preferindo pt).

Correção da v1: rótulos Wikidata podem estar marcados `pt-br` em vez de
`pt` (ex.: Q7301138 "empreendedor imobiliário" é pt-br). A v1, com
FILTER(LANG="pt") apenas, marcou esses rótulos como ausentes. A v2 busca
pt e pt-br e prefere pt quando ambos existem (mesma regra do fetch
original, que recebia pt-br via fallback do `languages=pt`).

Passadas: filmes (labels+ano+sitelinks), séries P8600 (pt+sitelinks),
anime P11495 (pt+ja+sitelinks), bios (labels+descrições+P569+sitelinks),
ocupações (labels).
Saídas: /tmp/recheck/*_v2.jsonl
"""
import glob, json, os, subprocess, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTDIR = "/tmp/recheck"
UA = "LumiereDB/1.0 (personal movie catalog; contact daniel2mt)"

def sparql(q):
    cmd = ["curl", "-s", "-g", "-m", "120", "-A", UA, "-X", "POST",
           "--data-urlencode", "query=" + q, "--data-urlencode", "format=json",
           "https://query.wikidata.org/sparql"]
    for a in range(3):
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode == 0 and r.stdout.strip():
            try:
                return json.loads(r.stdout)
            except json.JSONDecodeError:
                pass
        time.sleep(5 * (a + 1))
    raise RuntimeError("sparql falhou")

def load_ids(pattern, key):
    out = []
    for path in sorted(glob.glob(os.path.join(ROOT, pattern))):
        with open(path, encoding="utf-8") as f:
            for line in f:
                out.append(str(json.loads(line)[key]))
    return out

def run_batched(name, ids, query_fn, parse_fn, batch=1000):
    out_path = os.path.join(OUTDIR, name + "_v2.jsonl")
    done = set()
    if os.path.exists(out_path):
        with open(out_path, encoding="utf-8") as f:
            for line in f:
                try:
                    done.add(json.loads(line)[parse_fn.key])
                except (json.JSONDecodeError, KeyError):
                    pass
    todo = [x for x in ids if x not in done]
    print(f"{name}: {len(ids)} total, {len(todo)} a buscar", flush=True)
    stats = {"ok": 0, "missing": 0}
    with open(out_path, "a", encoding="utf-8") as out:
        for i in range(0, len(todo), batch):
            chunk = todo[i:i + batch]
            d = sparql(query_fn(chunk))
            got = {}
            for b in d["results"]["bindings"]:
                r = parse_fn(b)
                if r:
                    got[r[parse_fn.key]] = r
            for x in chunk:
                if x in got:
                    out.write(json.dumps(got[x], ensure_ascii=False) + "\n")
                    stats["ok"] += 1
                else:
                    out.write(json.dumps({parse_fn.key: x, "missing": True}) + "\n")
                    stats["missing"] += 1
            out.flush()
            if (i // batch + 1) % 10 == 0:
                print(f"  {name} ... {i + len(chunk)}/{len(todo)} ({stats})", flush=True)
            time.sleep(0.3)
    print(f"CONCLUÍDO {name}: {stats}", flush=True)

def pt_pair(b, base):
    """retorna rótulo pt preferido (pt, senão pt-br) a partir do binding."""
    return b.get(base, {}).get("value") or b.get(base + "br", {}).get("value")

# ---- filmes ----
def films_q(chunk):
    vals = " ".join("wd:" + x for x in chunk)
    return f"""SELECT ?item ?pt ?ptbr ?en (MIN(?yr) AS ?year) ?n WHERE {{
  VALUES ?item {{ {vals} }}
  OPTIONAL {{ ?item rdfs:label ?pt. FILTER(LANG(?pt)="pt") }}
  OPTIONAL {{ ?item rdfs:label ?ptbr. FILTER(LANG(?ptbr)="pt-br") }}
  OPTIONAL {{ ?item rdfs:label ?en. FILTER(LANG(?en)="en") }}
  OPTIONAL {{ ?item wdt:P577 ?d. BIND(YEAR(?d) AS ?yr) }}
  ?item wikibase:sitelinks ?n.
}} GROUP BY ?item ?pt ?ptbr ?en ?n"""
def films_p(b):
    y = b.get("year", {}).get("value")
    return {"qid": b["item"]["value"].rsplit("/", 1)[-1],
            "pt": pt_pair(b, "pt"), "en": b.get("en", {}).get("value"),
            "year": int(y) if y is not None else None,
            "sitelinks": int(b["n"]["value"])}
films_p.key = "qid"

# ---- séries (P8600) ----
def series_q(chunk):
    vals = " ".join(f'"{x}"' for x in chunk)
    return f"""SELECT ?item ?tvmaze ?pt ?ptbr ?n WHERE {{
  VALUES ?tvmaze {{ {vals} }}
  ?item wdt:P8600 ?tvmaze.
  OPTIONAL {{ ?item rdfs:label ?pt. FILTER(LANG(?pt)="pt") }}
  OPTIONAL {{ ?item rdfs:label ?ptbr. FILTER(LANG(?ptbr)="pt-br") }}
  ?item wikibase:sitelinks ?n.
}}"""
def series_p(b):
    return {"tvmaze": b["tvmaze"]["value"],
            "qid": b["item"]["value"].rsplit("/", 1)[-1],
            "pt": pt_pair(b, "pt"), "sitelinks": int(b["n"]["value"])}
series_p.key = "tvmaze"

# ---- anime (P11495) ----
def anime_q(chunk):
    vals = " ".join(f'"{x}"' for x in chunk)
    return f"""SELECT ?item ?kitsu ?pt ?ptbr ?ja ?n WHERE {{
  VALUES ?kitsu {{ {vals} }}
  ?item wdt:P11495 ?kitsu.
  OPTIONAL {{ ?item rdfs:label ?pt. FILTER(LANG(?pt)="pt") }}
  OPTIONAL {{ ?item rdfs:label ?ptbr. FILTER(LANG(?ptbr)="pt-br") }}
  OPTIONAL {{ ?item rdfs:label ?ja. FILTER(LANG(?ja)="ja") }}
  ?item wikibase:sitelinks ?n.
}}"""
def anime_p(b):
    return {"kitsu": b["kitsu"]["value"],
            "qid": b["item"]["value"].rsplit("/", 1)[-1],
            "pt": pt_pair(b, "pt"), "ja": b.get("ja", {}).get("value"),
            "sitelinks": int(b["n"]["value"])}
anime_p.key = "kitsu"

# ---- bios ----
def bios_q(chunk):
    vals = " ".join("wd:" + x for x in chunk)
    return f"""SELECT ?item ?pt ?ptbr ?en ?dpt ?dptbr ?den (MIN(?byr) AS ?birth) ?n WHERE {{
  VALUES ?item {{ {vals} }}
  OPTIONAL {{ ?item rdfs:label ?pt. FILTER(LANG(?pt)="pt") }}
  OPTIONAL {{ ?item rdfs:label ?ptbr. FILTER(LANG(?ptbr)="pt-br") }}
  OPTIONAL {{ ?item rdfs:label ?en. FILTER(LANG(?en)="en") }}
  OPTIONAL {{ ?item schema:description ?dpt. FILTER(LANG(?dpt)="pt") }}
  OPTIONAL {{ ?item schema:description ?dptbr. FILTER(LANG(?dptbr)="pt-br") }}
  OPTIONAL {{ ?item schema:description ?den. FILTER(LANG(?den)="en") }}
  OPTIONAL {{ ?item wdt:P569 ?bd. BIND(YEAR(?bd) AS ?byr) }}
  ?item wikibase:sitelinks ?n.
}} GROUP BY ?item ?pt ?ptbr ?en ?dpt ?dptbr ?den ?n"""
def bios_p(b):
    by = b.get("birth", {}).get("value")
    return {"qid": b["item"]["value"].rsplit("/", 1)[-1],
            "pt": pt_pair(b, "pt"), "en": b.get("en", {}).get("value"),
            "dpt": pt_pair(b, "dpt"), "den": b.get("den", {}).get("value"),
            "birth_year": int(by) if by is not None else None,
            "sitelinks": int(b["n"]["value"])}
bios_p.key = "qid"

# ---- ocupações ----
def occ_q(chunk):
    vals = " ".join("wd:" + x for x in chunk)
    return f"""SELECT ?item ?pt ?ptbr ?en WHERE {{
  VALUES ?item {{ {vals} }}
  OPTIONAL {{ ?item rdfs:label ?pt. FILTER(LANG(?pt)="pt") }}
  OPTIONAL {{ ?item rdfs:label ?ptbr. FILTER(LANG(?ptbr)="pt-br") }}
  OPTIONAL {{ ?item rdfs:label ?en. FILTER(LANG(?en)="en") }}
}}"""
def occ_p(b):
    return {"qid": b["item"]["value"].rsplit("/", 1)[-1],
            "pt": pt_pair(b, "pt"), "en": b.get("en", {}).get("value")}
occ_p.key = "qid"

def main():
    film_qids = load_ids("titles/*-films.jsonl", "wikidata")
    run_batched("films_sparql", film_qids, films_q, films_p)
    series_ids = load_ids("titles/*-series.jsonl", "tvmaze")
    run_batched("series_live", series_ids, series_q, series_p)
    anime_ids = load_ids("titles/*-anime.jsonl", "kitsu")
    run_batched("anime_wd", anime_ids, anime_q, anime_p)
    bio_qids = []
    occ_qids = set()
    for path in sorted(glob.glob(os.path.join(ROOT, "people", "bios", "*.jsonl"))):
        with open(path, encoding="utf-8") as f:
            for line in f:
                r = json.loads(line)
                bio_qids.append(r["id"].split(":")[1])
                for o in r.get("occupations") or []:
                    occ_qids.add(o["id"].split(":")[1])
    run_batched("bios_sparql", bio_qids, bios_q, bios_p)
    run_batched("occ_labels", sorted(occ_qids), occ_q, occ_p, batch=1500)
    print("TODAS AS PASSADAS V2 CONCLUÍDAS", flush=True)

if __name__ == "__main__":
    main()
