import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { transformWithOxc } from "vite";
import config from "./vite.config.ts";

const packageJson = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8"));

test("the client build targets Safari and iOS 16.2, Chrome, Edge and Firefox 111", () => {
  assert.deepEqual(packageJson.browserslist, ["chrome 111", "edge 111", "firefox 111", "safari 16.2", "ios_saf 16.2"]);
});

test("mermaid and its parser are transpiled for old Safari", async () => {
  for (const name of ["mermaid", "@mermaid-js/parser"]) {
    const file = new URL(import.meta.resolve(name));
    const source = readFileSync(file, "utf8");
    const { code } = await transformWithOxc(source, file.pathname, { target: config.build.target });
    assert.doesNotMatch(code, /static\s*\{/, name + " still contains a static class block");
  }
});

test("the static React build keeps the same browser versions and embeds both version labels", () => {
  assert.deepEqual(config.build.target, ["chrome111", "edge111", "firefox111", "safari16.2", "ios16.2"]);
  assert.equal(JSON.parse(config.define["process.env.PI_WEB_DESKTOP_VERSION"]), packageJson.version);
  assert.equal(JSON.parse(config.define["process.env.PI_WEB_DESKTOP_PI_VERSION"]), packageJson.dependencies["@earendil-works/pi-coding-agent"]);
});
