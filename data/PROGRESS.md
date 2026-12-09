# Lumière DB — progresso

**Envio das bios ao GitHub — autorizado pelo Daniel em 2026-12-09:** o
banco de bios (20.077 bios únicas, lotes 1–60) foi enviado ao GitHub
nesta data, a pedido dele. **Atenção: o banco NÃO está completo e NADA
disso vai para o app ainda — fica só guardado no GitHub.** Falta a
rechecagem final obrigatória de todos os lotes (títulos + bios). Só
depois da rechecagem o banco vira atualização do app.

**Envio dos títulos ao GitHub — autorizado pelo Daniel em 2026-12-09 12:31:**
o banco de títulos (103.317 títulos únicos, lotes 1–106) foi enviado ao
GitHub nesta data, a pedido dele. **Atenção: o banco NÃO está completo e
NADA disso vai para o app ainda — fica só guardado no GitHub.** Faltam:
o banco de pessoas/bios (**3.385 — iniciado em 2026-12-09, 16,9% da
meta de 20.000**) e a rechecagem
final obrigatória de todos os lotes. Só depois das bios e da rechecagem
o banco vira atualização do app.

**Meta: 100.000 títulos.** O banco só vai para o app depois que estiver
pronto (decisão do Daniel, 2026-12-09). Até lá, cresce lote a lote aqui.

**Envio ao GitHub só quando estiver completo — regra do Daniel (2026-12-09):**
a partir de agora, os lotes do banco de dados ficam só locais, sem envio
ao GitHub, até o banco estar completo (títulos + bios, rechecagem final
feita); só então enviar tudo de uma vez ao GitHub. Motivo: não ficar
pedindo autorização toda hora, porque às vezes o Daniel tem outras
tarefas e não consegue autorizar. As outras coisas que ele pediu
continuam do jeito que estão — só o banco de dados muda. O lote 1 e as
regras já enviadas antes desta data continuam no GitHub; os próximos
lotes e a rechecagem ficam locais até a conclusão.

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
| 20% | 20.000 | ✅ atingido em 2026-12-09 (lote 19, 20.017 títulos) |
| 40% | 40.000 | ✅ atingido em 2026-12-09 (lote 39, 40.151 títulos) |
| 60% | 60.000 | ✅ atingido em 2026-12-09 (lote 60, 60.751 títulos) |
| 80% | 80.000 | ✅ atingido em 2026-12-09 (lote 81, 80.336 títulos) |
| 100% | 100.000 | ✅ atingido em 2026-12-09 (lote 103, 100.426 títulos) |

## Estado atual

- **Total: 103.317 títulos únicos (103,3% da meta)** — lotes 1–106, 2026-12-09. **Meta de 100.000 atingida no lote 103 (100.426 títulos).**
  - Filmes: 48.133 (Wikidata)
  - Séries: 49.621 (TVMaze, páginas 0–211)
  - Anime: 5.563 (Kitsu)
  - Lotes 97–106, rodados 2026-12-09: lote 97 = 935; 98 = 755; 99 = 899; 100 = 919; 101 = 867; 102 = 966; 103 = 857; 104 = 948; 105 = 947; 106 = 996. Verificação: 103.317 linhas, 103.317 `id`s únicos, 0 duplicatas.
  - Cobertura: filmes com `pt_br` 15.107/48.133; anime com `ja` 5.486/5.563 e `en_us` 3.169/5.563, `pt_br` ainda 0 (Kitsu não traz; enriquecimento futuro por fonte oficial).
  - Obs.: lotes com menos de 500 filmes trouxeram 245–438 filmes — QIDs sem rótulo/título original foram descartados pelo script, sem inventar nada. O lote 98 trouxe só 245 filmes, o menor até aqui.
