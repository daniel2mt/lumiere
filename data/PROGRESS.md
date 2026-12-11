# Lumière DB — progresso

## Rechecagem final — resultado (2026-12-09)

**FEITA em 2026-12-09.** Todos os lotes (títulos 1–106 + bios 1–60) foram
rechecados contra as fontes ao vivo, e o banco foi corrigido localmente e
reenviado ao GitHub (ver commits no fim desta seção). **NADA vai para o
app ainda — fica só guardado no GitHub; o banco vira atualização do app
só quando o Daniel pedir.**

### O que a rechecagem encontrou e corrigiu

**1. Erro sistemático do `languagefallback=1` (o maior achado).**
`wbgetentities` com fallback devolve, na chave do idioma pedido, um
rótulo de OUTRO idioma quando o pedido não existe — e os scripts liam
só `.value`, sem olhar o `language`. Consequência:
- Filmes: **11.824 `pt_br` falsos** — eram o rótulo EN guardado como
  pt-BR (ex.: "Swept Away", "8½", "The White Sheik" como pt-BR de
  filmes italianos). `pt_br` de filmes: 15.107 → **3.283** (só rótulos
  pt/pt-br reais). Amostra aleatória de 100 filmes: 26 tinham o erro.
- Bios: **1.702 `name_pt` falsos** (nome inglês copiado), **284
  `name_en` falsos** (rótulo pt copiado como en — ex.: Meryl Streep não
  tem rótulo en no Wikidata), **471 rótulos pt de ocupações falsos**
  (ex.: "game show host", "holographer", "Theaterintendant" guardados
  como pt). Todos corrigidos para `null` (sem rótulo real, sem valor).
