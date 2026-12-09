#!/usr/bin/env python3
"""Rechecagem final — refetch dos filmes no Wikidata SEM languagefallback.

Motivo: fetch_batch.py usava `languagefallback=1`; filmes sem rótulo pt
recebiam o rótulo EN como `pt_br` (ex.: "Swept Away" guardado como
pt_br de um filme italiano). Este script busca labels pt/en reais,
ano (P577) e nº de sitelinks (popularidade) para TODOS os filmes,
sem fallback, e grava o resultado cru para a passada de correção.

Uso: python3 recheck_films.py [--limit N]
Saída: /tmp/recheck/films_live.jsonl (uma linha por QID) + resumo no fim.
Retomável: pula QIDs já presentes no arquivo de saída.
"""
import glob, json, os, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTDIR = "/tmp/recheck"
os.makedirs(OUTDIR, exist_ok=True)
OUT = os.path.join(OUTDIR, "films_live.jsonl")
UA = "LumiereDB/1.0 (personal movie catalog; contact daniel2mt)"

def curl(url):
    cmd = ["curl", "-s", "-g", "-m", "60", "-A", UA, url]
    for a in range(3):
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode == 0 and r.stdout.strip():
            try:
                return json.loads(r.stdout)
            except json.JSONDecodeError:
                pass
        time.sleep(5 * (a + 1))
    raise RuntimeError(f"curl falhou: {url[:120]}")

def year_from_claims(claims):
    for c in claims.get("P577", []):
        v = c.get("mainsnak", {}).get("datavalue", {}).get("value", {})
        t = v.get("time", "") if isinstance(v, dict) else ""
        if t.startswith("+") and len(t) >= 5:
            try:
                return int(t[1:5])
            except ValueError:
                pass
    return None

def main():
    limit = int(sys.argv[sys.argv.index("--limit") + 1]) if "--limit" in sys.argv else None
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
    if limit:
        todo = todo[:limit]
    print(f"filmes: {len(qids)} total, {len(done)} já buscados, {len(todo)} a buscar", flush=True)
    stats = {"ok": 0, "missing": 0}
    with open(OUT, "a", encoding="utf-8") as out:
        for i in range(0, len(todo), 50):
            chunk = todo[i:i + 50]
            url = ("https://www.wikidata.org/w/api.php?action=wbgetentities&ids="
                   + "|".join(chunk)
                   + "&props=labels|claims|sitelinks&languages=pt|en&format=json")
            d = curl(url)
            ents = d.get("entities", {})
            for q in chunk:
                e = ents.get(q)
                if not e or "missing" in e:
                    out.write(json.dumps({"qid": q, "missing": True}) + "\n")
                    stats["missing"] += 1
                    continue
                labels = e.get("labels", {})
                pt = (labels.get("pt") or {}).get("value")
                en = (labels.get("en") or {}).get("value")
                out.write(json.dumps({
                    "qid": q, "pt": pt, "en": en,
                    "year": year_from_claims(e.get("claims", {})),
                    "sitelinks": len(e.get("sitelinks", {})),
                }, ensure_ascii=False) + "\n")
                stats["ok"] += 1
            out.flush()
            if (i // 50 + 1) % 20 == 0:
                print(f"  ... {i + len(chunk)}/{len(todo)} QIDs ({stats})", flush=True)
            time.sleep(0.4)
    print(f"CONCLUÍDO filmes: {stats}, saída {OUT}", flush=True)

if __name__ == "__main__":
    main()
