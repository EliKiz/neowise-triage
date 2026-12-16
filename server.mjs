import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { classify } from "./mock-ai.mjs";

const assets = new Map();
for (const [file, type] of [
  ["index.html", "text/html"],
  ["style.css", "text/css"],
  ["app.js", "text/javascript"],
]) {
  const body = await readFile(new URL(file, import.meta.url));
  assets.set(file === "index.html" ? "/" : "/" + file, { type, body });
}
const topics = new Set(["delivery", "pricing", "other"]);
const modelTimeoutMs = 300;
const manualReview = { status: "manual_review", topic: null, draft: null };

function json(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(body));
}

async function readText(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try {
    const text = JSON.parse(Buffer.concat(chunks).toString("utf8"))?.text;
    return typeof text === "string" ? text.trim() : "";
  } catch {
    return "";
  }
}

async function triage(text) {
  try {
    const signal = AbortSignal.timeout(modelTimeoutMs);
    const { topic, draft } = JSON.parse(await classify(text, { signal }));
    if (!topics.has(topic) || typeof draft !== "string" || !draft.trim()) {
      return manualReview;
    }
    return { status: "ready", topic, draft: draft.trim() };
  } catch {
    return manualReview;
  }
}

export const server = createServer(async (request, response) => {
  const asset = assets.get(request.url);
  if (request.method === "GET" && asset) {
    response.writeHead(200, { "Content-Type": asset.type + "; charset=utf-8" });
    response.end(asset.body);
    return;
  }
  if (request.method !== "POST" || request.url !== "/api/triage") {
    return json(response, 404, { status: "not_found" });
  }
  try {
    const text = await readText(request);
    if (!text) return json(response, 400, { status: "invalid_input" });
    json(response, 200, await triage(text));
  } catch {
    json(response, 500, { status: "server_error" });
  }
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  server.listen(Number(process.env.PORT || 3000), "127.0.0.1");
}
