import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const chatWindow = (await Promise.all(["./ChatWindow.tsx", "./navigation/useRailLayout.ts"].map(
  path => readFile(new URL(path, import.meta.url), "utf8"),
))).join("\n");
const chatInput = await readFile(new URL("./composer/ChatInput.tsx", import.meta.url), "utf8");

const constant = (name) => Number(chatWindow.match(new RegExp(`const ${name} = (\\d+);`))[1]);

test("the composer's column centres in the transcript's box, its scrollbar gutter included (#1991)", () => {
  // The transcript: a scroll container with a stable gutter and no side
  // padding of its own, the minimap beside it, 16px padding inside it, and
  // the column centred in what is left.
  const transcript = chatWindow.match(/ref=\{scrollContainerRef\}[\s\S]*?className="([^"]+)"/)[1].split(/\s+/);
  assert.ok(transcript.includes("[scrollbar-gutter:stable]"));
  assert.ok(!transcript.some((name) => /^(p|px|pl|pr|border|border-[lrx])(-|$)/.test(name)), "border box less content box must be the gutter alone");
  assert.match(chatWindow, /ref=\{scrollContainerRef\}[\s\S]*?<div style=\{\{ minWidth: 0, padding: `0 \$\{CHAT_COLUMN_PADDING\}px` \}\}>/);

  // The minimap's room stays while it hides, so the box does not depend on
  // whether the transcript scrolls yet: a short session's column sat 18px
  // right of the composer's.
  assert.match(chatWindow, /\{desktopRail && <div aria-hidden="true" style=\{\{ width: railWidth, flexShrink: 0 \}\} \/>\}/);
  assert.match(chatWindow, /const railWidth = desktopRail \? CHAT_MINIMAP_WIDTH : 0;/);
  assert.ok(chatWindow.includes('"--chat-rail-width": `${railWidth}px`'));

  // ChatWindow measures that gutter onto its root, an ancestor of the composer.
  assert.match(chatWindow, /<div\s+ref=\{chatRootRef\}\s+className="chat-content /);
  assert.match(chatWindow, /observer\.observe\(container\);/);
  assert.match(chatWindow, /const next = `\$\{Math\.max\(0, border - content\)\}px`;/);
  assert.match(chatWindow, /root\.style\.setProperty\("--chat-scrollbar", next\);/);
  assert.match(chatWindow, /root\.style\.removeProperty\("--chat-scrollbar"\);/);

  // The composer's right padding is the transcript's whole right side: its
  // padding, the minimap on a desktop, and the gutter. Without the gutter its
  // column sat half a scrollbar right of the transcript's, or a whole one past
  // its right edge once the window is narrower than the column's max width.
  const padding = chatInput.match(/paddingRight: compact \? 0 : `calc\((\d+)px \+ var\(--chat-rail-width, 0px\) \+ var\(--chat-scrollbar, 0px\)\)`/);
  assert.ok(padding, "the composer accounts for both the optional rail and the scrollbar");
  assert.equal(Number(padding[1]), constant("CHAT_COLUMN_PADDING"));

  // The scroll-to-bottom button centres over the same column.
  assert.match(chatWindow, /right: `calc\(\$\{railWidth\}px \+ var\(--chat-scrollbar, 0px\)\)`,\s*display: "flex",\s*justifyContent: "center",/);
});

test("changing row size leaves the composer's rail and scrollbar padding intact", () => {
  const shell = chatInput.match(/className=\{compact \? undefined : "chat-input-shell"\}\s*style=\{\{([\s\S]*?)\n      \}\}/)[1];
  assert.doesNotMatch(shell, /\bpadding\s*:/, "React reapplying a shorthand resets paddingRight on resize");
  assert.match(shell, /paddingTop: compact \|\| touchRows \? 0 : 8,/);
  assert.match(shell, /paddingBottom: compact \? 0 : touchRows \? 8 : 22,/);
  assert.match(shell, /paddingLeft: compact \? 0 : 16,/);
});

test("a fresh composer and its heading centre on the whole pane, even with the desktop rail enabled", () => {
  assert.match(chatWindow, /const transcriptShown = !loading && !error && !isEmptyNew;/);
  assert.match(chatWindow, /const desktopRail = transcriptShown && !isMobile \? turnRail : undefined;/);
  assert.match(chatWindow, /if \(!transcriptShown \|\| !root \|\| !container/);
  assert.match(chatWindow, /className="new-session-hero"\s+style=\{\{ paddingInline: CHAT_COLUMN_PADDING \}\}/);
});

test("opening a file over an existing transcript hides the rail without shifting the transcript", () => {
  assert.match(chatWindow, /const rail = fileActive \? undefined : desktopRail;/);
  assert.match(chatWindow, /visibility: fileActive \|\| pendingScrollRestore \? "hidden" : undefined/);
});

test("the minimap's rail runs the chat's full height, beside the composer too (#2088)", () => {
  // On the chat's root, not in the transcript's row: it reached only down to
  // the composer, and the room the composer keeps beside it was empty.
  assert.match(chatWindow, /\{rail && !pendingScrollRestore && \(\s*<div style=\{\{ position: "absolute", top: 0, right: 0, bottom: 0, display: "flex", width: railWidth \}\}>\s*<ComponentBoundary[^>]*>\s*<ChatMinimap\s+Rail=\{rail.Rail\}/);
  // An extension's status shelf spans the chat's width up to the active rail.
  assert.match(chatWindow, /marginRight: rail \? railWidth : 0 \}\}>\s*<ExtensionStatusBar/);
});
