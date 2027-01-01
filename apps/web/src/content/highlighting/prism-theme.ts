import type { CSSProperties } from "react";
import vs from "react-syntax-highlighter/dist/esm/styles/prism/vs";
import vscDarkPlus from "react-syntax-highlighter/dist/esm/styles/prism/vsc-dark-plus";

type PrismTheme = Record<string, CSSProperties>;

// Prism's light theme colors <pre> with backgroundColor, its dark theme with
// the background shorthand. Dropping the shorthand stops React from warning or
// wiping the background across theme switches (#1060).
const darkBase: PrismTheme = {
  ...vscDarkPlus,
  'pre[class*="language-"]': {
    ...vscDarkPlus['pre[class*="language-"]'],
    color: "var(--text)",
    textShadow: "none",
  },
  'code[class*="language-"]': {
    ...vscDarkPlus['code[class*="language-"]'],
    color: "var(--text)",
    textShadow: "none",
  },
  comment: { color: "var(--text-dim)", fontStyle: "normal" },
  prolog: { color: "var(--text-dim)", fontStyle: "normal" },
  doctype: { color: "var(--text-dim)", fontStyle: "normal" },
  cdata: { color: "var(--text-dim)", fontStyle: "normal" },
  punctuation: { color: "var(--text-muted)" },
  operator: { color: "var(--text-muted)" },
  "template-punctuation": { color: "var(--text-muted)" },
};
delete darkBase['pre[class*="language-"]'].background;

// Calm, high-contrast light syntax palette aligned with app theme ink/muted/dim
// tokens (replaces legacy VS defaults like #0000ff, #ff0000, #36acaa and
// forced italic comments that slant CJK glyphs awkwardly).
const lightBase: PrismTheme = {
  ...vs,
  'pre[class*="language-"]': {
    ...vs['pre[class*="language-"]'],
    color: "var(--text)",
    textShadow: "none",
  },
  'code[class*="language-"]': {
    ...vs['code[class*="language-"]'],
    color: "var(--text)",
    textShadow: "none",
  },
  comment: { color: "var(--text-dim)", fontStyle: "normal" },
  prolog: { color: "var(--text-dim)", fontStyle: "normal" },
  doctype: { color: "var(--text-dim)", fontStyle: "normal" },
  cdata: { color: "var(--text-dim)", fontStyle: "normal" },
  punctuation: { color: "var(--text-muted)" },
  operator: { color: "var(--text-muted)" },
  keyword: { color: "#8250df" },
  atrule: { color: "#8250df" },
  string: { color: "#1a7f37" },
  char: { color: "#1a7f37" },
  "attr-value": { color: "#0a3069" },
  url: { color: "#0550ae" },
  number: { color: "#0550ae" },
  boolean: { color: "#0550ae" },
  constant: { color: "#0550ae" },
  symbol: { color: "#0550ae" },
  inserted: { color: "#116329" },
  deleted: { color: "#cf222e" },
  variable: { color: "#953800" },
  function: { color: "#0550ae" },
  "class-name": { color: "#953800" },
  selector: { color: "#116329" },
  tag: { color: "#116329" },
  "attr-name": { color: "#0550ae" },
  property: { color: "#0550ae" },
  regex: { color: "#116329" },
  entity: { color: "#0550ae" },
  important: { color: "#cf222e", fontWeight: 600 },
  '.language-json .token.property': { color: "#0550ae" },
  '.language-json .token.boolean': { color: "#953800" },
  '.language-json .token.number': { color: "#0550ae" },
  'code[class*="language-css"]': { color: "var(--text)" },
  "directive.tag.tag": { color: "#8250df" },
};

export function fileViewerPrismTheme(isDark: boolean): PrismTheme {
  return isDark ? darkBase : lightBase;
}
