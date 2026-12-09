# Lumière — Sons e feedback tátil (proposta para o Daniel escolher)

Regra aprovada: som mínimo, desligado por padrão. Haptics mínimo, raro/curto/significativo. APK primeiro.

## Arquivos criados (sintetizados, sem direitos autorais) — v6 atual (conceito Lumière, ver seção v6 abaixo); v2–v5 no histórico
Refação pedida por Daniel em 2026-12-09: a v1 soava muito eletrônica. A v2 usa corda dedilhada (Karplus-Strong), piano acústico (harmônicos com decaimento), pad de cordas com vibrato suave e ruído de projetor com flutter de 24 fps — nada de sintetizador eletrônico óbvio. Intro alongada de 2,5 s para 4,0 s, com fade out de 1,5 s no final (última amostra = 0, sem corte seco).
Pasta: `~/workspace/lumiere-apk/assets/sounds/`

| Som | Arquivo | Duração | Volume | Onde toca | Quando toca |
|---|---|---|---|---|---|
| 1. Intro do projetor | `intro-projetor.wav` | 4,0 s | baixo (pico 0,45 — intocada na v7) | Primeira abertura do app | Só na primeira vez que abre o app (nunca em toda abertura). Ruído suave de projetor + arpejo de piano + pad de cordas, fade out de 1,5 s. |
| 2. Adicionar à lista | `adicionar.wav` | 0,20 s (v6) | bem sutil (v7: pico 0,15, vol 0,6) | Detalhe do filme/série/anime | Ao tocar em adicionar à lista/coleção. Corda de madeira grave, uma nota só. |
| 3. Marcar assistido | `assistido.wav` | 0,35 s (v6) | bem sutil (v7: pico 0,15, vol 0,6) | Detalhe / episódio | Ao marcar assistido (filme ou episódio). Duas cordas graves. |
| 4. Favorito | `favorito.wav` | 0,40 s (v6) | bem sutil (v7: pico 0,15, vol 0,6) | Detalhe | Ao marcar/desmarcar favorito (só ao marcar). Uma nota quente só, light. |
| 5. Roleta / sorteio | `roleta.wav` | 1,60 s (v6) | bem sutil (v7: pico 0,15, vol 0,7) | Roleta (Coleções) | Durante o sorteio: tiques de madeira + sino no resultado. |
| 6. Microfone | `microfone.wav` | 0,25 s (v6) | bem sutil (v7: pico 0,15, vol 0,6) | Busca por voz e ditado das notas | **JÁ INTEGRADO no APK (2026-12-09):** toca ao começar a ouvir e, mais baixo, ao parar. Corda dedilhada (mi) + piano (si), com um pouco de ruído de projetor. O ícone vira um quadrado de stop com "Parar de ouvir" enquanto ouve. |

## Ajuste v7 (feedback do Daniel, 2026-12-09 — mais sutil, bug da roleta, só a intro ligada)

**O pedido:** tirando a intro, os outros sons ainda estavam meio altos — deixar bem mais sutis, mais simples, quase uma mini vibração, para não sobressair. O som da roleta não aparecia (bugado). E deixar como padrão, por enquanto, só o som de introdução ligado; o restante desligado.

