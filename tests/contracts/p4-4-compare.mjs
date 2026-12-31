// macOS/Linux: node tests/contracts/p4-4-compare.mjs <installed CLI> <standalone service>
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { testEnvironment } from "../production-cli.mjs";
import { events, nextEvent, until, withPair } from "./p4-4-client.mjs";

const rows = path => readFileSync(path, "utf8").trim().split("\n").map(line => JSON.parse(line));
const messageText = ({ content }) => typeof content === "string" ? content : content[0]?.text;

async function checkRefusals({ base }) {
  const results = [];
  for (const [path, status, body] of [
    ["/api/sessions/missing", 404], ["/api/sessions/missing/context", 404],
    ["/api/sessions/missing/state", 404], ["/api/sessions/missing/export", 404],
    ["/api/sessions/missing/entries/entry/thinking?blockIndex=0", 404],
    ["/api/sessions/missing/entries/entry/user-image", 400],
    ["/api/sessions/missing/entries/entry/tool-result-image", 400],
    ["/api/sessions/missing/fork", 415, "{}"],
    ["/api/sessions/stats", 415, "{}"], ["/api/sessions/delete", 415, "{}"],
    ["/api/sessions/ui-state", 415, "{}"], ["/api/terminal/missing", 404],
    ["/api/terminal", 400, "{}"], ["/api/agent/new", 400, "{}"],
    ["/api/agent/missing", 404, '{"type":"prompt","message":"hello"}'],
  ]) {
    const reply = await fetch(base + path, {
      method: body ? "POST" : "GET", body, redirect: "error", signal: AbortSignal.timeout(10000),
    });
    assert.equal(reply.status, status, path);
    const headers = ["content-type", "cache-control", "x-content-type-options"].map(key => reply.headers.get(key));
    results.push([path, reply.status, headers, await reply.json()]);
  }
  return results;
}

