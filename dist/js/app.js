(function () {
  "use strict";

  const CONFIG = Object.assign({ apiUrl: "" }, window.DAY_PHARMA_CONFIG || {});
  const DEMO = window.DAY_PHARMA_DEMO_QUIZ || { questions: [], secondsPerQuestion: 20 };
  const attemptStorageKey = "dayPharmaOfficialAttemptV2";
  let timerHandle = null;
  let timerDeadline = null;
  let currentQuestion = null;
  let selectedOptionId = null;
  let writtenAnswer = "";
  let officialAttempt = readJson(attemptStorageKey);
  let demoState = null;

  const views = {
    start: document.querySelector("#start-view"),
    challengeAccess: document.querySelector("#challenge-access-view"),
    quiz: document.querySelector("#quiz-view"),
    interstitial: document.querySelector("#interstitial-view"),
    profileIntro: document.querySelector("#profile-intro-view"),
    complete: document.querySelector("#complete-view"),
    delivery: document.querySelector("#delivery-view"),
    deliverySuccess: document.querySelector("#delivery-success-view"),
    demoResult: document.querySelector("#demo-result-view")
  };

  const candidateForm = document.querySelector("#candidate-form");
  const challengeAccessForm = document.querySelector("#challenge-access-form");
  const deliveryForm = document.querySelector("#delivery-form");
  const nextButton = document.querySelector("#next-question");
  const timerElement = document.querySelector("#timer");

  function readJson(key) {
    try { return JSON.parse(localStorage.getItem(key)); } catch (_) { return null; }
  }

  function showView(name) {
    Object.entries(views).forEach(([key, element]) => { element.hidden = key !== name; });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function validForm(form) {
    if (form.checkValidity()) return true;
    form.reportValidity();
    return false;
  }

  function apiRequest(parameters) {
    return new Promise((resolve, reject) => {
      if (!CONFIG.apiUrl) {
        reject(new Error("A prova oficial ainda não foi conectada ao servidor privado."));
        return;
      }

      const callbackName = `dayPharmaCallback_${Date.now()}_${Math.random().toString(16).slice(2)}`;
      const script = document.createElement("script");
      const timeout = window.setTimeout(() => cleanup(new Error("O servidor demorou para responder. Tente novamente.")), 20000);

      function cleanup(error, value) {
        window.clearTimeout(timeout);
        script.remove();
        delete window[callbackName];
        if (error) reject(error); else resolve(value);
      }

      window[callbackName] = (response) => {
        if (!response || response.ok === false) cleanup(new Error(response?.message || "Não foi possível completar a operação."));
        else cleanup(null, response);
      };
      script.onerror = () => cleanup(new Error("Não foi possível acessar o servidor da avaliação."));

      const url = new URL(CONFIG.apiUrl);
      Object.entries(parameters).forEach(([key, value]) => {
        if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
      });
      url.searchParams.set("callback", callbackName);
      script.src = url.toString();
      document.head.appendChild(script);
    });
  }

  function downloadChallengeFile(response) {
    const bytes = Uint8Array.from(atob(response.base64), (character) => character.charCodeAt(0));
    const fileName = response.fileName || "teste-pratico-day-pharma.rar";
    const mimeType = fileName.toLowerCase().endsWith(".rar")
      ? "application/vnd.rar"
      : fileName.toLowerCase().endsWith(".zip") ? "application/zip" : "application/octet-stream";
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
    link.download = fileName;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  }

  candidateForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const errorElement = document.querySelector("#form-error");
    errorElement.textContent = "";
    if (!validForm(candidateForm)) return;
    const values = Object.fromEntries(new FormData(candidateForm).entries());
    if (values.company) return;

    const submitButton = candidateForm.querySelector("button[type=submit]");
    submitButton.disabled = true;
    submitButton.textContent = "Registrando tentativa…";
    try {
      const response = await apiRequest({
        action: "start",
        name: values.name.trim(),
        email: values.email.trim(),
        profile: values.profile.trim()
      });
      officialAttempt = {
        token: response.token,
        candidate: { name: values.name.trim(), email: values.email.trim(), profile: values.profile.trim() }
      };
      localStorage.setItem(attemptStorageKey, JSON.stringify(officialAttempt));
      handleOfficialResponse(response);
    } catch (error) {
      errorElement.textContent = error.message;
    } finally {
      submitButton.disabled = false;
      submitButton.textContent = "Começar avaliação";
    }
  });

  document.querySelector("#open-demo").addEventListener("click", () => {
    demoState = { index: 0, answers: {}, startedAt: Date.now() };
    renderDemoQuestion();
  });

  document.querySelector("#open-challenge-access").addEventListener("click", () => {
    showView("challengeAccess");
    history.replaceState(null, "", "#teste-pratico");
  });

  document.querySelector("#back-from-challenge").addEventListener("click", () => {
    showView("start");
    history.replaceState(null, "", location.pathname);
  });

  challengeAccessForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const errorElement = document.querySelector("#challenge-access-error");
    errorElement.textContent = "";
    if (!validForm(challengeAccessForm)) return;
    const button = challengeAccessForm.querySelector("button[type=submit]");
    const values = Object.fromEntries(new FormData(challengeAccessForm).entries());
    button.disabled = true;
    button.textContent = "Validando e preparando download…";
    try {
      const response = await apiRequest({ action: "challengeByEmail", email: values.email.trim() });
      downloadChallengeFile(response);
    } catch (error) {
      errorElement.textContent = error.message;
    } finally {
      button.disabled = false;
      button.textContent = "Validar e baixar teste prático";
    }
  });

  function renderDemoQuestion() {
    const question = DEMO.questions[demoState.index];
    renderQuestion({
      mode: "demo", phase: "demo", phaseLabel: "Demonstração pública",
      phaseTitle: "Perguntas de exemplo", index: demoState.index,
      total: DEMO.questions.length, question,
      remainingSeconds: DEMO.secondsPerQuestion
    });
  }

  function handleOfficialResponse(response) {
    if (response.status === "QUESTION") {
      renderQuestion(Object.assign({ mode: "official" }, response));
      return;
    }
    if (response.status === "PHASE_COMPLETE") {
      stopTimer();
      showView("interstitial");
      return;
    }
    if (response.status === "PROFILE_READY") {
      stopTimer();
      showView("profileIntro");
      return;
    }
    if (response.status === "COMPLETED") {
      stopTimer();
      showCompletion(response);
      return;
    }
    throw new Error("Resposta inesperada do servidor.");
  }

  function renderQuestion(payload) {
    stopTimer();
    showView("quiz");
    currentQuestion = payload;
    selectedOptionId = null;
    writtenAnswer = "";
    const rapid = payload.phase === "rapid";
    const profile = payload.phase === "profile";

    document.querySelector("#phase-label").textContent = payload.phaseLabel || (profile ? "Perfil profissional" : rapid ? "Aquecimento" : "Avaliação técnica");
    document.querySelector("#phase-title").textContent = payload.phaseTitle || (profile ? "Conte um pouco sobre você" : rapid ? "Jogo rápido" : "Conhecimentos full-stack");
    document.querySelector("#question-position").textContent = `Pergunta ${payload.index + 1} de ${payload.total}`;
    document.querySelector("#progress-bar").style.width = `${((payload.index + 1) / payload.total) * 100}%`;
    document.querySelector("#question-text").textContent = payload.question.prompt;
    document.querySelector("#answer-hint").textContent = profile ? "Resposta aberta · sem cronômetro" : "Escolha uma alternativa";

    const codeBlock = document.querySelector("#code-block");
    if (payload.question.code) {
      codeBlock.hidden = false;
      codeBlock.querySelector("code").textContent = payload.question.code;
    } else {
      codeBlock.hidden = true;
      codeBlock.querySelector("code").textContent = "";
    }

    const optionsElement = document.querySelector("#options");
    optionsElement.replaceChildren();
    if (profile) {
      const textarea = document.createElement("textarea");
      textarea.className = "profile-answer";
      textarea.maxLength = 3000;
      textarea.rows = 7;
      textarea.placeholder = "Escreva sua resposta com exemplos e contexto…";
      textarea.setAttribute("aria-label", "Sua resposta");
      textarea.addEventListener("input", () => {
        writtenAnswer = textarea.value;
        nextButton.disabled = writtenAnswer.trim().length < 10;
      });
      optionsElement.appendChild(textarea);
      window.setTimeout(() => textarea.focus(), 0);
    } else {
      payload.question.options.forEach((option, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "option-button";
        button.setAttribute("role", "radio");
        button.setAttribute("aria-checked", "false");
        button.innerHTML = `<span class="option-key">${String.fromCharCode(65 + index)}</span><span></span>`;
        button.lastElementChild.textContent = option.text;
        button.addEventListener("click", () => selectAnswer(option.id));
        optionsElement.appendChild(button);
      });
    }

    nextButton.disabled = true;
    nextButton.textContent = payload.index === payload.total - 1 ? (profile ? "Concluir avaliação" : "Concluir etapa") : "Próxima pergunta";
    timerElement.hidden = profile || payload.timed === false;
    if (!timerElement.hidden) {
      timerDeadline = Date.now() + Math.max(0, payload.remainingSeconds || 0) * 1000;
      startTimer();
    }
  }

  function selectAnswer(optionId) {
    selectedOptionId = optionId;
    document.querySelectorAll(".option-button").forEach((button, index) => {
      const selected = currentQuestion.question.options[index].id === optionId;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-checked", selected ? "true" : "false");
    });
    nextButton.disabled = false;
  }

  nextButton.addEventListener("click", submitCurrentAnswer);

  async function submitCurrentAnswer() {
    stopTimer();
    nextButton.disabled = true;
    if (currentQuestion.mode === "demo") {
      demoState.answers[currentQuestion.question.id] = selectedOptionId;
      if (demoState.index < DEMO.questions.length - 1) {
        demoState.index += 1;
        renderDemoQuestion();
      } else {
        renderDemoResult();
      }
      return;
    }

    try {
      const response = await apiRequest({
        action: "answer", token: officialAttempt.token,
        questionId: currentQuestion.question.id,
        optionId: selectedOptionId || "",
        textAnswer: currentQuestion.phase === "profile" ? writtenAnswer.trim() : ""
      });
      handleOfficialResponse(response);
    } catch (error) {
      document.querySelector("#answer-hint").textContent = error.message;
      nextButton.disabled = false;
    }
  }

  function startTimer() {
    updateTimer();
    timerHandle = window.setInterval(updateTimer, 250);
  }

  function stopTimer() {
    if (timerHandle) window.clearInterval(timerHandle);
    timerHandle = null;
  }

  function updateTimer() {
    const remaining = Math.max(0, timerDeadline - Date.now());
    const totalSeconds = Math.ceil(remaining / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    timerElement.querySelector("strong").textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    timerElement.classList.toggle("urgent", totalSeconds <= (currentQuestion?.phase === "technical" ? 60 : 10));
    if (remaining <= 0) submitCurrentAnswer();
  }

  document.querySelector("#start-technical").addEventListener("click", async () => {
    try {
      const response = await apiRequest({ action: "beginTechnical", token: officialAttempt.token });
      handleOfficialResponse(response);
    } catch (error) {
      document.querySelector("#start-technical").textContent = error.message;
    }
  });

  document.querySelector("#start-profile").addEventListener("click", async () => {
    const button = document.querySelector("#start-profile");
    try {
      button.disabled = true;
      const response = await apiRequest({ action: "beginProfile", token: officialAttempt.token });
      handleOfficialResponse(response);
    } catch (error) {
      button.textContent = error.message;
    } finally {
      button.disabled = false;
    }
  });

  function showCompletion(response) {
    document.querySelector("#submission-note").textContent = response.message || "Respostas registradas e relatório gerado.";
    showView("complete");
  }

  document.querySelector("#challenge-download").addEventListener("click", async (event) => {
    event.preventDefault();
    const button = event.currentTarget;
    button.setAttribute("aria-disabled", "true");
    button.textContent = "Preparando download…";
    try {
      const response = await apiRequest({ action: "challenge", token: officialAttempt.token });
      downloadChallengeFile(response);
    } catch (error) {
      document.querySelector("#submission-note").textContent = error.message;
    } finally {
      button.removeAttribute("aria-disabled");
      button.textContent = "Baixar desafio prático";
    }
  });

  function renderDemoResult() {
    stopTimer();
    let score = 0;
    const report = document.querySelector("#demo-report");
    report.replaceChildren();
    DEMO.questions.forEach((question, index) => {
      const selectedId = demoState.answers[question.id];
      const selected = question.options.find((option) => option.id === selectedId);
      const correct = question.options.find((option) => option.id === question.correctOptionId);
      const hit = selectedId === question.correctOptionId;
      if (hit) score += 1;
      const article = document.createElement("article");
      const title = document.createElement("h3");
      title.textContent = `${index + 1}. ${question.prompt}`;
      const answer = document.createElement("p");
      answer.textContent = `Resposta: ${selected?.text || "Sem resposta"}`;
      const key = document.createElement("p");
      key.textContent = `Resposta correta: ${correct.text}`;
      const status = document.createElement("p");
      status.className = hit ? "correct" : "incorrect";
      status.textContent = hit ? "Correta" : "Incorreta";
      article.append(title, answer, key, status);
      report.appendChild(article);
    });
    document.querySelector("#demo-score").textContent = `Pontuação: ${score} de ${DEMO.questions.length}`;
    showView("demoResult");
  }

  document.querySelector("#print-demo").addEventListener("click", () => window.print());
  document.querySelector("#close-demo").addEventListener("click", () => showView("start"));

  function prefillDelivery() {
    if (!officialAttempt?.candidate) return;
    deliveryForm.elements.name.value = officialAttempt.candidate.name || "";
    deliveryForm.elements.email.value = officialAttempt.candidate.email || "";
  }

  function openDelivery() {
    stopTimer();
    prefillDelivery();
    showView("delivery");
    history.replaceState(null, "", "#entrega");
  }

  document.querySelector("#open-delivery").addEventListener("click", openDelivery);
  document.querySelector("#go-delivery").addEventListener("click", openDelivery);
  document.querySelector("#back-home").addEventListener("click", () => { showView("start"); history.replaceState(null, "", location.pathname); });
  document.querySelector("#finish-delivery").addEventListener("click", () => { showView("start"); history.replaceState(null, "", location.pathname); });

  deliveryForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const errorElement = document.querySelector("#delivery-error");
    errorElement.textContent = "";
    if (!validForm(deliveryForm)) return;
    const values = Object.fromEntries(new FormData(deliveryForm).entries());
    try {
      await apiRequest({
        action: "submitChallenge", token: officialAttempt?.token || "",
        name: values.name.trim(), email: values.email.trim(),
        repositoryUrl: values.repositoryUrl.trim(), liveUrl: values.liveUrl.trim(),
        timeSpent: values.timeSpent.trim(), technologies: values.technologies.trim(),
        notes: values.notes.trim()
      });
      deliveryForm.reset();
      showView("deliverySuccess");
    } catch (error) {
      errorElement.textContent = error.message;
    }
  });

  async function resumeOfficialAttempt() {
    if (!officialAttempt?.token) return false;
    try {
      const response = await apiRequest({ action: "resume", token: officialAttempt.token });
      handleOfficialResponse(response);
      return true;
    } catch (_) {
      localStorage.removeItem(attemptStorageKey);
      officialAttempt = null;
      return false;
    }
  }

  async function initialize() {
    if (location.hash === "#entrega") { openDelivery(); return; }
    if (location.hash === "#teste-pratico") { showView("challengeAccess"); return; }
    if (officialAttempt?.token && await resumeOfficialAttempt()) return;
    showView("start");
  }

  initialize();
})();
