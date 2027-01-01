import { useCallback, useEffect } from "react";
import { claimExtensionAttentionNotification, shouldShowBrowserNotification, showBrowserNotification } from "@web/platform/browser-notifications";
import { setupPushSubscription } from "@web/client/push-client";
import { notificationAllowed, type NotificationKind } from "@web/platform/notification-preferences";
import { sessionNotificationTitle } from "@pi-web-desktop/session-content/session-fork-name";
import type { BlockingExtensionUiRequest, SessionInfo } from "@pi-web-desktop/session-content/types";
import type { AgentEndInfo } from "@web/sessions/session-types";
import { isHiddenRelation } from "@pi-web-desktop/contracts/session-family";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";
import type { useNotificationSettings } from "./useNotificationSettings";
import type { useSessionSelection } from "@web/sessions/catalog/useSessionSelection";
import type { useNavigationState } from "../navigation/useNavigationState";
import type { useSessionNavigation } from "../navigation/useSessionNavigation";

export function useSessionNotifications({ initialization, preferences, selection, navigation, navigationActions }: {
  initialization: ReturnType<typeof useAppInitialization>;
  preferences: ReturnType<typeof useNotificationSettings>;
  selection: ReturnType<typeof useSessionSelection>;
  navigation: ReturnType<typeof useNavigationState>;
  navigationActions: ReturnType<typeof useSessionNavigation>;
}) {
  const { closeView, locale, translate } = initialization;
  const { notificationPreferences, notifiedAttentionRequestIdsRef, setHiddenFinishedSessionIds } = preferences;
  const { selectedSession } = selection;
  const { setRefreshKey, setExplorerRefreshKey } = navigation;
  const { handleSelectSession } = navigationActions;

  const deliverSessionNotification = useCallback(({
    kind,
    targetSession,
    title,
    body,
    tag,
  }: {
    kind: NotificationKind;
    targetSession: SessionInfo | null;
    title: string;
    body: string;
    tag?: string;
  }) => {
    if (!("Notification" in window)) return;
    // Switched off: no notification, and no permission prompt for one.
    if (!notificationAllowed(notificationPreferences, kind)) return;

    const fire = () => {
      const sessionUrl = targetSession ? `/?session=${encodeURIComponent(targetSession.id)}` : "/";
      void showBrowserNotification({
        title,
        body,
        sessionUrl,
        tag,
        onClick: () => {
          window.focus();
          closeView();
          if (targetSession) handleSelectSession(targetSession);
        },
      });
    };

    if (Notification.permission === "granted") {
      fire();
      void setupPushSubscription(locale, notificationPreferences);
    } else if (Notification.permission === "default") {
      void Notification.requestPermission().then((p) => {
        if (p === "granted") {
          fire();
          void setupPushSubscription(locale, notificationPreferences);
        }
      });
    }
  }, [closeView, handleSelectSession, locale, notificationPreferences]);

  const handleAgentEnd = useCallback((end: AgentEndInfo) => {
    // The sidebar's reload merges the selected session's new row into it
    // (handleSessionsChange), so no list fetch of its own here.
    setRefreshKey((k) => k + 1);
    setExplorerRefreshKey((k) => k + 1);

    if (end.aborted || end.subagentsActive || isHiddenRelation(selectedSession?.relation)) return;
    if (!shouldShowBrowserNotification()) return;
    const targetSession = selectedSession;
    if (targetSession) {
      setHiddenFinishedSessionIds((prev) => {
        if (prev.has(targetSession.id)) return prev;
        const next = new Set(prev);
        next.add(targetSession.id);
        return next;
      });
    }
    deliverSessionNotification({
      kind: "turnComplete",
      targetSession,
      title: (targetSession && sessionNotificationTitle(targetSession)) || translate("i18n.sessionComplete"),
      body: translate(end.failed ? "i18n.taskFailed" : "i18n.taskFinished"),
      tag: targetSession ? `pi-session-complete:${targetSession.id}` : "pi-session-complete",
    });
  }, [deliverSessionNotification, selectedSession, translate, setExplorerRefreshKey, setHiddenFinishedSessionIds, setRefreshKey]);

  // The badge is for an unseen tab: opening it puts the finished chat on screen.
  useEffect(() => {
    const clearIfSeen = () => {
      if (document.visibilityState !== "visible" || !document.hasFocus()) return;
      setHiddenFinishedSessionIds((prev) => (prev.size === 0 ? prev : new Set()));
    };
    clearIfSeen();
    document.addEventListener("visibilitychange", clearIfSeen);
    window.addEventListener("focus", clearIfSeen);
    return () => {
      document.removeEventListener("visibilitychange", clearIfSeen);
      window.removeEventListener("focus", clearIfSeen);
    };
  }, [setHiddenFinishedSessionIds]);

  const handleAttentionNeeded = useCallback((request: BlockingExtensionUiRequest) => {
    if (isHiddenRelation(selectedSession?.relation)) return;
    if (!shouldShowBrowserNotification()) return;
    if (!claimExtensionAttentionNotification(request, notifiedAttentionRequestIdsRef.current)) return;

    deliverSessionNotification({
      kind: "needsInput",
      targetSession: selectedSession,
      title: translate("i18n.attentionNeeded"),
      body: request.method === "custom"
        ? translate("i18n.extensionInputNeeded")
        : request.title,
      tag: `pi-extension-ui:${request.id}`,
    });
  }, [deliverSessionNotification, selectedSession, translate, notifiedAttentionRequestIdsRef]);

  return { handleAgentEnd, handleAttentionNeeded };
}
