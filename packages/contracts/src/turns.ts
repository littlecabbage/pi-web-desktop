type TurnRole = "user" | "assistant" | "toolResult" | "custom" | "bashExecution";

/**
 * pi's TUI renders a custom message only when `display` is set; `display: false`
 * is how an extension keeps a message for the model alone. The chat skips it too.
 */
export function isHiddenCustomMessage(message: { role?: TurnRole; display?: boolean }): boolean {
  return message.role === "custom" && !message.display;
}

/**
 * A user message with no text and no image, which pi's TUI draws nothing for.
 * An extension sends one to start a run with no words of the user's: pi-context-view's
 * `/context` probe, aborted before it reaches the model (#2222).
 */
export function isBlankUserMessage(message: { role?: TurnRole; content?: unknown }): boolean {
  const { content } = message;
  if (message.role !== "user") return false;
  if (typeof content === "string") return content.trim() === "";
  return Array.isArray(content)
    && content.every((block) => block?.type === "text" && String(block.text ?? "").trim() === "");
}

/** A message the chat renders nothing for, though it may open a turn. */
export function isHiddenMessage(message: TurnAnchorMessage): boolean {
  return isHiddenCustomMessage(message) || isBlankUserMessage(message);
}

/** A reply that ended normally with nothing in it: the chat, like pi's TUI, shows no line for it. */
export function isEmptyReply({ role, content, stopReason }: { role?: string; content?: unknown; stopReason?: string }): boolean {
  return role === "assistant" && stopReason === "stop" && Array.isArray(content) && content.length === 0;
}

/**
 * Which of `messages` are a blank user message and the empty reply right after
 * it: a run that said nothing on either side. The chat leaves both out, so they
 * take no turn, no minimap row and no turn number. A blank message the model did
 * answer stays: it opens the answer's turn, hidden.
 */
export function getBlankExchanges(messages: readonly TurnAnchorMessage[]): boolean[] {
  const blank = messages.map(() => false);
  for (let idx = 1; idx < messages.length; idx++) {
    if (isEmptyReply(messages[idx]) && isBlankUserMessage(messages[idx - 1])) blank[idx - 1] = blank[idx] = true;
  }
  return blank;
}

/** The fields turn grouping reads; `stopReason` only on assistant replies. */
export interface TurnAnchorMessage {
  role?: TurnRole;
  content?: unknown;
  customType?: string;
  display?: boolean;
  stopReason?: string;
}

/**
 * The turn anchors that need no context: a user message, the compaction summary,
 * and a background subagent completion, pi-web's own and @tintinweb/pi-subagents'
 * (a follow-up that triggers a turn; pi-web's is steered into a parent's running
 * run, where it opens a turn as a user's steer does). getTurnAnchors() adds the extension
 * messages that started a run of their own, which only the order shows.
 */
export function isMessageGroupAnchor(message: TurnAnchorMessage): boolean {
  return message.role === "user"
    || (message.role === "custom" && !isHiddenCustomMessage(message) && (
      message.customType === "compaction"
      || message.customType === "pi-web:subagent-notification"
      || message.customType === "subagent-notification"
    ));
}

/** A reply its run ended on: a later reply came from a new run. */
function endsRun(message: TurnAnchorMessage | undefined): boolean {
  return message?.role === "assistant" && (message.stopReason === "stop" || message.stopReason === "aborted");
}

function isConversationMessage(message: TurnAnchorMessage): boolean {
  return message.role === "user" || message.role === "assistant" || message.role === "toolResult";
}

/**
 * Which of `messages` start a displayed turn: isMessageGroupAnchor()'s, plus
 * an extension message that started a run after the previous one had ended
 * (`sendMessage(…, { triggerTurn: true })` while idle, or a follow-up). pi
 * records no trigger flag, so the order tells it: a stretch of other messages
 * (custom messages, `!` commands) after a reply that ended its run (stop, or
 * Stop) and before the next reply. A reply cut at the output limit is
 * continued in the same run, and so is one an error ended, so their stretches
 * stay inside the turn. The stretch's last shown custom message is the
 * anchor; without one its last custom message, which shows nothing (`display:
 * false`), so the turn starts at its process details or answer. A `!` command
 * after the last shown message stays above the anchor, which is then the
 * hidden message after it: between a turn's anchor and its answer the chat
 * renders only replies and custom messages, so the command's card would be
 * gone. A stretch holding an anchor of its own is left as it is.
 *
 * `openTail`: a run is under way, so a stretch at the end opens the turn it
 * answers. The server counts turns with the same function (`countTurnsBefore()`).
 */
export function getTurnAnchors(
  messages: readonly TurnAnchorMessage[],
  options: { openTail?: boolean } = {},
): boolean[] {
  const anchors = messages.map(isMessageGroupAnchor);
  for (let start = 0; start < messages.length;) {
    if (isConversationMessage(messages[start])) {
      start += 1;
      continue;
    }
    let end = start + 1;
    while (end < messages.length && !isConversationMessage(messages[end])) end += 1;
    const next = messages[end];
    const answered = next ? next.role === "assistant" : options.openTail === true;
    if (answered && endsRun(messages[start - 1]) && !anchors.slice(start, end).includes(true)) {
      let anchor = -1;
      for (let idx = end - 1; idx >= start; idx--) {
        if (messages[idx].role !== "custom") {
          // A `!` command: a hidden message below it opens the turn, so its card stays shown.
          if (anchor !== -1) break;
          continue;
        }
        if (anchor === -1) anchor = idx;
        if (!isHiddenCustomMessage(messages[idx])) {
          anchor = idx;
          break;
        }
      }
      if (anchor !== -1) anchors[anchor] = true;
    }
    start = end;
  }
  return anchors;
}

/**
 * Whether the chat gives the message a scroll ref, which the minimap reads in
 * the same order: assistant replies and the anchors that show. A hidden anchor
 * renders nothing.
 */
export function hasTurnRef(message: TurnAnchorMessage, isAnchor: boolean): boolean {
  return message.role === "assistant" || (isAnchor && !isHiddenMessage(message));
}
