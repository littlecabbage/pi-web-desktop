import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readGitLog } from "../src/git/log.ts";
import { createHistory } from "./git-repository.mjs";

function directory(t) {
  const cwd = mkdtempSync(join(tmpdir(), "pi-web-git-log-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  return cwd;
}

test("the standalone Git reader returns the pre-refactor merge sample", async (t) => {
  const cwd = directory(t);
  createHistory(cwd);
  const sample = new URL("../../packages/contracts/fixtures/git-log.json", import.meta.url);
  const result = await readGitLog({ cwd, limit: "4" }, {
    getAllowedRoots: async () => new Set([cwd]),
    readOnlyGitEnvironment: () => ({ PATH: process.env.PATH, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" }),
  });
  const expected = JSON.parse(readFileSync(sample, "utf8"));
  for (const commit of expected.commits) commit.authorEmail = "test@example.invalid";
  assert.deepEqual(result, { status: 200, body: expected });
});

test("cancellation while resolving roots starts no Git child", async (t) => {
  const cwd = directory(t);
  const controller = new AbortController();
  const result = readGitLog({ cwd }, {
    getAllowedRoots: async () => new Set([cwd]),
    readOnlyGitEnvironment: () => assert.fail("unexpected Git invocation"),
  }, controller.signal);
  controller.abort();
  await assert.rejects(result, { name: "AbortError" });
});

test("cancelling a running log stops its child and never reports an empty history", {
  skip: process.platform === "win32" && "uses a POSIX Git stand-in",
}, async (t) => {
  const cwd = directory(t);
  const marker = join(cwd, "git.pid");
  writeFileSync(join(cwd, "git"), `#!/bin/sh
case "$*" in
  *--show-toplevel*) echo "$2" ;;
  *--abbrev-ref*) echo main ;;
  *" log "*) echo "$$" > "$2/git.pid"; exec /bin/sleep 30 ;;
  *) exit 1 ;;
esac
`, { mode: 0o755 });
  const controller = new AbortController();
  t.after(() => controller.abort());
  const result = readGitLog({ cwd }, {
    getAllowedRoots: async () => new Set([cwd]),
    readOnlyGitEnvironment: () => ({ PATH: cwd }),
  }, controller.signal);
  // Process startup can queue behind the full suite. The abort check below retains its own deadline.
  await t.waitFor(() => assert.ok(existsSync(marker) && readFileSync(marker, "utf8").trim() !== ""), { timeout: 5000 });
  const pid = Number(readFileSync(marker, "utf8"));
  process.kill(pid, 0);
  controller.abort();
  await assert.rejects(result, { name: "AbortError" });
  await t.waitFor(() => assert.throws(() => process.kill(pid, 0), { code: "ESRCH" }));
});
