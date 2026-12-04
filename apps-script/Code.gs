const APP_NAME = "Day Pharma - Processo Seletivo";
const ATTEMPT_COLUMNS = {
  RECEIVED_AT: 1, TOKEN: 2, NAME: 3, EMAIL: 4, PROFILE: 5, STATUS: 6,
  PHASE: 7, INDEX: 8, RAPID_ORDER: 9, TECH_ORDER: 10, ANSWERS: 11,
  RAPID_STARTED: 12, TECH_STARTED: 13, TECH_DEADLINE: 14,
  QUESTION_STARTED: 15, FINISHED_AT: 16, SCORE: 17, TOTAL: 18, PDF_URL: 19
};

function setupDayPharmaChallenge() {
  const root = DriveApp.createFolder(APP_NAME);
  const pdfFolder = root.createFolder("Respostas PDF");
  const jsonFolder = root.createFolder("Dados JSON");
  const spreadsheet = SpreadsheetApp.create("Day Pharma - Candidatos");
  DriveApp.getFileById(spreadsheet.getId()).moveTo(root);

  const attempts = spreadsheet.getSheets()[0];
  attempts.setName("Tentativas");
  attempts.appendRow([
    "Registrado em", "Token", "Nome", "E-mail", "Perfil", "Status", "Fase",
    "Índice", "Ordem rápida", "Ordem técnica", "Respostas JSON",
    "Início rápido", "Início técnico", "Limite técnico", "Início da pergunta",
    "Finalizado em", "Pontuação", "Total", "PDF"
  ]);
  attempts.setFrozenRows(1);

  const deliveries = spreadsheet.insertSheet("Entregas");
  deliveries.appendRow([
    "Recebido em", "Token", "Nome", "E-mail", "Repositório", "Sistema publicado",
    "Tempo utilizado", "Tecnologias", "Observações"
  ]);
  deliveries.setFrozenRows(1);

  PropertiesService.getScriptProperties().setProperties({
    ROOT_FOLDER_ID: root.getId(),
    PDF_FOLDER_ID: pdfFolder.getId(),
    JSON_FOLDER_ID: jsonFolder.getId(),
    SPREADSHEET_ID: spreadsheet.getId()
  });

  Logger.log("Pasta: " + root.getUrl());
  Logger.log("Planilha: " + spreadsheet.getUrl());
}

function doGet(event) {
  const parameters = event && event.parameter ? event.parameter : {};
  const callback = validCallback_(parameters.callback || "callback");
  let result;
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);
    result = dispatch_(parameters);
  } catch (error) {
    console.error(error);
    result = { ok: false, message: String(error.message || error) };
  } finally {
    try { lock.releaseLock(); } catch (_) { /* lock não adquirido */ }
  }
  return ContentService
    .createTextOutput(callback + "(" + JSON.stringify(result) + ");")
    .setMimeType(ContentService.MimeType.JAVASCRIPT);
}

function dispatch_(params) {
  const action = params.action || "health";
  if (action === "health") return { ok: true, service: APP_NAME };
  if (action === "start") return startAttempt_(params);
  if (action === "resume") return resumeAttempt_(params.token);
  if (action === "answer") return saveAnswer_(params);
  if (action === "beginTechnical") return beginTechnical_(params.token);
  if (action === "beginProfile") return beginProfile_(params.token);
  if (action === "challenge") return downloadChallenge_(params.token);
  if (action === "challengeByEmail") return downloadChallengeByEmail_(params.email);
  if (action === "submitChallenge") return saveChallengeSubmission_(params);
  throw new Error("Ação inválida.");
}

function startAttempt_(params) {
  const name = clean_(params.name, 100);
  const email = normalizeEmail_(params.email);
  const profile = clean_(params.profile, 300);
  if (name.length < 5 || name.indexOf(" ") < 0) throw new Error("Informe seu nome completo.");
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Informe um e-mail válido.");

  const sheet = attemptsSheet_();
  if (findRow_(sheet, ATTEMPT_COLUMNS.EMAIL, email)) {
    throw new Error("Este e-mail já iniciou uma tentativa e não pode abrir a prova novamente.");
  }

  const quiz = privateQuiz_();
  const rapidOrder = shuffle_(quiz.questions.filter(function (question) { return question.phase === "rapid"; }).map(function (question) { return question.id; }));
  const technicalOrder = shuffle_(quiz.questions.filter(function (question) { return question.phase === "technical"; }).map(function (question) { return question.id; }));
  const profileQuestions = quiz.questions.filter(function (question) { return question.phase === "profile"; });
  if (!rapidOrder.length || !technicalOrder.length || !profileQuestions.length) throw new Error("A prova privada ainda não foi configurada corretamente.");

  const now = new Date();
  const token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, "");
  sheet.appendRow([
    now, token, cell_(name), cell_(email), cell_(profile), "IN_PROGRESS", "rapid", 0,
    JSON.stringify(rapidOrder), JSON.stringify(technicalOrder), "{}", now,
    "", "", now, "", "", rapidOrder.length + technicalOrder.length, ""
  ]);
  const rowIndex = sheet.getLastRow();
  const response = currentResponse_(sheet, rowIndex, quiz);
  response.token = token;
  return response;
}

