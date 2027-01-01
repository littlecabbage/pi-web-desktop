import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createJiti } from "jiti";
import test from "node:test";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { grantHtmlPreview, lookupHtmlPreview } = await jiti.import("./html-preview.ts");

test("a grant cannot survive a service restart or authorize another process", () => {
  const token = grantHtmlPreview("/project", "/project/site");
  const probe = [
    'const jiti = require("jiti").createJiti(process.cwd() + "/package.json", { tsconfigPaths: true });',
    'const { lookupHtmlPreview, grantHtmlPreview } = jiti("./apps/server/src/http/html-preview.ts");',
    'process.stdout.write(JSON.stringify([lookupHtmlPreview(process.argv[1]), grantHtmlPreview("/project", "/project/site")]));',
  ].join("\n");
  const [old, fresh] = JSON.parse(execFileSync(process.execPath, ["-e", probe, token]));
  assert.equal(old, null);
  assert.notEqual(token, fresh);
  assert.equal(lookupHtmlPreview(fresh), null);
  assert.equal(lookupHtmlPreview(token).root, "/project");
});

test("changing entry folders or roots never reuses a grant", () => {
  const a = grantHtmlPreview("/project", "/project/a");
  const b = grantHtmlPreview("/project", "/project/b");
  const c = grantHtmlPreview("/project/a", "/project/a");
  assert.equal(new Set([a, b, c]).size, 3);
});
