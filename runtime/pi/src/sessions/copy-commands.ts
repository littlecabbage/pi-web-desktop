import { SessionManager } from "@earendil-works/pi-coding-agent";
import { existsSync } from "fs";
import { dirname } from "path";
import { refusal } from "@pi-web-desktop/contracts/errors";
import { writeUnflushedSession } from "./write.ts";
import { cacheSessionPath, invalidateSessionListCache } from "./session-reader.ts";
import type { AgentSessionLike } from "../tools/pi-types.ts";
import { hasSideMetadata } from "./side.ts";

// pi writes a session file at the first user message, so a session with no
// conversation on disk has nothing to copy from yet.
const UNSAVED_SESSION_FORK_ERROR =
  "This session has not been saved yet. Send a message before forking it.";

interface CopySource {
  isShellRunning(): boolean;
  isSessionRunningForReplacement(): boolean;
  renewExtensionUiStop(): AbortSignal;
  waitForExtensionsBound(): Promise<void>;
  withSessionReplacement<T>(kind: "fork" | "clone", operation: () => Promise<T>): Promise<T>;
  shutdownAfterSessionReplacement(kind: "fork" | "clone"): Promise<void>;
}

// The source owns admission and disposal. Extension vetoes run before taking
// the replacement lock and can themselves open a dialog or be interrupted.
export class SessionCopyCommands {
  constructor(private readonly inner: AgentSessionLike, private readonly source: CopySource) {}

  /** A copy of a side chat would be read as one, or show its parent's history as a new session. */
  private refuseForkOfSideChat(): void {
    if (hasSideMetadata(this.inner.sessionManager.getEntries())) {
      throw refusal("A side chat cannot be forked", 409);
    }
  }

  /** `fork` (a user message's New session): copies the branch up to that message into a new session. */
  async runFork(command: Record<string, unknown>): Promise<unknown> {
    if (this.source.isShellRunning()) {
      throw refusal("Cannot fork while a shell command is running", 409);
    }
    this.refuseForkOfSideChat();
    const entryId = command.entryId as string;
    // pi's fork asks `session_before_fork` handlers first: one may cancel it, or
    // ask (a dialog in the page) whether to restore the code to that point. Not
    // under the copy's lock below: a dialog waits on the user, and Stop or a steer
    // for a running source must still go through meanwhile.
    if (this.inner.sessionManager.getEntry(entryId) && await this.forkCancelledByExtension(entryId, "before")) {
      return { cancelled: true };
    }
    if (this.source.isShellRunning()) {
      throw refusal("Cannot fork while a shell command is running", 409);
    }
    // Forking copies finished entries from disk into a new file and never
    // touches this AgentSession, so a running source keeps its run. Only an
    // idle source is shut down, because the browser moves to the child.
    const keepSource = this.source.isSessionRunningForReplacement();
    return this.source.withSessionReplacement("fork", async () => {
      const sessionManager = this.inner.sessionManager;
      const currentSessionFile = this.inner.sessionFile;

      if (!sessionManager.isPersisted()) return { cancelled: true };
      if (!currentSessionFile) throw new Error("Persisted session is missing a session file");

      const entry = sessionManager.getEntry(entryId);
      if (!entry) throw refusal("Invalid entry ID for forking", 400);

      // Beside the source, as the sidebar's Fork (`runtime/pi/src/sessions/session-fork.ts`).
      const sessionDir = dirname(currentSessionFile);
      let newSessionFile: string;
      let forkedManager: SessionManager;

      if (!entry.parentId) {
        // Fork before the first message: create an empty session linked to this one
        forkedManager = SessionManager.create(sessionManager.getCwd(), sessionDir, {
          parentSession: currentSessionFile,
        });
        newSessionFile = forkedManager.getSessionFile() as string;
      } else {
        // Fork after some history: copy path up to (but not including) the fork point
        if (!existsSync(currentSessionFile)) throw refusal(UNSAVED_SESSION_FORK_ERROR, 409);
        forkedManager = SessionManager.open(currentSessionFile, sessionDir);
        const forkedPath = forkedManager.createBranchedSession(entry.parentId);
        if (!forkedPath) throw new Error("Failed to create forked session");
        newSessionFile = forkedPath;
      }

      if (!existsSync(newSessionFile) && !writeUnflushedSession(forkedManager, newSessionFile)) {
        throw new Error("Forked session is missing a session header");
      }

      const newSessionId = forkedManager.getSessionId();
      cacheSessionPath(newSessionId, newSessionFile);
      invalidateSessionListCache();
      if (!keepSource) await this.source.shutdownAfterSessionReplacement("fork");
      return { cancelled: false, newSessionId };
    });
  }

