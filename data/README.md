# Lumière DB — banco de títulos e pessoas

Banco de dados do app Lumière, construído aos poucos, em lotes, a partir de
fontes oficiais públicas — **sem chave de API e sem nomes traduzidos por IA**.

**Regra do Daniel (2026-12-09): o banco só é aplicado no app depois que
estiver pronto — e depois de uma rechecagem final de todos os lotes.**
Até lá, ele vive aqui, crescendo lote a lote. Nada deste banco é consumido
pelo app ou pelo APK enquanto estiver incompleto. Ver `PROGRESS.md`, seção
"Rechecagem final obrigatória".

**Rechecagem final — FEITA em 2026-12-09 (ver `PROGRESS.md`, seção
"Rechecagem final — resultado").** Todos os lotes foram rechecados contra
as fontes ao vivo e corrigidos (11.824 `pt_br` falsos de filmes, 1.779
duplicatas série×anime, popularidade em todos os títulos, 1.080 `pt_br`
de séries, lote 107 de novelas, correções nas bios). O banco continua
guardado no GitHub só como armazenamento — **nada vai para o app até o
Daniel pedir a atualização.**

**Envio ao GitHub só quando estiver completo (regra do Daniel, 2026-12-09):**
a partir de agora, os lotes do banco de dados ficam só locais, sem envio
ao GitHub, até o banco estar completo (títulos + bios, rechecagem final
feita); só então enviar tudo de uma vez ao GitHub. Motivo: não ficar
pedindo autorização toda hora, porque às vezes o Daniel tem outras
tarefas e não consegue autorizar. As outras coisas que ele pediu
continuam do jeito que estão — só o banco de dados muda. O lote 1 e as
regras já enviadas antes desta data continuam no GitHub; os próximos
lotes e a rechecagem ficam locais até a conclusão. Ver `PROGRESS.md`.

## Meta

- **100.000 títulos** — filmes, séries, anime, novelas, doramas, todas as categorias. **O limite não é teto rígido (autorização do Daniel, 2026-12-09):** se ao chegar em 100.000 o banco ainda parecer pouco ou incompleto, eu mesmo posso aumentar esse limite a meu critério, para que fique justo e funcione melhor. Ao aumentar, registro o novo limite e o motivo em `PROGRESS.md`.
- **Pessoas/bios** — guardar **só a bio** da pessoa. As sugestões de filmes de
  uma pessoa são consultadas **ao vivo, em tempo real**, nunca guardadas, para
  ficarem sempre atualizadas. A rechecagem final obrigatória e o aumento do
  limite a meu critério, se parecer pouco ou incompleto, valem para o banco
  de bios do mesmo jeito que valem para os títulos (ver `PROGRESS.md`).

## Por título, guardamos

| Campo | Regra |
|---|---|
| `original` | Obrigatório. Nome original da obra. |
| `pt_br` | Obrigatório **quando existir** o nome oficial em português do Brasil. |
| `en_us` | Nome em inglês dos EUA, **mesmo quando o original não for inglês** (ex.: "O Lagosta" / "The Lobster"; se a obra tinha nome original em francês, esse nome francês também tem que estar presente). `null` quando igual ao original (comparação normalizada — caixa/pontuação). |
| `ja` | Anime: nome em japonês, ao lado do inglês. Anime também inclui o nome oficial em português do Brasil quando existir (muitos têm nome oficial brasileiro que virou padrão). |
| `year` | Ano de lançamento/estreia, quando a fonte informa. |
| `popularity` | Popularidade para ordenar o banco: filmes/séries/novelas = nº de sitelinks no Wikidata; anime = `userCount` do Kitsu. Maior = mais popular. |
| `source` / id da fonte | De onde veio o registro (wikidata, tvmaze, kitsu...). |

Todos os nomes são oficiais, nunca traduzidos por IA. Quando uma fonte não
traz o nome em português, o campo fica `null` — e aí procura-se em outros
bancos de dados e outras formas que tenham essa informação, mesmo que sejam
secundárias (Wikidata, Wikipedia pt-BR, TMDB pt-BR, JustWatch, AdoroCinema,
Filmow, MyDramaList/Viki, AniList/Kitsu). É preenchido depois por outra
fonte oficial, nunca inventado.

## Fontes (sem chave)

| Fonte | O que traz | Estado |
|---|---|---|
| Wikidata (SPARQL + `wbgetentities`) | Filmes: rótulos pt/en, título original (P1476), ano (P577) | Em uso |
| TVMaze | Séries: nome original, ano, idioma, gêneros | Em uso |
| Kitsu | Anime: romaji, inglês, japonês, ano | Em uso |
| AniList | Anime | **Bloqueado a partir desta máquina (403)** — tentar de novo depois ou trocar por Jikan/Kitsu |
| Jikan (MyAnimeList) | Anime | Sem resposta nesta máquina — tentar de novo depois |
| TMDB | Filmes/séries populares, nomes oficiais pt-BR | **Precisa de chave pessoal** — não usada aqui; a chave do Daniel nunca é embutida nem registrada |

## Formato

- Um arquivo JSONL por lote e categoria: `data/titles/NNNN-films.jsonl`,
  `NNNN-series.jsonl`, `NNNN-anime.jsonl`, `NNNN-novelas.jsonl` (um título por linha).
- **Estado pós-rechecagem (2026-12-09): 101.884 títulos** — 48.133 filmes,
  46.897 séries, 6.508 animes, 346 novelas; 20.077 bios.
- Ver `SCHEMA.md` para o esquema exato e `PROGRESS.md` para o progresso.
- Script de coleta: `data/scripts/fetch_batch.py` (lote = 500 filmes + 500 séries + 100 animes, aproximadamente). Scripts da rechecagem: `data/scripts/recheck_*.py`.
