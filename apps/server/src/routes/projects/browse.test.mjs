import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { GET, POST } = await jiti.import("./browse.ts");

test("the directory picker creates and lists names without granting file access", async t => {
  const base = realpathSync(mkdtempSync(join(tmpdir(), "pi-browse-")));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const file = join(base, "notes.txt");
  writeFileSync(file, "sample");
  const previous = process.env.PI_CODING_AGENT_DIR;
  t.after(() => {
    if (previous === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = previous;
  });
  const agent = join(base, "agent");
  mkdirSync(agent);
  process.env.PI_CODING_AGENT_DIR = agent;
  const { getAllowedFileRoots, isExistingFilePathAllowed } = await jiti.import("../../../../../lib/file-access.ts");
  const name = "folder [中文]";
  const url = new URL("http://localhost/api/cwd/browse");
  const get = path => {
    url.searchParams.set("path", path);
    return GET(new Request(url));
  };
  const create = name => POST(new Request(url, {
    method: "POST", headers: { host: "localhost", "content-type": "application/json" },
    body: JSON.stringify({ path: base, name }),
  }));

  assert.equal((await get(file)).status, 400);
  assert.equal((await get(join(base, "missing"))).status, 404);
  assert.equal((await create("../outside")).status, 400);
  const path = join(base, name);
  assert.deepEqual(await (await create(name)).json(), { success: true, path });
  assert.equal((await create(name)).status, 409);
  const listing = await get(base);
  assert.equal(listing.status, 200);
  assert.deepEqual((await listing.json()).directories, [{ name: "agent", path: agent }, { name, path }]);
  assert.equal(isExistingFilePathAllowed(path, await getAllowedFileRoots()), false);
});
