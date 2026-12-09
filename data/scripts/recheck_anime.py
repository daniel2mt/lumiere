#!/usr/bin/env python3
"""Rechecagem final — refetch dos animes no Kitsu (verificação ao vivo).

Para cada anime do banco, busca o registro atual no Kitsu
(filter[id], 20/call) e grava títulos (en_jp/en/ja_jp), ano (startDate),
userCount e popularityRank. Serve para: verificar cada lote contra a
fonte, preencher `ja`/`year` ausentes e popularidade (userCount).

Uso: python3 recheck_anime.py
Saída: /tmp/recheck/anime_live.jsonl. Retomável (pula ids já buscados).
"""
import glob, json, os, subprocess, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUTDIR = "/tmp/recheck"
os.makedirs(OUTDIR, exist_ok=True)
OUT = os.path.join(OUTDIR, "anime_live.jsonl")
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

def main():
    ids = []
    for path in sorted(glob.glob(os.path.join(ROOT, "titles", "*-anime.jsonl"))):
        with open(path, encoding="utf-8") as f:
            for line in f:
                ids.append(json.loads(line)["kitsu"])
    done = set()
    if os.path.exists(OUT):
        with open(OUT, encoding="utf-8") as f:
            for line in f:
                try:
                    done.add(json.loads(line)["kitsu"])
                except (json.JSONDecodeError, KeyError):
                    pass
    todo = [x for x in ids if x not in done]
    print(f"animes: {len(ids)} total, {len(done)} já buscados, {len(todo)} a buscar", flush=True)
    stats = {"ok": 0, "missing": 0}
    with open(OUT, "a", encoding="utf-8") as out:
        for i in range(0, len(todo), 20):
            chunk = todo[i:i + 20]
            url = ("https://kitsu.io/api/edge/anime?filter[id]=" + ",".join(chunk)
                   + "&page[limit]=20")
            d = curl(url)
            got = {}
            for item in d.get("data", []):
                a = item.get("attributes", {}) or {}
                t = a.get("titles", {}) or {}
                y = None
                if a.get("startDate"):
                    try:
                        y = int(a["startDate"][:4])
                    except ValueError:
                        pass
                got[item["id"]] = {
                    "kitsu": item["id"],
                    "en_jp": t.get("en_jp"), "en": t.get("en"),
                    "ja": t.get("ja_jp"), "year": y,
                    "userCount": a.get("userCount"),
                    "popularityRank": a.get("popularityRank"),
                }
            for k in chunk:
                if k in got:
                    out.write(json.dumps(got[k], ensure_ascii=False) + "\n")
                    stats["ok"] += 1
                else:
                    out.write(json.dumps({"kitsu": k, "missing": True}) + "\n")
                    stats["missing"] += 1
            out.flush()
            if (i // 20 + 1) % 25 == 0:
                print(f"  ... {i + len(chunk)}/{len(todo)} ({stats})", flush=True)
            time.sleep(0.5)
    print(f"CONCLUÍDO animes: {stats}, saída {OUT}", flush=True)

if __name__ == "__main__":
    main()
