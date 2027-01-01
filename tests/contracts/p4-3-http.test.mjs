import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { createApp } = await jiti.import("../../apps/server/src/create-app.ts");
const { createHttpServer } = await jiti.import("../../apps/server/src/http/server.ts");
const { fileRoutes } = await jiti.import("../../apps/server/src/routes/files/index.ts");
const { countFileWatches } = await jiti.import("../../apps/server/src/services/files/file-watch-registry.ts");
const { allowFileRoot } = await jiti.import("../../apps/server/src/security/file-access.ts");
const { encodeFilePathForApi } = await jiti.import("../../packages/contracts/src/file-paths.ts");
const { MAX_TEXT_EDIT_REQUEST_BYTES } = await jiti.import("../../core/src/files/text-edit.ts");

async function serve(t) {
  const root = mkdtempSync(join(tmpdir(), "pi-web-files-http-"));
  const path = join(root, "note.txt");
  writeFileSync(path, "original");
  const previousAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = join(root, "agent");
  allowFileRoot(root);
  const server = createHttpServer(createApp(fileRoutes));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
    if (previousAgentDir == null) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previousAgentDir;
    rmSync(root, { recursive: true, force: true });
  });
  const url = "http://127.0.0.1:" + server.address().port + "/api/files/" + encodeFilePathForApi(path);
  return { url, path };
}

test("closing a real file event stream releases the watcher even after the complete GET", async t => {
  const { url } = await serve(t);
  const before = countFileWatches();
  const res = await fetch(url + "?type=watch");
  const reader = res.body.getReader();
  assert.match(new TextDecoder().decode((await reader.read()).value), /event: connected/);
  assert.equal(countFileWatches(), before + 1);
  await reader.cancel();
  for (let i = 0; i < 100 && countFileWatches() !== before; i++) await delay(10);
  assert.equal(countFileWatches(), before);
});

test("a chunked edit above the wire limit returns 413 before the client finishes sending", async t => {
  const { url, path } = await serve(t);
  const req = request(url + "?type=write", {
    method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(5000),
  });
  try {
    const reply = once(req, "response");
    req.write(Buffer.alloc(MAX_TEXT_EDIT_REQUEST_BYTES + 1, 32));
    const [response] = await reply;
    response.resume();
    assert.equal(response.statusCode, 413);
    assert.equal(readFileSync(path, "utf8"), "original");
  } finally {
    req.destroy();
  }
});