function resumeAttempt_(token) {
  const sheet = attemptsSheet_();
  const rowIndex = requireAttemptRow_(sheet, token);
  return currentResponse_(sheet, rowIndex, privateQuiz_());
}

function saveAnswer_(params) {
  const sheet = attemptsSheet_();
  const rowIndex = requireAttemptRow_(sheet, params.token);
  const quiz = privateQuiz_();
  const before = currentResponse_(sheet, rowIndex, quiz);
  if (before.status !== "QUESTION") return before;
  if (before.question.id !== params.questionId) return before;

  const isProfile = before.phase === "profile";
  const optionId = clean_(params.optionId, 40);
  const textAnswer = clean_(params.textAnswer, 3000);
  if (isProfile && textAnswer.length < 10) throw new Error("Escreva uma resposta um pouco mais completa.");
  if (!isProfile && optionId && !before.question.options.some(function (option) { return option.id === optionId; })) throw new Error("Alternativa inválida.");

  const row = sheet.getRange(rowIndex, 1, 1, ATTEMPT_COLUMNS.PDF_URL).getValues()[0];
  const answers = parseJson_(row[ATTEMPT_COLUMNS.ANSWERS - 1], {});
  answers[before.question.id] = isProfile ? textAnswer : (optionId || null);
  row[ATTEMPT_COLUMNS.ANSWERS - 1] = JSON.stringify(answers);
  row[ATTEMPT_COLUMNS.INDEX - 1] = Number(row[ATTEMPT_COLUMNS.INDEX - 1]) + 1;
  row[ATTEMPT_COLUMNS.QUESTION_STARTED - 1] = new Date();

  const order = orderForRow_(row);
  if (row[ATTEMPT_COLUMNS.INDEX - 1] >= order.length) {
    if (row[ATTEMPT_COLUMNS.PHASE - 1] === "rapid") {
      row[ATTEMPT_COLUMNS.PHASE - 1] = "ready_technical";
      row[ATTEMPT_COLUMNS.STATUS - 1] = "PHASE_COMPLETE";
      row[ATTEMPT_COLUMNS.INDEX - 1] = 0;
    } else if (row[ATTEMPT_COLUMNS.PHASE - 1] === "technical") {
      row[ATTEMPT_COLUMNS.PHASE - 1] = "ready_profile";
      row[ATTEMPT_COLUMNS.STATUS - 1] = "PROFILE_READY";
      row[ATTEMPT_COLUMNS.INDEX - 1] = 0;
    } else {
      sheet.getRange(rowIndex, 1, 1, row.length).setValues([row]);
      return finalizeAttempt_(sheet, rowIndex, quiz);
    }
  }
  sheet.getRange(rowIndex, 1, 1, row.length).setValues([row]);
  return currentResponse_(sheet, rowIndex, quiz);
}

function beginTechnical_(token) {
  const sheet = attemptsSheet_();
  const rowIndex = requireAttemptRow_(sheet, token);
  const row = sheet.getRange(rowIndex, 1, 1, ATTEMPT_COLUMNS.PDF_URL).getValues()[0];
  if (row[ATTEMPT_COLUMNS.PHASE - 1] !== "ready_technical") {
    return currentResponse_(sheet, rowIndex, privateQuiz_());
  }
  const quiz = privateQuiz_();
  const now = new Date();
  row[ATTEMPT_COLUMNS.PHASE - 1] = "technical";
  row[ATTEMPT_COLUMNS.STATUS - 1] = "IN_PROGRESS";
  row[ATTEMPT_COLUMNS.INDEX - 1] = 0;
  row[ATTEMPT_COLUMNS.TECH_STARTED - 1] = now;
  row[ATTEMPT_COLUMNS.TECH_DEADLINE - 1] = new Date(now.getTime() + Number(quiz.settings.technicalSecondsTotal || 1800) * 1000);
  row[ATTEMPT_COLUMNS.QUESTION_STARTED - 1] = now;
  sheet.getRange(rowIndex, 1, 1, row.length).setValues([row]);
  return currentResponse_(sheet, rowIndex, quiz);
}