- **Rótulos `pt-br` são válidos:** rótulos Wikidata podem estar
  marcados `pt-br` em vez de `pt` (ex.: Q7301138 "empreendedor
  imobiliário" só existe como pt-br) — a rechecagem aceita `pt` ou
  `pt-br`, preferindo `pt` quando ambos existem. Os scripts
  (`fetch_batch.py`, `fetch_bios.py`) foram corrigidos: fallback mantido
  (traz pt-br), mas com validação do campo `language` — ver `SCHEMA.md`.
- Comparação de igualdade agora é **normalizada** (caixa/pontuação,
  mantendo todos os alfabetos): "I Vitelloni" == "I vitelloni",
  "Dr. STONE" == "Dr. Stone" → `en_us`/`pt_br` ficam `null`.

**2. Popularidade (filmes sem ordem, item pendente do lote 1) — RESOLVIDO.**
Campo novo `popularity` em todos os títulos: filmes/séries/novelas =
nº de sitelinks no Wikidata; anime = `userCount` do Kitsu. Filmes:
48.133 com popularidade; séries: 24.364 com match no Wikidata (P8600)
— 23.478 sem item Wikidata ficam sem o campo. Ver `SCHEMA.md`.

**3. `pt_br` de séries e animes (pendente do lote 1) — séries RESOLVIDO,
anime PENDENTE com motivo.**
- Séries: **1.080 `pt_br` enriquecidos** do Wikidata via P8600 (TV Maze
  series ID), com filtro rigoroso (rótulo != original e != en_us,
  sem desambiguação " (", sem "temporada", sem marcadores de Portugal
  — "vossa/vosso" — e com denylist de "A Guerra dos Tronos", título de
  Portugal; no Brasil a série é "Game of Thrones"). 5.027 rótulos
  recusados pelo filtro. Origem registrada em `pt_br_source`.
- Anime: **não enriquecido — decisão documentada.** Os rótulos pt do
  Wikidata para anime não são títulos brasileiros confiáveis: 303
  passariam no filtro, mas a amostra mostra abreviações ("FMAB"),
  romaji ("Hauru no Ugoku Shiro"), inglês ("Code Geass: Lelouch of the
  Rebellion"), títulos de Portugal ("O Meu Vizinho Totoro" — no Brasil
  é "Meu Amigo Totoro") e sufixos ("Sword Art Online, temporada 1").
  O caminho certo é TMDB pt-BR (chave pessoal do Daniel, colada
  localmente quando ele quiser — nunca registrada). 12 `ja` ausentes
  foram preenchidos do Wikidata; `en_us` de 206 animes corrigido.

**4. Duplicatas série×anime — 1.779 REMOVIDAS.** A mesma obra existia
nos dois bancos (ex.: Naruto, Death Note, One Piece, Attack on Titan):
1.779 registros TVMaze removidos, ficando só o registro Kitsu (mais
rico: tem `ja` e `en_us`). Verificação: título+ano normalizado contra
o Kitsu AO VIVO (en_jp, en, ja + títulos armazenados). Séries com
gênero Anime no TVMaze sem par no Kitsu (945) viraram `type: "anime"`.
Total de títulos: 103.317 → **101.884**.

**5. Novelas (sem lote próprio) — LOTE 107 CRIADO.** Top 576 novelas
por sitelinks (P31=série + P136=telenovela); **346 novas** (230 já
estavam no banco como séries), em `data/titles/0107-novelas.jsonl`
(`type: "novela"`, com `popularity`). Próximo lote: continuar por
sitelinks abaixo do menor deste lote. Doramas: o banco JÁ tem 7.627
séries do leste asiático (coreano 2.271, japonês 3.682, chinês 1.210,
tailandês 464) como séries; tipar como `drama` exige um passo próprio
de casamento por título+ano — fica para depois (ver "O que falta").

**6. Séries `en_us` redundante — 30.283 corrigidos.** O fetch copiava o
nome para `en_us` quando `language==English` (== original). Agora `null`.

**7. Bios — corrigidas e revisadas.**
- `birth_year`: **129 corrigidos** — a coleta pegava o PRIMEIRO claim
  P569, que podia ser deprecated/não-preferido (Leguizamo 1960→1964,
  Anil Kapoor 1956→1959, Kae Araki 1963→1966). Regra nova: claim de
  maior rank (preferred > normal > deprecated). **Q363375 Públio Siro:
  -100 → null** (data com precisão de século, não ano). Os 8 sem P569
  foram verificados ao vivo: continuam sem data conhecida. Sem
  `birth_year` agora: 9.
- **31 bios `wikidata_pt` corrigidas:** a descrição guardada era a
  descrição EN servida pelo fallback como pt; agora 27 ficam pt e 31
  passam a `wikidata_en` com `bio_lang: en`.
- **Multi-carreira revisado:** 8.211 bios (40,9%) têm ocupação fora do
  cinema (cantor 4.091, músico 2.185, escritor 3.414, político 441...).
  É o comportamento esperado da regra por ocupação — cantores e
  escritores que atuam são gente de cinema (Chaplin, Marilyn Monroe,
  Shakespeare) — ninguém foi removido. Se o Daniel quiser tirar algum
  perfil (ex.: os 441 políticos), é decisão dele.
- Cobertura pt-BR nos lotes fundos (~40–50% nos lotes 50–60): é
  estrutural — as pessoas menos conhecidas não têm artigo na Wikipédia
  pt — e não muda rebuscando no mesmo dia. Não há o que corrigir aqui;
  a cobertura sobe com o tempo, à medida que artigos pt surgirem.

**8. Verificação ao vivo por amostragem.** 100 filmes (Wikidata),
50 séries (TVMaze), 5.563 animes (Kitsu, todos) e 20.077 bios
(Wikidata, todas) rechecados: 0 divergências de ano/título nas séries
e animes; filmes: só o erro de fallback acima + 324 anos com MIN(P577)
diferente do 1º P577 (filmes com várias datas de estreia — ano mantido
como estava, não é erro). 0 `id`s duplicados; 0 JSON inválido; 0 bios
vazias. 165 pares (título+ano, ids diferentes) restantes são obras
distintas com mesmo título/ano (remakes, versões por país — ex.:
"Anna Christie" 1930 em inglês e alemão, "Utopia" 2014 UK e EUA).

**9. Scripts corrigidos** (`fetch_batch.py`, `fetch_bios.py`): validação
de `language`, `birth_year` por rank+precisão, `en_us` de séries sempre
`null`, `popularity` (sitelinks) nos novos filmes. Ver `SCHEMA.md`.

### Totais pós-rechecagem (2026-12-09)

- **Títulos: 101.884** — filmes 48.133, séries 46.897, animes 6.508,
  novelas 346. Com `pt_br`: filmes 3.283, séries 1.026, animes 54,
  novelas 18. Com `popularity`: filmes 48.133, séries 24.364, animes
  5.563, novelas 346.
- **Bios: 20.077** — pt 14.189 (70,7%), en 5.888 (29,3%); 9 sem ano.

### O que falta antes do banco virar atualização do app

- `pt_br` de animes por fonte confiável (TMDB pt-BR com a chave do
  Daniel colada localmente, quando ele quiser).
- `pt_br` das 23.478 séries sem item Wikidata com P8600 (sem match
  exato, não dá para enriquecer por título sem risco de trocar a obra).
- Doramas tipados como `drama` (casamento TVMaze×Wikidata por
  título+ano) — hoje estão como séries.
- Decisão do Daniel sobre os 441 políticos (e outros perfis
  multi-carreira) nas bios, se ele quiser tirar alguém.
- O resto é aplicação no app, quando o Daniel pedir.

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

## Estado atual (pós-rechecagem, 2026-12-09)

- **Total: 104.070 títulos únicos** — lotes 1–108, 2026-12-09.
  (Era 101.884 pós-rechecagem; +2.186 do lote 108, expansão top-30,
  ver seção "Lote 108 — expansão top-30" abaixo.)
  - Filmes: 48.904 (48.133 + 771 do lote 108)
  - Séries: 47.912 (46.897 + 1.015 do lote 108)
  - Anime: 6.508 (sem mudança — os 1.000 mais populares do Kitsu já estavam)
  - Novelas: 552 (346 + 206 do lote 108)
  - Dramas (doramas, tipo novo): 194 (todos do lote 108)
  - Verificação do lote 108: 104.070 linhas, 104.070 `id`s únicos,
    0 duplicatas, 0 sem original.
  - Filmes: 48.133 (Wikidata), com `pt_br` 3.283 (só rótulos pt/pt-br
    reais — 11.824 falsos removidos na rechecagem) e `popularity`
    (sitelinks) em todos.
  - Séries: 46.897 (TVMaze, páginas 0–211), com `pt_br` 1.026
    (1.080 enriquecidos do Wikidata na rechecagem) e `popularity` em
    24.364 (as com item Wikidata via P8600).
  - Anime: 6.508 (5.563 Kitsu + 945 séries TVMaze com gênero Anime
    retipadas na rechecagem), com `ja` 5.498 e `en_us` 2.983,
    `popularity` (userCount Kitsu) em 5.563; `pt_br` ainda 0 nos
    registros Kitsu (54 registros retipados do TVMaze têm `pt_br`) —
    enriquecimento de anime por TMDB pt-BR fica para depois.
  - Novelas: 346 (lote 107, Wikidata, top por sitelinks), com `pt_br` 18.
  - Lotes 97–106, rodados 2026-12-09: lote 97 = 935; 98 = 755; 99 = 899; 100 = 919; 101 = 867; 102 = 966; 103 = 857; 104 = 948; 105 = 947; 106 = 996. Lote 107 (novelas, rechecagem) = 346. Verificação pós-rechecagem: 101.884 linhas, 101.884 `id`s únicos, 0 duplicatas.
  - Cobertura: filmes com `pt_br` 3.283/48.133; anime com `ja` 5.498/6.508 e `en_us` 2.983/6.508.
  - Obs.: lotes com menos de 500 filmes trouxeram 245–438 filmes — QIDs sem rótulo/título original foram descartados pelo script, sem inventar nada. O lote 98 trouxe só 245 filmes, o menor até aqui.
- **Pessoas/bios: 20.077 (100,4% da meta inicial de 20.000)** — lotes 1–60,
  2026-12-09, **enviado ao GitHub em 2026-12-09** (`data/people/bios/`,
  lotes 1–60; `data/people/README.md`, `data/scripts/fetch_bios.py` e
  `data/scripts/bios_state.json` junto) e **rechecado em 2026-12-09**
  (ver seção "Rechecagem final — resultado" no topo). **NADA disso vai
  para o app ainda — fica só guardado no GitHub; o banco vira atualização
  do app só quando o Daniel pedir.** Script `data/scripts/fetch_bios.py`
  (500 QIDs/lote: 250 atores, 125 diretores, 75 roteiristas, 50
  dubladores/seiyū; ~330 bios únicas por lote, o resto é sobreposição
  entre ocupações da mesma pessoa). Verificação pós-rechecagem: 20.077
  linhas, 20.077 `id`s únicos, 0 duplicatas, 0 bios vazias.
  Bio em pt-BR: 14.189 (70,7%, Wikipédia pt);
  em inglês: 5.888 (29,3% — Wikipédia en + 31 descrições Wikidata en).
  9 bios sem `birth_year` (8 sem P569, verificado ao vivo, + Públio Siro,
  data com precisão de século). Retomada: próximo lote 61;
  offsets em `data/scripts/bios_state.json` (atores 14800, diretores
  7375, roteiristas 4440, dubladores 945). Detalhes em
  `data/people/README.md`.
  Obs.: o lote de dubladores/seiyū se esgotou no lote 20 (35 QIDs) e
  zerou no lote 21 — a partir do lote 21 os lotes trazem 450 QIDs
  (só atores, diretores e roteiristas). Obs. 2: a cobertura pt-BR cai
  nos lotes mais fundos (lotes 50–60 com ~40–50% pt), porque as pessoas
  menos conhecidas raramente têm artigo na Wikipédia pt — é estrutural,
  confirmado na rechecagem.

## Lote 108 — expansão top-30 (2026-12-09, pedido do Daniel)

**Critério dos 30 países:** os cinemas mais populares/relevantes do mundo,
por tamanho do mercado, volume de produção e relevância cultural:
Estados Unidos, Brasil, Japão, França, Coreia do Sul, Índia, Reino Unido,
China, Alemanha, Itália, Argentina, Espanha, México, Canadá, Austrália,
Rússia, Turquia, Irã, Tailândia, Nigéria, Egito, Suécia, Dinamarca,
Holanda, Bélgica, Suíça, Polônia, República Tcheca, Hungria, Grécia.

**Critério de popularidade por país:** filmes/séries do país de origem
(P495 no Wikidata), ordenados por nº de sitelinks DESC (mesma medida
`popularity` já usada no banco). Para os 10 países da pesquisa de top 10
(EUA, Brasil, Japão, França, Coreia do Sul, Índia, Reino Unido, China,
Alemanha, Itália), os 10 campeões de bilheteria/ingressos no mercado
local entram primeiro na lista (fontes: The Numbers, FilmeB/CinePOP,
Wikipedia — listas de maior bilheteria, KOBIS). Não são listas de
críticos. Script: `data/scripts/fetch_top30_expansion.py`;
estatísticas por país em `data/scripts/top30_expansion_stats.json`.

**Arquivos (só local, nada no GitHub nem no app ainda):**
`data/titles/0108-films-top30.jsonl` (771 novos),
`0108-series-top30.jsonl` (1.015), `0108-novelas-origens.jsonl` (206),
`0108-dramas-origens.jsonl` (194), `0108-anime-top1000.jsonl` (0 —
vazio, os 1.000 animes mais populares do Kitsu já estavam todos no banco).
**Total do lote 108: +2.186 títulos novos.**

- **Filmes — 80 por país, 771 novos.** Já estavam na lista: EUA 71/80,
  Brasil 45, Japão 64, França 69, Coreia 40, Índia 56, Reino Unido 72,
  China 37, Alemanha 76, Itália 73, Argentina 48, Espanha 64, México 55,
  Canadá 59, Austrália 63, Rússia 44, Turquia 48, Irã 54, Tailândia 43,
  Nigéria 3, Egito 30, Suécia 58, Dinamarca 60, Holanda 59, Bélgica 50,
  Suíça 66, Polônia 59, Tcheca 53, Hungria 58, Grécia 52. Maiores
  lacunas antes: Nigéria (77 novos), Egito (50), China (43), Coreia (40).
- **Séries — 80 por país, 1.015 novas.** Já estavam: EUA 76/80, Brasil 32,
  Japão 80, França 50, Coreia 80, Índia 27, Reino Unido 75, China 80,
  Alemanha 61, Itália 50, Argentina 23, Espanha 60, México 28, Canadá 72,
  Austrália 62, Rússia 47, Turquia 65, Irã 4, Tailândia 77, Nigéria 1,
  Egito 2, Suécia 46, Dinamarca 46, Holanda 33, Bélgica 50, Suíça 22,
  Polônia 36, Tcheca 28, Hungria 35, Grécia 8. Japão, Coreia e China com
  0 novas porque as séries deles já tinham entrado como dramas (abaixo)
  ou já estavam no TVMaze.
- **Novelas por origem — 206 novas.** Brasil 0 novas e México 0 novas
  (as 80 melhores já estavam no lote 107); Turquia 3 pela tag de
  telenovela (só 15 candidatas com a tag) + 32 complementadas como
  novela a partir das séries de TV turcas mais notórias; Colômbia 39,
  Argentina 35, Espanha 43 (só 54 candidatas com a tag), Portugal 54
  (só 67 candidatas com a tag). Limitação: a tag de telenovela (P136)
  no Wikidata é incompleta — Espanha e Portugal não chegam a 80
  candidatas, e a Turquia precisou de complemento por séries de TV.
- **Dramas por origem — 194 novos (tipo `drama`, novo no banco).**
  K-drama (Coreia) 12 novos, J-drama (Japão) 69, tailandês 41, C-drama
  (China) 29, taiwanês 43. Dramas foram processados antes das séries
  para a classificação ficar certa; o que já era drama não voltou
  como série.
- **Animes — top 1.000, 0 novos.** Os 1.000 animes mais populares do
  Kitsu (por userCount) já estavam todos no banco; nada a adicionar.
  Não foi preciso ir até 2.000.

**Limitações conhecidas do lote 108 (para a rechecagem final):**
1. O top 80 por país usa sitelinks como medida de notoriedade, não a
   bilheteria de cada país para todos os 80 — só os 10 primeiros dos
   10 países pesquisados vêm de bilheteria/ingressos. Listas de
   bilheteria top 80 por país não existem de forma uniforme para os
   30 países.
2. Novelas da Turquia/Espanha/Portugal abaixo de 80 candidatas pela
   tag P136 (ver acima).
3. Dramas com `original` em escrita nativa (ex.: coreano/japonês) e
   `en_us`/`pt_br` com o nome em inglês — o nome original é o oficial
   da fonte, sem tradução por IA.
4. O lote 108 ainda não foi enviado ao GitHub: por decisão do Daniel
   (2026-12-09), a ampliação fica em segundo plano e só vai para o
   GitHub como armazenamento depois que todos os bugs estiverem
   corrigidos; não vai para o app nem para original/Web/APK por enquanto.
   Tamanho atual de `data/`: 38 MB (títulos 21 MB + bios) — o balão
   da opção de banco de dados (onboarding/Settings) citava ~38 MB
   antes do lote 108; conferir o tamanho de novo quando for aplicar.

## Última posição (para retomar — ver também `data/scripts/state.json`)

- Filmes (Wikidata): offset 53000 (ordem arbitrária do SPARQL — ver limitação abaixo)
- Séries (TVMaze): página 212
- Anime (Kitsu): offset 5565
- Novelas (Wikidata, P136=telenovela, por sitelinks): lote 107 cobriu o
  top 576 (menor sitelinks do lote: 7; próximo lote: mesma consulta com
  sitelinks < 7, ou LIMIT maior com OFFSET — ver `fetch_novelas.py`)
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

1. **Filmes sem ordem de popularidade — RESOLVIDO na rechecagem
   (2026-12-09):** campo `popularity` (sitelinks) em todos os filmes;
   séries e novelas também (quando há item Wikidata), anime com
   `userCount` do Kitsu. A limitação original era: o SPARQL com
   `ORDER BY sitelinks` estoura o tempo limite do Wikidata — por isso
   os lotes de filmes vêm em ordem arbitrária do índice. A popularidade
   agora é buscada por lote de QIDs (`wikibase:sitelinks`), não por
   ORDER BY.
2. **AniList e Jikan bloqueados/sem resposta a partir desta máquina**
   (AniList: 403; Jikan: vazio). Anime está vindo do Kitsu por enquanto.
3. **`pt_br` de animes — PENDENTE com motivo (rechecagem, 2026-12-09):**
   os rótulos pt do Wikidata para anime misturam abreviações, romaji,
   inglês e títulos de Portugal — não são títulos brasileiros
   confiáveis. O caminho é TMDB pt-BR com a chave pessoal do Daniel
   colada localmente (a chave nunca é registrada aqui). Séries foram
   enriquecidas (1.080 `pt_br` via P8600); filmes já tinham rótulo pt
   (3.283 reais após a correção do fallback).
4. **Novelas — lote próprio criado na rechecagem (lote 107, 346
   novelas).** Doramas: 7.627 séries do leste asiático já estão no
   banco como séries (coreano 2.271, japonês 3.682, chinês 1.210,
   tailandês 464); tipar como `drama` exige casamento por título+ano
   com o Wikidata — fica para depois.
5. **Duplicatas entre lotes (encontrado e corrigido nos lotes 2–6):** 102
   `id`s repetidos — 100 filmes entre os lotes 3 e 4 e 2 animes entre os
   lotes 2 e 3 — porque a paginação por offset sobre ordem arbitrária
   (SPARQL sem ORDER BY; Kitsu por popularidade com empates) é instável e
   devolve os mesmos itens em offsets diferentes. As 102 linhas duplicadas
   foram removidas (fica a primeira ocorrência); o total acima é de títulos
   únicos. O script agora carrega todos os `id`s já existentes e descarta
   duplicatas antes de gravar cada lote.
6. **Duplicatas entre fontes (encontrado e corrigido na rechecagem,
   2026-12-09):** 1.779 séries TVMaze eram o mesmo anime do Kitsu
   (título+ano, verificado ao vivo) — removidas, ficando só o registro
   Kitsu. 945 séries com gênero Anime sem par no Kitsu viraram
   `type: "anime"`.
7. **Bios — seleção por ocupação inclui celebridades multi-carreira
   (revisado na rechecagem, 2026-12-09):** 8.211 bios (40,9%) têm alguma
   ocupação fora do cinema (cantor, músico, escritor, político 441...).
   É o comportamento esperado da regra por ocupação do Wikidata, não um
   erro — mas vale a decisão do Daniel se ele quiser tirar algum perfil.
   Correção feita no lote 2: diretor de cinema é **Q2526255**, não Q252625
   (Q252625 é o filme "The Noose"); o lote 1 não trouxe nenhum diretor
   por causa disso. Correções da rechecagem: `birth_year` pelo claim de
   maior rank (129 corrigidos), rótulos validados pelo `language`
   (1.702 `name_pt`, 284 `name_en`, 471 rótulos pt de ocupações falsos
   corrigidos), 31 bios `wikidata_pt` corrigidas para a descrição real.
   Bios: nenhuma fonte bloqueada nesta sessão — Wikidata SPARQL,
   `wbgetentities` e Wikipédia pt/en responderam normalmente
   (AniList/Jikan não foram necessários aqui).

## Rechecagem final obrigatória — antes de aplicar no app (regra do Daniel, 2026-12-09)

**FEITA em 2026-12-09 — ver o resultado no topo deste arquivo, seção
"Rechecagem final — resultado".** Depois que todos os lotes estiveram
prontos, e antes de transformar o banco numa atualização do app, todos
os lotes foram rechecados. Nenhum lote é aplicado no app sem passar por
essa rechecagem. Ela cobriu:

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

Lote 108 em diante: repetir `data/scripts/fetch_batch.py <n>` (500 filmes + 500
séries + 100 animes por lote) e atualizar esta tabela. A cada 20.000 títulos,
avisar o Daniel. **Atenção: os scripts foram corrigidos na rechecagem
(2026-12-09)** — validação de `language` nos rótulos, `en_us` de séries
sempre `null`, `popularity` nos filmes novos; e `fetch_bios.py` com
`birth_year` por rank+precisão. Novelas: `data/scripts/fetch_novelas.py`
(top por sitelinks; próximo lote: sitelinks < 7).

**Método dos próximos lotes (regra do Daniel, 2026-12-09):** quando fizer
sentido, usar consulta dupla/tripla — descobrir as obras mais populares num
lugar e construir o registro em outro, completando o `pt_br` numa terceira
fonte oficial quando a primeira não trouxer (ver `SCHEMA.md`, seções
"Enriquecimento de nomes em português" e "Popularidade: consulta
dupla/tripla"). Isso vale, por exemplo, para ordenar os próximos lotes de
filmes por popularidade em vez de ordem arbitrária. Sempre só com nomes
oficiais, nunca traduzido por IA.
