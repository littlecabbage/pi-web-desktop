import { existsSync, globSync, readdirSync, readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { marked } from "marked";

const ignored = new Set(["node_modules", "dist", "target", "test-results", "coverage"]);

// Include the PR template, but never descend into tool caches, other worktrees or symlinks.
export function readDocuments(root) {
  const documents = new Map();
  function visit(folder) {
    for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
      const path = posix.join(folder, entry.name);
      if (entry.isDirectory()) {
        if (ignored.has(entry.name) || (entry.name.startsWith(".") && path !== ".github")) continue;
        visit(path);
      } else if (entry.isFile() && path.endsWith(".md")) {
        documents.set(path, parseDocument(path, readFileSync(join(root, path), "utf8")));
      }
    }
  }
  visit("");
  return documents;
}

// Bare core/*.js imports point into the pi SDK. Repository sources live under core/src and core/test.
const repoPath = /^(?:\.github|app|apps|bin|components|core\/(?:src|test)|demo|docs|e2e|examples|features|hooks|lib|packages|packaging|public|runtime\/pi|site|tests)\/[^\s]*$/;
const retired = /^(?:app|demo|e2e|examples|features|hooks|lib|site)\//;
const commandBlock = /^(?:sh|bash|shell|zsh|powershell|console)?$/;
const commandFile = /(?:^|\s)["']?(?:\.\/)?((?:[\w.*-]+\/)+[\w.*-]+\.m?js)\b/g;

function headingText(tokens) {
  return tokens.map(token => {
    if (token.type === "html") return "";
    return token.tokens ? headingText(token.tokens) : token.text ?? "";
  }).join("");
}

function localLink(from, href) {
  if (/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(href)) return;
  const [url, hash = ""] = href.split("#");
  const file = decodeURIComponent(url.split("?")[0]);
  const path = file.startsWith("/") ? posix.normalize(file).slice(1)
    : file ? posix.join(posix.dirname(from), file) : from;
  return { href, path: path.replace(/\/$/, ""), anchor: decodeURIComponent(hash) };
}

export function parseDocument(file, source) {
  const historical = /^(?:docs\/(?:archive\/|adr\/\d)|CHANGELOG\.md$)/.test(file);
  const anchors = new Set();
  const links = [];
  const paths = new Set();
  const scripts = new Set();
  marked.walkTokens(marked.lexer(source), token => {
    if (token.type === "heading") {
      // GitHub-style slugs used by these guides. Keep Unicode letters and repeated spaces.
      const base = headingText(token.tokens).trim().toLowerCase()
        .replace(/[^\p{L}\p{M}\p{N}_ -]/gu, "").replaceAll(" ", "-");
      let id = base;
      for (let n = 1; anchors.has(id); n++) id = base + "-" + n;
      anchors.add(id);
    }
    if (token.type === "html") {
      for (const match of token.text.matchAll(/<a\s+(?:name|id)=["']([^"']+)["']/ig)) anchors.add(match[1]);
    }
    if (token.type === "link" || token.type === "image") {
      const link = localLink(file, token.href);
      if (link) links.push(link);
    }
    if (historical) return;
    // Only directory entries from a plain-text layout listing are paths. Prose and source samples are exempt.
    if (token.type === "code" && token.lang === "text") {
      for (const [, path] of token.text.matchAll(/^([\w./-]+\/)[ \t]+/gm)) {
        if (repoPath.test(path) || path === "core/") paths.add(path);
      }
    }
    const inline = token.type === "codespan";
    if (inline && (token.text === "core/" || repoPath.test(token.text))) paths.add(token.text);
    if (!inline && (token.type !== "code" || !commandBlock.test(token.lang ?? ""))) return;
    for (const [, name, alias] of token.text.matchAll(/\bnpm\s+(?:run(?:-script)?\s+([\w:.-]+)|(test|start)\b)/g)) {
      scripts.add(name ?? alias);
    }
    for (const [command] of token.text.matchAll(/\bnode[ \t]+[^\n;&|]+/g)) {
      for (const [, path] of command.matchAll(commandFile)) {
        if (repoPath.test(path)) paths.add(path);
      }
    }
  });
  return { source, anchors, links, paths, scripts };
}

export function linkErrors(documents, root) {
  const errors = [];
  for (const [file, { links }] of documents) {
    for (const { path, href, anchor } of links) {
      const target = documents.get(path);
      if (path === ".." || path.startsWith("../") || (!target && !existsSync(join(root, path)))) {
        errors.push(file + " → " + href);
      } else if (target && anchor && !target.anchors.has(anchor)) {
        errors.push(file + " → " + href + " (anchor)");
      }
    }
  }
  return errors;
}

export function referenceErrors(documents, root, scripts, outputs = []) {
  const errors = [];
  for (const [file, doc] of documents) {
    for (const name of doc.scripts) {
      if (!Object.hasOwn(scripts, name)) errors.push(file + " → npm run " + name);
    }
    for (const raw of doc.paths) {
      const path = raw.replace(/<[^/>]+>/g, "*").replace(/:\d+$/, "").replace(/[),.;]+$/, "");
      if (retired.test(path) || path.split("/").includes("..")) {
        errors.push(file + " → " + path);
        continue;
      }
      // A fresh checkout has no dist yet. Check the published paths against the package manifest.
      if (/^apps\/[^/]+\/dist(?:\/|$)/.test(path)) {
        const artifact = path.replace(/^apps\/web\/dist\/index\.html$/, "apps/web/dist");
        if (!outputs.some(entry => entry === artifact || entry.startsWith(artifact + "/"))) errors.push(file + " → " + path);
        continue;
      }
      const found = /[*?]/.test(path) ? globSync(path, { cwd: root }).length : existsSync(join(root, path));
      if (!found) errors.push(file + " → " + path);
    }
  }
  return errors;
}