// The SDK, sessions, persistence and event streams are real. Only model completions
// come from this deterministic local endpoint. No credentials or external traffic.
async function checkSession({ json, base, home, cwd, target }) {
  const replies = [];
  const model = createServer(async (request, response) => {
    if (request.url !== "/v1/chat/completions") return response.writeHead(404).end();
    let data = "";
    for await (const chunk of request) data += chunk;
    const body = JSON.parse(data);
    replies.push(body.messages.at(-1).content);
    const chunk = (delta, finish_reason) => "data: " + JSON.stringify({
      id: "case-" + replies.length, object: "chat.completion.chunk", model: body.model,
      choices: [{ index: 0, delta, finish_reason }],
    }) + "\n\n";
    response.writeHead(200, { "Content-Type": "text/event-stream" });
    response.write(chunk({ role: "assistant", content: "Answer " + replies.length }, null));
    response.end(chunk({}, "stop") + "data: [DONE]\n\n");
  }).listen(0, "127.0.0.1");
  await once(model, "listening");
  writeFileSync(join(home, "agent/models.json"), JSON.stringify({ providers: {
    fixture: { api: "openai-completions", baseUrl: "http://127.0.0.1:" + model.address().port + "/v1",
      apiKey: "fixture", models: [{ id: "local", name: "Fixture" }] },
  } }));
  const streams = [];
  try {
    const start = await json("/api/agent/new", {
      type: "ensure_session", cwd, provider: "fixture", modelId: "local",
    });
    const id = start.sessionId;
    assert.ok(id && start.success);
    const agent = "/api/agent/" + id;
    const session = "/api/sessions/" + id;
    const debug = () => json("/api/agent/debug?session=" + id);
    const connect = async holder => {
      const stream = events(base + agent + "/events?outputDeltas=1&deferImages=1&holder=" + holder);
      streams.push(stream);
      const connected = await nextEvent(stream);
      assert.equal(connected.type, "connected");
      assert.equal(connected.sessionId, id);
      return stream;
    };
    const prompt = async (stream, message) => {
      assert.equal((await json(agent, { type: "prompt", message })).success, true);
      await nextEvent(stream, event => event.type === "agent_end");
      await until(async () => !(await json(agent + "/lease", {})).running, "Prompt stayed active");
    };
    const first = await connect("first");
    const second = await connect("second");
    await prompt(first, "Original question");
    await nextEvent(second, event => event.type === "agent_end");
    const { session: live, sessions } = await debug();
    assert.equal(sessions.filter(item => item.sessionId === id).length, 1);
    assert.deepEqual(live.eventStreams.map(item => item.holder).sort(), ["first", "second"]);
    await Promise.all([first.return(), second.return()]);
    await until(async () => !(await debug()).session.eventStreams.length, "Leaked session stream");
    assert.equal((await json(agent + "/lease", {})).success, true);
    assert.equal((await json(agent + "?systemPrompt=0")).running, true);

    const { filePath, context } = await json(session);
    assert.deepEqual(context.messages.map(messageText), ["Original question", "Answer 1"]);
    const branch = rows(filePath).find(row => row.message?.role === "assistant").id;
    // A separate pi process writes to the idle session through pi's SessionManager.
    execFileSync(process.execPath, ["--input-type=module", "-e",
      'import { SessionManager } from "@earendil-works/pi-coding-agent";' +
      'SessionManager.open(process.argv[1]).appendMessage({ role:"user", content:"External append", timestamp:Date.now() });',
      filePath], { cwd: target, env: testEnvironment(home), timeout: 20000 });
    const refresh = await json(session + "?force=1");
    assert.equal(refresh.wrapperRebuilt, true);
    assert.deepEqual(refresh.context.messages.map(messageText), ["Original question", "Answer 1", "External append"]);
    const resumed = await connect("third");
    assert.equal((await json(agent, { type: "navigate_tree", targetId: branch })).data.cancelled, false);
    await prompt(resumed, "Branch question");
    assert.equal(replies.length, 2);
    const after = await json(session);
    const active = after.context.messages.map(messageText);
    assert.deepEqual(active, ["Original question", "Answer 1", "Branch question", "Answer 2"]);
    const old = rows(filePath);
    assert.equal(new Set(old.map(entry => entry.id)).size, old.length);
    assert.equal(old.filter(row => row.message?.content === "External append").length, 1);
    assert.ok((await json("/api/sessions?summary=1&force=1")).sessions.some(row => row.id === id));
    // Like the web client, refresh the complete catalog after the first-paint
    // summary. Search intentionally permits the previous complete snapshot.
    assert.ok((await json("/api/sessions?force=1")).sessions.some(row => row.id === id));
    const search = await json("/api/sessions/search?q=Branch%20question");
    assert.deepEqual(search.results.map(result => result.session.id), [id]);
    assert.ok((await json("/api/sessions/stats", { ids: [id] })).stats[id]);
    const fork = await json(session + "/fork", {});
    assert.deepEqual(fork.session.relation, { kind: "fork", originSessionId: id });
    const copy = "/api/sessions/" + fork.sessionId;
    assert.deepEqual((await json(copy)).context.messages.map(messageText), active);
    await json(copy, { name: "Archived branch" }, "PATCH");
    for (const archived of [true, false]) {
      await json("/api/sessions/ui-state", { action: "set", ids: [fork.sessionId], archived });
      const { state } = await json("/api/sessions/ui-state");
      assert.equal(Boolean(state.sessions[fork.sessionId]?.archivedAt), archived);
    }
    const html = await fetch(base + copy + "/export", { signal: AbortSignal.timeout(15000) });
    assert.equal(html.status, 200);
    assert.match(html.headers.get("content-disposition"), /^attachment/);
    assert.equal(html.headers.get("x-frame-options"), "DENY");
    assert.equal(html.headers.get("content-security-policy"), "frame-ancestors 'none'");
    assert.equal(html.headers.get("x-content-type-options"), "nosniff");
    assert.match(await html.text(), /<html/i);
    const side = await json(session + "/fork", { side: true });
    assert.deepEqual(side.session.relation, { kind: "side", parentSessionId: id });
    await json("/api/sessions/" + side.sessionId, undefined, "DELETE");
    await json(copy, undefined, "DELETE");
    assert.equal(existsSync(fork.session.path), false);
    const ended = events(base + "/api/agent/" + fork.sessionId + "/events");
    assert.deepEqual(await nextEvent(ended), { type: "session_ended", sessionId: fork.sessionId });
    assert.equal((await ended.next()).done, true);
    assert.deepEqual((await json(session + "?force=1")).context.messages.map(messageText), active);
    assert.deepEqual(rows(filePath), old);
    return { calls: replies.length, active, external: 1, forkDeleted: true, ended: true };
  } finally {
    await Promise.all(streams.map(stream => stream.return()));
    model.close();
    model.closeAllConnections();
  }
}

