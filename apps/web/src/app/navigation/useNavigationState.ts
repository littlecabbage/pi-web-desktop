import { useState, useCallback, useRef } from "react";
import type { SessionSidebarControl } from "@web/workspace/sidebar/sidebar-types";
import type { NewSessionContextControl } from "@web/workspace/projects/NewSessionContextBar";
import type { ChatScrollPosition } from "@web/chat/transcript/chat-scroll-position";
import type { NewSessionContext, NewSessionMove } from "@web/workspace/projects/new-session-context";
import type { NewSessionChoices } from "@web/sessions/useSessionModels";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";

export function useNavigationState(initialization: ReturnType<typeof useAppInitialization>) {
  const { initialNavigation } = initialization;

  // The temporary id distinguishes consecutive fresh composers in one cwd.
  const [newSessionCwd, setNewSessionCwd] = useState<string | null>(null);
  const [newSessionDraftId, setNewSessionDraftId] = useState("initial");
  const activeNewSessionDraftKeyRef = useRef<string | null>(null);
  // The bar above a fresh composer (NewSessionContextBar): the sidebar reports
  // what it shows and carries out its moves, which remount the composer. Its
  // model and reasoning picks, as it last reported them, go along with the
  // draft to the composer that replaces it, which takes them once.
  const sidebarControlRef = useRef<SessionSidebarControl | null>(null);
  const [sidebarNewSessionContext, setSidebarNewSessionContext] = useState<NewSessionContext | null>(null);
  // The bar's last move until the sidebar reports that cwd (a commit later),
  // so the bar of the new composer shows the target's project, and a worktree
  // it just created, from its first frame.
  const newSessionMoveRef = useRef<NewSessionMove | null>(null);
  const handleSidebarNewSessionContext = useCallback((context: NewSessionContext | null) => {
    if (context && context.cwd === newSessionMoveRef.current?.cwd) newSessionMoveRef.current = null;
    setSidebarNewSessionContext(context);
  }, []);
  const newSessionBarFocusRef = useRef<NewSessionContextControl | null>(null);
  const newSessionChoicesRef = useRef<NewSessionChoices | null>(null);
  const [carriedNewSessionChoices, setCarriedNewSessionChoices] = useState<NewSessionChoices | null>(null);
  const handleNewSessionChoicesChange = useCallback((choices: NewSessionChoices) => {
    newSessionChoicesRef.current = choices;
    setCarriedNewSessionChoices(null);
  }, []);
  const [initialCwdStatus, setInitialCwdStatus] = useState<"idle" | "validating" | "ready" | "error">(
    () => initialNavigation.requestedCwd ? "validating" : "idle",
  );
  const [initialCwdError, setInitialCwdError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [sessionKey, setSessionKey] = useState(0);
  const sessionScrollPositionsRef = useRef(new Map<string, ChatScrollPosition>());
  const handleSessionScrollPositionChange = useCallback((sessionId: string, position: ChatScrollPosition) => {
    sessionScrollPositionsRef.current.set(sessionId, position);
  }, []);
  const [searchTarget, setSearchTarget] = useState<{ sessionId: string; entryId: string; blockIndex?: number } | null>(null);
  const handleSearchTargetHandled = useCallback((target: { sessionId: string; entryId: string }) => {
    setSearchTarget((current) => current === target ? null : current);
  }, []);
  const [explorerRefreshKey, setExplorerRefreshKey] = useState(0);

  return {
    sessionKey, newSessionDraftId, sidebarControlRef, newSessionCwd, setNewSessionCwd, setNewSessionDraftId,
    activeNewSessionDraftKeyRef, setInitialCwdStatus, setInitialCwdError, setSessionKey, newSessionBarFocusRef,
    newSessionChoicesRef, setCarriedNewSessionChoices, setRefreshKey, setSearchTarget, setExplorerRefreshKey,
    newSessionMoveRef, sidebarNewSessionContext, handleSidebarNewSessionContext, refreshKey,
    explorerRefreshKey, carriedNewSessionChoices, handleNewSessionChoicesChange, initialCwdStatus,
    initialCwdError, sessionScrollPositionsRef, handleSessionScrollPositionChange, searchTarget,
    handleSearchTargetHandled,
  };
}
