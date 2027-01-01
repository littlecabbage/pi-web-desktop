import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import type { WorkspaceCatalog, WorkspaceView } from "@pi-web-desktop/component-sdk/web";
import type { SessionSidebar } from "@web/workspace/sidebar/SessionSidebar";
import { listenForNotificationNavigation } from "../notifications/notification-navigation";

type ViewPreference = Pick<WorkspaceView, "restore" | "remember">;

// Component callbacks invoked outside React's error boundaries cannot block navigation.
function remember(view: ViewPreference | undefined, open: boolean) {
  try { view?.remember(open); } catch { /* Persistence is optional. */ }
}

function restore(view: ViewPreference, linked: boolean) {
  try { return view.restore(linked); } catch { return false; }
}

// Keep the launch address separate from later changes made by session restoration.
export function useWorkspaceView(view: ViewPreference | undefined, linked: boolean) {
  const initial = useRef({ linked, pending: true });
  const previous = useRef<ViewPreference | undefined>(undefined);
  const [shown, setShown] = useState<ViewPreference | null>(null);
  const [catalog, setCatalog] = useState<WorkspaceCatalog | null>(null);

  const show = useCallback(() => {
    if (!view) return;
    setShown(view);
    remember(view, true);
  }, [view]);
  const close = useCallback(() => {
    initial.current.pending = false;
    setShown(null);
    setCatalog(null);
    remember(previous.current, false);
  }, []);

  useLayoutEffect(() => {
    if (previous.current === view) return;
    if (previous.current) close();
    previous.current = view;
    if (!view) return;
    const launch = initial.current;
    if (launch.pending && restore(view, launch.linked)) show();
    else close();
    launch.pending = false;
  }, [view, close, show]);

  // A late bundle must never hide the editor after input or navigation.
  useLayoutEffect(() => {
    if (view || !initial.current.pending) return;
    const controller = new AbortController();
    const cancel = () => {
      initial.current.pending = false;
      controller.abort();
    };
    for (const name of ["pointerdown", "keydown", "input"]) {
      window.addEventListener(name, cancel, { capture: true, signal: controller.signal });
    }
    return () => controller.abort();
  }, [view]);

  useEffect(() => listenForNotificationNavigation(close), [close]);
  return { open: !!view && shown === view, show, close, catalog, setCatalog };
}

export function workspaceVisibility(open: boolean, mountedSessionId: string | null, freshCwd: string | null) {
  const showComposer = open && !mountedSessionId && !!freshCwd;
  return {
    mountedSessionId, selectedSessionId: open ? null : mountedSessionId,
    showComposer, hidden: open && !showComposer,
  };
}

type SidebarProps = ComponentProps<typeof SessionSidebar>;
type SelectSession = SidebarProps["onSelectSession"];
type SelectSideChat = SidebarProps["onSelectSideChat"];
type NewSession = NonNullable<SidebarProps["onNewSession"]>;

/** A user selection leaves the view, while startup restores the workspace underneath it. */
export function useWorkspaceActions(close: () => void, select: SelectSession, selectSide: SelectSideChat, start: NewSession) {
  const onSelectSession = useCallback<SelectSession>((session, isRestore, ...args) => {
    if (!isRestore) close();
    select(session, isRestore, ...args);
  }, [close, select]);
  const onSelectSideChat = useCallback<SelectSideChat>((session) => {
    close();
    selectSide(session);
  }, [close, selectSide]);
  const onNewSession = useCallback<NewSession>((...args) => {
    close();
    start(...args);
  }, [close, start]);
  return { onSelectSession, onSelectSideChat, onNewSession };
}
