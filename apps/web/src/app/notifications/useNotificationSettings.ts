import { useState, useCallback, useRef, useEffect } from "react";
import { useAudio } from "@web/platform/useAudio";
import { removePushSubscription, setupPushSubscription } from "@web/client/push-client";
import { getNotificationPreferences, useNotificationPreferences } from "@web/platform/useNotificationPreferences";
import { claimDoneChime } from "@web/platform/done-chime";
import type { useAppInitialization } from "../bootstrap/useAppInitialization";

export function useNotificationSettings(initialization: ReturnType<typeof useAppInitialization>) {
  const { locale } = initialization;

  // Once the user has granted notification permission, register a Web Push
  // subscription so the server can notify backgrounded PWAs (notably iOS,
  // which suspends page JS and never receives the SSE completion event). The
  // notification switches (Settings › General, any tab) re-send it with the
  // kinds they want, and the master switch off removes it (#2165).
  const notificationPreferences = useNotificationPreferences();
  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    // The stored switches, not the render's: after server rendering the first
    // render has all of them on, and a page with the master off must not
    // subscribe for that moment.
    const preferences = getNotificationPreferences();
    if (!preferences.enabled) {
      void removePushSubscription();
      return;
    }
    if (Notification.permission !== "granted") return;
    void setupPushSubscription(locale, preferences);
  }, [locale, notificationPreferences]);
  // Audio ownership lives here (not in ChatWindow) so the completion tone can
  // also fire for tasks finishing in a non-active workspace whose ChatWindow
  // is not mounted. ChatWindow receives the audio callbacks as props.
  const { soundEnabled, onSoundToggle, playDoneSound, unlockAudio, holdAudio, soundEnabledRef } = useAudio();
  const [quoteSelectionEnabled, setQuoteSelectionEnabled] = useState(false);
  useEffect(() => {
    try {
      setQuoteSelectionEnabled(localStorage.getItem("pi-quote-selection-enabled") === "true");
    } catch {
      // Browser storage is best-effort.
    }
  }, []);
  const handleQuoteSelectionChange = useCallback((enabled: boolean) => {
    setQuoteSelectionEnabled(enabled);
    try {
      localStorage.setItem("pi-quote-selection-enabled", String(enabled));
    } catch {
      // Keep the current page usable when storage is unavailable.
    }
  }, []);
  const notifiedAttentionRequestIdsRef = useRef(new Set<string>());
  // Sessions that finished while the tab was out of sight (#1484): the browser
  // Notification fires for the selected session, which the sidebar's unread
  // markers exclude ("already looking" — false while hidden). The favicon keeps
  // their badge until the tab is opened again; never persisted, never dotted.
  const [hiddenFinishedSessionIds, setHiddenFinishedSessionIds] = useState<Set<string>>(new Set());
  // The page showing that session, or another page's sidebar, may have chimed
  // for the same completion already (#1688).
  const handleBackgroundTaskDone = useCallback((sessionIds: string[], since: number) => {
    if (soundEnabledRef.current && claimDoneChime(sessionIds, since)) playDoneSound();
  }, [playDoneSound, soundEnabledRef]);

  return {
    notificationPreferences, notifiedAttentionRequestIdsRef, setHiddenFinishedSessionIds,
    quoteSelectionEnabled, hiddenFinishedSessionIds, handleBackgroundTaskDone, soundEnabled, onSoundToggle,
    playDoneSound, unlockAudio, holdAudio, handleQuoteSelectionChange,
  };
}
