import { useRef, useState, useEffect } from "react";
import { useIsMobile, useTouchRows } from "@/hooks/useIsMobile";
import { useEnterSendMode } from "@web/platform/useEnterSendMode";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useChatAppearance } from "@web/platform/useChatAppearance";
import { useFontPreferences } from "@web/platform/useFontPreferences";
import type { Props } from "./composer-types";

export function useComposerControls(props: Props) {
  const { onToggleTerminal } = props;

  const { t, locale } = useI18n();
  const { fontSize } = useChatAppearance();
  const { ui: uiFontFamily, uiWeight } = useFontPreferences();
  const isMobile = useIsMobile();
  const touchRows = useTouchRows();
  // The controls row under the composer: a finger's 44px on a phone.
  const controlSize = isMobile ? 44 : 32;
  const showTerminal = !isMobile && !!onToggleTerminal;
  const enterSendMode = useEnterSendMode();
  const [thinkingDropdownOpen, setThinkingDropdownOpen] = useState(false);
  const [controlsMenuOpen, setControlsMenuOpen] = useState(false);
  const controlsRowRef = useRef<HTMLDivElement>(null);
  const [controlsStacked, setControlsStacked] = useState(false);
  useEffect(() => {
    if (isMobile) {
      setControlsStacked(false);
      return;
    }
    const el = controlsRowRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const update = () => {
      if (el.clientWidth > 0) setControlsStacked(el.clientWidth < 640);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [isMobile]);
  const [builtinCommandPending, setBuiltinCommandPending] = useState(false);
  const builtinCommandPendingRef = useRef(false);
  const builtinCommandFocusRef = useRef<HTMLTextAreaElement | null>(null);
  const thinkingDropdownRef = useRef<HTMLDivElement>(null);
  const controlsMenuRef = useRef<HTMLDivElement>(null);

  return {
    locale, t, fontSize, uiFontFamily, uiWeight, isMobile, builtinCommandPending, setBuiltinCommandPending,
    builtinCommandPendingRef, builtinCommandFocusRef, enterSendMode, setThinkingDropdownOpen,
    setControlsMenuOpen, thinkingDropdownRef, controlsMenuRef, touchRows, controlSize, showTerminal,
    thinkingDropdownOpen, controlsMenuOpen, controlsRowRef, controlsStacked,
  };
}
