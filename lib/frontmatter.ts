import { load as parseYaml } from "js-yaml";
export type { FrontmatterResult } from "@pi-web-desktop/contracts/frontmatter";
import { extractFrontmatter, readFrontmatter } from "@pi-web-desktop/contracts/frontmatter";

export function parseFrontmatter(markdown: string) {
  return readFrontmatter(markdown, parseYaml);
}

export interface MarkdownMetadataSplit {
  data: Record<string, unknown> | null;
  /** The Markdown to render: the file less its metadata block, if it has one. */
  body: string;
}

/**
 * A Markdown file's leading `---` block is metadata only when it holds a YAML
 * mapping (or nothing at all). Any other block is the document's own text, a
 * rule over a heading and paragraphs, and renders as written instead of
 * vanishing (#2011).
 */
export function splitMarkdownMetadata(markdown: string): MarkdownMetadataSplit {
  const block = extractFrontmatter(markdown);
  if (!block) return { data: null, body: markdown };
  if (block.yaml.trim() === "") return { data: null, body: block.rest };
  const { data } = parseFrontmatter(markdown);
  return data ? { data, body: block.rest } : { data: null, body: markdown };
}

export function formatFrontmatterValue(value: unknown): string {
  return formatValue(value, new WeakSet<object>());
}

function formatValue(value: unknown, ancestors: WeakSet<object>): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);

  if (Array.isArray(value)) {
    if (ancestors.has(value)) return "[Circular]";
    ancestors.add(value);
    try {
      return value
        .map((item) => formatValue(item, ancestors))
        .filter(Boolean)
        .join(", ");
    } finally {
      ancestors.delete(value);
    }
  }

  if (typeof value === "object") {
    try {
      return JSON.stringify(value) ?? Object.prototype.toString.call(value);
    } catch {
      return Object.prototype.toString.call(value);
    }
  }

  return String(value);
}

export function getFrontmatterTitle(value: unknown): string | null {
  if (typeof value === "string") return value.trim() || null;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return null;
}
