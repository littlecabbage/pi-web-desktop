export const DOT_SIZE = 6;
export const DOT_SIZE_HOVERED = 8;
export const DOT_PITCH = 14;
export const RAIL_TOP_PADDING = 16;
export const RAIL_BOTTOM_PADDING = 48; // Clears the 30px LockToggle + 6px inset + breathing room.
export const CARD_TITLE_CENTER_OFFSET = 21; // 12px padding-top + half of 18px line-height.
export const CARD_VIEWPORT_MARGIN = 12;
export const DEFAULT_SNIPPET_MAX_CHARS = 240;

export interface DotLayout {
  tops: number[];
  pitch: number;
  fillsHeight: boolean;
  startY: number;
}

/**
 * Computes vertical dot positions (center Y in px) for the turn rail.
 * Keeps a compact 14px pitch and centers the stack vertically while it fits;
 * compresses evenly once the conversation outgrows the available height.
 */
export function computeDotLayout(
  count: number,
  containerHeight: number,
  topPadding: number = RAIL_TOP_PADDING,
  bottomPadding: number = RAIL_BOTTOM_PADDING,
): DotLayout {
  if (count <= 0) {
    return { tops: [], pitch: DOT_PITCH, fillsHeight: false, startY: topPadding };
  }
  const height = Math.max(1, containerHeight);
  const usableHeight = Math.max(0, height - topPadding - bottomPadding);
  if (count === 1) {
    const centerY = topPadding + usableHeight / 2;
    return { tops: [centerY], pitch: DOT_PITCH, fillsHeight: false, startY: centerY };
  }
  const naturalSpan = (count - 1) * DOT_PITCH;
  if (naturalSpan <= usableHeight) {
    const startY = topPadding + (usableHeight - naturalSpan) / 2;
    return {
      tops: Array.from({ length: count }, (_, index) => startY + index * DOT_PITCH),
      pitch: DOT_PITCH,
      fillsHeight: false,
      startY,
    };
  }
  const pitch = usableHeight / (count - 1);
  return {
    tops: Array.from({ length: count }, (_, index) => topPadding + index * pitch),
    pitch,
    fillsHeight: true,
    startY: topPadding,
  };
}

/**
 * Resolves the dot index nearest to pointerY inside the rail.
 * Returns null if the pointer sits well outside the dot stack so empty space
 * beside the composer does not pop a preview unexpectedly.
 */
export function findNearestDotIndex(
  pointerY: number,
  layout: DotLayout,
): number | null {
  const { tops, pitch } = layout;
  if (tops.length === 0) return null;
  if (tops.length === 1) {
    return Math.abs(pointerY - tops[0]) <= 22 ? 0 : null;
  }
  const firstY = tops[0];
  const lastY = tops[tops.length - 1];
  const edgeSlack = Math.max(16, pitch / 2);
  if (pointerY < firstY - edgeSlack || pointerY > lastY + edgeSlack) return null;
  const rawIndex = pitch > 0 ? Math.round((pointerY - firstY) / pitch) : 0;
  return Math.max(0, Math.min(tops.length - 1, rawIndex));
}

/**
 * Aligns the floating card's title row with the hovered dot while keeping
 * the card fully inside the rail's vertical bounds.
 */
export function computeCardTop(
  dotY: number,
  cardHeight: number,
  containerHeight: number,
  margin: number = CARD_VIEWPORT_MARGIN,
): number {
  const idealTop = dotY - CARD_TITLE_CENTER_OFFSET;
  const maxTop = Math.max(margin, containerHeight - cardHeight - margin);
  return Math.max(margin, Math.min(maxTop, idealTop));
}

/**
 * Converts assistant Markdown into a compact single-paragraph plain snippet
 * suitable for the 3-line hover preview card.
 */
export function extractPlainSnippet(
  markdown: string,
  maxChars: number = DEFAULT_SNIPPET_MAX_CHARS,
): string {
  if (!markdown) return "";

  const withoutComments = markdown.replace(/<!--[\s\S]*?-->/g, " ");
  const withoutFences = withoutComments.replace(/```[^\n]*\n([\s\S]*?)```/g, " ");
  const cleaned = cleanInlineMarkdown(withoutFences);
  if (cleaned) return truncateSnippet(cleaned, maxChars);

  // Fallback for code-only replies: show the first non-empty code line.
  const codeMatch = withoutComments.match(/```[^\n]*\n([\s\S]*?)```/);
  if (codeMatch?.[1]) {
    const firstLine = codeMatch[1]
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);
    if (firstLine) return truncateSnippet(firstLine, maxChars);
  }
  return "";
}

function cleanInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/^\s*([-*_])\1{2,}\s*$/gm, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/~~([^~]+)~~/g, "$1")
    .replace(/\|/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function truncateSnippet(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars).trimEnd()}…`;
}

/**
 * Formats a message epoch timestamp for the preview card footer (e.g. "4:36 PM").
 * Returns an empty string when no valid timestamp is present.
 */
export function formatTurnTime(timestamp?: number, locale?: string): string {
  if (typeof timestamp !== "number" || !Number.isFinite(timestamp) || timestamp <= 0) {
    return "";
  }
  try {
    return new Intl.DateTimeFormat(locale, {
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(timestamp));
  } catch {
    return "";
  }
}
