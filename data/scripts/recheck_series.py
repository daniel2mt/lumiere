#!/usr/bin/env python3
"""Rechecagem final — séries via Wikidata (P8600 = TV Maze series ID).

Para cada série TVMaze do banco, busca o item Wikidata correspondente
(exato, por ID externo) e grava: rótulo pt (para enriquecer `pt_br`
quando for um título brasileiro oficial diferente do original) e nº
de sitelinks (popularidade). Também devolve o QID (para auditoria).

Uso: python3 recheck_series.py
Saída: /tmp/recheck/series_live.jsonl. Retomável (pula ids já buscados).
"""
import glob, json, os, subprocess, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTDIR = "/tmp/recheck"
os.makedirs(OUTDIR, exist_ok=True)
OUT = os.path.join(OUTDIR, "series_live.jsonl")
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
    ids = []
    for path in sorted(glob.glob(os.path.join(ROOT, "titles", "*-series.jsonl"))):
        with open(path, encoding="utf-8") as f:
            for line in f:
                ids.append(str(json.loads(line)["tvmaze"]))
    done = set()
    if os.path.exists(OUT):
        with open(OUT, encoding="utf-8") as f:
            for line in f:
                try:
                    done.add(json.loads(line)["tvmaze"])
                except (json.JSONDecodeError, KeyError):
                    pass
    todo = [x for x in ids if x not in done]
    print(f"séries: {len(ids)} total, {len(done)} já buscadas, {len(todo)} a buscar", flush=True)
    stats = {"ok": 0, "missing": 0, "com_pt": 0}
    with open(OUT, "a", encoding="utf-8") as out:
        for i in range(0, len(todo), 1000):
            chunk = todo[i:i + 1000]
            vals = " ".join(f'"{x}"' for x in chunk)
            q = f"""SELECT ?item ?tvmaze ?pt ?n WHERE {{
  VALUES ?tvmaze {{ {vals} }}
  ?item wdt:P8600 ?tvmaze.
  OPTIONAL {{ ?item rdfs:label ?pt. FILTER(LANG(?pt)="pt") }}
  ?item wikibase:sitelinks ?n.
}}"""
            d = sparql(q)
            got = {}
            for b in d["results"]["bindings"]:
                tid = b["tvmaze"]["value"]
                got[tid] = {
                    "tvmaze": tid,
                    "qid": b["item"]["value"].rsplit("/", 1)[-1],
                    "pt": b.get("pt", {}).get("value"),
                    "sitelinks": int(b["n"]["value"]),
                }
            for t in chunk:
                if t in got:
                    out.write(json.dumps(got[t], ensure_ascii=False) + "\n")
                    stats["ok"] += 1
                    if got[t]["pt"]:
                        stats["com_pt"] += 1
                else:
                    out.write(json.dumps({"tvmaze": t, "missing": True}) + "\n")
                    stats["missing"] += 1
            out.flush()
            print(f"  ... {i + len(chunk)}/{len(todo)} ({stats})", flush=True)
            time.sleep(0.5)
    print(f"CONCLUÍDO séries: {stats}, saída {OUT}", flush=True)

if __name__ == "__main__":
    main()
