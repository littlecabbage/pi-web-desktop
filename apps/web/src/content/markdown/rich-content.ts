import type { Element as HastElement, Root as HastRoot, RootContent as HastContent } from "hast";
import type RehypeKatex from "rehype-katex";
import type RehypeRaw from "rehype-raw";

type RenderMath = ReturnType<typeof RehypeKatex>;

let renderMath: RenderMath | null = null;
let loading: Promise<void> | null = null;

/** Loads KaTeX once; a failed chunk load may be retried. */
export function loadKatex(): Promise<void> {
  loading ??= import("rehype-katex").then(
    (katex) => {
      // The plugin sets `throwOnError` itself: a formula KaTeX rejects shows as its error text.
      renderMath = katex.default({ strict: false });
    },
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

// The classes rehype-katex renders: remark-math's two, and a ```math fence's.
const MATH_CLASSES = ["language-math", "math-display", "math-inline"];

function isMath(element: HastElement): boolean {
  const classes = element.properties.className;
  return Array.isArray(classes) && MATH_CLASSES.some((name) => classes.includes(name));
}

/** Puts each formula's LaTeX in its place as plain text; false when the tree has none. */
function showMathSource(parent: HastRoot | HastElement): boolean {
  let found = false;
  parent.children.forEach((child, index) => {
    if (child.type !== "element") return;
    const only = child.tagName === "pre" && child.children.length === 1 ? child.children[0] : null;
    const math = only?.type === "element" && isMath(only) ? only : isMath(child) ? child : null;
    if (!math) {
      found = showMathSource(child) || found;
      return;
    }
    found = true;
    parent.children[index] = { type: "element", tagName: "span", properties: { dir: "ltr" }, children: math.children };
  });
  return found;
}

/** rehype-katex, once it is loaded. */
export function rehypeMath({ onLoaded }: { onLoaded?: () => void } = {}) {
  return (tree: HastRoot, file: Parameters<RenderMath>[1]): void => {
    if (renderMath) {
      renderMath(tree, file);
      return;
    }
    if (!showMathSource(tree)) return;
    loadKatex().then(onLoaded, () => { /* Stays LaTeX; the next render with a formula retries. */ });
  };
}

// The HTML parser (parse5) is a twelfth of the page's JavaScript and few replies hold HTML, so it
// loads as KaTeX does. Markdown without any has nothing to parse and skips it for good.
type ParseHtml = ReturnType<typeof RehypeRaw>;

let parseHtml: ParseHtml | null = null;
let loadingHtmlParser: Promise<void> | null = null;

/** Loads the HTML parser once; a failed chunk load may be retried. */
export function loadHtmlParser(): Promise<void> {
  loadingHtmlParser ??= import("rehype-raw").then(
    (raw) => {
      parseHtml = raw.default();
    },
    (error: unknown) => {
      loadingHtmlParser = null;
      throw error;
    },
  );
  return loadingHtmlParser;
}

type RawNode = { type: "raw"; value: string };

/** Calls `visit` for each raw HTML node until it returns true. */
function someRawHtml(parent: HastRoot | HastElement, visit: (node: RawNode, siblings: HastContent[], index: number) => boolean): boolean {
  return parent.children.some((child, index) => {
    const node = child as HastContent | RawNode;
    if (node.type === "raw") return visit(node, parent.children as HastContent[], index);
    return node.type === "element" && someRawHtml(node, visit);
  });
}

/**
 * hast-util-raw 9.1.1+ drops the blank line a fence starts with: parse5 skips a newline right after
 * `<pre>`, and there `<code>` does not end that (syntax-tree/hast-util-raw#34). A comment does, and
 * the sanitizer that follows removes it.
 */
function keepLeadingBlankLines(parent: HastRoot | HastElement): void {
  for (const child of parent.children) {
    if (child.type !== "element") continue;
    const code = child.tagName === "pre" ? child.children[0] : undefined;
    if (code?.type !== "element") {
      keepLeadingBlankLines(child);
      continue;
    }
    const text = code.children[0];
    if (text?.type === "text" && text.value.startsWith("\n")) code.children.unshift({ type: "comment", value: "" });
  }
}

/** rehype-raw, once it is loaded; until then the HTML shows as written. */
export function rehypeRawHtml({ onLoaded }: { onLoaded?: () => void } = {}) {
  return (tree: HastRoot, file: Parameters<ParseHtml>[1]): HastRoot | undefined => {
    if (!someRawHtml(tree, () => true)) return undefined;
    if (parseHtml) {
      keepLeadingBlankLines(tree);
      return parseHtml(tree, file) as HastRoot;
    }
    someRawHtml(tree, ({ value }, siblings, index) => {
      siblings[index] = { type: "text", value };
      return false;
    });
    loadHtmlParser().then(onLoaded, () => { /* Stays as written; the next render with HTML retries. */ });
    return undefined;
  };
}
