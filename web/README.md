# Lumière Web — versão 1.0 (navegador)

Versão de navegador do catálogo pessoal Lumière, para iPhone e qualquer
navegador, sem instalar nada: é só abrir o `index.html` (ou servir esta
pasta) e usar.

> **Lumière** é "luz" em francês — e o sobrenome dos irmãos Lumière,
> inventores do cinema.

Frase de abertura: *"Sua coleção começa aqui, organizada do seu jeito."*

## Como ela difere da versão completa

A versão completa (na raiz deste repositório) é fullstack: servidor +
banco SQLite, backup automático e sincronização com Google Drive, e vira
APK. A versão web é **um único arquivo `index.html`**, sem servidor e
sem banco:

- **Dados só neste navegador** (localStorage): catálogo, notas, notas
  pessoais de 0 a 10, listas, coleções e ajustes ficam salvos no aparelho.
- **Backup por arquivo**: em Ajustes → Backup, dá para baixar o backup
  (`.json`) e a lista (`.txt`), e importar o mesmo arquivo para restaurar
  tudo, aqui ou em outro aparelho. O envio para a nuvem é manual: baixa
  o arquivo e envia para a pasta "Lumiere Backup" no Google Drive.
- **Sem sincronização automática** entre aparelhos e sem backup
  automático em nuvem.
- Tutorial de "Adicionar à tela inicial" com passos separados para
  **Android** (Chrome) e **iOS** (Safari).

## O que tem na 1.0

- Abas Filmes, Séries, Animes e categorias opcionais (novelas e doramas,
  curtas, animação, documentários, reality, stand-up, infantil).
- Busca com sugestões, ano ao lado de cada título e identificação por
  câmera (foto ou vídeo curto, ao vivo ou envio local) numa única câmera.
- Importação em massa colando uma lista ou enviando arquivo, com revisão
  antes de adicionar.
- Detalhe com pôster e fundo trocáveis, trailer, notas por site,
  classificação indicativa brasileira, temporadas e episódios.
- Coleções, roleta, favoritos, estatísticas e temas (Luz de Projetor,
  Cortina Vermelha, Azul Meia-Noite e outros), modos claro/escuro/sistema.
- O app abre vazio, na tela de boas-vindas, sem nenhum filme de exemplo.
- Opção "Redefinir o app" em Ajustes, que apaga tudo deste navegador.

## Chave do TMDB (pessoal, de cada usuário)

Para mais pôsteres e fundos, cada usuário usa a **sua própria chave
gratuita do TMDB**, colada dentro do app em Ajustes. Nenhuma chave vai
neste código — nunca cole uma chave num arquivo do repositório.

## Como usar

Abra `index.html` direto no navegador ou sirva esta pasta com qualquer
servidor estático, por exemplo:

```sh
python3 -m http.server 8000
```

Depois, acesse `http://localhost:8000`.

## Estrutura

```
web/
  index.html   # app inteiro: HTML + CSS + JS, autocontido
  README.md    # este arquivo
  .gitignore
```

Não há outros arquivos: a versão web não usa ícones binários — o
símbolo da tela de boas-vindas é desenhado em CSS/SVG no próprio arquivo.
