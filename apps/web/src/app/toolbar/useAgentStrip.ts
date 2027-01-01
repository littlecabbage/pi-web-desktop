import { useState, useCallback, useRef, useMemo } from "react";
import { getAgentStripMembers, getAgentsBadge } from "@pi-web-desktop/contracts/session-family";
import { focusIfLost } from "@web/platform/stacked-dialog";
import { loadAgentStripLocked, saveAgentStripLocked } from "@web/chat/side-chat/agent-strip-lock";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";

export function useAgentStrip(
  initialization: ReturnType<typeof useAppInitialization>,
  selection: ReturnType<typeof useSessionSelection>,
) {
  const { translate } = initialization;
  const { selectedSession, activeSessionFamily, runningSessionIds } = selection;

  const agentsBadge = activeSessionFamily ? getAgentsBadge(activeSessionFamily.subagents, runningSessionIds) : null;
  const agentsButtonLabel = agentsBadge?.running
    ? translate("agentSwitcher.titleRunning", { count: agentsBadge.count })
    : translate("agentSwitcher.title");
  // A subagent or side chat in the main chat gets the Agents strip under the toolbar (#1658).
  // It shows whenever the full switcher is closed, so the Agents button swaps the two there.
  // On the main agent only while this browser has it locked (the strip's own padlock);
  // otherwise the button opens and closes the switcher there as before.
  const [agentStripLocked, setAgentStripLocked] = useState(loadAgentStripLocked);
  const agentStripMembers = useMemo(
    () => getAgentStripMembers(activeSessionFamily, selectedSession?.id, agentStripLocked),
    [activeSessionFamily, selectedSession?.id, agentStripLocked],
  );
  // The Agents button on screen (one of its places at a time): focus goes back to it when the
  // switcher closes on a pick or the strip leaves under the keyboard.
  const agentsButtonRef = useRef<HTMLButtonElement | null>(null);
  const handleToggleAgentStripLock = useCallback(() => {
    const next = !agentStripLocked;
    setAgentStripLocked(next);
    saveAgentStripLocked(next);
    // Unlocked on the main agent, the strip and its padlock leave the page.
    if (!next) requestAnimationFrame(() => focusIfLost(document, agentsButtonRef.current));
  }, [agentStripLocked]);

  return {
    agentsBadge, agentsButtonLabel, agentsButtonRef, agentStripLocked, agentStripMembers,
    handleToggleAgentStripLock,
  };
}