  /** `fork_branch`: copies the branch up to an entry into a new session, leaving this one as it is. */
  async runForkBranch(command: Record<string, unknown>): Promise<unknown> {
    if (this.source.isShellRunning()) {
      throw refusal("Cannot fork while a shell command is running", 409);
    }
    this.refuseForkOfSideChat();
    const entryId = command.entryId as string;
    const sessionManager = this.inner.sessionManager;
    const currentSessionFile = this.inner.sessionFile;
    if (!sessionManager.isPersisted()) return { cancelled: true };
    if (!currentSessionFile) throw new Error("Persisted session is missing a session file");
    if (!sessionManager.getEntry(entryId)) throw refusal("Invalid entry ID for forking", 400);
    if (!existsSync(currentSessionFile)) throw refusal(UNSAVED_SESSION_FORK_ERROR, 409);

    const sessionDir = dirname(currentSessionFile);
    const sourceManager = SessionManager.open(currentSessionFile, sessionDir);
    const forkedPath = sourceManager.createBranchedSession(entryId);
    if (!forkedPath) throw new Error("Failed to create forked session");

    // The manager that wrote the copy is on it now; opening the file again would parse all of it for the id.
    const newSessionId = sourceManager.getSessionId();
    cacheSessionPath(newSessionId, forkedPath);
    invalidateSessionListCache();
    return { cancelled: false, newSessionId };
  }

  /** `clone` (`/clone`): copies the current branch into a new session and leaves this one. */
  async runClone(command: Record<string, unknown>): Promise<unknown> {
    if (this.source.isSessionRunningForReplacement()) {
      throw refusal("Cannot clone while the session is running", 409);
    }
    this.refuseForkOfSideChat();
    const sessionManager = this.inner.sessionManager;
    const currentSessionFile = this.inner.sessionFile;
    const leafId = typeof command.leafId === "string" ? command.leafId : sessionManager.getLeafId();
    const branchHasAssistant = leafId && sessionManager.getBranch(leafId).some(
      (entry) => entry.type === "message" && entry.message.role === "assistant",
    );

    if (!sessionManager.isPersisted() || !leafId || !branchHasAssistant) return { cancelled: true };
    if (!currentSessionFile || !existsSync(currentSessionFile)) return { cancelled: true };

    // pi's /clone asks the fork's handlers too, at the leaf (`position: "at"`), and
    // likewise outside the copy's lock. `byExtension` tells the composer this refusal
    // from the one above, which it reports as an empty or unsaved session.
    if (await this.forkCancelledByExtension(leafId, "at")) return { cancelled: true, byExtension: true };
    if (this.source.isSessionRunningForReplacement()) {
      throw refusal("Cannot clone while the session is running", 409);
    }

    return this.source.withSessionReplacement("clone", async () => {
      const sessionDir = dirname(currentSessionFile);
      const sourceManager = SessionManager.open(currentSessionFile, sessionDir);
      const clonedPath = sourceManager.createBranchedSession(leafId);
      if (!clonedPath || !existsSync(clonedPath)) throw new Error("Failed to clone current session branch");

      // As fork_branch: the manager that wrote the copy knows its id.
      const newSessionId = sourceManager.getSessionId();
      cacheSessionPath(newSessionId, clonedPath);
      invalidateSessionListCache();
      await this.source.shutdownAfterSessionReplacement("clone");
      return { cancelled: false, newSessionId };
    });
  }

  /** `reload` (`/reload`): reloads the session's resources and extensions. */
  /**
   * As AgentSessionRuntime.emitBeforeFork(): only when a handler listens, and true on `{ cancel: true }`.
   * A Stop while it runs counts as a cancel: it closes the handler's dialog, which pi's TUI answers
   * with `undefined` and a guard reads as no.
   */
  private async forkCancelledByExtension(entryId: string, position: "before" | "at"): Promise<boolean> {
    const stopSignal = this.source.renewExtensionUiStop();
    // Bound first, as pi forks only a bound session: before that a handler sees no UI
    // (`ctx.hasUI` false) and takes its non-interactive branch. A binding that failed
    // leaves no handler to ask; the copy goes on.
    try {
      await this.source.waitForExtensionsBound();
    } catch {
      return false;
    }
    const runner = this.inner.extensionRunner;
    if (!runner.emit || !runner.hasHandlers?.("session_before_fork")) return false;
    const result = await runner.emit({ type: "session_before_fork", entryId, position });
    return (result as { cancel?: unknown } | undefined)?.cancel === true || stopSignal.aborted;
  }
}
