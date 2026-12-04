import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";

const html = fs.readFileSync("dist/index.html", "utf8");
const demoSource = fs.readFileSync("dist/js/demo-questions.js", "utf8");
const appSource = fs.readFileSync("dist/js/app.js", "utf8");
const backendSource = fs.readFileSync("apps-script/Code.gs", "utf8");
new vm.Script(backendSource, { filename: "Code.gs" });

for (const id of [
  "candidate-form", "quiz-view", "question-text", "options", "complete-view",
  "delivery-form", "challenge-download", "open-demo", "demo-result-view",
  "profile-intro-view", "start-profile", "challenge-access-view",
  "challenge-access-form", "open-challenge-access"
]) {
  assert.match(html, new RegExp(`id=["']${id}["']`), `Elemento obrigatório ausente: ${id}`);
}

const context = { window: {} };
vm.runInNewContext(demoSource, context);
const demoQuestions = context.window.DAY_PHARMA_DEMO_QUIZ.questions;
assert.equal(demoQuestions.length, 3, "A demonstração deve conter três perguntas públicas");
assert.ok(demoQuestions.every((question) => question.correctOptionId), "A demonstração precisa gerar relatório local");
assert.doesNotMatch(html, /js\/questions\.js/);
assert.doesNotMatch(appSource, /DAY_PHARMA_QUESTIONS|questions\.private\.json/);
assert.match(appSource, /action:\s*["']start["']/);
assert.match(appSource, /action:\s*["']resume["']/);
assert.match(appSource, /action:\s*["']beginProfile["']/);
assert.match(appSource, /action:\s*["']challengeByEmail["']/);
assert.match(backendSource, /ANSWER_KEY_JSON/);
assert.match(backendSource, /QUIZ_PRIVATE_JSON/);
assert.match(backendSource, /já iniciou uma tentativa/);
assert.match(backendSource, /Resposta correta:/);
assert.match(backendSource, /Perfil profissional/);
assert.match(backendSource, /function downloadChallengeByEmail_/);
assert.ok(fs.existsSync("content/questions.example.json"));
assert.ok(fs.existsSync("content/answers.example.json"));
assert.ok(fs.existsSync("templates/challenge/README.md"));

console.log("Smoke tests: OK");