- **Pessoas/bios: 20.077 (100,4% da meta inicial de 20.000)** — lotes 1–60,
  2026-12-09, **enviado ao GitHub em 2026-12-09** (`data/people/bios/`,
  lotes 1–60; `data/people/README.md`, `data/scripts/fetch_bios.py` e
  `data/scripts/bios_state.json` junto). **NADA disso vai para o app
  ainda — fica só guardado no GitHub; falta a rechecagem final
  obrigatória.** **Meta de 20.000 atingida no lote 60 (20.077 bios).** Script
  `data/scripts/fetch_bios.py` (500 QIDs/lote: 250 atores, 125 diretores,
  75 roteiristas, 50 dubladores/seiyū; ~330 bios únicas por lote, o resto
  é sobreposição entre ocupações da mesma pessoa). Verificação:
  20.077 linhas, 20.077 `id`s únicos, 0 duplicatas, 0 bios vazias.
  Bio em pt-BR: 14.220 (70,8%, Wikipédia pt);
  em inglês: 5.857 (29,2%, Wikipédia en, sem artigo pt) — nada traduzido
  por IA. 8 bios sem `birth_year` (figuras sem data de nascimento
  conhecida — revisar na rechecagem final). Retomada: próximo lote 61;
  offsets em `data/scripts/bios_state.json` (atores 14800, diretores
  7375, roteiristas 4440, dubladores 945). Detalhes em
  `data/people/README.md`.
  Obs.: o lote de dubladores/seiyū se esgotou no lote 20 (35 QIDs) e
  zerou no lote 21 — a partir do lote 21 os lotes trazem 450 QIDs
  (só atores, diretores e roteiristas). Obs. 2: a cobertura pt-BR cai
  nos lotes mais fundos (lotes 50–60 com ~40–50% pt), porque as pessoas
  menos conhecidas raramente têm artigo na Wikipédia pt.

## Última posição (para retomar — ver também `data/scripts/state.json`)

- Filmes (Wikidata): offset 53000 (ordem arbitrária do SPARQL — ver limitação abaixo)
- Séries (TVMaze): página 212
- Anime (Kitsu): offset 5565
- Bios (Wikidata/Wikipédia): próximo lote 61 — offsets por ocupação em
  `data/scripts/bios_state.json`: atores (Q33999) 14800, diretores
  (Q2526255) 7375, roteiristas (Q28389) 4440, dubladores/seiyū (Q622807)
  945 (esgotado — 0 QIDs a partir do lote 21). Retomar com `python3 data/scripts/fetch_bios.py 61 500`. Total em 2026-12-09: 20.077 bios (100,4% — meta atingida no lote 60).

## Marcos de 20% — bios (avisar o Daniel quando cada um for atingido)

Meta inicial: **20.000 bios**.

| Marco | Bios | Estado |
|---|---|---|
| 20% | 4.000 | ✅ atingido em 2026-12-09 (lote 12, 4.121 bios) |
| 40% | 8.000 | ✅ atingido em 2026-12-09 (lote 23, 8.129 bios) |
| 60% | 12.000 | ✅ atingido em 2026-12-09 (lote 35, 12.035 bios) |
| 80% | 16.000 | ✅ atingido em 2026-12-09 (lote 48, 16.214 bios) |
| 100% | 20.000 | ✅ atingido em 2026-12-09 (lote 60, 20.077 bios) |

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
5. **Duplicatas entre lotes (encontrado e corrigido nos lotes 2–6):** 102
   `id`s repetidos — 100 filmes entre os lotes 3 e 4 e 2 animes entre os
   lotes 2 e 3 — porque a paginação por offset sobre ordem arbitrária
   (SPARQL sem ORDER BY; Kitsu por popularidade com empates) é instável e
   devolve os mesmos itens em offsets diferentes. As 102 linhas duplicadas
   foram removidas (fica a primeira ocorrência); o total acima é de títulos
   únicos. O script agora carrega todos os `id`s já existentes e descarta
   duplicatas antes de gravar cada lote.
6. **Bios — seleção por ocupação inclui celebridades multi-carreira:**
   quem tem "ator" como uma das ocupações entra no banco mesmo sendo mais
   conhecido por outra coisa (ex.: políticos e músicos que atuaram).
   É o comportamento esperado da regra por ocupação do Wikidata, não um
   erro — mas vale revisar na rechecagem final. Correção feita no lote 2:
   diretor de cinema é **Q2526255**, não Q252625 (Q252625 é o filme
   "The Noose"); o lote 1 não trouxe nenhum diretor por causa disso.
   Bios: nenhuma fonte bloqueada nesta sessão — Wikidata SPARQL,
   `wbgetentities` e Wikipédia pt/en responderam normalmente
   (AniList/Jikan não foram necessários aqui).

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
