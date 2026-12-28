import { terminalWidth } from "@/lib/ansi";
import type { Machine } from "./machines";

let graphemeSegmenter: Intl.Segmenter | null | undefined;
function graphemes(text: string): string[] {
  if (graphemeSegmenter === undefined) {
    graphemeSegmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
  }
  if (!graphemeSegmenter) return Array.from(text);
  return Array.from(graphemeSegmenter.segment(text), ({ segment }) => segment);
}

const CONTROL_RE = /[\p{Cc}\p{Bidi_Control}\p{Zl}\p{Zp}]/u;

/** A hand-filled alias fits the sidebar: non-empty, no control characters, at most 6 cells. */
export function validAlias(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (CONTROL_RE.test(trimmed)) return false;
  const width = terminalWidth(trimmed);
  return width > 0 && width <= 6;
}

export function machineLabel(item: Machine): string {
  const alias = item.alias?.trim();
  const text = (validAlias(alias) ? alias : item.name).trim();
  if (terminalWidth(text) <= 6) return text;
  return "…" + graphemes(text).slice(-2).join("");
}

function key(value: string): string {
  return value.trim().normalize("NFC").toLowerCase();
}

function conflicts(label: string, others: readonly Machine[], localName: string): string | null {
  const target = key(label);
  if (!target) return null;
  if (key(localName) === target) return localName;
  for (const other of others) {
    if (key(machineLabel(other)) === target) return other.name.trim() || other.name;
  }
  return null;
}

export type AliasIssue =
  | { kind: "invalid" }
  | { kind: "duplicate" | "collision"; name: string };

export function aliasIssue(draft: Machine, others: readonly Machine[], localName: string): AliasIssue | null {
  const alias = draft.alias?.trim() ?? "";
  if (alias) {
    if (!validAlias(alias)) return { kind: "invalid" };
    const name = conflicts(alias, others, localName);
    return name ? { kind: "duplicate", name } : null;
  }
  const name = conflicts(machineLabel({ ...draft, alias: undefined }), others, localName);
  return name ? { kind: "collision", name } : null;
}
