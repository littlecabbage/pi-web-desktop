import { useState } from "react";
import type { TerminalTab } from "@web/workspace/tabs/terminal-tab-state";

export function useTerminalTabs() {

  const [terminalTabs, setTerminalTabs] = useState<TerminalTab[]>([]);
  const [terminalsRestored, setTerminalsRestored] = useState(false);

  return { terminalTabs, setTerminalTabs, terminalsRestored, setTerminalsRestored };
}