function beginProfile_(token) {
  const sheet = attemptsSheet_();
  const rowIndex = requireAttemptRow_(sheet, token);
  const row = sheet.getRange(rowIndex, 1, 1, ATTEMPT_COLUMNS.PDF_URL).getValues()[0];
  if (row[ATTEMPT_COLUMNS.PHASE - 1] !== "ready_profile") return currentResponse_(sheet, rowIndex, privateQuiz_());
  row[ATTEMPT_COLUMNS.PHASE - 1] = "profile";
  row[ATTEMPT_COLUMNS.STATUS - 1] = "IN_PROGRESS";
  row[ATTEMPT_COLUMNS.INDEX - 1] = 0;
  row[ATTEMPT_COLUMNS.QUESTION_STARTED - 1] = new Date();
  sheet.getRange(rowIndex, 1, 1, row.length).setValues([row]);
  return currentResponse_(sheet, rowIndex, privateQuiz_());
}

function currentResponse_(sheet, rowIndex, quiz) {
  let row = sheet.getRange(rowIndex, 1, 1, ATTEMPT_COLUMNS.PDF_URL).getValues()[0];
  const phase = row[ATTEMPT_COLUMNS.PHASE - 1];
  if (phase === "completed") return completedResponse_(row);
  if (phase === "ready_technical") return { ok: true, status: "PHASE_COMPLETE" };
  if (phase === "ready_profile") return { ok: true, status: "PROFILE_READY" };

  if (phase === "technical") {
    const deadline = new Date(row[ATTEMPT_COLUMNS.TECH_DEADLINE - 1]);
    if (Date.now() >= deadline.getTime()) return completeTechnicalPhase_(sheet, rowIndex, row);
  }

  if (phase === "rapid") {
    row = expireRapidQuestions_(sheet, rowIndex, row, quiz);
    if (row[ATTEMPT_COLUMNS.PHASE - 1] === "ready_technical") return { ok: true, status: "PHASE_COMPLETE" };
  }

  const order = orderForRow_(row);
  const index = Number(row[ATTEMPT_COLUMNS.INDEX - 1]);
  const question = questionById_(quiz, order[index]);
  const remainingSeconds = phase === "rapid"
    ? Math.max(0, Number(quiz.settings.rapidSecondsPerQuestion || 30) - Math.floor((Date.now() - new Date(row[ATTEMPT_COLUMNS.QUESTION_STARTED - 1]).getTime()) / 1000))
    : phase === "technical" ? Math.max(0, Math.ceil((new Date(row[ATTEMPT_COLUMNS.TECH_DEADLINE - 1]).getTime() - Date.now()) / 1000)) : null;

  return {
    ok: true,
    status: "QUESTION",
    phase: phase,
    phaseLabel: phase === "rapid" ? "Aquecimento" : phase === "profile" ? "Perfil profissional" : "Avaliação técnica",
    phaseTitle: phase === "rapid" ? "Jogo rápido" : phase === "profile" ? "Conte um pouco sobre você" : "Conhecimentos full-stack",
    index: index,
    total: order.length,
    timed: phase !== "profile",
    remainingSeconds: remainingSeconds,
    question: publicQuestion_(question)
  };
}

function completeTechnicalPhase_(sheet, rowIndex, row) {
  const order = parseJson_(row[ATTEMPT_COLUMNS.TECH_ORDER - 1], []);
  const answers = parseJson_(row[ATTEMPT_COLUMNS.ANSWERS - 1], {});
  order.forEach(function (id) { if (!(id in answers)) answers[id] = null; });
  row[ATTEMPT_COLUMNS.ANSWERS - 1] = JSON.stringify(answers);
  row[ATTEMPT_COLUMNS.PHASE - 1] = "ready_profile";
  row[ATTEMPT_COLUMNS.STATUS - 1] = "PROFILE_READY";
  row[ATTEMPT_COLUMNS.INDEX - 1] = 0;
  sheet.getRange(rowIndex, 1, 1, row.length).setValues([row]);
  return { ok: true, status: "PROFILE_READY" };
}