**O que mudou:**
- **Volume (v7):** os 5 sons fora a intro foram regerados com pico 0,15 no arquivo (v6 era 0,38, −8 dB) e volume de reprodução 0,6 (roleta 0,7) — pico efetivo ~0,09, quase uma mini vibração. A **intro não foi tocada** (arquivo byte-idêntico à v6, pico 0,45, volume 1). Afinação conferida por FFT: adicionar 392 Hz, assistido Mi→Lá, favorito 523 Hz, microfone 587 Hz, roleta com sino em Lá 440. A prévia "Ouvir" em Ajustes agora usa o mesmo volume do som de verdade (antes tocava em volume 1, mais alto que o real).
- **Bug da roleta — causa:** o botão muda o texto para "Girando…" no MESMO toque (o React redesenha antes de o clique chegar ao ouvinte do documento), e o classificador só conhecia "Girar a roleta" — por isso só a roleta falhava e os outros botões tocavam (eles só mudam de estado depois, via ação do servidor). Correção: "Girando…" (e "Spinning…") também valem como girar, e há uma rede de segurança no observador do DOM: se a roleta estiver girando (.roulette-spinning) sem o som do giro nos últimos 3 s, o som toca uma vez só.
- **Padrão:** mestre de sons ligado por padrão, mas só a intro ligada; adicionar, assistido, favorito, roleta e microfone vêm desligados (o usuário liga em Ajustes → Sons). O interruptor guardado de cada som vale mais que o padrão. Quem já tinha ligado os sons antes continua com os seus interruptores guardados.
- **Bug da intro (2026-12-09):** com "só a intro ligada", a intro não tocava no aparelho do Daniel — o marcador `introPlayed` já estava gasto desde o APK da V6, então a v7 nem chegava a dar play. Correção: o marcador antigo é ignorado uma única vez (`introReplayV7`) — na primeira abertura depois da correção a intro toca de novo, mesmo para quem já abriu o app antes, sem apagar o catálogo; só aí os dois marcadores são gravados. Se o WebView recusar o áudio sem gesto, o retry no primeiro toque (pointerdown/touchstart) agora se rearma a cada recusa, até tocar. Com a intro desligada, o replay não é gasto.
- **Microfone:** começa a ouvir em volume 0,6 e para/envia em 0,27 (antes 1 e 0,45).
- Testes: 111 checks, 0 falhas (inclui padrão v7, volumes, "Girando…" → roleta, a rede de segurança sem repetir no mesmo giro, o replay único da intro com marcador antigo, a intro desligada sem gastar o replay e o retry após o autoplay recusado).

## Versão v6 (2026-12-09 — refação a partir do conceito Lumière)

