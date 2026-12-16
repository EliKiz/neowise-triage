const form = document.querySelector("form");
const message = document.querySelector("#message");
const error = document.querySelector("#error");
const submit = form.querySelector("[type=submit]");
const clear = form.querySelector("[type=reset]");
const result = document.querySelector("#result");
const draft = document.querySelector("#draft");
const topic = document.querySelector("#topic");
const copy = document.querySelector("#copy");
const topicNames = { delivery: "Доставка", pricing: "Цена", other: "Другое" };

let pending;

function show(state) {
  for (const panel of result.children) panel.hidden = panel.id !== state;
  submit.disabled = state === "loading";
}

function resetResult() {
  pending?.abort();
  error.textContent = "";
  message.removeAttribute("aria-invalid");
  clear.hidden = !message.value;
  draft.textContent = "";
  topic.textContent = "";
  copy.textContent = "Скопировать черновик";
  show("empty");
}

function invalidInput() {
  error.textContent = "Введите текст заявки.";
  message.setAttribute("aria-invalid", "true");
  message.focus();
  show("empty");
}

message.addEventListener("input", resetResult);
form.addEventListener("reset", () => {
  message.value = "";
  resetResult();
  message.focus();
});
for (const button of form.querySelectorAll("[data-example]")) {
  button.addEventListener("click", () => {
    message.value = button.dataset.example;
    resetResult();
  });
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  resetResult();
  const text = message.value.trim();
  if (!text) return invalidInput();

  show("loading");
  pending = new AbortController();
  const { signal } = pending;
  try {
    const reply = await fetch("/api/triage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal,
    });
    const data = await reply.json();
    if (signal.aborted) return;
    if (reply.status === 400 && data.status === "invalid_input") return invalidInput();

    if (reply.ok && data.status === "ready" && Object.hasOwn(topicNames, data.topic)
        && typeof data.draft === "string" && data.draft.trim()) {
      topic.textContent = topicNames[data.topic];
      draft.textContent = data.draft;
      show("ready");
    } else {
      show("manual");
    }
  } catch {
    if (!signal.aborted) show("manual");
  }
});

copy.addEventListener("click", async () => {
  const text = draft.textContent;
  try {
    await navigator.clipboard.writeText(text);
    if (draft.textContent === text) copy.textContent = "Скопировано";
  } catch {
    if (draft.textContent === text) copy.textContent = "Выделите и скопируйте текст вручную";
  }
});
