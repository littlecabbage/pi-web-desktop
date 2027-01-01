import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { load } from "js-yaml";
import { createJiti } from "jiti";
import { linkErrors, parseDocument, readDocuments, referenceErrors } from "./helpers/documentation.mjs";
import { repositoryRoot as root } from "./helpers/paths.mjs";

const read = path => readFileSync(join(root, path), "utf8");
const pkg = JSON.parse(read("package.json"));
const docs = readDocuments(root);
const source = path => {
  assert.ok(docs.has(path), "Missing guide " + path);
  return docs.get(path).source;
};
const targets = path => new Set(docs.get(path).links.map(link => link.path));
const guides = ["README.md", "docs/README.zh-CN.md", "docs/README.ja.md", "docs/README.ru.md"];
const contributions = ["CONTRIBUTING.md", "docs/CONTRIBUTING.zh-CN.md"];

test("every repo path an agent note names exists", () => {
  for (const path of ["AGENTS.md", "CONTEXT.md", "docs/web-architecture.md"]) source(path);
  assert.deepEqual(referenceErrors(docs, root, pkg.scripts, pkg.files), []);
});

test("local Markdown links, images and page anchors resolve, including archived guides", () => {
  assert.deepEqual(linkErrors(docs, root), []);
});

test("the documentation index leads to every guide and each decision and agent note has an entry", () => {
  const seen = new Set(["docs/README.md"]);
  for (const file of seen) {
    for (const path of targets(file)) if (docs.has(path)) seen.add(path);
  }
  assert.deepEqual([...docs.keys()].filter(path => !seen.has(path)), []);
  for (const [folder, index] of [["agents", "AGENTS.md"], ["adr", "docs/adr/README.md"]]) {
    const linked = targets(index);
    for (const file of docs.keys()) {
      if (file.startsWith("docs/" + folder + "/") && file !== index) assert.ok(linked.has(file), file);
    }
  }
});

test("architecture and component guides cover workspace owners and bundled entry points", () => {
  const boundaries = docs.get("docs/architecture/boundaries.md").paths;
  for (const workspace of pkg.workspaces) {
    if (!workspace.startsWith("packages/")) assert.ok(boundaries.has(workspace + "/"), workspace);
  }
  for (const path of ["apps/desktop/", "bin/", "components/", "packages/", "packaging/", "tests/"]) {
    assert.ok(boundaries.has(path), "Missing owner for " + path);
  }
  const shared = targets("docs/architecture/packages.md");
  for (const file of globSync("packages/*/package.json", { cwd: root })) {
    const path = file.replaceAll("\\", "/").replace(/package\.json$/, "src");
    assert.ok(shared.has(path), path);
  }
  const components = targets("docs/development/components.md");
  for (const file of globSync("components/*/component.json", { cwd: root })) {
    const dir = file.replaceAll("\\", "/").replace(/component\.json$/, "");
    const entry = JSON.parse(read(file)).web;
    assert.ok(components.has(dir + entry), dir + entry);
  }
});

