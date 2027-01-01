import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useTheme } from "@web/platform/useTheme";
import {
  CHAT_CONTENT_FONT_SIZE_DEFAULT,
  CHAT_CONTENT_FONT_SIZE_MAX,
  CHAT_CONTENT_FONT_SIZE_MIN,
  CHAT_CONTENT_WIDTH_DEFAULT,
  CHAT_CONTENT_WIDTH_MAX,
  CHAT_CONTENT_WIDTH_MIN,
  CHAT_CONTENT_WIDTH_PRESETS,
  UI_FONT_SIZE_DEFAULT,
  UI_FONT_SIZE_MAX,
  UI_FONT_SIZE_MIN,
  useChatAppearance,
} from "@web/platform/useChatAppearance";
import { FontSettings } from "./FontSettings";
import { ConfigSwitch } from "@pi-web-desktop/ui/SettingsUi";
import { Button } from "@pi-web-desktop/ui/ui";

const MODE_OPTIONS = [
  { id: "light", label: "settings.themeLight" },
  { id: "dark", label: "settings.themeDark" },
  { id: "auto", label: "settings.themeSystem" },
] as const;

export function AppearanceSettings() {
  const { t } = useI18n();
  const { preference, isDark, setThemePreference } = useTheme();
  const {
    width: chatContentWidth,
    setWidth: setChatContentWidth,
    fontSize,
    setFontSize,
    uiFontSize,
    setUiFontSize,
    userBubbleTint,
    setUserBubbleTint,
    composerFocusGlow,
    setComposerFocusGlow,
  } = useChatAppearance();

  const activeMode: "light" | "dark" | "auto" = preference === "auto" ? "auto" : isDark ? "dark" : "light";

  const selectMode = (mode: "light" | "dark" | "auto") => {
    setThemePreference(mode);
  };

  return (
    <div className="settings-general settings-appearance">
      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.appearanceMode")}</h3>
        <div role="radiogroup" aria-label={t("settings.appearanceMode")} className="settings-mode-grid">
          {MODE_OPTIONS.map((option) => {
            const selected = activeMode === option.id;
            return (
              <label key={option.id} className="settings-mode-card" data-selected={selected || undefined}>
                <input
                  type="radio"
                  name="appearance-mode"
                  value={option.id}
                  checked={selected}
                  onChange={() => selectMode(option.id)}
                  className="sr-only"
                />
                <span className={`settings-mode-preview is-${option.id}`} aria-hidden="true">
                  {option.id === "auto" ? (
                    <>
                      <span className="settings-mode-half is-light" />
                      <span className="settings-mode-half is-dark" />
                    </>
                  ) : (
                    <>
                      <span className="settings-mode-rail" />
                      <span className="settings-mode-canvas" />
                    </>
                  )}
                </span>
                <span className="settings-mode-label">{t(option.label)}</span>
              </label>
            );
          })}
        </div>
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.focusEnhancements")}</h3>
        <div className="settings-chat-options">
          <div className="settings-chat-option settings-chat-switch-option">
            <span>{t("settings.userBubbleTint")}</span>
            <ConfigSwitch
              checked={userBubbleTint}
              label={t("settings.userBubbleTint")}
              onChange={setUserBubbleTint}
            />
          </div>
          <div className="settings-chat-option settings-chat-switch-option">
            <span>{t("settings.composerFocusGlow")}</span>
            <ConfigSwitch
              checked={composerFocusGlow}
              label={t("settings.composerFocusGlow")}
              onChange={setComposerFocusGlow}
            />
          </div>
          <div className="settings-chat-option settings-chat-switch-option" role="radiogroup" aria-label={t("settings.chatContentWidth")}>
            <span>{t("settings.chatContentWidth")}</span>
            <div className="settings-send-mode-options">
              {CHAT_CONTENT_WIDTH_PRESETS.map((preset) => (
                <label key={preset.width} className="settings-send-mode-option">
                  <input
                    type="radio"
                    name="chat-width-preset"
                    value={preset.width}
                    checked={chatContentWidth === preset.width}
                    onChange={() => setChatContentWidth(preset.width)}
                    className="sr-only"
                  />
                  <span className="settings-send-mode-label">{t(preset.label)} {preset.width}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.typography")}</h3>
        <p id="settings-typography-description" className="settings-general-description">{t("settings.fontDescription")}</p>
        <div className="settings-chat-options">
          <FontSettings />
          <div className="settings-chat-option settings-chat-range-option">
            <div className="settings-chat-range-header">
              <label htmlFor="settings-ui-font-size">{t("settings.uiFontSize")}</label>
              <output htmlFor="settings-ui-font-size">{uiFontSize}px</output>
              <Button
                variant="ghost"
                size="icon"
                className="settings-chat-reset"
                title={t("settings.resetUiFontSize")}
                aria-label={t("settings.resetUiFontSize")}
                disabled={uiFontSize === UI_FONT_SIZE_DEFAULT}
                onClick={() => setUiFontSize(UI_FONT_SIZE_DEFAULT)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                </svg>
              </Button>
            </div>
            <input
              id="settings-ui-font-size"
              type="range"
              min={UI_FONT_SIZE_MIN}
              max={UI_FONT_SIZE_MAX}
              step={1}
              value={uiFontSize}
              onChange={(event) => setUiFontSize(Number(event.target.value))}
            />
          </div>
          <div className="settings-chat-option settings-chat-range-option">
            <div className="settings-chat-range-header">
              <label htmlFor="settings-chat-content-font-size">{t("settings.chatContentFontSize")}</label>
              <output htmlFor="settings-chat-content-font-size">{fontSize}px</output>
              <Button
                variant="ghost"
                size="icon"
                className="settings-chat-reset"
                title={t("settings.resetChatContentFontSize")}
                aria-label={t("settings.resetChatContentFontSize")}
                disabled={fontSize === CHAT_CONTENT_FONT_SIZE_DEFAULT}
                onClick={() => setFontSize(CHAT_CONTENT_FONT_SIZE_DEFAULT)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                </svg>
              </Button>
            </div>
            <input
              id="settings-chat-content-font-size"
              type="range"
              min={CHAT_CONTENT_FONT_SIZE_MIN}
              max={CHAT_CONTENT_FONT_SIZE_MAX}
              step={1}
              value={fontSize}
              onChange={(event) => setFontSize(Number(event.target.value))}
            />
          </div>
          <div className="settings-chat-option settings-chat-range-option">
            <div className="settings-chat-range-header">
              <label htmlFor="settings-chat-content-width">{t("settings.chatContentWidth")}</label>
              <output htmlFor="settings-chat-content-width">{chatContentWidth}px</output>
              <Button
                variant="ghost"
                size="icon"
                className="settings-chat-reset"
                title={t("settings.resetChatContentWidth")}
                aria-label={t("settings.resetChatContentWidth")}
                disabled={chatContentWidth === CHAT_CONTENT_WIDTH_DEFAULT}
                onClick={() => setChatContentWidth(CHAT_CONTENT_WIDTH_DEFAULT)}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5" />
                </svg>
              </Button>
            </div>
            <input
              id="settings-chat-content-width"
              type="range"
              min={CHAT_CONTENT_WIDTH_MIN}
              max={CHAT_CONTENT_WIDTH_MAX}
              step={10}
              value={chatContentWidth}
              onChange={(event) => setChatContentWidth(Number(event.target.value))}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
