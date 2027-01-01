import { useState, useRef } from "react";

export function useWorkspaceTabs() {

  const [activeCwd, setActiveCwd] = useState<string | null>(null);
  const activeProjectKeyRef = useRef<string | null>(null);
  const [panelTabOrder, setPanelTabOrder] = useState<string[]>([]);

  return { panelTabOrder, setPanelTabOrder, activeProjectKeyRef, activeCwd, setActiveCwd };
}