function expireRapidQuestions_(sheet, rowIndex, row, quiz) {
  const durationMs = Number(quiz.settings.rapidSecondsPerQuestion || 30) * 1000;
  let started = new Date(row[ATTEMPT_COLUMNS.QUESTION_STARTED - 1]);
  const order = parseJson_(row[ATTEMPT_COLUMNS.RAPID_ORDER - 1], []);
  const answers = parseJson_(row[ATTEMPT_COLUMNS.ANSWERS - 1], {});
  let index = Number(row[ATTEMPT_COLUMNS.INDEX - 1]);

  while (index < order.length && Date.now() >= started.getTime() + durationMs) {
    if (!(order[index] in answers)) answers[order[index]] = null;
    index += 1;
    started = new Date(started.getTime() + durationMs);
  }

  row[ATTEMPT_COLUMNS.ANSWERS - 1] = JSON.stringify(answers);
  row[ATTEMPT_COLUMNS.INDEX - 1] = index;
  row[ATTEMPT_COLUMNS.QUESTION_STARTED - 1] = started;
  if (index >= order.length) {
    row[ATTEMPT_COLUMNS.PHASE - 1] = "ready_technical";
    row[ATTEMPT_COLUMNS.STATUS - 1] = "PHASE_COMPLETE";
    row[ATTEMPT_COLUMNS.INDEX - 1] = 0;
  }
  sheet.getRange(rowIndex, 1, 1, row.length).setValues([row]);
  return row;
}

function finalizeAttempt_(sheet, rowIndex, quiz) {
  const props = PropertiesService.getScriptProperties();
  const answerKey = parseJson_(props.getProperty("ANSWER_KEY_JSON"), {});
  const row = sheet.getRange(rowIndex, 1, 1, ATTEMPT_COLUMNS.PDF_URL).getValues()[0];
  const answers = parseJson_(row[ATTEMPT_COLUMNS.ANSWERS - 1], {});
  const allIds = parseJson_(row[ATTEMPT_COLUMNS.RAPID_ORDER - 1], []).concat(parseJson_(row[ATTEMPT_COLUMNS.TECH_ORDER - 1], []));
  const profileIds = quiz.questions.filter(function (question) { return question.phase === "profile"; }).map(function (question) { return question.id; });
  const score = allIds.reduce(function (total, id) { return total + (answers[id] === answerKey[id] ? 1 : 0); }, 0);
  const finishedAt = new Date();
  const pdfUrl = createAssessmentPdf_(row, quiz, answerKey, answers, allIds, profileIds, score, finishedAt);

  row[ATTEMPT_COLUMNS.STATUS - 1] = "COMPLETED";
  row[ATTEMPT_COLUMNS.PHASE - 1] = "completed";
  row[ATTEMPT_COLUMNS.FINISHED_AT - 1] = finishedAt;
  row[ATTEMPT_COLUMNS.SCORE - 1] = score;
  row[ATTEMPT_COLUMNS.PDF_URL - 1] = pdfUrl;
  sheet.getRange(rowIndex, 1, 1, row.length).setValues([row]);
  createJsonFile_({ token: row[1], name: row[2], email: row[3], answers: answers, score: score, total: allIds.length, profileQuestionIds: profileIds }, "resultado-" + safeName_(row[2]) + ".json");
  return completedResponse_(row);
}

function completedResponse_(row) {
  return {
    ok: true,
    status: "COMPLETED",
    message: "Respostas registradas. O relatório em PDF foi criado para a equipe responsável."
  };
}

function downloadChallenge_(token) {
  const sheet = attemptsSheet_();
  const rowIndex = requireAttemptRow_(sheet, token);
  const row = sheet.getRange(rowIndex, 1, 1, ATTEMPT_COLUMNS.PDF_URL).getValues()[0];
  if (row[ATTEMPT_COLUMNS.STATUS - 1] !== "COMPLETED") throw new Error("Conclua a avaliação antes de baixar o desafio.");
  return challengeFileResponse_();
}

function downloadChallengeByEmail_(value) {
  const email = normalizeEmail_(value);
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Informe um e-mail válido.");
  const sheet = attemptsSheet_();
  const rowIndex = findRow_(sheet, ATTEMPT_COLUMNS.EMAIL, email);
  if (!rowIndex) throw new Error("Não encontramos um questionário preenchido com este e-mail.");
  const row = sheet.getRange(rowIndex, 1, 1, ATTEMPT_COLUMNS.PDF_URL).getValues()[0];
  if (row[ATTEMPT_COLUMNS.STATUS - 1] !== "COMPLETED") {
    throw new Error("Este questionário ainda não foi concluído.");
  }
  return challengeFileResponse_();
}

