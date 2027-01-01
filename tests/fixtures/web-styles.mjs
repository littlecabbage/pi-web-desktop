import { readFileSync } from "node:fs";

/** Follow relative imports in the same order as the web entry. Leave vendor imports to Vite. */
export function readStyles(url) {
  return readFileSync(url, "utf8").replace(/^@import "([.][^"]+)";/gm, (_, child) =>
    readStyles(new URL(child, url)),
  );
}
