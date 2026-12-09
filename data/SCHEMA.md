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
| `source` | string | Fonte do registro: `wikidata`, `tvmaze`, `kitsu`... |
| demais | — | Campos extras da fonte (`wikidata`, `tvmaze`, `kitsu`, `language`, `genres`, `format`) são metadados de origem, não dados de exibição. |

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

## Pessoa / bio (`data/people/`, ainda não iniciado)

- Guardar **só a bio** da pessoa (texto curto oficial).
- **Não guardar** sugestões de filmes da pessoa: elas são consultadas ao vivo,
  em tempo real, para ficarem sempre atualizadas.

## Regras de qualidade

1. Nenhum nome traduzido por IA. Só nomes oficiais das fontes.
2. Sem classificação indicativa inventada; sem sinopse inventada.
3. Sem duplicar o mesmo `id` em dois lotes (o `id` é a chave de deduplicação).
4. Arquivos JSONL em UTF-8, uma linha por título, sem o arquivo inteiro na memória.
