#!/usr/bin/env python3
"""Rechecagem final — aplica as correções no banco local.

Lê os dados ao vivo coletados em /tmp/recheck/*_v2.jsonl (+ anime_live,
birth_updates) e reescreve os arquivos .jsonl aplicando:

FILMES: pt_br corrigido (só rótulo pt/pt-br real, != original);
  en_us corrigido; year preenchido só quando ausente; popularity=sitelinks.
SÉRIES: en_us=null quando igual ao original; pt_br enriquecido do
  Wikidata (P8600) com filtro rigoroso + pt_br_source; popularity=sitelinks;
  duplicatas com o banco de anime (título+ano, verificado ao vivo no Kitsu)
  removidas; séries com gênero Anime sem par no Kitsu viram type=anime.
ANIME: en_us/ja/year verificados ao vivo no Kitsu; ja completado do
  Wikidata (12); popularity=userCount; pt_br segue null (rótulos pt do
  Wikidata p/ anime não são títulos brasileiros confiáveis — ver PROGRESS.md).
NOVELAS (0107): en_us/pt_br com comparação normalizada.
BIOS: name_pt/name/name_en com rótulos reais (pt, senão pt-br);
  birth_year: 129 correções por rank + Q363375->null (precisão século);
  bios wikidata_*: bio corrigida p/ descrição real (pt, senão en);
  ocupações: rótulos pt/en reais.

NÃO muda: anos de filmes/séries já presentes (MIN vs 1º P577/P569 é
critério distinto, não erro); bios de Wikipédia (lead é o lead).

Uso: python3 recheck_apply.py [--dry-run]
Grava data/scripts/recheck_changes.json com o resumo das mudanças.
"""
import glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REC = "/tmp/recheck"
DRY = "--dry-run" in sys.argv
PT_DENY = {"a guerra dos tronos"}
PT_MARKERS_PT = (r"\bvossa\b", r"\bvosso\b")

def norm(s):
    # Unicode-aware: mantém letras de todos os alfabetos (CJK, cirílico,
    # árabe, acentuadas); remove só pontuação/espaço e ignora caixa.
    # (A v1 removia tudo que não fosse [a-zà-ú] e criava igualdades falsas,
    # ex.: "夏の庭 The Friends" == "The Friends", "Стая 2" == "2".)
    return re.sub(r"[^\w]", "", (s or "").lower())

def load_jsonl(path, key):
    out = {}
    if not os.path.exists(path):
        return out
    with open(path, encoding="utf-8") as f:
        for line in f:
            try:
                r = json.loads(line)
            except json.JSONDecodeError:
                continue
            out[r[key]] = r
    return out

