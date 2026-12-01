# Arquitetura e proteção da prova

```text
GitHub Pages (motor público)
          ↓ nome + e-mail
Google Apps Script (prova privada)
          ↓ uma pergunta por vez
Planilha Tentativas + PDF + JSON no Drive
```

## O que é público

- interface, cronômetros e fluxo de navegação;
- modo de demonstração com perguntas fictícias;
- exemplos de formato para criar outras avaliações;
- integração genérica com Google Apps Script.

## O que é privado

- perguntas oficiais;
- gabarito oficial;
- pacote do desafio prático;
- respostas e relatórios dos candidatos.

O servidor registra o e-mail antes de devolver a primeira pergunta. A
existência desse registro bloqueia novas tentativas, inclusive quando a pessoa
fecha a página ou abandona a prova. Um token salvo no navegador permite apenas
continuar a tentativa já iniciada.

O PDF final contém identificação, pontuação, perguntas, respostas selecionadas
e respostas corretas. A demonstração pública também produz um relatório que o
visitante pode imprimir ou salvar como PDF, mas usa somente conteúdo fictício.
