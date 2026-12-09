#!/usr/bin/env python3
"""Rechecagem final — filmes via SPARQL (substitui recheck_films.py/API).

Para cada filme do banco, busca no Wikidata (SEM fallback):
rótulo pt, rótulo en, ano (MIN de P577) e nº de sitelinks (popularidade).
SPARQL é ~50x mais rápido que wbgetentities para este volume.

Uso: python3 recheck_films_sparql.py
Saída: /tmp/recheck/films_sparql.jsonl. Retomável.
"""
import glob, json, os, subprocess, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTDIR = "/tmp/recheck"
os.makedirs(OUTDIR, exist_ok=True)
OUT = os.path.join(OUTDIR, "films_sparql.jsonl")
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

def main():
    qids = []
    for path in sorted(glob.glob(os.path.join(ROOT, "titles", "*-films.jsonl"))):
        with open(path, encoding="utf-8") as f:
            for line in f:
                qids.append(json.loads(line)["wikidata"])
    done = set()
    if os.path.exists(OUT):
        with open(OUT, encoding="utf-8") as f:
            for line in f:
                try:
                    done.add(json.loads(line)["qid"])
                except (json.JSONDecodeError, KeyError):
                    pass
    todo = [q for q in qids if q not in done]
    print(f"filmes: {len(qids)} total, {len(done)} já buscados, {len(todo)} a buscar", flush=True)
    stats = {"ok": 0, "missing": 0, "com_pt": 0}
    with open(OUT, "a", encoding="utf-8") as out:
        for i in range(0, len(todo), 1000):
            chunk = todo[i:i + 1000]
            vals = " ".join("wd:" + x for x in chunk)
            q = f"""SELECT ?item ?pt ?en (MIN(?yr) AS ?year) ?n WHERE {{
  VALUES ?item {{ {vals} }}
  OPTIONAL {{ ?item rdfs:label ?pt. FILTER(LANG(?pt)="pt") }}
  OPTIONAL {{ ?item rdfs:label ?en. FILTER(LANG(?en)="en") }}
  OPTIONAL {{ ?item wdt:P577 ?d. BIND(YEAR(?d) AS ?yr) }}
  ?item wikibase:sitelinks ?n.
}} GROUP BY ?item ?pt ?en ?n"""
            d = sparql(q)
            got = {}
            for b in d["results"]["bindings"]:
                qid = b["item"]["value"].rsplit("/", 1)[-1]
                y = b.get("year", {}).get("value")
                got[qid] = {
                    "qid": qid,
                    "pt": b.get("pt", {}).get("value"),
                    "en": b.get("en", {}).get("value"),
                    "year": int(y) if y is not None else None,
                    "sitelinks": int(b["n"]["value"]),
                }
            for qq in chunk:
                if qq in got:
                    out.write(json.dumps(got[qq], ensure_ascii=False) + "\n")
                    stats["ok"] += 1
                    if got[qq]["pt"]:
                        stats["com_pt"] += 1
                else:
                    out.write(json.dumps({"qid": qq, "missing": True}) + "\n")
                    stats["missing"] += 1
            out.flush()
            print(f"  ... {i + len(chunk)}/{len(todo)} ({stats})", flush=True)
            time.sleep(0.3)
    print(f"CONCLUÍDO filmes: {stats}, saída {OUT}", flush=True)

if __name__ == "__main__":
    main()
