#!/usr/bin/env python3
"""Lumiere DB — bios fetcher (no API keys; official sources only).

Sources:
- Wikidata SPARQL: people (instance of human, Q5) by occupation, ordered by
  number of sitelinks DESC — most widely-known people first. Stable,
  deterministic order, so LIMIT/OFFSET pagination does not revisit items
  (unlike the titles fetcher, whose SPARQL order is arbitrary).
- Wikidata wbgetentities: labels (pt/en), descriptions (pt/en), birth date
  (P569), occupations (P106), sitelink titles (ptwiki/enwiki).
- Wikipedia REST summary: the short bio itself — pt.wikipedia first when the
  person has a pt article, else en.wikipedia. The extract is Wikipedia's own
  lead text: official, never AI-translated, never invented. Falls back to the
  Wikidata description (pt, else en) when there is no Wikipedia article.

Only the bio is stored. Film suggestions for a person are looked up live at
runtime and are NEVER stored here (rule of Daniel, 2026-12-09).

Usage: python3 fetch_bios.py [batch_no] [per_batch]
  Default batch size 500: 250 actors, 125 film directors,
  75 screenwriters, 50 voice actors.
Writes data/people/bios/NNNN.jsonl (one person per line) and updates
data/scripts/bios_state.json (offsets per occupation, next batch, total).
"""
import concurrent.futures
import glob
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATE = os.path.join(ROOT, "scripts", "bios_state.json")
OUTDIR = os.path.join(ROOT, "people", "bios")
UA = {"User-Agent": "LumiereDB/1.0 (personal movie catalog; contact daniel2mt)"}

# occupation QID -> (share of a 500 batch, pt label, en label)
OCCUPATIONS = {
    "Q33999": (250, "ator", "actor"),            # actor
    "Q2526255": (125, "diretor de cinema", "film director"),
    "Q28389": (75, "roteirista", "screenwriter"),
    "Q622807": (50, "dublador", "voice actor"),  # voice actor / seiyu
}
MIN_SITELINKS = 10
MAX_BIO_CHARS = 1000


def http_get_json(url, timeout=60, retries=3):
    last = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001 - retry then raise
            last = e
            time.sleep(3 * (attempt + 1))
    raise RuntimeError(f"GET failed {url}: {last}")


def sparql_people(occ_qid, limit, offset):
    q = (
        "SELECT ?item ?n WHERE { ?item wdt:P31 wd:Q5; wdt:P106 wd:%s; "
        "wikibase:sitelinks ?n. FILTER(?n >= %d) } ORDER BY DESC(?n) "
        "LIMIT %d OFFSET %d" % (occ_qid, MIN_SITELINKS, limit, offset)
    )
    data = urllib.parse.urlencode({"query": q, "format": "json"}).encode()
    for attempt in range(3):
        try:
            req = urllib.request.Request(
                "https://query.wikidata.org/sparql", data=data, headers=UA)
            with urllib.request.urlopen(req, timeout=120) as r:
                d = json.load(r)
            return [(b["item"]["value"].rsplit("/", 1)[-1],
                     int(b["n"]["value"]))
                    for b in d["results"]["bindings"]]
        except Exception as e:  # noqa: BLE001
            print(f"  sparql {occ_qid} attempt {attempt+1} failed: {e}",
                  flush=True)
            time.sleep(10 * (attempt + 1))
    raise RuntimeError(f"SPARQL failed for occupation {occ_qid}")


def lang_value(entry, lang):
    """Valor de rótulo/descrição só se o `language` devolvido for o pedido.

    Com languagefallback=1, a API pode servir um rótulo de outro idioma
    na chave pedida (ex.: rótulo EN como "pt", rótulo pt como "en").
    Aceita "pt" ou "pt-br" para pt, "en" para en. Sem validar, a
    rechecagem final (2026-12-09) encontrou 1.702 name_pt, 284 name_en e
    471 rótulos pt de ocupações falsos. O fallback é MANTIDO porque ele
    traz rótulos pt-br como "pt" (ex.: Q7301138 só tem rótulo pt-br).
    """
    if not isinstance(entry, dict):
        return None
    want = ("pt", "pt-br") if lang == "pt" else ("en",)
    return entry.get("value") if entry.get("language") in want else None


