# Lumière DB — esquema

## Título (uma linha JSON por título, em `data/titles/NNNN-<categoria>.jsonl`)

```json
{
  "id": "wd:Q44578",
  "type": "film",
  "original": "Titanic",
  "pt_br": "Titanic",
  "en_us": null,
  "year": 1997,
  "source": "wikidata",
  "wikidata": "Q44578"
}
```

| Campo | Tipo | Regra |
|---|---|---|
| `id` | string | Identificador estável: `<fonte>:<id-da-fonte>` (ex.: `wd:Q44578`, `tvmaze:1`, `kitsu:7442`). |
| `type` | string | `film`, `series`, `anime`, `novela`, `drama` (dorama), `short`, `documentary`, `reality`, `standup`, `kids`, `animation`. |
| `original` | string | **Obrigatório.** Nome original da obra. |
| `pt_br` | string ou null | Nome oficial em português do Brasil, quando existir. `null` = a fonte não trouxe; preencher depois por fonte oficial, nunca inventar. |
| `en_us` | string ou null | Nome em inglês dos EUA, mesmo quando o original não for inglês. `null` quando igual ao original ou quando a fonte não trouxe. |
| `ja` | string ou null | **Anime (obrigatório quando a fonte traz): nome em japonês** — o nome original em japonês (ex.: `進撃の巨人`). Para anime, o nome japonês é um dos três nomes guardados, junto com o inglês e o português do Brasil. `null` só quando a fonte não trouxe. |
| `year` | int ou null | Ano de lançamento/estreia. |
| `popularity` | int ou null | **Popularidade (rechecagem final, 2026-12-09):** medida de notoriedade para ordenar o banco — filmes e séries: nº de sitelinks (interwikis) no Wikidata; anime: `userCount` do Kitsu (nº de usuários com o título na biblioteca); novelas: sitelinks no Wikidata. Maior = mais popular. Séries sem item Wikidata ficam sem o campo (nulo = desconhecido, não zero). |
| `pt_br_source` | string ou null | Origem do `pt_br` quando ele foi enriquecido depois da coleta (ex.: `"wikidata"`). Só aparece em registros enriquecidos. |
| `source` | string | Fonte do registro: `wikidata`, `tvmaze`, `kitsu`... |
| demais | — | Campos extras da fonte (`wikidata`, `tvmaze`, `kitsu`, `language`, `genres`, `format`) são metadados de origem, não dados de exibição. |

## Rótulos de idioma: pt, pt-br e o fallback (rechecagem final, 2026-12-09)

**O erro encontrado:** `wbgetentities` com `languagefallback=1` devolve, na
chave do idioma pedido, um rótulo de OUTRO idioma quando o pedido não
existe — e o código antigo lia só `.value`, sem olhar o `language`.
Resultado: filmes sem rótulo pt recebiam o rótulo EN como `pt_br`
(11.824 falsos), e pessoas sem rótulo pt/en recebiam o rótulo do outro
idioma como `name_pt`/`name_en` (1.702 + 284 falsos) e como rótulo pt de
ocupação (471 distintos). **Corrigido na rechecagem e nos scripts.**

**Regras atuais (valem para títulos e bios, e para os scripts de coleta):**

1. **Rótulo pt aceito se o `language` devolvido for `pt` OU `pt-br`.**
   Rótulos Wikidata podem estar marcados `pt-br` em vez de `pt`
   (ex.: Q7301138 "empreendedor imobiliário" só existe como pt-br) —
   e `pt-br` É português do Brasil, então vale. Quando existem os dois
   e diferem, prefere-se `pt` (foi o que a coleta original guardou;
   não se troca valor real por outro valor real sem motivo).
   Nas consultas SPARQL da rechecagem, buscar `LANG="pt"` e
   `LANG="pt-br"` e preferir `pt`.
2. **Rótulo en aceito só se `language` for `en`.** Sem isso, o fallback
   servia o rótulo pt como "en" (ex.: Meryl Streep, que não tem rótulo
   en no Wikidata — só pt e pt-br).
