import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";
import { serviceLifecycle } from "@pi-web-desktop/core/events/service-lifecycle";
import { openTerminal } from "@pi-web-desktop/core/terminal/manager";

test("service shutdown ends terminal and file watch streams with the browser still connected", { timeout: 10000 }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "page-stream-shutdown-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const jiti = createJiti(import.meta.url, { alias: { "@": fileURLToPath(new URL("../../../../", import.meta.url)) } });
  const { GET } = await jiti.import("../routes/terminal/events.ts");
  const { watchFile } = await jiti.import("./file-watch-response.ts");
  const { countFileWatches } = await jiti.import("../services/files/file-watch-registry.ts");
  const { listPageStreams } = await jiti.import("./page-stream-registry.ts");
  let kills = 0;
  const id = openTerminal(() => ({
    onData() {}, onExit() {}, kill() { kills++; },
  }), dir, 80, 24);
  const terminal = await GET(new Request("http://localhost/events?t=" + id));
  const watcher = watchFile(new Request("http://localhost/watch"), join(dir, "a.txt"));
  const shell = terminal.body.getReader();
  const files = watcher.body.getReader();
  t.after(() => Promise.all([shell.cancel(), files.cancel()]));
  assert.equal((await shell.read()).done, false);
  assert.equal((await shell.read()).done, false);
  assert.equal((await files.read()).done, false);
  assert.equal(listPageStreams().length, 2);
  assert.equal(countFileWatches(), 1);
  await serviceLifecycle().close();
  assert.equal(kills, 1);
  assert.equal(listPageStreams().length, 0);
  assert.equal(countFileWatches(), 0);
  assert.equal((await shell.read()).done, true);
  assert.equal((await files.read()).done, true);
});