def wb_entities(qids):
    """wbgetentities in one call (<=50 ids): labels/descriptions/claims/sitelinks."""
    url = ("https://www.wikidata.org/w/api.php?action=wbgetentities&ids="
           + "|".join(qids)
           + "&props=labels|descriptions|claims|sitelinks"
           # languagefallback=1 mantido (traz pt-br como "pt"); a validação
           # é feita por lang_value() — ver acima.
           + "&languages=pt|en&languagefallback=1&format=json"
           + "&sitefilter=ptwiki|enwiki")
    return http_get_json(url, timeout=90)["entities"]


def wiki_summary(lang, title):
    """Wikipedia REST summary; returns (extract, lang) or None."""
    url = ("https://%s.wikipedia.org/api/rest_v1/page/summary/%s"
           % (lang, urllib.parse.quote(title.replace(" ", "_"))))
    try:
        req = urllib.request.Request(url, headers=UA)
        with urllib.request.urlopen(req, timeout=20) as r:
            d = json.load(r)
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise
    if d.get("type") == "disambiguation":
        return None
    extract = (d.get("extract") or "").strip()
    if not extract:
        return None
    return extract, lang


def fetch_bio(entity):
    """pt Wikipedia summary -> en Wikipedia summary -> Wikidata description."""
    sitelinks = entity.get("sitelinks", {})
    for lang, key in (("pt", "ptwiki"), ("en", "enwiki")):
        title = (sitelinks.get(key) or {}).get("title")
        if not title:
            continue
        try:
            got = wiki_summary(lang, title)
        except Exception:  # noqa: BLE001 - fall through to next source
            got = None
        if got:
            extract, used_lang = got
            if len(extract) > MAX_BIO_CHARS:
                cut = extract[:MAX_BIO_CHARS]
                dot = cut.rfind(". ")
                if dot > 200:
                    cut = cut[:dot + 1]
                extract = cut
            return extract, used_lang, f"wikipedia_{used_lang}"
    for lang in ("pt", "en"):
        desc = lang_value((entity.get("descriptions", {}) or {}).get(lang), lang)
        if desc:
            return desc, lang, f"wikidata_{lang}"
    return None, None, None


def birth_year(entity):
    """Ano de nascimento (P569) pelo claim de maior rank.

    Antes: pegava o PRIMEIRO claim, que podia ser um claim deprecated ou
    não-preferido (ex.: John Leguizamo 1960 em vez do preferido 1964;
    Anil Kapoor 1956 em vez do preferido 1959 — 129 correções na
    rechecagem final, 2026-12-09). Regra agora: preferred > normal >
    deprecated; dentro do mesmo rank, o primeiro. Ignora datas com
    precisão menor que ano (século/década, ex.: Q363375 "-0100",
    precisão 7, virava -100).
    """
    rank_order = {"preferred": 0, "normal": 1, "deprecated": 2}
    best = None
    for c in entity.get("claims", {}).get("P569", []):
        v = c.get("mainsnak", {}).get("datavalue", {}).get("value", {})
        if not isinstance(v, dict):
            continue
        if v.get("precision", 11) < 9:
            continue
        t = v.get("time", "")
        if t.startswith(("+", "-")) and len(t) >= 5:
            try:
                y = int(t[1:5]) * (-1 if t[0] == "-" else 1)
            except ValueError:
                continue
            r = rank_order.get(c.get("rank", "normal"), 1)
            if best is None or r < best[0]:
                best = (r, y)
    return best[1] if best else None


def load_seen_ids():
    seen = set()
    for path in glob.glob(os.path.join(OUTDIR, "*.jsonl")):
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