3. **Comparação de igualdade é normalizada:** minúsculas, sem pontuação
   nem espaços, mantendo letras de todos os alfabetos (Unicode). Assim
   "I Vitelloni" == "I vitelloni", "Alligator II – The Mutation" ==
   "Alligator II - The Mutation" e "Dr. STONE" == "Dr. Stone" — e o
   `pt_br`/`en_us` fica `null` quando é só variante do original.
   Mas "夏の庭 The Friends" != "The Friends": o japonês é mantido na
   comparação (a v1 da rechecagem removia tudo que não fosse latino e
   criava igualdades falsas).
4. **`pt_br`/`en_us`/`name_pt`/`name_en` sem rótulo real ficam `null`.**
   Não se preenche com o rótulo de outro idioma: o campo afirma a
   existência daquele rótulo na fonte. O nome de exibição continua em
   `original`/`name`.

## Nomes de anime (regra do Daniel, 2026-12-09)

Para anime, guardar **três nomes, todos oficiais, nunca traduzidos por IA**:

1. **Japonês** (`ja`) — o nome original em japonês (ex.: `進撃の巨人`); o campo `original` guarda o romaji (ex.: `Shingeki no Kyojin`).
2. **Inglês** (`en_us`) — o nome oficial em inglês (ex.: `Attack on Titan`).
3. **Português do Brasil** (`pt_br`) — o nome oficial em português do Brasil **quando existir** (ex.: muitos animes atuais já têm nome brasileiro oficial). Se a fonte não trouxer um nome brasileiro oficial, fica `null` — **nunca inventar, nunca traduzir por IA**.

No lote 1 (Kitsu), todos os 100 animes estão com `pt_br: null` porque o Kitsu não traz o nome brasileiro. Isso está correto: o preenchimento de `pt_br` é um passo de enriquecimento futuro por fonte oficial (ex.: Wikidata, por título+ano), nunca por tradução automática.

## Enriquecimento de nomes em português (regra do Daniel, 2026-12-09)

Se uma obra não tiver nome em português numa fonte, **procurar em outros
bancos de dados e outras formas que tenham essa informação, mesmo que sejam
secundárias** — nunca deixar de procurar por ter parado na primeira fonte.
Fontes secundárias aceitáveis (sempre com o nome oficial, verificado por
título+ano para não trocar a obra): Wikidata (rótulos pt-BR), Wikipedia
pt-BR, TMDB pt-BR, JustWatch Brasil, AdoroCinema, Filmow, MyDramaList/Viki
(para doramas), AniList/Kitsu (para anime). **Regra que não muda: todos os
nomes são oficiais, nunca traduzidos por IA.** Se nenhuma fonte oficial
trouxer o nome brasileiro, o campo fica `null` — não inventar.

Registrar em cada registro enriquecido de onde veio o `pt_br` (campo de
origem da fonte, ex.: `pt_br_source`), para o dado continuar auditável.

## Popularidade: consulta dupla/tripla (regra do Daniel, 2026-12-09)

Às vezes é legal **procurar as obras mais populares em um lugar e fazer o
banco de dados em outro** — uma consulta dupla, ou tripla, quando fizer
sentido:

1. **Descobrir a popularidade** num lugar que ordena por popularidade
   (ex.: TMDB `popular`/`top_rated`, Trakt, MyAnimeList/AniList para anime,
   TVMaze por audiência) — só para saber *quais* obras buscar e em que ordem.
2. **Construir o registro** em outro lugar, com os nomes oficiais completos
   (original + pt-BR + inglês + japonês, quando for anime) — ex.: Wikidata
   por título+ano, ou a fonte principal da categoria.
3. **Completar o que faltar** (ex.: o `pt_br`) numa terceira fonte oficial,
   conforme a seção de enriquecimento acima.

Aplicar esse método nos próximos lotes quando fizer sentido — por exemplo,
para corrigir a limitação dos filmes virem em ordem arbitrária do SPARQL:
usar uma lista de populares para ordenar os próximos lotes, mantendo o
registro construído no Wikidata. Nunca usar a fonte de popularidade como
desculpa para inventar nome: a lista só diz *o que* buscar; os nomes vêm
sempre de fontes oficiais.