def main():
    changes = {"films": {}, "series": {}, "anime": {}, "bios": {}, "novelas": {}}
    log = []

    films_live = load_jsonl(os.path.join(REC, "films_sparql_v2.jsonl"), "qid")
    series_live = load_jsonl(os.path.join(REC, "series_live_v2.jsonl"), "tvmaze")
    anime_live = load_jsonl(os.path.join(REC, "anime_live.jsonl"), "kitsu")
    anime_wd = load_jsonl(os.path.join(REC, "anime_wd_v2.jsonl"), "kitsu")
    bios_live = load_jsonl(os.path.join(REC, "bios_sparql_v2.jsonl"), "qid")
    occ_live = load_jsonl(os.path.join(REC, "occ_labels_v2.jsonl"), "qid")
    birth_updates = json.load(open(os.path.join(REC, "birth_updates.json"))) if os.path.exists(os.path.join(REC, "birth_updates.json")) else {}
    print(f"live carregado: filmes {len(films_live)}, séries {len(series_live)}, "
          f"anime {len(anime_live)}, anime/wd {len(anime_wd)}, bios {len(bios_live)}, "
          f"occ {len(occ_live)}, birth_updates {len(birth_updates)}", flush=True)

    # ---------- índice anime ao vivo p/ verificação da duplicata série×anime ----------
    # Chaves: títulos ao vivo (en_jp, en, ja) + títulos armazenados (original,
    # en_us) — o ao vivo pode ter perdido o romaji (ex.: Ex-Arm só tem ja).
    anime_keys = {}
    stored_anime = {}
    for path in sorted(glob.glob(os.path.join(ROOT, "titles", "*-anime.jsonl"))):
        with open(path, encoding="utf-8") as f:
            for line in f:
                rr = json.loads(line)
                stored_anime[rr["kitsu"]] = rr
    for kid, L in anime_live.items():
        if L.get("missing"):
            continue
        titles = [L.get("en_jp"), L.get("en"), L.get("ja")]
        S = stored_anime.get(kid)
        if S:
            titles += [S.get("original"), S.get("en_us")]
        for t in titles:
            if t:
                anime_keys.setdefault((norm(t), L.get("year")), []).append(kid)

    # ---------- FILMES ----------
    c = {"pt_br_null": 0, "pt_br_troca": 0, "en_us_muda": 0, "ano_preenchido": 0,
         "popularity_add": 0, "sem_live": 0}
    for path in sorted(glob.glob(os.path.join(ROOT, "titles", "*-films.jsonl"))):
        rows, changed = [], False
        with open(path, encoding="utf-8") as f:
            for line in f:
                r = json.loads(line)
                L = films_live.get(r["wikidata"])
                if not L or L.get("missing"):
                    c["sem_live"] += 1
                    rows.append(r)
                    continue
                pt = L.get("pt")
                exp_pt = pt if pt and norm(pt) != norm(r["original"]) else None
                if exp_pt != r.get("pt_br"):
                    if r.get("pt_br") and not exp_pt:
                        c["pt_br_null"] += 1
                    else:
                        c["pt_br_troca"] += 1
                    r["pt_br"] = exp_pt
                    changed = True
                en = L.get("en")
                exp_en = en if en and norm(en) != norm(r["original"]) else None
                if exp_en != r.get("en_us"):
                    c["en_us_muda"] += 1
                    r["en_us"] = exp_en
                    changed = True
                if r.get("year") is None and L.get("year") is not None:
                    c["ano_preenchido"] += 1
                    r["year"] = L["year"]
                    changed = True
                if r.get("popularity") != L.get("sitelinks"):
                    c["popularity_add"] += 1
                    r["popularity"] = L.get("sitelinks")
                    changed = True
                rows.append(r)
        if changed and not DRY:
            with open(path, "w", encoding="utf-8") as f:
                for r in rows:
                    f.write(json.dumps(r, ensure_ascii=False) + "\n")
    changes["films"] = c
    print("filmes:", c, flush=True)

    # ---------- SÉRIES ----------
    c = {"en_us_null": 0, "pt_br_add": 0, "pt_br_negado": 0, "popularity_add": 0,
         "sem_match_wd": 0, "dup_removida": 0, "dup_nao_confirmada": 0,
         "retipo_anime": 0}
    for path in sorted(glob.glob(os.path.join(ROOT, "titles", "*-series.jsonl"))):
        rows, changed = [], False
        with open(path, encoding="utf-8") as f:
            for line in f:
                r = json.loads(line)
                # 1. dedup série×anime (verificada ao vivo)
                key = (norm(r.get("original")), r.get("year"))
                if key in anime_keys:
                    c["dup_removida"] += 1
                    changed = True
                    continue
                # 2. en_us redundante
                if r.get("en_us") and norm(r["en_us"]) == norm(r["original"]):
                    c["en_us_null"] += 1
                    r["en_us"] = None
                    changed = True
                # 3. pt_br + popularidade via Wikidata
                L = series_live.get(str(r["tvmaze"]))
                if not L or L.get("missing"):
                    c["sem_match_wd"] += 1
                else:
                    pt = L.get("pt")
                    if pt and r.get("pt_br") is None:
                        deny = (norm(pt) in (norm(d) for d in PT_DENY)
                                or " (" in pt
                                or "temporada" in pt.lower()
                                or any(re.search(m, pt.lower()) for m in PT_MARKERS_PT)
                                or norm(pt) == norm(r["original"])
                                or (r.get("en_us") and norm(pt) == norm(r["en_us"])))
                        if deny:
                            c["pt_br_negado"] += 1
                        else:
                            c["pt_br_add"] += 1
                            r["pt_br"] = pt
                            r["pt_br_source"] = "wikidata"
                            changed = True
                    if r.get("popularity") != L.get("sitelinks"):
                        c["popularity_add"] += 1
                        r["popularity"] = L.get("sitelinks")
                        changed = True
                # 4. gênero Anime sem par no Kitsu -> type anime
                if r.get("type") == "series" and "Anime" in (r.get("genres") or []):
                    c["retipo_anime"] += 1
                    r["type"] = "anime"
                    changed = True
                rows.append(r)
        if changed and not DRY:
            with open(path, "w", encoding="utf-8") as f:
                for r in rows:
                    f.write(json.dumps(r, ensure_ascii=False) + "\n")
    changes["series"] = c
    print("séries:", c, flush=True)

    # ---------- ANIME ----------
    c = {"en_us_muda": 0, "original_muda": 0, "ja_preenchido_kitsu": 0,
         "ja_preenchido_wd": 0, "ano_preenchido": 0, "popularity_add": 0,
         "sem_live": 0}
    for path in sorted(glob.glob(os.path.join(ROOT, "titles", "*-anime.jsonl"))):
        rows, changed = [], False
        with open(path, encoding="utf-8") as f:
            for line in f:
                r = json.loads(line)
                L = anime_live.get(r["kitsu"])
                if not L or L.get("missing"):
                    c["sem_live"] += 1
                    rows.append(r)
                    continue
                exp_orig = L.get("en_jp") or L.get("en") or L.get("ja")
                if exp_orig and exp_orig != r.get("original"):
                    c["original_muda"] += 1
                    r["original"] = exp_orig
                    changed = True
                exp_en = L.get("en") if L.get("en") and norm(L["en"]) != norm(exp_orig) else None
                if exp_en != r.get("en_us"):
                    c["en_us_muda"] += 1
                    r["en_us"] = exp_en
                    changed = True
                if L.get("ja") and L["ja"] != r.get("ja"):
                    if not r.get("ja"):
                        c["ja_preenchido_kitsu"] += 1
                    r["ja"] = L["ja"]
                    changed = True
                elif not r.get("ja"):
                    W = anime_wd.get(r["kitsu"])
                    if W and not W.get("missing") and W.get("ja"):
                        c["ja_preenchido_wd"] += 1
                        r["ja"] = W["ja"]
                        changed = True
                if r.get("year") is None and L.get("year") is not None:
                    c["ano_preenchido"] += 1
                    r["year"] = L["year"]
                    changed = True
                if L.get("userCount") is not None and r.get("popularity") != L["userCount"]:
                    c["popularity_add"] += 1
                    r["popularity"] = L["userCount"]
                    changed = True
                rows.append(r)
        if changed and not DRY:
            with open(path, "w", encoding="utf-8") as f:
                for r in rows:
                    f.write(json.dumps(r, ensure_ascii=False) + "\n")
    changes["anime"] = c
    print("anime:", c, flush=True)

    # ---------- NOVELAS (0107): comparação normalizada ----------
    c = {"en_us_null": 0, "pt_br_null": 0}
    for path in sorted(glob.glob(os.path.join(ROOT, "titles", "*-novelas.jsonl"))):
        rows, changed = [], False
        with open(path, encoding="utf-8") as f:
            for line in f:
                r = json.loads(line)
                if r.get("en_us") and norm(r["en_us"]) == norm(r["original"]):
                    c["en_us_null"] += 1
                    r["en_us"] = None
                    changed = True
                if r.get("pt_br") and norm(r["pt_br"]) == norm(r["original"]):
                    c["pt_br_null"] += 1
                    r["pt_br"] = None
                    if "pt_br_source" in r:
                        del r["pt_br_source"]
                    changed = True
                rows.append(r)
        if changed and not DRY:
            with open(path, "w", encoding="utf-8") as f:
                for r in rows:
                    f.write(json.dumps(r, ensure_ascii=False) + "\n")
    changes["novelas"] = c
    print("novelas:", c, flush=True)

    # ---------- BIOS ----------
    c = {"name_pt_null": 0, "name_pt_troca": 0, "name_muda": 0, "name_en_muda": 0,
         "birth_update": 0, "birth_q363375_null": 0, "bio_wikidata_fix": 0,
         "occ_pt_null": 0, "occ_pt_troca": 0, "occ_en_muda": 0, "sem_live": 0}
    for path in sorted(glob.glob(os.path.join(ROOT, "people", "bios", "*.jsonl"))):
        rows, changed = [], False
        with open(path, encoding="utf-8") as f:
            for line in f:
                r = json.loads(line)
                qid = r["id"].split(":")[1]
                L = bios_live.get(qid)
                if not L or L.get("missing"):
                    c["sem_live"] += 1
                    rows.append(r)
                    continue
                if L.get("pt") != r.get("name_pt"):
                    if r.get("name_pt") and not L.get("pt"):
                        c["name_pt_null"] += 1
                    else:
                        c["name_pt_troca"] += 1
                    r["name_pt"] = L.get("pt")
                    changed = True
                exp_name = L.get("pt") or L.get("en")
                if exp_name and exp_name != r.get("name"):
                    c["name_muda"] += 1
                    r["name"] = exp_name
                    changed = True
                if L.get("en") != r.get("name_en"):
                    c["name_en_muda"] += 1
                    r["name_en"] = L.get("en")
                    changed = True
                if qid == "Q363375" and r.get("birth_year") is not None:
                    c["birth_q363375_null"] += 1
                    r["birth_year"] = None
                    changed = True
                elif qid in birth_updates and birth_updates[qid] != r.get("birth_year"):
                    c["birth_update"] += 1
                    r["birth_year"] = birth_updates[qid]
                    changed = True
                if r.get("bio_source") in ("wikidata_pt", "wikidata_en"):
                    if r["bio_source"] == "wikidata_pt":
                        if L.get("dpt") and L["dpt"] != r.get("bio"):
                            c["bio_wikidata_fix"] += 1
                            r["bio"] = L["dpt"]
                            changed = True
                        elif not L.get("dpt") and L.get("den"):
                            c["bio_wikidata_fix"] += 1
                            r["bio"] = L["den"]
                            r["bio_lang"] = "en"
                            r["bio_source"] = "wikidata_en"
                            changed = True
                    else:
                        if L.get("den") and L["den"] != r.get("bio"):
                            c["bio_wikidata_fix"] += 1
                            r["bio"] = L["den"]
                            changed = True
                for o in r.get("occupations") or []:
                    oq = o["id"].split(":")[1]
                    OL = occ_live.get(oq)
                    if not OL:
                        continue
                    if OL.get("pt") != o.get("pt"):
                        if o.get("pt") and not OL.get("pt"):
                            c["occ_pt_null"] += 1
                        else:
                            c["occ_pt_troca"] += 1
                        o["pt"] = OL.get("pt")
                        changed = True
                    if OL.get("en") != o.get("en"):
                        c["occ_en_muda"] += 1
                        o["en"] = OL.get("en")
                        changed = True
                rows.append(r)
        if changed and not DRY:
            with open(path, "w", encoding="utf-8") as f:
                for r in rows:
                    f.write(json.dumps(r, ensure_ascii=False) + "\n")
    changes["bios"] = c
    print("bios:", c, flush=True)

    if not DRY:
        json.dump(changes, open(os.path.join(ROOT, "scripts", "recheck_changes.json"), "w"),
                  ensure_ascii=False, indent=2)
    print(("DRY-RUN — nada gravado" if DRY else "aplicado; resumo em data/scripts/recheck_changes.json"))

if __name__ == "__main__":
    main()
