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
    send({ role: "assistant", content: next.text });
    await next.gate.promise;
    if (res.destroyed) return;
    send({}, "stop");
    res.end("data: [DONE]\n\n");
  });

  return { provider, queue, reply };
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