**Fonte independente (regra do Daniel, 2026-12-09):** caso não se consiga
achar no mesmo lugar a fonte e a popularidade, procura-se a popularidade num
lugar e faz-se o dado em outro — ou num terceiro, num quarto, independente.
Tanto faz quantas fontes forem preciso: a popularidade pode vir de uma
fonte, o registro de outra, e o complemento (ex.: o `pt_br`) de uma terceira
ou quarta fonte oficial. O que importa é que cada pedaço venha de uma fonte
oficial, não que venham todos do mesmo lugar.

## Pessoa / bio (`data/people/bios/NNNN.jsonl`, iniciado 2026-12-09)

- Guardar **só a bio** da pessoa (texto curto oficial).
- **Não guardar** sugestões de filmes da pessoa: elas são consultadas ao vivo,
  em tempo real, para ficarem sempre atualizadas.
- Uma linha JSON por pessoa. `id` estável `wd:Q...` (chave de deduplicação).
  `name` = rótulo pt-BR, senão inglês. `name_pt`/`name_en` = rótulos reais
  em cada idioma — **só com o `language` validado** (ver seção "Rótulos de
  idioma" acima): sem rótulo real, `null` (não se copia o rótulo do outro
  idioma). `bio` = lead da Wikipédia em pt-BR quando existir artigo pt
  (senão en); sem artigo, a descrição do Wikidata (pt, senão en) — sempre
  texto oficial, nunca traduzido por IA.
  `bio_lang`/`bio_source` registram língua e origem da bio.
  `occupations` = lista de ocupações (QID + rótulos pt/en, com a ocupação
  consultada em primeiro; rótulos pt validados como acima).
  `birth_year` só quando oficial (P569) — **regra da rechecagem final
  (2026-12-09): ano do claim de maior rank** (preferred > normal >
  deprecated; dentro do mesmo rank, o primeiro) e **só com precisão de
  ano ou mais fina** (precisão < 9, século/década, não é ano — ex.:
  Q363375 Públio Siro, "-0100" precisão século, fica sem `birth_year`).
  Antes a coleta pegava o primeiro claim, o que trouxe 129 anos errados.
  `sitelinks` = nº de interwikis (medida de notoriedade, usada para ordenar
  a coleta: os mais conhecidos primeiro).
- Script: `data/scripts/fetch_bios.py [lote] [tamanho]` (padrão 500/lote:
  250 atores, 125 diretores, 75 roteiristas, 50 dubladores/seiyū).
  Estado/retomada: `data/scripts/bios_state.json` (offsets por ocupação,
  próximo lote, total). Ver `PROGRESS.md`.

```json
{
  "id": "wd:Q7374",
  "name": "Alfred Hitchcock",
  "name_pt": "Alfred Hitchcock",
  "name_en": "Alfred Hitchcock",
  "bio": "Alfred Joseph Hitchcock foi um diretor e produtor cinematográfico britânico...",
  "bio_lang": "pt",
  "bio_source": "wikipedia_pt",
  "occupations": [{"id": "wd:Q2526255", "pt": "diretor de cinema", "en": "film director"}],
  "birth_year": 1899,
  "sitelinks": 190,
  "source": "wikidata+wikipedia",
  "wikidata": "Q7374"
}
```

## Regras de qualidade

1. Nenhum nome traduzido por IA. Só nomes oficiais das fontes.
2. Sem classificação indicativa inventada; sem sinopse inventada.
3. Sem duplicar o mesmo `id` em dois lotes (o `id` é a chave de deduplicação).
4. **Sem duplicar a mesma obra em duas fontes:** uma série TVMaze que é o
   mesmo anime do Kitsu (título+ano, verificado ao vivo) fica só no Kitsu
   (rechecagem final, 2026-12-09: 1.779 duplicatas removidas). Séries com
   gênero Anime no TVMaze sem par no Kitsu viram `type: "anime"`.
5. Rótulos de idioma validados pelo campo `language` (ver seção acima);
   igualdade de títulos por comparação normalizada.
6. Arquivos JSONL em UTF-8, uma linha por título, sem o arquivo inteiro na memória.
