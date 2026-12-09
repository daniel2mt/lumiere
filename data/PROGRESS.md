# Lumière DB — progresso

**Meta: 100.000 títulos.** O banco só vai para o app depois que estiver
pronto (decisão do Daniel, 2026-12-09). Até lá, cresce lote a lote aqui.

**Limite não é teto rígido — autorização do Daniel (2026-12-09):** se ao
chegar em 100.000 títulos o banco ainda parecer pouco ou incompleto, eu
mesmo posso aumentar esse limite a meu critério, para que fique justo e
funcione melhor. Ao aumentar, registro aqui o novo limite, o motivo e a
data — e os marcos de 20% passam a ser calculados sobre o novo limite.
100.000 é a meta inicial, não um teto.

**Isso vale também para o banco de pessoas/bios (regra do Daniel,
2026-12-09):** atores, diretores, roteiristas e tudo mais — a rechecagem
final obrigatória e o aumento do limite a meu critério, se parecer pouco
ou incompleto, valem para o banco de bios do mesmo jeito que valem para
os títulos. O banco de bios ainda não tem um número-limite fixado; quando
tiver, o mesmo princípio vale: se parecer pouco ou incompleto, eu mesmo
posso aumentar a meu critério, registrando o novo limite e o motivo aqui.

## Marcos de 20% (avisar o Daniel quando cada um for atingido)

| Marco | Títulos | Estado |
|---|---|---|
| 20% | 20.000 | ⏳ não atingido |
| 40% | 40.000 | ⏳ não atingido |
| 60% | 60.000 | ⏳ não atingido |
| 80% | 80.000 | ⏳ não atingido |
| 100% | 100.000 | ⏳ não atingido |

## Estado atual

- **Total: 1.085 títulos (1,1% da meta)** — lote 1, 2026-12-09.
  - Filmes: 500 (Wikidata)
  - Séries: 485 (TVMaze, páginas 0–1; 15 registros sem nome descartados)
  - Anime: 100 (Kitsu, 100 mais populares por contagem de usuários)
- **Pessoas/bios: 0** — ainda não iniciado (só a bio será guardada; sugestões
  de filmes ficam para consulta ao vivo, não entram no banco).

## Última posição (para retomar — ver também `data/scripts/state.json`)

- Filmes (Wikidata): offset 500 (ordem arbitrária do SPARQL — ver limitação abaixo)
- Séries (TVMaze): página 2
- Anime (Kitsu): offset 100

## Limitações conhecidas (não esconder)

1. **Filmes sem ordem de popularidade:** o SPARQL com `ORDER BY sitelinks`
   estoura o tempo limite do Wikidata, então os lotes de filmes vêm em ordem
   arbitrária do índice. Ordenar por popularidade é um trabalho futuro
   (ex.: buscar `sitelinks` por lote de QIDs, ou TMDB com chave pessoal
   colada localmente pelo Daniel — a chave nunca é registrada aqui).
2. **AniList e Jikan bloqueados/sem resposta a partir desta máquina**
   (AniList: 403; Jikan: vazio). Anime está vindo do Kitsu por enquanto.
3. **pt-BR ausente em séries e animes deste lote** (`pt_br: null`): TVMaze e
   Kitsu não trazem o nome brasileiro. O preenchimento de `pt_br` por fonte
   oficial (Wikidata, por título+ano) é um passo de enriquecimento futuro —
   nunca por tradução automática. **Anime, regra do Daniel (2026-12-09):**
   guardar japonês (`ja`), inglês (`en_us`) e português do Brasil (`pt_br`)
   quando existir — todos oficiais, nunca traduzidos por IA. No lote 1:
   98/100 animes com `ja`, 62/100 com `en_us`, 0/100 com `pt_br` (todos
   `null`, correto — nada inventado). Ver `data/SCHEMA.md`, seção
   "Nomes de anime".
4. **Novelas e doramas ainda não têm lote próprio** — entram nos próximos
   lotes (TVMaze cobre parte; Wikidata, o resto).

## Rechecagem final obrigatória — antes de aplicar no app (regra do Daniel, 2026-12-09)

**Depois que todos os lotes estiverem prontos, e antes de transformar o
banco numa atualização do app, o Daniel vai pedir para rechecar os lotes.**
Nenhum lote é aplicado no app sem passar por essa rechecagem. Ela cobre:

- **O que não foi aplicado no lote 1** — tudo que ficou pendente, ausente
  ou incompleto no primeiro lote (ex.: `pt_br` ausente em séries e animes,
  novelas/doramas sem lote próprio, filmes sem ordem de popularidade).
- **O banco de pessoas/bios também** — a rechecagem cobre o banco de
  bios (atores, diretores, roteiristas e tudo mais) do mesmo jeito que
  cobre os títulos: bios ausentes, incompletas ou desatualizadas, e o
  limite de bios, se parecer pouco ou incompleto, pode ser aumentado a
  meu critério, como nos títulos (ver "Limite não é teto rígido" acima).
- **O que foi pouco aplicado no lote 2** — tudo que o lote 2 só aplicou
  parcialmente (ex.: enriquecimento de `pt_br` por fontes secundárias,
  ordenação por popularidade), para ser completado na rechecagem.
- **Todos os lotes, de novo** — conferir cada lote contra as regras atuais
  (nomes oficiais, nunca IA; anime com japonês + inglês + pt-BR oficial;
  sem duplicatas de `id`), e atualizar da melhor forma possível antes de
  aplicar.

Só depois dessa rechecagem o banco vira atualização do app.

**Popularidade por fonte independente (regra do Daniel, 2026-12-09):** caso
não se consiga achar no mesmo lugar a fonte e a popularidade, procura-se a
popularidade num lugar e faz-se o dado em outro — ou num terceiro, num
quarto, independente. Tanto faz quantas fontes forem preciso: a popularidade
pode vir de uma fonte, o registro de outra, e o complemento (ex.: o `pt_br`)
de uma terceira ou quarta fonte oficial. Ver `SCHEMA.md`, seção
"Popularidade: consulta dupla/tripla".

## Próximos lotes

Lote 2 em diante: repetir `data/scripts/fetch_batch.py <n>` (500 filmes + 500
séries + 100 animes por lote) e atualizar esta tabela. A cada 20.000 títulos,
avisar o Daniel.

**Método dos próximos lotes (regra do Daniel, 2026-12-09):** quando fizer
sentido, usar consulta dupla/tripla — descobrir as obras mais populares num
lugar e construir o registro em outro, completando o `pt_br` numa terceira
fonte oficial quando a primeira não trouxer (ver `SCHEMA.md`, seções
"Enriquecimento de nomes em português" e "Popularidade: consulta
dupla/tripla"). Isso vale, por exemplo, para ordenar os próximos lotes de
filmes por popularidade em vez de ordem arbitrária. Sempre só com nomes
oficiais, nunca traduzido por IA.
