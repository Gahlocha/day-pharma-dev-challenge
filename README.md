# Day Pharma — Desafio Full-Stack

Aplicação estática para triagem de candidatos, com:

- cadastro do candidato;
- bloqueio permanente do e-mail assim que a tentativa começa;
- aquecimento com cronômetro por pergunta;
- avaliação técnica com 30 questões e cronômetro geral de 30 minutos;
- etapa final com 10 perguntas abertas, sem cronômetro e sem pontuação;
- liberação de um desafio prático para download;
- acesso posterior ao desafio pelo e-mail de quem concluiu o questionário;
- envio posterior do repositório criado pelo candidato;
- armazenamento em Google Sheets e Google Drive;
- geração de PDF individual com respostas e gabarito pelo Google Apps Script;
- modo público de demonstração com perguntas fictícias e relatório imprimível.

## Estrutura

```text
dist/                 site publicado no GitHub Pages
content/              exemplos públicos e arquivos privados ignorados
challenge-package/    desafio oficial privado e ignorado pelo Git
scripts/              gerador do instalador privado
apps-script/          backend para Google Sheets e Google Drive
tests/                verificações locais
```

As perguntas oficiais, o gabarito e o ZIP do desafio não ficam no site nem no
repositório. O GitHub contém apenas o motor reutilizável e perguntas fictícias
de demonstração. A prova oficial é entregue uma pergunta por vez pelo Google
Apps Script, após o servidor registrar nome e e-mail.

## Criar ou trocar uma prova oficial

1. Edite `content/questions.private.json`.
2. Edite `content/answers.private.json`.
3. Atualize os arquivos privados em `challenge-package/` e gere o ZIP em
   `dist/challenge/desafio-day-pharma.zip`.
4. Execute `npm run generate:private`.
5. Copie temporariamente `apps-script/QuizCatalog.private.gs` para o projeto do
   Google Apps Script e execute `installPrivateQuizCatalog()`. Repita essa etapa
   sempre que alterar as perguntas privadas.

Todos esses arquivos estão no `.gitignore`. Para documentar outro formato no
portfólio, use `content/questions.example.json` e
`content/answers.example.json`, que não contêm a prova real.

## Testar localmente

```bash
npm test
python -m http.server 8080 --directory dist
```

Abra `http://localhost:8080`.

## Configurar o Google Drive

1. Acesse [script.google.com](https://script.google.com) e crie um projeto.
2. Copie `apps-script/Code.gs` para o projeto.
3. Execute `npm run generate:private` e copie temporariamente
   `apps-script/QuizCatalog.private.gs` para outro arquivo do projeto.
4. Execute `setupDayPharmaChallenge()` uma vez e autorize o acesso.
5. Execute `installPrivateQuizCatalog()` uma vez.
6. Exclua do editor o arquivo que continha `installPrivateQuizCatalog`.
7. Implante como aplicativo da Web, executando como você e permitindo acesso a
   qualquer pessoa com o link.
8. Cole a URL da implantação em `dist/js/config.js`.

O setup cria no Drive:

- pasta `Day Pharma - Processo Seletivo`;
- subpastas de PDFs e JSON;
- planilha `Day Pharma - Candidatos`;
- abas `Tentativas` e `Entregas`.

O PDF individual registra nome, e-mail, horários, pontuação objetiva, cada
pergunta técnica, a resposta escolhida, o gabarito e as 10 respostas abertas
do perfil profissional.

## Controle de tentativa

O e-mail é normalizado e salvo na aba `Tentativas` antes da primeira pergunta.
Qualquer registro existente — em andamento, abandonado ou concluído — impede
uma nova tentativa com o mesmo e-mail. Atualizar ou fechar o navegador não
libera outro acesso; o token local apenas permite continuar a tentativa já
registrada.

Depois de concluir todas as etapas, o candidato também pode usar **Acessar
teste prático** na página inicial. O backend confere o e-mail na aba
`Tentativas`, exige o status `COMPLETED` e só então entrega o arquivo definido
em `CHALLENGE_FILE_ID` (ZIP, RAR ou outro formato configurado no Drive).

## Publicar no GitHub Pages

O workflow `.github/workflows/pages.yml` publica somente a pasta `dist/`. O
backend e o gabarito privado nunca fazem parte do site publicado.

No repositório do GitHub, abra **Settings → Pages** e selecione **GitHub
Actions** como origem. Cada push na branch `main` fará uma nova publicação.

## Privacidade

O formulário coleta apenas dados necessários ao processo seletivo. Defina uma
política de retenção para os dados e exclua os registros quando deixarem de ser
necessários.

