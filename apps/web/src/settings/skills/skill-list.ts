import type { SkillInfo as Skill, SkillsResponse, SkillToggleResult } from "@pi-web-desktop/contracts/api-types";
import { displayPathWithin } from "@pi-web-desktop/component-sdk/display-path";
import { parseFrontmatter } from "@web/content/markdown/frontmatter";
import { itemsToSwitch } from "../settings-ui-helpers";
import type { Translate } from "@pi-web-desktop/i18n/types";

type SkillScope = "global" | "project" | "path";
export function sourceLabel(skill: Skill): SkillScope {
  const src = skill.sourceInfo?.source;
  const scope = skill.sourceInfo?.scope;
  if (scope === "user" || src === "user") return "global";
  if (scope === "project" || src === "project") return "project";
  return "path";
}

export function scopeLabel(scope: SkillScope, t: Translate): string {
  if (scope === "project") return t("skills.scope.project");
  if (scope === "global") return t("skills.scope.global");
  return t("skills.scope.path");
}

export function orderSkillsByDormancy<
  T extends Pick<Skill, "disableModelInvocation">,
>(skills: T[]): T[] {
  return [
    ...skills.filter((skill) => !skill.disableModelInvocation),
    ...skills.filter((skill) => skill.disableModelInvocation),
  ];
}

/**
 * The skills a group switch would change: those of the group not already in
 * the requested state.
 */
export function skillsToSwitch<
  T extends Pick<Skill, "disableModelInvocation">,
>(skills: T[], enabled: boolean): T[] {
  return itemsToSwitch(skills, enabled, (skill) => !skill.disableModelInvocation);
}

/** Applies a bulk toggle's results; a skill whose file reported an error keeps its state. */
export function applySkillToggleResults<
  T extends Pick<Skill, "filePath" | "disableModelInvocation">,
>(skills: T[], results: SkillToggleResult[], disableModelInvocation: boolean): T[] {
  const changed = new Set(results.filter((result) => !result.error).map((result) => result.filePath));
  return skills.map((skill) =>
    changed.has(skill.filePath) ? { ...skill, disableModelInvocation } : skill,
  );
}

/** What a refused toggle shows: a read-only file in the page's language, any other refusal as the route words it. */
export function skillToggleError(result: Pick<SkillToggleResult, "error" | "code">, t: Translate): string | undefined {
  return result.code === "read_only" ? t("skills.readOnly") : result.error;
}

/**
 * One line of the footer's diagnostics, worded as the Plugins panel words its
 * own. A name collision's `path` is the file pi skipped, with nothing wrong in
 * it, so that line names both copies: the one kept and the one skipped.
 */
export function skillDiagnosticText(
  { type, message, path, collision }: SkillsResponse["diagnostics"][number],
  cwd: string,
  t: Translate,
): string {
  if (collision) {
    return t("skills.nameCollision", {
      name: collision.name,
      kept: displayPathWithin(collision.winnerPath, cwd),
      skipped: displayPathWithin(collision.loserPath, cwd),
    });
  }
  return `${type}: ${path ? `${displayPathWithin(path, cwd)}: ` : ""}${message}`;
}

export function updateKey(skill: Skill): string | null {
  return skill.install
    ? `${skill.install.scope}\0${skill.install.package}`
    : null;
}

export function shortVersion(version: string | undefined, unknown: string): string {
  return version ? version.slice(0, 8) : unknown;
}

/**
 * The Markdown under a skill's frontmatter. Given the skill's name, a first
 * heading that only repeats it is dropped: the pane already shows the name.
 */
export function skillInstructionsBody(content: string, name?: string): string {
  const body = parseFrontmatter(content).rest.trim();
  if (!name) return body;
  const firstLine = body.match(/^#{1,6}[ \t]+(.*?)[ \t]*#*[ \t]*(?:\r?\n|$)/);
  if (!firstLine || firstLine[1].trim().toLowerCase() !== name.trim().toLowerCase()) return body;
  return body.slice(firstLine[0].length).trim();
}

/**
 * A link in a skill document: a path in the skill folder, from the linking
 * document's folder as pi resolves a skill's relative paths, and a heading.
 * An absolute path or a `..` past the folder stays, for the route to refuse.
 */
export function resolveSkillLink(href: string, fromDocument: string): { document: string; anchor: string } {
  const hash = href.indexOf("#");
  const [linkPath, anchor] = [hash < 0 ? href : href.slice(0, hash), hash < 0 ? "" : href.slice(hash + 1)]
    .map((part) => { try { return decodeURIComponent(part); } catch { return part; } });
  if (!linkPath) return { document: fromDocument, anchor };
  if (linkPath.startsWith("/")) return { document: linkPath, anchor };
  const parts = fromDocument.split("/").slice(0, -1);
  for (const part of linkPath.split("/")) {
    if (part === ".." && parts.length && parts[parts.length - 1] !== "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return { document: parts.join("/"), anchor };
}