function challengeFileResponse_() {
  const fileId = PropertiesService.getScriptProperties().getProperty("CHALLENGE_FILE_ID");
  if (!fileId) throw new Error("Arquivo do desafio ainda não configurado.");
  const file = DriveApp.getFileById(fileId);
  return { ok: true, base64: Utilities.base64Encode(file.getBlob().getBytes()), fileName: file.getName() };
}

function saveChallengeSubmission_(params) {
  const email = normalizeEmail_(params.email);
  const name = clean_(params.name, 100);
  if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("E-mail inválido.");
  const attempts = attemptsSheet_();
  const token = clean_(params.token, 100);
  let attemptRowIndex = token ? findRow_(attempts, ATTEMPT_COLUMNS.TOKEN, token) : 0;
  if (!attemptRowIndex) attemptRowIndex = findRow_(attempts, ATTEMPT_COLUMNS.EMAIL, email);
  if (!attemptRowIndex) throw new Error("Não encontramos uma avaliação vinculada a este e-mail.");
  const attempt = attempts.getRange(attemptRowIndex, 1, 1, ATTEMPT_COLUMNS.PDF_URL).getValues()[0];
  if (normalizeEmail_(attempt[ATTEMPT_COLUMNS.EMAIL - 1]) !== email) throw new Error("Use o mesmo e-mail informado na avaliação.");
  if (attempt[ATTEMPT_COLUMNS.STATUS - 1] !== "COMPLETED") throw new Error("Conclua todas as etapas da avaliação antes de enviar o projeto.");
  const sheet = spreadsheet_().getSheetByName("Entregas");
  sheet.appendRow([
    new Date(), attempt[ATTEMPT_COLUMNS.TOKEN - 1], cell_(name), cell_(email),
    cell_(clean_(params.repositoryUrl, 300)), cell_(clean_(params.liveUrl, 300)),
    cell_(clean_(params.timeSpent, 80)), cell_(clean_(params.technologies, 180)), cell_(clean_(params.notes, 1500))
  ]);
  return { ok: true, status: "DELIVERED" };
}

function createAssessmentPdf_(row, quiz, answerKey, answers, order, profileOrder, score, receivedAt) {
  const name = row[ATTEMPT_COLUMNS.NAME - 1];
  const email = row[ATTEMPT_COLUMNS.EMAIL - 1];
  const doc = DocumentApp.create("Avaliação - " + name);
  const body = doc.getBody();
  body.appendParagraph("DAY PHARMA").setHeading(DocumentApp.ParagraphHeading.HEADING3);
  body.appendParagraph("Avaliação Full-Stack").setHeading(DocumentApp.ParagraphHeading.TITLE);
  body.appendParagraph("Candidato: " + name);
  body.appendParagraph("E-mail: " + email);
  body.appendParagraph("GitHub/portfólio: " + (row[ATTEMPT_COLUMNS.PROFILE - 1] || "Não informado"));
  body.appendParagraph("Finalizado em: " + Utilities.formatDate(receivedAt, Session.getScriptTimeZone(), "dd/MM/yyyy HH:mm:ss"));
  body.appendParagraph("Pontuação objetiva: " + score + " de " + order.length).setHeading(DocumentApp.ParagraphHeading.HEADING2);
  body.appendHorizontalRule();

  order.forEach(function (id, index) {
    const question = questionById_(quiz, id);
    const selectedId = answers[id];
    const correctId = answerKey[id];
    const selected = question.options.find(function (option) { return option.id === selectedId; });
    const correct = question.options.find(function (option) { return option.id === correctId; });
    body.appendParagraph((index + 1) + ". " + question.prompt).setHeading(DocumentApp.ParagraphHeading.HEADING3);
    if (question.code) body.appendParagraph(question.code).setFontFamily("Consolas");
    body.appendParagraph("Resposta do candidato: " + (selected ? selected.text : "Sem resposta"));
    body.appendParagraph("Resposta correta: " + (correct ? correct.text : "Não configurada"));
    body.appendParagraph("Resultado: " + (selectedId === correctId ? "CORRETA" : "INCORRETA"));
  });

  body.appendHorizontalRule();
  body.appendParagraph("Perfil profissional").setHeading(DocumentApp.ParagraphHeading.HEADING1);
  body.appendParagraph("Perguntas abertas, sem pontuação.");
  profileOrder.forEach(function (id, index) {
    const question = questionById_(quiz, id);
    body.appendParagraph((index + 1) + ". " + question.prompt).setHeading(DocumentApp.ParagraphHeading.HEADING3);
    body.appendParagraph("Resposta do candidato: " + (answers[id] || "Sem resposta"));
  });

  doc.saveAndClose();
  const blob = DriveApp.getFileById(doc.getId()).getAs(MimeType.PDF).setName("avaliacao-" + safeName_(name) + ".pdf");
  const pdfFile = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty("PDF_FOLDER_ID")).createFile(blob);
  DriveApp.getFileById(doc.getId()).setTrashed(true);
  return pdfFile.getUrl();
}

