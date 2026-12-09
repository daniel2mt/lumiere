#!/usr/bin/env python3
"""Rechecagem final — auditoria local completa do banco Lumière.

Verifica TODOS os registros (títulos + bios) sem tocar na rede:
- JSON válido, campos obrigatórios, tipos
- unicidade de id (global e por arquivo)
- coerência id/fonte/tipo
- cobertura de pt_br / en_us / ja / year
- valores suspeitos (ano fora do intervalo, pt_br == original, etc.)
- bios: bio vazia, birth_year ausente, distribuição bio_lang/bio_source,
  ocupações multi-carreira (político, empresário, músico...)

Uso: python3 recheck_audit.py  (grava recheck_audit_report.json ao lado)
"""
import collections, glob, json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TITLES = os.path.join(ROOT, "titles")
BIOS = os.path.join(ROOT, "people", "bios")

NON_FILM_OCC = {"wd:Q82955", "wd:Q911554", "wd:Q22662561", "wd:Q177220",
                "wd:Q639669", "wd:Q753110", "wd:Q15981151", "wd:Q36180",
                "wd:Q13141064", "wd:Q13398665"}
# politician, business magnate, game show host, singer, musician,
# writer?? (Q36180 = writer — keep as film-adjacent? no: writer is
# author; screenwriter is Q28389. Flag only clearly non-film below.)
NON_FILM_OCC = {"wd:Q82955", "wd:Q911554", "wd:Q22662561", "wd:Q177220",
                "wd:Q639669", "wd:Q753110", "wd:Q15981151", "wd:Q13141064",
                "wd:Q13398665", "wd:Q81096", "wd:Q488111", "wd:Q15253558"}
# politician, business magnate, game show host, singer, musician,
# TV presenter, model, association football player, YouTuber,
# architect, politician (dup), priest? Q81096=architect
# (IDs com prefixo "wd:", como nos registros — a v1 do script comparava
# sem prefixo e achava 0 multi-carreira; corrigido na rechecagem.)

def audit_titles():
    stats = collections.Counter()
    problems = collections.defaultdict(list)
    seen = {}
    dup_ids = []
    orig_year = collections.defaultdict(list)  # (type, normalized original, year) -> ids
    per_file = {}
    for path in sorted(glob.glob(os.path.join(TITLES, "*.jsonl"))):
        fname = os.path.basename(path)
        n = 0
        with open(path, encoding="utf-8") as f:
            for ln, line in enumerate(f, 1):
                n += 1
                try:
                    r = json.loads(line)
                except json.JSONDecodeError as e:
                    problems["json_invalido"].append(f"{fname}:{ln} {e}")
                    continue
                stats["total"] += 1
                typ = r.get("type")
                stats[f"type:{typ}"] += 1
                src = r.get("source")
                stats[f"source:{src}"] += 1
                rid = r.get("id")
                if not rid:
                    problems["sem_id"].append(f"{fname}:{ln}")
                    continue
                if rid in seen:
                    dup_ids.append((rid, seen[rid], f"{fname}:{ln}"))
                else:
                    seen[rid] = f"{fname}:{ln}"
                # id prefix vs source
                pref = rid.split(":")[0] if ":" in rid else "?"
                exp = {"wikidata": "wd", "tvmaze": "tvmaze", "kitsu": "kitsu"}.get(src)
                if exp and pref != exp:
                    problems["id_prefix_fonte"].append(f"{fname}:{ln} {rid} src={src}")
                if not r.get("original") or not str(r.get("original")).strip():
                    problems["sem_original"].append(f"{fname}:{ln} {rid}")
                else:
                    key = (typ, re.sub(r"\W+", "", str(r["original"]).lower()),
                           r.get("year"))
                    orig_year[key].append(rid)
                y = r.get("year")
                if y is None:
                    stats["sem_ano"] += 1
                    problems.setdefault("sem_ano_lista", []).append(rid)
                elif not isinstance(y, int) or y < 1880 or y > 2027:
                    problems["ano_suspeito"].append(f"{rid} year={y}")
                pt = r.get("pt_br")
                en = r.get("en_us")
                if pt:
                    stats[f"pt_br:{typ}"] += 1
                    if pt == r.get("original"):
                        problems["pt_igual_original"].append(rid)
                else:
                    stats[f"sem_pt_br:{typ}"] += 1
                if en:
                    stats[f"en_us:{typ}"] += 1
                    if en == r.get("original"):
                        problems["en_igual_original"].append(rid)
                if typ == "anime":
                    if r.get("ja"):
                        stats["anime_com_ja"] += 1
                    else:
                        stats["anime_sem_ja"] += 1
                        problems.setdefault("anime_sem_ja_lista", []).append(rid)
        per_file[fname] = n
    # possíveis obras duplicadas: mesmo título normalizado + ano + tipo, ids diferentes
    dup_works = {k: v for k, v in orig_year.items() if len(v) > 1}
    stats["ids_unicos"] = len(seen)
    stats["dup_id_ocorrencias"] = len(dup_ids)
    stats["dup_obra_titulo_ano"] = len(dup_works)
    return stats, problems, dup_ids, dup_works, per_file

