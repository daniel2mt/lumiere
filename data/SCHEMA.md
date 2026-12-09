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

## Pessoa / bio (`data/people/`, ainda não iniciado)

- Guardar **só a bio** da pessoa (texto curto oficial).
- **Não guardar** sugestões de filmes da pessoa: elas são consultadas ao vivo,
  em tempo real, para ficarem sempre atualizadas.

## Regras de qualidade

1. Nenhum nome traduzido por IA. Só nomes oficiais das fontes.
2. Sem classificação indicativa inventada; sem sinopse inventada.
3. Sem duplicar o mesmo `id` em dois lotes (o `id` é a chave de deduplicação).
4. Arquivos JSONL em UTF-8, uma linha por título, sem o arquivo inteiro na memória.