**O conceito que guia os sons:** Lumière é francês para "luz" — dos irmãos Lumière, inventores do cinema. Uma sala escura (#0E0E11), a luz do projetor acendendo em dourado (#D4A94E), um cinema clássico e cult, mas aberto para todos: sofisticado e simples, moderno e bonito, acolhedor. Por isso a v6 tem **uma só família de timbre** para os 6 sons — piano/corda de madeira quente, afinada exata (referência Lá 440 Hz, harmônicos quentes 2º/3º, nada eletrônico, nada estridente) — e um fio condutor: o chiado suave do projetor a 24 fps, só onde ele faz sentido. Nada de camadas grudadas, nada de onda sustentada no final.

**Como cada som traduz o conceito:**
- **1. Intro do projetor (4,0 s, pico 0,45):** a sala escura, o projetor liga e a luz sobe em três notas quentes (Mi 329,63 → Lá 440 → Si 493,88) — a luz enchendo a sala, como na primeira sessão de cinema dos Lumière. Só projetor + notas, fade de 1,2 s, sem onda no final.
- **2. Adicionar (0,20 s, pico 0,38):** uma luz colocada na prateleira — uma nota só, Sol 392 Hz, um toque quente de madeira. Guardar um filme é acender uma luzinha na sua coleção.
- **3. Assistido (0,35 s, pico 0,38):** a cena se fecha com calma, como os créditos finais — duas notas subindo, Mi → Lá. Um filme terminado, uma história que descansa.
- **4. Favorito (0,40 s, pico 0,38):** uma estrelinha dourada acendendo — uma nota só, Dó 523 Hz, com um brilho suave do 2º harmônico. Não é fanfarra, é ouro discreto.
- **5. Roleta (1,6 s, pico 0,34):** o rolo girando — tiques de madeira como as perfurações do filme passando no projetor — e o rolo para num quadro: um sino suave em Lá 440. A sorte, como um fotograma escolhido.
- **6. Microfone (0,25 s, pico 0,38):** a luzinha acende para você — uma nota só, Ré 587 Hz, curta e convidativa: "fala, a luz está em você". Simples, sem ficar grudado.
- Afinação verificada por FFT: fundamentais medidas dentro de ~2 Hz do esperado (adicionar 390, favorito 522,5, microfone 588 Hz — resolução da FFT nos arquivos curtos); picos normalizados, sem clipping, fades até zero.
- Zip atualizado com os 6 MP3 da v6 (58 KB).

## Ajuste v5 (feedback do Daniel, 2026-12-09 — simplificar ao máximo)

**O pedido:** o final da intro ainda não tinha sido modificado de verdade — o som de onda continuava atrapalhando. Remover a onda de vez, deixar só projetor + tonzinho musical. E microfone, assistido, favorito e os outros tinham que ser bem mais simples, um toque só, nada grudado, muito mais sofisticado.

**O que mudou (v5, refação completa, síntese aditiva — fundamental + 2º harmônico fraco só):**
- **Intro (3,5 s):** pad de cordas REMOVIDO por completo — não há mais nenhuma camada sustentada. Só ruído de projetor (baixo, flutter 24 fps) + duas notas (Mi 329,63 → Lá 440), com fade out de 1,2 s no final. Verificado por espectro: na cauda (2–3,5 s) o pico é só Lá 440 + chiado do projetor; o tom 524/784 Hz sumiu; última amostra = 0, sem corte seco.
- **Cliques — UMA nota só cada, sem camadas:** adicionar = Sol 392 Hz, 0,12 s; assistido = Lá 440 Hz, 0,15 s; favorito = Dó 523 Hz, 0,22 s; microfone = Ré 587 Hz, 0,12 s. Pico ~0,38, decaimento exponencial curto, nada grudado. Afinação verificada por FFT: fundamentais exatas (392 / 440 / 523 / 587 Hz).
- **Roleta (1,0 s):** 3 tiques suaves + 1 sino baixo no resultado, pico 0,30 — sem sino forte nem camadas.
- Zip atualizado com os 6 MP3 (v5).

## Ajuste v4 / v4.1 (feedback do Daniel, 2026-12-09 — afinação e caráter)

**Afinação (v4):** Daniel achou o microfone e os três refeitos meio desafinados. Causa: o Karplus-Strong da v3 arredonda o delay e desafina, e a quinta do microfone (Mi + Si em temperamento igual) gerava batimento entre harmônicos. Refação com **síntese aditiva**: fundamental + harmônicos em múltiplos inteiros exatos, sem batimento. Notas exatas (Lá 440 Hz de referência): adicionar = Lá 440; assistido = Mi 329,63 → Lá 440; favorito = Lá 440; microfone = Mi 329,63 + Si 494,44 em **quinta justa 3/2** (3×329,63 = 2×494,44 = 988,89 Hz, harmônicos coincidem). Verificação espectral: fundamentais medidas dentro de ±8 cents (favorito +0,1; microfone +0,4/−2,8 cents) — erro residual é só a resolução da FFT nos arquivos curtos.

**Caráter (v4.1, correção importante do Daniel):** NÃO agudas e fortes — desconsiderado o ajuste anterior que dizia isso. Elas têm que ser **encorpadas e gostosas de ouvir**: timbre cheio, com corpo, agradável, sem agudo estridente e sem força exagerada. Perfil de harmônicos quente: 2º e 3º harmônicos presentes (corpo), 4º/5º fracos, volume moderado (pico 0,40 nos cliques, 0,45 no microfone), decaimento natural. Timbre continua orgânico, de cinema.

**Roleta (v4.1):** mais suavidade em volume e tom — ganho −3 dB (pico 0,455 → 0,32) e lowpass suave (~2 kHz) amaciando o brilho do sino/tiques; tiques de madeira continuam audíveis.

**Intro (v4.1):** a "onda" do final foi **removida** (não só atenuada): na cauda (a partir de 1,8 s, transição até 2,2 s) a banda 450–3000 Hz do pad sustentado foi cortada em −18 dB. Verificado: no trecho 2–4 s os picos agora são só piano grave (225–392 Hz) e o chiado do projetor — o tom de 524/784 Hz sumiu. Projetor e musiquinha mantidos; duração continua 4,0 s, pico 0,50, fade out no final.

| Som | Arquivo | Duração | Volume |
|---|---|---|---|
| 1. Intro do projetor | `intro-projetor.wav` | 4,0 s (v4.1, sem a onda no final) | baixo (pico 0,50) |
| 2. Adicionar | `adicionar.wav` | 0,18 s (v4.1, Lá 440 afinado, encorpado) | moderado (pico 0,40) |
| 3. Assistido | `assistido.wav` | 0,32 s (v4.1, Mi→Lá afinado, encorpado) | moderado (pico 0,40) |
| 4. Favorito | `favorito.wav` | 0,35 s (v4.1, Lá 440 afinado, encorpado) | moderado (pico 0,40) |
| 5. Roleta | `roleta.wav` | 1,80 s (v4.1, mais suave) | suave (pico 0,32) |
| 6. Microfone | `microfone.wav` | 0,55 s (v4.1, quinta justa, afinado, encorpado) | moderado (pico 0,45) |

## Ajuste v3 (feedback do Daniel, 2026-12-09 — pesquisa Nintendo/Apple)

**Pesquisa (inspiração, não cópia):** Nintendo Switch — sons quietos, abaixo do volume da fala, paleta quente e levemente abafada, mesma família de timbre, toque de madeira, curto, confirma a mudança de estado sem parecer muita coisa. Apple HIG — som tem que ser proposital, escasso e esperado; o padrão é silêncio; tom limpo, poucos harmônicos, decaimento curto, volume consistente, tolerável na centésima repetição, aceitável numa sala silenciosa; quanto mais frequente o som, mais baixo, curto e suave. Guias modernos — clique 30–80 ms, confirmação 100–300 ms, UI a −18/−24 dB, domar 2–5 kHz (onde mora a agressividade), mesma família em todo o app.

**Refação v3 (só os três primeiros):** fundamentais baixadas de ~660–675 Hz para 330–392 Hz, harmônicos agudos atenuados com lowpass, ataque de 5 ms sem clique, DC removido, pico 0,35.
- **Adicionar:** 0,60 s → **0,18 s**, uma corda de madeira só (392 Hz).
- **Assistido:** 0,90 s → **0,32 s**, duas cordas graves (330 → 392 Hz).
- **Favorito:** 1,20 s / 4 notas → **0,35 s / 1 nota só** (330 Hz, com uma quinta bem fraquinha), light e orgânico.
- Intro, roleta e microfone intocados (v2.1).

## Ajuste v2.1 (feedback do Daniel, 2026-12-09)
- **Roleta:** excelente, só o volume — baixado ~3,7 dB (pico 0,70 → 0,455), timbre intocado.
- **Intro:** fantástica, só o final — volume geral −3 dB (pico 0,70 → 0,50) e o "tom de onda" do final atenuado: a cauda (a partir de 2,0 s) passou por um corte de banda 500–850 Hz (o tom sustentado de 524 Hz + 784 Hz, que soava forçado) e um fade extra, de modo que o final agora é dominado pelo piano grave (282–392 Hz) e pelo ruído do projetor. A musiquinha e o som do projetor rodando no fundo foram mantidos; duração continua 4,0 s, com fade out.
- **Adicionar / Assistido / Favorito — REFEITOS na v3 (2026-12-09):** ver seção "Ajuste v3" acima. Daniel vai ouvir e dizer se ficou light o bastante.

## O que NÃO entra (por decisão anterior do Daniel)
- Som em cada clique, troca de aba, digitação, rolagem.
- Música de fundo.
- Intro em toda abertura.
- Som ao abrir detalhe.

## Feedback tátil (haptics) — proposta
| Ação | Haptic | Som junto? |
|---|---|---|
| Adicionar à lista | vibrar curto (10 ms) | sim, som 2 |
| Marcar assistido | vibrar curto (10 ms) | sim, som 3 |
| Favorito | vibrar curto duplo leve | sim, som 4 |
| Avaliação (0–10) | vibrar curtíssimo ao confirmar | não |
| Roleta | vibrar curto no resultado | sim, som 5 |
| Alternar um ajuste | vibrar curtíssimo | não |
| Erro / aviso | vibrar longo leve (30 ms) | não |
| Enviar áudio por voz | vibrar curto ao enviar | sim — som 6, o do microfone, já integrado no APK |

Não vibra: abrir detalhe, trocar de aba, rolar, digitar.

## Ajustes (implementado no APK, 2026-12-09; padrão v7 em 2026-12-09)
- `Sons`: mestre ligado por padrão, mas **só a intro ligada por padrão**; os outros 5 sons vêm desligados e podem ser ligados ali. Cada som com botão de ouvir (a prévia toca mesmo com o som desligado, no volume sutil da v7) e liga/desliga próprio.
- `Feedback tátil`: ligado por padrão (respeitando o sistema), com opção de desligar.

## Para o Daniel escolher
- [ ] 1. Intro do projetor — entra?
- [ ] 2. Adicionar — entra?
- [ ] 3. Assistido — entra?
- [ ] 4. Favorito — entra?
- [ ] 5. Roleta — entra?
- [ ] Haptics em todos os momentos da tabela, ou só em alguns?

## Integrado no APK (2026-12-09 — V6 aprovada como padrão oficial)
- Os 6 sons tocam no momento certo pela camada do APK (`scripts/apk-layer-extra.js`, central `__lxSounds`): intro só na primeira abertura com os sons ligados; adicionar (entrar numa lista, adicionar ao catálogo, adicionar a uma coleção); assistido (filme, episódio e temporada, só ao marcar); favorito (só ao marcar); roleta (som ao girar, háptico quando o resultado pousa); microfone (ao começar a ouvir e ao parar/enviar — agora respeita Ajustes → Sons, antes tocava sempre).
- Ajustes → Sons: desligado por padrão; cada som com botão de ouvir (a prévia toca mesmo com o mestre desligado) e liga/desliga próprio.
- Ajustes → Feedback tátil: ligado por padrão; háptico curto (12 ms, `@capacitor/haptics`, com `navigator.vibrate` de reserva) só em adicionar, assistido, favoritar, confirmar nota, resultado da roleta, ligar/desligar um ajuste, erro/aviso (duas curtinhas) e microfone. Nada em abrir detalhe, trocar de aba, rolar, digitar ou cada clique.
- Decisões registradas: a intro toca na primeira abertura *com os sons ligados* (o marcador só é gravado quando ela toca de verdade — com os sons desligados, a primeira abertura passa em silêncio); favorito usa uma curtinha só (o "duplo leve" da proposta antiga não foi usado); o háptico respeita o sistema pelo vibrador da plataforma (que o sistema pode silenciar) + o interruptor do app — não há API em JS para ler o interruptor de hápticos do sistema.
- Testes: `scripts/test-apk-layer.js` cobre os 6 sons (presentes na camada e copiados para o `www/`), a classificação dos botões, o mestre e o por-som, o háptico de reserva e a intro uma vez só, incluindo o replay único da intro com marcador antigo (111 checks).

## Pendente
- **MP3 da V6 no repositório: envio pelo navegador.** O connector do GitHub só envia arquivos de texto — os 6 MP3 da V6 (`apk/assets/sounds/*.mp3`) precisam ser enviados pela interface web do GitHub (substituir o `microfone.mp3` v4 e adicionar os outros 5). Sem eles no repositório, o build do Actions falha no passo "Gerar camada local do APK" (o build exige os 6 arquivos de propósito); depois do envio, é só rodar de novo o workflow que falhou. Os `.wav` não vão para o repo (só os `.mp3`, que o APK usa).
