#!/usr/bin/env python3
"""Rechecagem final — bios via SPARQL (rótulos/descrições SEM fallback).

Para cada pessoa do banco, busca no Wikidata (sem fallback):
rótulo pt/en, descrição pt/en, ano de nascimento (P569) e sitelinks.
Serve para corrigir `name_pt` e rótulos pt de ocupações inflados pelo
`languagefallback=1` do fetch_bios.py, e rechecar `birth_year`.

Uso: python3 recheck_bios_sparql.py
Saída: /tmp/recheck/bios_sparql.jsonl + /tmp/recheck/occ_labels.jsonl
Retomável.
"""
import glob, json, os, subprocess, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTDIR = "/tmp/recheck"
os.makedirs(OUTDIR, exist_ok=True)
OUT = os.path.join(OUTDIR, "bios_sparql.jsonl")
OCC_OUT = os.path.join(OUTDIR, "occ_labels.jsonl")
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
    occ_qids = set()
    for path in sorted(glob.glob(os.path.join(ROOT, "people", "bios", "*.jsonl"))):
        with open(path, encoding="utf-8") as f:
            for line in f:
                r = json.loads(line)
                qids.append(r["id"].split(":")[1])
                for o in r.get("occupations") or []:
                    occ_qids.add(o["id"].split(":")[1])
    done = set()
    if os.path.exists(OUT):
        with open(OUT, encoding="utf-8") as f:
            for line in f:
                try:
                    done.add(json.loads(line)["qid"])
                except (json.JSONDecodeError, KeyError):
                    pass
    todo = [q for q in qids if q not in done]
    print(f"bios: {len(qids)} total, {len(done)} já buscadas, {len(todo)} a buscar; ocupações distintas: {len(occ_qids)}", flush=True)
    stats = {"ok": 0, "missing": 0, "com_pt": 0}
    with open(OUT, "a", encoding="utf-8") as out:
        for i in range(0, len(todo), 1000):
            chunk = todo[i:i + 1000]
            vals = " ".join("wd:" + x for x in chunk)
            q = f"""SELECT ?item ?pt ?en ?dpt ?den (MIN(?byr) AS ?birth) ?n WHERE {{
  VALUES ?item {{ {vals} }}
  OPTIONAL {{ ?item rdfs:label ?pt. FILTER(LANG(?pt)="pt") }}
  OPTIONAL {{ ?item rdfs:label ?en. FILTER(LANG(?en)="en") }}
  OPTIONAL {{ ?item schema:description ?dpt. FILTER(LANG(?dpt)="pt") }}
  OPTIONAL {{ ?item schema:description ?den. FILTER(LANG(?den)="en") }}
  OPTIONAL {{ ?item wdt:P569 ?bd. BIND(YEAR(?bd) AS ?byr) }}
  ?item wikibase:sitelinks ?n.
}} GROUP BY ?item ?pt ?en ?dpt ?den ?n"""
            d = sparql(q)
            got = {}
            for b in d["results"]["bindings"]:
                qid = b["item"]["value"].rsplit("/", 1)[-1]
                by = b.get("birth", {}).get("value")
                got[qid] = {
                    "qid": qid,
                    "pt": b.get("pt", {}).get("value"),
                    "en": b.get("en", {}).get("value"),
                    "dpt": b.get("dpt", {}).get("value"),
                    "den": b.get("den", {}).get("value"),
                    "birth_year": int(by) if by is not None else None,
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
    print(f"CONCLUÍDO bios: {stats}, saída {OUT}", flush=True)

    # rótulos das ocupações (todas as distintas, numa só consulta)
    occ = sorted(occ_qids)
    vals = " ".join("wd:" + x for x in occ)
    q = f"""SELECT ?item ?pt ?en WHERE {{
  VALUES ?item {{ {vals} }}
  OPTIONAL {{ ?item rdfs:label ?pt. FILTER(LANG(?pt)="pt") }}
  OPTIONAL {{ ?item rdfs:label ?en. FILTER(LANG(?en)="en") }}
}}"""
    d = sparql(q)
    with open(OCC_OUT, "w", encoding="utf-8") as f:
        for b in d["results"]["bindings"]:
            f.write(json.dumps({
                "qid": b["item"]["value"].rsplit("/", 1)[-1],
                "pt": b.get("pt", {}).get("value"),
                "en": b.get("en", {}).get("value"),
            }, ensure_ascii=False) + "\n")
    print(f"ocupações: {len(d['results']['bindings'])} rótulos em {OCC_OUT}", flush=True)

if __name__ == "__main__":
    main()
