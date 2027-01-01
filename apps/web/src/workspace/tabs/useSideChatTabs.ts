import { useState, useRef } from "react";

export function useSideChatTabs() {

  // Subagent tabs remain open within a project; side tabs follow their main session.
  const [agentTabs, setAgentTabs] = useState<{ sessionId: string; label: string; side?: boolean }[]>([]);
  const sideTabOwnerRef = useRef<string | null>(null);
  const sideTabsReadyRef = useRef(false);
  const sideTabsSavedOnWorkspaceSwitchRef = useRef(false);

  return { agentTabs, setAgentTabs, sideTabOwnerRef, sideTabsReadyRef, sideTabsSavedOnWorkspaceSwitchRef };
}
