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
  2026-12-09 (`data/people/bios/`, lotes 1–60). **Rechecagem final feita
  em 2026-12-09 (ver `data/PROGRESS.md`): 1.702 `name_pt` falsos, 284
  `name_en` falsos, 471 rótulos pt de ocupações falsos e 129 `birth_year`
  errados corrigidos; 31 bios `wikidata_pt` corrigidas para a descrição
  real (pt, senão en). Atenção: NADA disso vai para o app ainda — fica só
  guardado no GitHub; o banco vira atualização do app só quando o Daniel
  pedir.**
- Lotes: 1 = 69 (lote-teste, 100 QIDs); 2–10 = 3.316; 11–20 = 3.729;
  21–30 = 3.304; 31–40 = 3.287; 41–50 = 3.208; 51–60 = 3.164.
- Verificação (2026-12-09): 20.077 linhas, 20.077 `id`s únicos, 0 duplicatas,
  0 bios vazias. Tamanho: 18 MB.

## Cobertura (pós-rechecagem, 2026-12-09)

| Recorte | Bios |
|---|---|
| Bio em pt-BR (Wikipédia pt) | 14.189 (70,7%) |
| Bio em inglês (Wikipédia en, sem artigo pt) | 5.857 (29,2%) |
| Bio de descrição Wikidata (sem artigo em nenhuma Wikipédia) | 58 (27 pt, 31 en — corrigidas na rechecagem: 31 estavam com a descrição en guardada como pt) |
| Com ano de nascimento oficial (P569, claim de maior rank) | 20.068 (99,96%; 9 sem `birth_year` — 8 sem P569 no Wikidata, verificado ao vivo, + Públio Siro, cuja data tem precisão de século, não ano) |
| Com rótulo pt real no Wikidata | 18.375 (91,5%; 1.702 `name_pt` eram o nome inglês copiado pelo fallback — corrigidos para `null` na rechecagem) |

Nada traduzido por IA, nada inventado: a bio é o lead da Wikipédia
(pt primeiro, en quando não há artigo pt) ou, sem artigo, a descrição
do Wikidata. `bio_lang` e `bio_source` registram língua e origem em
cada registro. Rótulos pt/en (`name_pt`, `name_en`, ocupações) só com o
`language` validado (ver `SCHEMA.md`, seção "Rótulos de idioma").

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

- A seleção por ocupação inclui celebridades multi-carreira: 8.211 bios
  (40,9%) têm alguma ocupação fora do cinema na lista (cantor 4.091,
  músico 2.185, escritor 3.414, político 441, etc.). **Revisado na
  rechecagem final (2026-12-09):** é o comportamento esperado da regra
  por ocupação do Wikidata, não um erro — cantores/escritores que atuam
  são gente de cinema de pleno direito (ex.: Chaplin, Marilyn Monroe,
  Shakespeare), e os políticos/músicos entram porque têm "ator" como
  ocupação registrada. Ninguém foi removido; se o Daniel quiser tirar
  algum perfil específico (ex.: os 441 políticos), é decisão dele.
- Correção no lote 2: diretor de cinema é Q2526255 (Q252625 é o filme
  "The Noose"); o lote 1 não trouxe diretores por causa disso.
- Correções da rechecagem nos scripts (`fetch_bios.py`): rótulos
  validados pelo `language` (sem fallback cego) e `birth_year` pelo claim
  de maior rank, ignorando precisão menor que ano.
