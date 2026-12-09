# Lumière — Sons e feedback tátil (proposta para o Daniel escolher)

Regra aprovada: som mínimo, desligado por padrão. Haptics mínimo, raro/curto/significativo. APK primeiro.

## Arquivos criados (sintetizados, sem direitos autorais) — v2, orgânica/cinema
Refação pedida por Daniel em 2026-12-09: a v1 soava muito eletrônica. A v2 usa corda dedilhada (Karplus-Strong), piano acústico (harmônicos com decaimento), pad de cordas com vibrato suave e ruído de projetor com flutter de 24 fps — nada de sintetizador eletrônico óbvio. Intro alongada de 2,5 s para 4,0 s, com fade out de 1,5 s no final (última amostra = 0, sem corte seco).
Pasta: `~/workspace/lumiere-apk/assets/sounds/`

| Som | Arquivo | Duração | Volume | Onde toca | Quando toca |
|---|---|---|---|---|---|
| 1. Intro do projetor | `intro-projetor.wav` | 4,0 s | baixo | Primeira abertura do app | Só na primeira vez que abre o app (nunca em toda abertura). Ruído suave de projetor + arpejo de piano + pad de cordas, fade out de 1,5 s. |
| 2. Adicionar à lista | `adicionar.wav` | 0,18 s (v3) | baixo (pico 0,35) | Detalhe do filme/série/anime | Ao tocar em adicionar à lista/coleção. Corda de madeira grave, uma nota só. |
| 3. Marcar assistido | `assistido.wav` | 0,32 s (v3) | baixo (pico 0,35) | Detalhe / episódio | Ao marcar assistido (filme ou episódio). Duas cordas graves. |
| 4. Favorito | `favorito.wav` | 0,35 s (v3) | baixo (pico 0,35) | Detalhe | Ao marcar/desmarcar favorito (só ao marcar). Uma nota quente só, light. |
| 5. Roleta / sorteio | `roleta.wav` | 1,80 s | mais suave (v2.1: −3,7 dB, pico 0,70 → 0,455) | Roleta (Coleções) | Durante o sorteio: tiques de madeira + sino no resultado. |
| 6. Microfone | `microfone.wav` | 0,55 s | médio | Busca por voz e ditado das notas | **JÁ INTEGRADO no APK (2026-12-09):** toca ao começar a ouvir e, mais baixo, ao parar. Corda dedilhada (mi) + piano (si), com um pouco de ruído de projetor. O ícone vira um quadrado de stop com "Parar de ouvir" enquanto ouve. |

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

## Ajustes (para implementar)
- `Sons`: desligado por padrão; ao ligar, mostra a lista dos 5 sons com um botão de ouvir cada um e ligar/desligar por som.
- `Feedback tátil`: ligado por padrão (respeitando o sistema), com opção de desligar.

## Para o Daniel escolher
- [ ] 1. Intro do projetor — entra?
- [ ] 2. Adicionar — entra?
- [ ] 3. Assistido — entra?
- [ ] 4. Favorito — entra?
- [ ] 5. Roleta — entra?
- [ ] Haptics em todos os momentos da tabela, ou só em alguns?

## Pendente
- Nada enviado ao GitHub, nenhum build disparado.
- Sons 1–5 ainda não foram tocados/integrados no app — são arquivos de exemplo para o Daniel ouvir e escolher.
- Integração no APK dos sons 1–5 (tocar o som no momento certo + haptics nativo) só depois da escolha dele.
- Som 6 (microfone) JÁ está integrado no APK (camada local + `www/assets/sounds/microfone.mp3` copiado pelo build) e vai no próximo build; o haptic de enviar áudio ainda não (não há plugin de haptics no APK — fica para a integração geral dos sons/haptics).