async function checkTerminals({ shell, json, base }) {
  const left = await shell();
  const right = await shell();
  const stats = async () => (await json("/api/agent/debug")).server.terminals;
  const offsets = new Map();
  const text = new Map();
  let stream;
  async function read(match) {
    return nextEvent(stream, event => {
      assert.ok(event.id === left.id || event.id === right.id);
      if (event.type === "output") {
        if (event.reset) text.set(event.id, "");
        else assert.equal(event.offset, offsets.get(event.id) + event.data.length, "UTF-16 replay continuity");
        offsets.set(event.id, event.offset);
        text.set(event.id, (text.get(event.id) || "") + event.data);
      }
      return match(event);
    });
  }
  async function connect(terminals, reset) {
    const query = new URLSearchParams({ holder: "terminals" });
    for (const terminal of terminals) query.append("t", terminal.id + ":" + (offsets.get(terminal.id) ?? ""));
    stream = events(base + "/api/terminal/events?" + query);
    for (const terminal of terminals) {
      const replay = await read(() => true);
      assert.equal(replay.id, terminal.id);
      assert.equal(replay.type, "output");
      assert.equal(replay.reset, reset);
    }
  }
  const wait = (terminal, pattern) => read(event => event.id === terminal.id && pattern.test(text.get(terminal.id)));
  const gone = pid => {
    try { process.kill(pid, 0); return false; }
    catch (error) { if (error.code !== "ESRCH") throw error; return true; }
  };
  try {
    await connect([left, right], true);
    assert.deepEqual(await json("/api/terminal", left.create), { id: left.id });
    assert.equal((await stats()).count, 2);
    await left.input("stty -echo; echo LEFT=$$\r");
    await right.input("stty -echo; echo RIGHT=$$\r");
    await read(() => /LEFT=\d+/.test(text.get(left.id)) && /RIGHT=\d+/.test(text.get(right.id)));
    const pids = [Number(/LEFT=(\d+)/.exec(text.get(left.id))[1]), Number(/RIGHT=(\d+)/.exec(text.get(right.id))[1])];
    assert.notEqual(...pids);
    await right.input("sh -c 'echo PROGRAM=$$; exec cat'\r");
    await wait(right, /PROGRAM=\d+/);
    const program = Number(/PROGRAM=(\d+)/.exec(text.get(right.id))[1]);
    assert.ok(!gone(program));
    await left.input("echo 'Hello 中文 👋'\r");
    await wait(left, /Hello 中文 👋/);
    await stream.return();
    await until(async () => (await stats()).listeners === 0, "Dangling terminal subscriptions");
    await left.resize(110, 35);
    await left.input("stty size; echo 'After reconnect 🎉'\r");
    await right.input("foreground-marker\r");
    await connect([left, right], false);
    const replayed = () => /35 110[\s\S]+After reconnect 🎉/.test(text.get(left.id)) && text.get(right.id).includes("foreground-marker");
    if (!replayed()) await read(replayed);
    assert.equal(text.get(left.id).split("Hello 中文 👋").length, 2);
    assert.ok(!text.get(right.id).includes("After reconnect") && !text.get(left.id).includes("foreground-marker"));
    await right.input("\u0003");
    await until(() => gone(program), "Foreground program survived Ctrl+C");
    await right.input("exit 7\r");
    const exited = await read(event => event.id === right.id && event.type === "exit");
    assert.equal(exited.exitCode, 7);
    await right.close();
    await left.input("awk 'BEGIN{for(i=0;i<1400;i++) printf \"%0100d\", 1}'; echo RESET-END\r");
    await wait(left, /RESET-END/);
    await stream.return();
    offsets.set(left.id, 0);
    await connect([left], true);
    assert.equal(text.get(left.id).length, 128 * 1024);
    assert.match(text.get(left.id), /RESET-END/);
    await left.close();
    await read(event => event.id === left.id && event.type === "closed");
    await until(async () => (await stats()).count === 0 && pids.every(gone), "Shell cleanup failed");
    return { utf16: true, reset: text.get(left.id).length, reaped: pids.length + 1 };
  } finally {
    await stream?.return();
    await Promise.all([left.close(), right.close()]);
  }
}

await withPair(...process.argv.slice(2, 4), async servers => {
  const contracts = await Promise.all(servers.map(checkRefusals));
  assert.deepEqual(...contracts);
  console.log("PASS refusal statuses, JSON and headers", contracts[0].length);
  for (const check of [checkSession, checkTerminals]) {
    const results = [];
    for (const server of servers) {
      results.push(await check(server));
      console.log("PASS", check.name, server.target, results.at(-1));
    }
    assert.deepEqual(...results);
  }
});
