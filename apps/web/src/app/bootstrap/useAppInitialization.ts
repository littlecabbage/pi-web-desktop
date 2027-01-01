import { useState } from "react";
import { browserAddress, useAddressQuery } from "../navigation/browser-address";
import { useComponentSettings } from "@web/component-host/ComponentHost";
import { useWorkspaceView } from "../navigation/use-workspace-view";
import { useHasGitSection } from "@web/component-host/GitSections";
import { useTheme } from "@web/platform/useTheme";
import { useChatAppearance } from "@web/platform/useChatAppearance";
import { useFontPreferences } from "@web/platform/useFontPreferences";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useIsMobile, useIsNarrowMobile } from "@/hooks/useIsMobile";
import { useViewportHeight } from "@/hooks/useViewportHeight";
import { getInitialNavigation } from "@web/app/navigation/initial-navigation";

export function useAppInitialization() {

  const router = browserAddress;
  const searchParams = useAddressQuery();
  const [initialNavigation, setInitialNavigation] = useState(() => getInitialNavigation(searchParams));
  const hasGraph = useHasGitSection();
  const viewSlot = useComponentSettings().slots.find(slot => slot.contributions?.WorkspaceView);
  const view = viewSlot?.contributions?.WorkspaceView;
  const viewId = viewSlot?.id ?? "";
  const overlay = useWorkspaceView(view, !!(initialNavigation.sessionId || initialNavigation.requestedCwd));
  const closeView = overlay.close;
  // Keep the system-theme subscription mounted for the lifetime of the app.
  useTheme();
  // Restore UI/chat sizes and fonts even when Settings and the chat composer have not been opened.
  useChatAppearance();
  useFontPreferences();
  const { locale, t: translate } = useI18n();
  const isMobile = useIsMobile();
  const isNarrowMobile = useIsNarrowMobile();
  useViewportHeight();

  return {
    locale, translate, initialNavigation, searchParams, overlay, isMobile, isNarrowMobile, closeView,
    setInitialNavigation, router, view, viewId, hasGraph,
  };
}
