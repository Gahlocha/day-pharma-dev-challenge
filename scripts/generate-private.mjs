import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const questionPath = "content/questions.private.json";
const answerPath = "content/answers.private.json";
const challengePath = "dist/challenge/desafio-day-pharma.zip";
const outputPath = "apps-script/QuizCatalog.private.gs";

for (const required of [questionPath, answerPath, challengePath]) {
  assert.ok(fs.existsSync(required), `Arquivo privado ausente: ${required}`);
}

const quiz = JSON.parse(fs.readFileSync(questionPath, "utf8"));
const answers = JSON.parse(fs.readFileSync(answerPath, "utf8"));
assert.ok(Array.isArray(quiz.questions) && quiz.questions.length > 0, "A prova precisa ter perguntas");

const ids = quiz.questions.map((question) => question.id);
assert.equal(new Set(ids).size, ids.length, "IDs de perguntas repetidos");
const objectiveIds = quiz.questions.filter((question) => question.phase !== "profile").map((question) => question.id);
assert.deepEqual(Object.keys(answers).sort(), objectiveIds.sort(), "O gabarito deve conter exatamente as perguntas objetivas");

for (const question of quiz.questions) {
  assert.ok(question.id && question.phase && question.prompt, `Pergunta inválida: ${question.id || "sem ID"}`);
  assert.ok(["rapid", "technical", "profile"].includes(question.phase), `Fase inválida: ${question.id}`);
  if (question.phase === "profile") {
    assert.equal(question.type, "long_text", `Pergunta de perfil deve ser aberta: ${question.id}`);
  } else {
    assert.ok(Array.isArray(question.options) && question.options.length >= 2, `Alternativas insuficientes: ${question.id}`);
    assert.ok(question.options.some((option) => option.id === answers[question.id]), `Gabarito inválido: ${question.id}`);
  }
}

const challengeBase64 = fs.readFileSync(challengePath).toString("base64");
const source = `// ARQUIVO PRIVADO: gerado localmente e ignorado pelo Git.\nfunction installPrivateQuizCatalog() {\n  const quiz = ${JSON.stringify(quiz, null, 2)};\n  const answerKey = ${JSON.stringify(answers, null, 2)};\n  const challengeBase64 = ${JSON.stringify(challengeBase64)};\n  const properties = PropertiesService.getScriptProperties();\n  const quizJson = JSON.stringify(quiz);\n  const parts = {};\n  let count = 0;\n  for (let start = 0; start < quizJson.length; start += 2500) parts[\"QUIZ_PRIVATE_JSON_\" + count++] = quizJson.slice(start, start + 2500);\n  parts.QUIZ_PRIVATE_PARTS = String(count);\n  parts.ANSWER_KEY_JSON = JSON.stringify(answerKey);\n  properties.deleteProperty(\"QUIZ_PRIVATE_JSON\");\n  properties.setProperties(parts);\n  const rootId = properties.getProperty(\"ROOT_FOLDER_ID\");\n  if (!rootId) throw new Error(\"Execute setupDayPharmaChallenge antes.\");\n  const blob = Utilities.newBlob(Utilities.base64Decode(challengeBase64), \"application/zip\", \"desafio-day-pharma.zip\");\n  const file = DriveApp.getFolderById(rootId).createFile(blob);\n  properties.setProperty(\"CHALLENGE_FILE_ID\", file.getId());\n}\n`;

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, source, "utf8");
console.log(`Instalador privado gerado: ${quiz.questions.length} perguntas`);
