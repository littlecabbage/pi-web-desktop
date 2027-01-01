import { once } from "node:events";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";

export const model = { provider: "e2e", id: "local" };

export function modelFixture(report) {
  // Keep the real HTTP handlers and SDK. Only the OpenAI-compatible model is synthetic.
  const queue = [];
  function reply(text, hold = false) {
    const gate = Promise.withResolvers();
    if (!hold) gate.resolve();
    queue.push({ text, gate });
    return gate.resolve;
  }
  function callTool(name, args) {
    queue.push({ tool: { name, arguments: JSON.stringify(args) } });
  }
  const provider = createServer(async (req, res) => {
    let body = "";
    for await (const part of req) body += part;
    const data = JSON.parse(body);
    const next = queue.shift();
    report.calls.push({ url: req.url, model: data.model, reply: next?.text });
    if (!next || req.url !== "/v1/chat/completions" || data.model !== model.id) return res.writeHead(400).end();
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    const send = (delta, finish_reason = null) => res.write("data: " + JSON.stringify({
      id: "fixture", model: "local", object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }],
    }) + "\n\n");
    if (next.tool) {
      send({ role: "assistant", tool_calls: [{ index: 0, id: "tool_fixture", type: "function", function: next.tool }] });
      send({}, "tool_calls");
      res.end("data: [DONE]\n\n");
      return;
    }
    send({ role: "assistant", content: next.text });
    if (next.stream) await next.stream(content => send({ content }));
    await next.gate.promise;
    if (res.destroyed) return;
    send({}, "stop");
    res.end("data: [DONE]\n\n");
  });

  return { provider, queue, reply, callTool };
}

export async function connectModel(provider, home) {
  provider.listen(0, "127.0.0.1");
  await once(provider, "listening");
  const models = join(home, "agent/models.json");
  const config = JSON.parse(readFileSync(models, "utf8"));
  config.providers.e2e.baseUrl = "http://127.0.0.1:" + provider.address().port + "/v1";
  writeFileSync(models, JSON.stringify(config));
  writeFileSync(join(home, "agent/settings.json"), JSON.stringify({ defaultProvider: model.provider, defaultModel: model.id }));
}

export function chooseModel(page) {
  return page.addInitScript(model => {
    for (const key of ["prompt-optimization:v1:quick", "prompt-optimization:v1:deep", "session-title-model"]) {
      localStorage.setItem("pi-web-desktop:" + key, JSON.stringify(model));
    }
  }, model);
}

// The display-only fixture also supports string content. A real provider turn
// requires the SDK assistant's structured content and usage envelope.
export function prepareConversation(home) {
  const journal = join(home, "agent/sessions/demo/2026-08-23T00-00-00-000Z_platform.jsonl");
  const entries = readFileSync(journal, "utf8").trim().split("\n").map(line => JSON.parse(line));
  for (const { message, timestamp } of entries) {
    if (!message) continue;
    message.timestamp = Date.parse(timestamp);
    if (message.role !== "assistant") continue;
    message.content = [{ type: "text", text: message.content }];
    message.api = "openai-completions";
    message.stopReason = "stop";
    const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
    message.usage = { ...tokens, totalTokens: 0, cost: { ...tokens, total: 0 } };
  }
  writeFileSync(journal, entries.map(entry => JSON.stringify(entry)).join("\n") + "\n");
}
