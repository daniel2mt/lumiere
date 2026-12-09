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
| `ja` | string ou null | Anime: nome em japonês (só quando a fonte traz). |
| `year` | int ou null | Ano de lançamento/estreia. |
| `source` | string | Fonte do registro: `wikidata`, `tvmaze`, `kitsu`... |
| demais | — | Campos extras da fonte (`wikidata`, `tvmaze`, `kitsu`, `language`, `genres`, `format`) são metadados de origem, não dados de exibição. |

## Pessoa / bio (`data/people/`, ainda não iniciado)

- Guardar **só a bio** da pessoa (texto curto oficial).
- **Não guardar** sugestões de filmes da pessoa: elas são consultadas ao vivo,
  em tempo real, para ficarem sempre atualizadas.

## Regras de qualidade

1. Nenhum nome traduzido por IA. Só nomes oficiais das fontes.
2. Sem classificação indicativa inventada; sem sinopse inventada.
3. Sem duplicar o mesmo `id` em dois lotes (o `id` é a chave de deduplicação).
4. Arquivos JSONL em UTF-8, uma linha por título, sem o arquivo inteiro na memória.
