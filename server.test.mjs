import assert from "node:assert/strict";
import { once } from "node:events";
import { after, test } from "node:test";
import { server } from "./server.mjs";

server.listen(0, "127.0.0.1");
await once(server, "listening");
const url = `http://127.0.0.1:${server.address().port}/api/triage`;
after(() => server.close());

async function check(body, status, expected) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });
  assert.equal(response.status, status);
  assert.deepEqual(await response.json(), expected);
}

for (const body of [
  "", "{", "null", "[]", "{}", '{"text":null}', '{"text":42}',
  '{"text":false}', '{"text":[]}', '{"text":{}}', '{"text":""}', '{"text":"  \\n\\t"}',
]) {
  test(`400 invalid_input для ${body || "пустого тела"}`, async () => {
    await check(body, 400, { status: "invalid_input" });
  });
}

for (const [text, topic] of [
  ["  Когда доставка?  ", "delivery"],
  ["Какая стоимость заказа?", "pricing"],
  ["Как изменить адрес почты?", "other"],
]) {
  test(`200 ready для темы ${topic}`, async () => {
    await check(JSON.stringify({ text }), 200, {
      status: "ready",
      topic,
      draft: "Спасибо за обращение. Уточним детали заявки.",
    });
  });
}

const manualReview = { status: "manual_review", topic: null, draft: null };
for (const marker of ["[error]", "[bad-json]", "[bad-topic]", "[empty-draft]"]) {
  test(`200 manual_review при ${marker}`, async () => {
    await check(JSON.stringify({ text: marker }), 200, manualReview);
  });
}

test("таймаут прерывает ожидание, следующая заявка обрабатывается штатно", async () => {
  const start = performance.now();
  await check(JSON.stringify({ text: "[timeout]" }), 200, manualReview);
  const elapsed = performance.now() - start;
  // Оставляем запас на HTTP и планировщик. Без отмены имитатор ждёт 1200 мс.
  assert.ok(elapsed >= 280 && elapsed < 800, `Время ответа: ${elapsed} мс`);
  await check(JSON.stringify({ text: "Цена?" }), 200, {
    status: "ready", topic: "pricing", draft: "Спасибо за обращение. Уточним детали заявки.",
  });
});
