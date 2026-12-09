#!/usr/bin/env python3
"""Rechecagem final — lote 107 (piloto): novelas.

Fecha o item "novelas sem lote próprio": busca as telenovelas mais
notórias no Wikidata (P31=television series + P136=telenovela, por
sitelinks DESC), com rótulos oficiais pt/pt-br/en/es, idioma original
(P364) e ano (P571, senão P580). Desduplica contra o banco existente
(por QID e por título+ano normalizado) e grava data/titles/0107-novelas.jsonl.

Regras: só nomes oficiais, nunca IA. `original` = rótulo no idioma
original (pt p/ novelas brasileiras, es p/ hispânicas); `pt_br` = rótulo
pt/pt-br quando difere do original; `popularity` = sitelinks.

Uso: python3 fetch_novelas.py [limite]  (padrão 600)
"""
import glob, json, os, re, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = "LumiereDB/1.0 (personal movie catalog; contact daniel2mt)"
PT_LANG = "Q5146"   # português
ES_LANG = "Q1321"   # espanhol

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

def norm(s):
    return re.sub(r"\W+", "", (s or "").lower())

def main():
    limit = int(sys.argv[1]) if len(sys.argv) > 1 else 600
    q = f"""SELECT ?item ?pt ?ptbr ?en ?es ?lang (MIN(?y571) AS ?y1) (MIN(?y580) AS ?y2) ?n WHERE {{
  ?item wdt:P31 wd:Q5398426; wdt:P136 wd:Q23745.
  OPTIONAL {{ ?item rdfs:label ?pt. FILTER(LANG(?pt)="pt") }}
  OPTIONAL {{ ?item rdfs:label ?ptbr. FILTER(LANG(?ptbr)="pt-br") }}
  OPTIONAL {{ ?item rdfs:label ?en. FILTER(LANG(?en)="en") }}
  OPTIONAL {{ ?item rdfs:label ?es. FILTER(LANG(?es)="es") }}
  OPTIONAL {{ ?item wdt:P364 ?lang. }}
  OPTIONAL {{ ?item wdt:P571 ?d1. BIND(YEAR(?d1) AS ?y571) }}
  OPTIONAL {{ ?item wdt:P580 ?d2. BIND(YEAR(?d2) AS ?y580) }}
  ?item wikibase:sitelinks ?n.
}} GROUP BY ?item ?pt ?ptbr ?en ?es ?lang ?n ORDER BY DESC(?n) LIMIT {limit}"""
    d = sparql(q)
    items = {}
    for b in d["results"]["bindings"]:
        qid = b["item"]["value"].rsplit("/", 1)[-1]
        it = items.setdefault(qid, {
            "qid": qid,
            "pt": b.get("pt", {}).get("value") or b.get("ptbr", {}).get("value"),
            "en": b.get("en", {}).get("value"),
            "es": b.get("es", {}).get("value"),
            "langs": set(), "y1": None, "y2": None,
            "sitelinks": int(b["n"]["value"]),
        })
        if b.get("lang"):
            it["langs"].add(b["lang"]["value"].rsplit("/", 1)[-1])
        for k, sk in (("y1", "y1"), ("y2", "y2")):
            v = b.get(sk, {}).get("value")
            if v is not None:
                it[k] = int(v) if it[k] is None else min(it[k], int(v))
    print(f"candidatas: {len(items)}", flush=True)

    # desduplicação contra o banco existente
    seen_qids = set()
    seen_titles = set()
    for path in glob.glob(os.path.join(ROOT, "titles", "*.jsonl")):
        with open(path, encoding="utf-8") as f:
            for line in f:
                r = json.loads(line)
                if r.get("wikidata"):
                    seen_qids.add(r["wikidata"])
                seen_titles.add((norm(r.get("original")), r.get("year")))
                if r.get("pt_br"):
                    seen_titles.add((norm(r.get("pt_br")), r.get("year")))
                if r.get("en_us"):
                    seen_titles.add((norm(r.get("en_us")), r.get("year")))
    records = []
    skipped = {"sem_rotulo": 0, "duplicada": 0}
    for qid, it in sorted(items.items(), key=lambda kv: -kv[1]["sitelinks"]):
        pt, en, es = it["pt"], it["en"], it["es"]
        if PT_LANG in it["langs"]:
            original = pt or en or es
        elif ES_LANG in it["langs"]:
            original = es or en or pt
        else:
            original = en or pt or es
        if not original:
            skipped["sem_rotulo"] += 1
            continue
        year = it["y1"] if it["y1"] is not None else it["y2"]
        if qid in seen_qids or (norm(original), year) in seen_titles:
            skipped["duplicada"] += 1
            continue
        pt_br = pt if pt and pt != original else None
        en_us = en if en and en != original else None
        rec = {"id": f"wd:{qid}", "type": "novela", "original": original,
               "pt_br": pt_br, "en_us": en_us, "year": year,
               "source": "wikidata", "wikidata": qid,
               "popularity": it["sitelinks"]}
        if pt_br:
            rec["pt_br_source"] = "wikidata"
        records.append(rec)
        seen_qids.add(qid)
        seen_titles.add((norm(original), year))
    out = os.path.join(ROOT, "titles", "0107-novelas.jsonl")
    with open(out, "w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    print(f"lote 107: {len(records)} novelas -> {out}", flush=True)
    print(f"descartadas: {skipped} (de {len(items)} candidatas)", flush=True)
    print(f"com pt_br: {sum(1 for r in records if r['pt_br'])}; "
          f"sem ano: {sum(1 for r in records if r['year'] is None)}", flush=True)

if __name__ == "__main__":
    main()