def audit_bios():
    stats = collections.Counter()
    problems = collections.defaultdict(list)
    seen = {}
    dup_ids = []
    no_birth = []
    multi = []
    occ_first = collections.Counter()
    for path in sorted(glob.glob(os.path.join(BIOS, "*.jsonl"))):
        fname = os.path.basename(path)
        with open(path, encoding="utf-8") as f:
            for ln, line in enumerate(f, 1):
                try:
                    r = json.loads(line)
                except json.JSONDecodeError as e:
                    problems["json_invalido"].append(f"{fname}:{ln} {e}")
                    continue
                stats["total"] += 1
                rid = r.get("id")
                if not rid:
                    problems["sem_id"].append(f"{fname}:{ln}")
                    continue
                if rid in seen:
                    dup_ids.append((rid, seen[rid], f"{fname}:{ln}"))
                else:
                    seen[rid] = f"{fname}:{ln}"
                bio = r.get("bio")
                if not bio or not str(bio).strip():
                    problems["bio_vazia"].append(rid)
                if len(str(bio or "")) < 40:
                    problems["bio_muito_curta"].append(f"{rid} len={len(str(bio or ''))}")
                stats[f"bio_lang:{r.get('bio_lang')}"] += 1
                stats[f"bio_source:{r.get('bio_source')}"] += 1
                if r.get("birth_year") is None:
                    no_birth.append((rid, r.get("name"), fname))
                else:
                    y = r.get("birth_year")
                    if not isinstance(y, int) or y < 1800 or y > 2026:
                        problems["birth_year_suspeito"].append(f"{rid} {y}")
                occs = r.get("occupations") or []
                if not occs:
                    problems["sem_ocupacao"].append(rid)
                else:
                    occ_first[occs[0].get("id")] += 1
                    nonfilm = [o for o in occs if o.get("id") in NON_FILM_OCC]
                    if nonfilm:
                        multi.append({"id": rid, "name": r.get("name"),
                                      "file": fname,
                                      "first": occs[0].get("en"),
                                      "nonfilm": [o.get("en") for o in nonfilm],
                                      "sitelinks": r.get("sitelinks")})
                if not r.get("name"):
                    problems["sem_nome"].append(rid)
                sl = r.get("sitelinks")
                if not isinstance(sl, int):
                    problems["sitelinks_invalido"].append(f"{rid} {sl}")
    stats["ids_unicos"] = len(seen)
    stats["dup_id_ocorrencias"] = len(dup_ids)
    stats["sem_birth_year"] = len(no_birth)
    stats["multi_carreira"] = len(multi)
    return stats, problems, dup_ids, no_birth, multi, occ_first

def main():
    t_stats, t_prob, t_dup, t_dupworks, per_file = audit_titles()
    b_stats, b_prob, b_dup, no_birth, multi, occ_first = audit_bios()
    report = {
        "titles": dict(t_stats),
        "bios": dict(b_stats),
        "titles_problems": {k: (v if len(v) <= 30 else v[:30] + [f"... +{len(v)-30} mais"])
                            for k, v in t_prob.items()},
        "titles_problem_counts": {k: len(v) for k, v in t_prob.items()},
        "bios_problems": {k: (v if len(v) <= 30 else v[:30] + [f"... +{len(v)-30} mais"])
                          for k, v in b_prob.items()},
        "bios_problem_counts": {k: len(v) for k, v in b_prob.items()},
        "dup_id_titles": t_dup[:20],
        "dup_id_bios": b_dup[:20],
        "dup_obra_titulo_ano_amostra": {f"{k[0]}|{k[1]}|{k[2]}": v for k, v in list(t_dupworks.items())[:20]},
        "sem_birth_year": no_birth,
        "multi_carreira_amostra": sorted(multi, key=lambda m: -(m["sitelinks"] or 0))[:40],
        "multi_carreira_total": len(multi),
        "primeira_ocupacao": dict(occ_first),
        "arquivos_titulos": len(per_file),
    }
    out = os.path.join(ROOT, "scripts", "recheck_audit_report.json")
    json.dump(report, open(out, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print("== TÍTULOS ==")
    for k in sorted(t_stats):
        print(f"  {k}: {t_stats[k]}")
    print("  problemas:", {k: len(v) for k, v in t_prob.items()})
    print("== BIOS ==")
    for k in sorted(b_stats):
        print(f"  {k}: {b_stats[k]}")
    print("  problemas:", {k: len(v) for k, v in b_prob.items()})
    print("  sem birth_year:", no_birth)
    print(f"  multi-carreira: {len(multi)} (amostra ordenada por sitelinks no JSON)")
    print("  primeira ocupação:", dict(occ_first))
    print(f"relatório: {out}")

if __name__ == "__main__":
    main()
