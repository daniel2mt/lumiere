# Pessoas / bios

Regra do Daniel: guardar **só a bio** da pessoa. As sugestões de filmes de
uma pessoa são consultadas **ao vivo, em tempo real**, nunca guardadas, para
ficarem sempre atualizadas.

## Progresso (2026-12-09)

- **Meta inicial: 20.000 bios** (atores, diretores, roteiristas principais;
  se ao chegar em 20.000 ainda parecer pouco/incompleto, o limite pode ser
  aumentado a critério de Muse, registrando novo limite, motivo e data em
  `data/PROGRESS.md` — autorização do Daniel, 2026-12-09).
- **20.077 bios (100,4% da meta)** — lotes 1–60, 2026-12-09. **Meta de
  20.000 atingida no lote 60 (20.077 bios).** Enviado ao GitHub em
  2026-12-09 (`data/people/bios/`, lotes 1–60). **Atenção: NADA disso vai
  para o app ainda — fica só guardado no GitHub. Falta a rechecagem final
  obrigatória de todos os lotes; só depois dela o banco vira atualização
  do app.**
- Lotes: 1 = 69 (lote-teste, 100 QIDs); 2–10 = 3.316; 11–20 = 3.729;
  21–30 = 3.304; 31–40 = 3.287; 41–50 = 3.208; 51–60 = 3.164.
- Verificação (2026-12-09): 20.077 linhas, 20.077 `id`s únicos, 0 duplicatas,
  0 bios vazias. Tamanho: 18 MB.

## Cobertura

| Recorte | Bios |
|---|---|
| Bio em pt-BR (Wikipédia pt) | 14.220 (70,8%) |
| Bio em inglês (Wikipédia en, sem artigo pt) | 5.857 (29,2%) |
| Com ano de nascimento oficial (P569) | 20.069 (99,96%; 8 sem `birth_year` — figuras sem data de nascimento conhecida, revisar na rechecagem final) |

Nada traduzido por IA, nada inventado: a bio é o lead da Wikipédia
(pt primeiro, en quando não há artigo pt) ou, sem artigo, a descrição
do Wikidata. `bio_lang` e `bio_source` registram língua e origem em
cada registro.

## Como é coletado

- Script: `data/scripts/fetch_bios.py [lote] [tamanho]` — padrão 500
  QIDs/lote: 250 atores (Q33999), 125 diretores de cinema (Q2526255),
  75 roteiristas (Q28389), 50 dubladores/seiyū (Q622807).
- Ordem: SPARQL ordena por nº de sitelinks (interwikis) decrescente —
  os mais conhecidos primeiro. A ordem é determinística, então a
  paginação por offset não revisita itens (diferente dos filmes).
- Cada lote rende ~370 bios únicas: o resto é sobreposição — a mesma
  pessoa aparece em mais de uma ocupação (ex.: ator + diretor +
  roteirista) e é gravada uma só vez (deduplicação por `id`).
- Ritmo medido: ~2,5 min por lote de 500 QIDs. Faltam ~16.600 bios ≈
  45 lotes ≈ 2 h de coleta para chegar aos 20.000.
- Fontes: Wikidata SPARQL + `wbgetentities` (rótulos, descrições,
  P569, P106, sitelinks) e Wikipédia pt/en (REST summary). Nenhuma
  fonte bloqueada nesta sessão; AniList/Jikan não foram necessários.

## Retomada

- Estado: `data/scripts/bios_state.json` — próximo lote **61**; offsets
  por ocupação: atores (Q33999) 14800, diretores (Q2526255) 7375,
  roteiristas (Q28389) 4440, dubladores/seiyū (Q622807) 945 (esgotado).
- Para continuar: `python3 data/scripts/fetch_bios.py 61 500`
  (e assim por diante: 62, 63…).
- Formato: `data/people/bios/NNNN.jsonl`, uma pessoa por linha.
  Esquema em `data/SCHEMA.md`, seção "Pessoa / bio".

## Limitações conhecidas

- A seleção por ocupação inclui celebridades multi-carreira (ex.:
  políticos e músicos que têm "ator" entre as ocupações). Revisar na
  rechecagem final.
- Correção no lote 2: diretor de cinema é Q2526255 (Q252625 é o filme
  "The Noose"); o lote 1 não trouxe diretores por causa disso.