def main():
    batch = int(sys.argv[1]) if len(sys.argv) > 1 else 1
    per_batch = int(sys.argv[2]) if len(sys.argv) > 2 else 500
    scale = per_batch / 500.0
    state = json.load(open(STATE)) if os.path.exists(STATE) else {
        "next_batch": 1, "total_bios": 0,
        "offsets": {q: 0 for q in OCCUPATIONS},
    }
    state.setdefault("offsets", {q: 0 for q in OCCUPATIONS})
    seen = load_seen_ids()
    print(f"already stored: {len(seen)} bios", flush=True)
    os.makedirs(OUTDIR, exist_ok=True)

    # --- 1. SPARQL: QIDs per occupation, most sitelinks first ---
    wanted = []  # (qid, sitelinks, occ_qid)
    for occ_qid, (share, _pt, _en) in OCCUPATIONS.items():
        n = max(1, round(share * scale))
        off = state["offsets"].get(occ_qid, 0)
        print(f"SPARQL {occ_qid} ({OCCUPATIONS[occ_qid][1]}): "
              f"limit {n} offset {off} ...", flush=True)
        rows = sparql_people(occ_qid, n, off)
        state["offsets"][occ_qid] = off + len(rows)
        for qid, links in rows:
            wanted.append((qid, links, occ_qid))
        print(f"  -> {len(rows)} QIDs", flush=True)
        time.sleep(2)

    # --- 2. wbgetentities in chunks of 50 ---
    entities = {}
    qids = [q for q, _l, _o in wanted]
    for i in range(0, len(qids), 50):
        chunk = qids[i:i + 50]
        try:
            entities.update(wb_entities(chunk))
        except Exception as e:  # noqa: BLE001
            print(f"  wbgetentities chunk {i} failed: {e}", flush=True)
        time.sleep(1)

    # occupation labels (pt/en) for every P106 value seen
    occ_qids = set()
    for e in entities.values():
        for c in e.get("claims", {}).get("P106", []):
            q = (c.get("mainsnak", {}).get("datavalue", {})
                 .get("value", {}).get("id"))
            if q:
                occ_qids.add(q)
    occ_labels = {}
    occ_list = sorted(occ_qids)
    for i in range(0, len(occ_list), 50):
        try:
            ents = wb_entities(occ_list[i:i + 50])
        except Exception:  # noqa: BLE001
            continue
        for q, e in ents.items():
            labels = e.get("labels", {})
            occ_labels[q] = {
                "pt": lang_value(labels.get("pt"), "pt"),
                "en": lang_value(labels.get("en"), "en"),
            }
        time.sleep(1)

    # --- 3. Wikipedia summaries in parallel (8 workers) ---
    print(f"fetching bios for {len(entities)} entities ...", flush=True)
    bios = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        futs = {pool.submit(fetch_bio, e): q for q, e in entities.items()}
        done = 0
        for fut in concurrent.futures.as_completed(futs):
            q = futs[fut]
            try:
                bios[q] = fut.result()
            except Exception as e:  # noqa: BLE001
                print(f"  bio fetch failed {q}: {e}", flush=True)
                bios[q] = (None, None, None)
            done += 1
            if done % 100 == 0:
                print(f"  bios: {done}/{len(entities)}", flush=True)

    # --- 4. Build records, dedup, write ---
    records = []
    no_bio = 0
    for qid, links, _occ in wanted:
        if f"wd:{qid}" in seen:
            continue
        e = entities.get(qid)
        if not e or e.get("missing"):
            continue
        labels = e.get("labels", {})
        pt = lang_value(labels.get("pt"), "pt")
        en = lang_value(labels.get("en"), "en")
        name = pt or en
        if not name:
            continue
        bio, bio_lang, bio_source = bios.get(qid, (None, None, None))
        if not bio:
            no_bio += 1
            continue
        occs = []
        for c in e.get("claims", {}).get("P106", []):
            q = (c.get("mainsnak", {}).get("datavalue", {})
                 .get("value", {}).get("id"))
            if not q:
                continue
            lab = occ_labels.get(q, {})
            occs.append({"id": f"wd:{q}",
                         "pt": lab.get("pt"), "en": lab.get("en")})
        # keep the queried occupation first, then the rest, unique
        occs.sort(key=lambda o: 0 if o["id"] == f"wd:{_occ}" else 1)
        deduped, seen_occ = [], set()
        for o in occs:
            if o["id"] not in seen_occ:
                seen_occ.add(o["id"])
                deduped.append(o)
        rec = {
            "id": f"wd:{qid}",
            "name": name,
            "name_pt": pt,
            "name_en": en,
            "bio": bio,
            "bio_lang": bio_lang,
            "bio_source": bio_source,
            "occupations": deduped,
            "birth_year": birth_year(e),
            "sitelinks": links,
            "source": "wikidata+wikipedia",
            "wikidata": qid,
        }
        records.append(rec)
        seen.add(rec["id"])

    out_path = os.path.join(OUTDIR, f"{batch:04d}.jsonl")
    with open(out_path, "w", encoding="utf-8") as f:
        for r in records:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    state["total_bios"] = len(seen)
    state["next_batch"] = batch + 1
    json.dump(state, open(STATE, "w"), indent=2)
    from collections import Counter
    langs = Counter(r["bio_lang"] for r in records)
    srcs = Counter(r["bio_source"] for r in records)
    print(f"batch {batch}: {len(records)} bios -> {out_path}")
    print(f"  bio_lang: {dict(langs)}  bio_source: {dict(srcs)}"
          f"  no-bio skipped: {no_bio}")
    print(f"  total bios: {state['total_bios']}  offsets: {state['offsets']}")


if __name__ == "__main__":
    main()
