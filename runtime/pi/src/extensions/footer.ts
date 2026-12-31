import { getPackageDir } from "@earendil-works/pi-coding-agent";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** The part of the SDK's `FooterDataProvider` a footer reads the git branch through. */
export interface GitBranchSource {
  getGitBranch(): string | null;
  onBranchChange(callback: () => void): () => void;
  dispose(): void;
}

// pi's TUI resolves and watches the branch (worktrees, reftables, a detached HEAD) in a class the
// SDK package does not export. It is loaded from the SDK's own file, as the palette theme is; if
// an upgrade moves it, a footer simply sees no branch. `lib/extension-frame.test.mjs` pins it.
export const FOOTER_DATA_MODULE = "dist/core/footer-data-provider.js";

type GitBranchSourceClass = new (cwd: string) => GitBranchSource;

/** The SDK's class once its file is read: `null` when it cannot be, `undefined` before. */
let gitBranchSourceClass: GitBranchSourceClass | null | undefined;
let gitBranchSourceClassLoad: Promise<void> | undefined;

/**
 * Reads the SDK's class, once per process. `startRpcSession()` awaits this before it makes a
 * wrapper (a subagent's wrapper is made by a session started that way): pi's TUI hands a
 * footer's factory a `footerData` whose branch reads at once, and a factory may read it right
 * there and only listen for changes after. Awaiting it where the extensions are bound would
 * put a turn of the event loop before `session_start`, which a child's first prompt relies on.
 */
export function prepareGitBranchSource(): Promise<void> {
  gitBranchSourceClassLoad ??= (async () => {
    try {
      const path = join(getPackageDir(), FOOTER_DATA_MODULE);
      // Loaded from the SDK's own file at runtime, never bundled.
      const loaded = await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ pathToFileURL(path).href) as {
        FooterDataProvider?: GitBranchSourceClass;
      };
      if (typeof loaded.FooterDataProvider !== "function") throw new Error(`${path} has no FooterDataProvider`);
      gitBranchSourceClass = loaded.FooterDataProvider;
    } catch (error) {
      gitBranchSourceClass = null;
      console.warn(`[pi-web] Extension footers get no git branch: ${error instanceof Error ? error.message : String(error)}`);
    }
  })();
  return gitBranchSourceClassLoad;
}

/** Whether `prepareGitBranchSource()` has finished, with or without a class. */
export function gitBranchSourceReady(): boolean {
  return gitBranchSourceClass !== undefined;
}

/**
 * A watcher of `cwd`'s git branch; `null` when the SDK's class cannot be loaded, or is not
 * loaded yet (`prepareGitBranchSource()`).
 */
export function createGitBranchSource(cwd: string): GitBranchSource | null {
  if (!gitBranchSourceClass) return null;
  try {
    return new gitBranchSourceClass(cwd);
  } catch (error) {
    console.warn(`[pi-web] No git branch for extension footers in ${cwd}: ${error instanceof Error ? error.message : String(error)}`);
    return null;
  }
}
