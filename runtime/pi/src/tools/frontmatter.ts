import { load as parseYaml } from "js-yaml";
import { readFrontmatter } from "@pi-web-desktop/contracts/frontmatter";

export function parseFrontmatter(markdown: string) {
  return readFrontmatter(markdown, parseYaml);
}