test("development, Desktop and npm instructions follow the corresponding workflow branches", () => {
  const workflow = name => load(read(".github/workflows/" + name + ".yml"));
  const ci = workflow("ci");
  const desktop = workflow("desktop");
  const [branch] = desktop.on.push.branches;
  assert.deepEqual(ci.on.pull_request.branches, [branch]);
  const npmBranch = workflow("publish").jobs["check-tag"].if.match(/refs\/heads\/([^']+)/)[1];
  const quoted = name => "`" + name + "`";
  for (const path of [...guides, ...contributions, "apps/desktop/README.md", "AGENTS.md", "docs/release.md"]) {
    const text = source(path);
    const nightly = text.split("\n").find(line => line.includes("nightly"));
    assert.ok(nightly?.includes(quoted(branch)), path + " nightly");
    if (guides.includes(path)) {
      assert.ok(text.includes("git clone --branch " + branch + " https://github.com/littlecabbage/pi-web-desktop.git"), path);
      const publish = text.split("\n").find(line => line.includes("Publish") && line.includes("npm"));
      assert.ok(publish?.includes(quoted(npmBranch)), path + " npm publish branch");
    }
    if (contributions.includes(path)) assert.ok(text.includes("littlecabbage/pi-web-desktop:" + branch + "`"), path);
  }
  const template = source(".github/pull_request_template.md");
  assert.ok(template.includes("/blob/" + branch + "/SECURITY.md"));
  assert.ok(source("docs/development/getting-started.md").includes(quoted(branch)));
  assert.ok(source("docs/release.md").includes("manually from " + quoted(npmBranch)));
  assert.ok(source("docs/release.md").includes("origin/" + npmBranch));
});

test("every localized quick start gives the Node minimum and points to the same development guides", () => {
  const variables = file => new Set(source(file).match(/PI_WEB_DESKTOP_[A-Z_]+/g));
  for (const file of guides) {
    assert.deepEqual(variables(file), variables("README.md"), file + " environment variables");
    assert.deepEqual(docs.get(file).paths, docs.get("README.md").paths, file + " layout");
    assert.ok(source(file).includes("Node.js " + pkg.engines.node.replace(/^>=/, "")), file);
    for (const path of ["docs/README.md", "docs/architecture/overview.md", "docs/development/getting-started.md",
      "tests/README.md", "docs/i18n.md", "docs/release.md"]) {
      assert.ok(targets(file).has(path), file + " → " + path);
    }
  }
});

test("contributors can find the design principles and run the documented local checks", () => {
  for (const file of [...guides, ...contributions, "docs/README.md"]) {
    assert.ok(targets(file).has("design-princlple.md"), file + " → design principles");
  }
  const config = ".pre-commit-config.yaml";
  const { repos, minimum_pre_commit_version: minimum } = load(read(config));
  for (const file of contributions) {
    assert.ok(targets(file).has(config), file + " → " + config);
    for (const step of [minimum, "pre-commit install", "pre-commit run --all-files"]) {
      assert.ok(source(file).includes(step), file + " → " + step);
    }
  }
  const hooks = repos.filter(repo => repo.repo === "local").flatMap(repo => repo.hooks);
  const docsHook = hooks.find(hook => hook.id === "documentation");
  assert.ok(docsHook?.always_run, "renames and deletions can break documentation");
  assert.equal(docsHook.pass_filenames, false);
  for (const suite of ["tests/agent-docs.test.mjs", "packaging/distribution.test.mjs"]) {
    assert.ok(docsHook.entry.split(/\s+/).includes(suite), "missing local check " + suite);
  }
});

test("the internationalization guide lists exactly the registered locales", async () => {
  const { getSupportedLocales } = await createJiti(import.meta.url).import("../packages/i18n/src/registry.ts");
  const ids = [...source("docs/i18n.md").matchAll(/^- `([\w-]+)` - /gm)].map(match => match[1]);
  assert.deepEqual(ids, getSupportedLocales());
});

test("the first version below Unreleased matches the package and its tag", () => {
  const [pending, version] = source("CHANGELOG.md").match(/^## .+$/gm);
  assert.equal(pending, "## Unreleased");
  assert.ok(version.startsWith("## [" + pkg.version + "](") && version.includes("/v" + pkg.version + ")"), version);
});

test("the checker distinguishes examples from links, checks duplicate slugs and flags stale commands", () => {
  const file = "docs/guide.md";
  const sample = parseDocument(file, [
    "# **中文** `API`!", "# 中文 API", "[section](#%E4%B8%AD%E6%96%87-api-1)", "[bad](#missing)",
    "`[snippet](#s2)`", "![bad][image]", "", "[image]: ./missing.png", "",
    "```ts", "npm run fake", "```", "```sh", "npm run retired", "node --test tests/agent-docs.test.mjs lib/gone.test.mjs", "```",
    "`app/page.tsx` `apps/web/src/<group>/` `core/cache-stats.js`",
  ].join("\n"));
  const archive = "docs/archive/guide.md";
  const history = parseDocument(archive, "`app/page.tsx` `npm run old` [current](../guide.md#broken)");
  const pages = new Map([[file, sample], [archive, history]]);
  assert.deepEqual(linkErrors(pages, root), [
    file + " → #missing (anchor)", file + " → ./missing.png", archive + " → ../guide.md#broken (anchor)",
  ]);
  assert.deepEqual(referenceErrors(pages, root, {}), [
    file + " → npm run retired", file + " → lib/gone.test.mjs", file + " → app/page.tsx",
  ]);
});
