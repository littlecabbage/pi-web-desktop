import { createSessionForks } from "./fork.ts";
import { scanSessionFileInfo } from "@pi-web-desktop/core/sessions/scanner";
import { forkSessionName, sessionDisplayTitle } from "@pi-web-desktop/session-content/session-fork-name";
import { readSubagentRun } from "../tools/subagents.ts";
import { createSessionToolSelectionEntry, readSessionToolSelection } from "../tools/session-tool-selection.ts";

export { SessionForkError, type SessionForkRefusal } from "./fork.ts";

export const { createSideSession, forkSessionBranch, forkSessionIntoCwd } = createSessionForks({
  forkSessionName, readSubagentRun, readSessionToolSelection, createSessionToolSelectionEntry,
});

/** The session list's first message for a session with no user text (scanSessionFileInfo()). */
const NO_USER_TEXT = "(no messages)";

/**
 * The title the sidebar shows for the source, read as the session list reads
 * its row: the newest `session_info` name in the file, else its first user
 * message. Null when the source has neither (shell-only, or only images from
 * its user): the list's "(no messages)" placeholder is no title to keep, and
 * the copy is left unnamed, to take its first real message as pi's `/clone`
 * would. Undefined when the file cannot be read (not written yet) or the
 * title is blank.
 */
export async function readForkSourceTitle(sourcePath: string): Promise<string | null | undefined> {
  const scanned = await scanSessionFileInfo(sourcePath);
  if (!scanned) return undefined;
  if (!scanned.name && scanned.firstMessage === NO_USER_TEXT) return null;
  return sessionDisplayTitle(scanned).trim() || undefined;
}
