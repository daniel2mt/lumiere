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
APK. A versão web é **o código compilado da Lumière 1.0, copiado
byte a byte, mais uma camada local no navegador** (`assets/local-backend.js`)
que responde às chamadas que antes iam ao servidor — sem servidor e sem
banco:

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

## O que tem nesta versão

- Abas Filmes, Séries, Animes e categorias opcionais (novelas e doramas,
  curtas, animação, documentários, reality, stand-up, infantil).
- Busca em português por similaridade, sem depender do OMDB: identifica
  o título em português antes de pesquisar (aceita erro de grafia,
  sem artigo inicial, só o subtítulo), com núcleo via Wikidata e
  pôsteres da Wikipédia; a chave do TMDB, quando sincronizada, só
  melhora os resultados.
- Detalhe com pôster e fundo trocáveis, Trailer e imagens, notas por
  site, classificação indicativa brasileira (via TMDB), temporadas e
  episódios, e sinopses oficiais em português (TMDB pt-BR ou Wikipédia
  em português; em inglês, quando não há em português) — nunca
  traduzidas por IA.
- Sugestões da sua lista e **Sugestões fora da minha lista**, clicáveis,
  com prévia e botão de adicionar ao catálogo.
- Coleções, roleta, favoritos, estatísticas e temas (Luz de Projetor,
  Cortina Vermelha, Azul Meia-Noite e outros), modos claro/escuro/sistema.
- O app abre vazio, na tela de boas-vindas, sem nenhum filme de exemplo.
- Opção "Redefinir o app" em Ajustes, que apaga tudo deste navegador.
- Identificação por foto/vídeo (câmera) fica para a versão APK; o ícone
  da câmera foi removido da web. Importação de arquivo TXT continua
  funcionando; PDF, CBR e CBZ não são lidos na web.

## Chaves pessoais (de cada usuário)

Para mais pôsteres e fundos, cada usuário usa a **sua própria chave
gratuita do TMDB** e a sua própria chave do Fanart.tv, coladas dentro
do app em Ajustes. Nenhuma chave pessoal vai neste código — nunca cole
uma chave num arquivo do repositório. (A única chave literal no código
é a chave pública de demonstração do OMDb, `thewdb`, que já era usada
na versão original.)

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
  index.html                 # entrada do app
  assets/
    index-nh4wyfw5.js        # app original da Lumière 1.0 (compilado)
    index-xj5yvjpt.css       # estilos originais
    local-backend.js         # camada local: responde no navegador às
                             # chamadas que antes iam ao servidor
    lumiere-icon-cut-*.png   # ícone do app (tela de boas-vindas)
    lumiere-icon-*.jpg       # ícone / favicon
  README.md                  # este arquivo
  .gitignore
```