function privateQuiz_() {
  // A prova fica dividida em partes (o PropertiesService aceita no máximo 9 KB por valor).
  const props = PropertiesService.getScriptProperties();
  const parts = Number(props.getProperty("QUIZ_PRIVATE_PARTS") || 0);
  let raw = props.getProperty("QUIZ_PRIVATE_JSON");
  if (parts > 0) {
    raw = "";
    for (let index = 0; index < parts; index += 1) raw += props.getProperty("QUIZ_PRIVATE_JSON_" + index) || "";
  }
  const quiz = parseJson_(raw, null);
  if (!quiz || !quiz.questions || !quiz.questions.length) throw new Error("Prova privada ainda não instalada.");
  return quiz;
}

function publicQuestion_(question) {
  return {
    id: question.id,
    prompt: question.prompt,
    code: question.code || "",
    type: question.type || "multiple_choice",
    options: (question.options || []).map(function (option) { return { id: option.id, text: option.text }; })
  };
}

function questionById_(quiz, id) {
  const question = quiz.questions.find(function (item) { return item.id === id; });
  if (!question) throw new Error("Pergunta não encontrada: " + id);
  return question;
}

function orderForRow_(row) {
  const phase = row[ATTEMPT_COLUMNS.PHASE - 1];
  if (phase === "profile") return privateQuiz_().questions.filter(function (question) { return question.phase === "profile"; }).map(function (question) { return question.id; });
  return parseJson_(row[(phase === "rapid" ? ATTEMPT_COLUMNS.RAPID_ORDER : ATTEMPT_COLUMNS.TECH_ORDER) - 1], []);
}

function attemptsSheet_() { return spreadsheet_().getSheetByName("Tentativas"); }
function spreadsheet_() { return SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID")); }

function requireAttemptRow_(sheet, token) {
  const value = clean_(token, 100);
  const row = findRow_(sheet, ATTEMPT_COLUMNS.TOKEN, value);
  if (!row) throw new Error("Tentativa não encontrada ou inválida.");
  return row;
}

function findRow_(sheet, column, value) {
  if (sheet.getLastRow() < 2) return 0;
  const finder = sheet.getRange(2, column, sheet.getLastRow() - 1, 1).createTextFinder(String(value)).matchEntireCell(true).findNext();
  return finder ? finder.getRow() : 0;
}

function createJsonFile_(payload, name) {
  const folderId = PropertiesService.getScriptProperties().getProperty("JSON_FOLDER_ID");
  DriveApp.getFolderById(folderId).createFile(name, JSON.stringify(payload, null, 2), MimeType.PLAIN_TEXT);
}

function shuffle_(values) {
  const result = values.slice();
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(Math.random() * (index + 1));
    const temporary = result[index]; result[index] = result[swap]; result[swap] = temporary;
  }
  return result;
}

function parseJson_(value, fallback) {
  try { return JSON.parse(value); } catch (_) { return fallback; }
}

function clean_(value, maxLength) { return String(value || "").trim().slice(0, maxLength); }
// Texto digitado pelo candidato que comece com = + - @ viraria fórmula na planilha.
function cell_(value) { const text = String(value || ""); return /^[=+\-@\t\r]/.test(text) ? "'" + text : text; }
function normalizeEmail_(value) { return clean_(value, 160).toLowerCase(); }
function safeName_(value) {
  return String(value || "candidato").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
}
function validCallback_(value) {
  const callback = String(value || "callback");
  return /^[a-zA-Z_$][0-9a-zA-Z_$.]{0,80}$/.test(callback) ? callback : "callback";
}
