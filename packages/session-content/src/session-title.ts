import { sessionDisplayTitle } from "@pi-web-desktop/session-content/session-fork-name";
import type { SessionInfo } from "@pi-web-desktop/session-content/types";

/** Code points of a first message kept as a row's title: a name, not a whole message. */
const ROW_TITLE_MAX = 50;

/**
 * A session's display title: its stored name, else its first message (an
 * SDK-expanded <skill> block collapsed back to the /skill:name command the
 * user typed, as MessageView shows it), else its id. The rule is
 * `sessionDisplayTitle()`'s, which the Fork's name starts from; a first message
 * is cut to ROW_TITLE_MAX code points, never through an emoji.
 */
export function sessionRowTitle(session: SessionInfo): string {
  if (session.name) return session.name;
  const title = sessionDisplayTitle(session);
  return Array.from(title).slice(0, ROW_TITLE_MAX).join("");
}
