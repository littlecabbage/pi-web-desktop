import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createFiles } from "../src/files/operations.ts";
import { createFileRoots } from "../src/security/allowed-roots.ts";

function workspace(t, queue = () => assert.fail("This operation should not write")) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "pi-core-files-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const cwd = join(home, "project");
  const other = join(home, "external");
  mkdirSync(cwd);
  mkdirSync(other);
  const name = "测试 [2] notes.html";
  const referenced = join(other, name);
  writeFileSync(referenced, "example");
  const roots = createFileRoots({});
  const files = createFiles({
    getAllowedRoots: () => roots.read(async () => [{ cwd }]),
    allowRoot: roots.allow,
    isReferenced: async (file, session) => session === "one" && file === referenced,
    hiddenReasons: async () => name => name.startsWith(".") ? "always" : null,
  }, queue);
  return { files, cwd, other, name, referenced };
}

test("a file named by one session never grants listing, sibling reads, writes or HTML folder access", async t => {
  const { files, other, referenced } = workspace(t);
  const read = { filePath: referenced, type: "read", sessionId: "one" };
  const { body } = await files.read(read);
  assert.equal(body.content, "example");
  assert.deepEqual(body.edit, { editable: false, reason: "access" });
  for (const change of [
    { sessionId: "two" }, { filePath: other, type: "list" }, { type: "html-preview" },
    { filePath: join(other, "sibling") }, { filePath: other, type: "watch" },
  ]) {
    await assert.rejects(files.read({ ...read, ...change }), { status: 403 });
  }
  await assert.rejects(files.change(referenced, { type: "write", text: "new", base: "0".repeat(64) }), { status: 403 });
  await assert.rejects(files.uploads(other), { status: 403 });
});

test("a listed outside link is readable only after approving the displayed target", async t => {
  const { files, cwd, name, other } = workspace(t);
  const link = join(cwd, "shortcut");
  symlinkSync(other, link, process.platform === "win32" ? "junction" : "dir");
  const { body } = await files.read({ filePath: cwd, type: "list" });
  assert.equal(body.entries[0].outsideLinkTarget, other);
  const read = { filePath: join(link, name), type: "read" };
  await assert.rejects(files.read(read), { status: 403 });
  await assert.rejects(files.allowLink(link, cwd), { status: 409 });
  await assert.rejects(files.read(read), { status: 403 });
  assert.deepEqual(await files.allowLink(link, other), { path: other });
  assert.equal((await files.read(read)).body.content, "example");
  const page = await files.read({ ...read, type: "html-preview" });
  assert.equal(page.root, other);
  await assert.rejects(files.read({ ...read, filePath: link + "/../" + name }), { status: 403 });
});

test("grants made during a session scan and after it reach other route instances", async () => {
  const host = {};
  const reader = createFileRoots(host);
  const picker = createFileRoots(host);
  const scan = Promise.withResolvers();
  const pending = reader.read(() => scan.promise);
  picker.allow("/new");
  scan.resolve([{ cwd: "/checkout", projectRoot: "/main" }]);
  const roots = await pending;
  picker.allow("/link");
  assert.deepEqual(roots, new Set(["/checkout", "/main", "/new", "/link"]));
  assert.equal(await picker.read(() => assert.fail("scanned the index twice")), roots);
  host.__piAllowedRootsCache.expiresAt = 0;
  assert.deepEqual(await reader.read(async () => []), new Set(["/new", "/link"]));
});

test("a tool writing while a save waits on the real file wins without losing either caller's data", async t => {
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  const { files, cwd, name } = workspace(t, async (file, work) => {
    entered.resolve(file);
    await release.promise;
    return work();
  });
  const filePath = join(cwd, name);
  writeFileSync(filePath, "start");
  const { body } = await files.read({ filePath, type: "read" });
  const save = files.change(filePath, { type: "write", text: "draft", base: body.edit.sha256 });
  assert.equal(await entered.promise, realpathSync(filePath));
  writeFileSync(filePath, "tool");
  release.resolve();
  await assert.rejects(save, { status: 409, message: "The file changed on disk" });
  assert.equal(readFileSync(filePath, "utf8"), "tool");
});
