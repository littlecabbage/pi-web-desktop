import type { MessageKey } from "@pi-web-desktop/i18n/types";
import { TerminalIcon } from "@pi-web-desktop/ui/SidebarIcons";
import { SelectorRow } from "@web/models/selector/SelectorRow";
import { ModelSelector } from "@web/models/selector/ModelSelector";
import type { Props } from "./composer-types";
import type { useComposerControls } from "./useComposerControls";
import type { useComposerDraft } from "./useComposerDraft";
import type { useComposerSubmit } from "./useComposerSubmit";
import type { useComposerEditor } from "./useComposerEditor";
import type { useComposerToolbar } from "./useComposerToolbar";

// "configured" sends no override, so the session follows settings.json defaultTools.
const THINKING_LEVELS = ["auto", "off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;
const THINKING_LEVEL_DESC_KEYS: Record<typeof THINKING_LEVELS[number], MessageKey> = {
  auto: "chat.thinkingUseDefault", off: "chat.thinkingOff", minimal: "chat.thinkingMinimal", low: "chat.thinkingLow",
  medium: "chat.thinkingMedium", high: "chat.thinkingHigh", xhigh: "chat.thinkingXhigh", max: "chat.thinkingMax",
};

export function ComposerToolbar({ props, controls, draft, submission, editor, toolbar }: {
  props: Props;
  controls: ReturnType<typeof useComposerControls>;
  draft: ReturnType<typeof useComposerDraft>;
  submission: ReturnType<typeof useComposerSubmit>;
  editor: ReturnType<typeof useComposerEditor>;
  toolbar: ReturnType<typeof useComposerToolbar>;
}) {
  const {
    onAbort, isStreaming, model, isAutoModelSelection, modelError, allModelList, onLoadAllModels,
    onModelChange, modelSwitching, defaultModel, onSetDefaultModel, onCompact, onAbortCompaction, isCompacting,
    isAutoThinkingSelection = false, onThinkingLevelChange, availableThinkingLevels, thinkingLevelMap,
    savedDefaultThinkingLevel, onSetDefaultThinkingLevel, soundEnabled, onSoundToggle, onToggleTerminal,
    terminalOpen = false, sessionStatsSlot, compact = false,
  } = props;
  const {
    t, isMobile, touchRows, controlSize, showTerminal, thinkingDropdownOpen, setThinkingDropdownOpen,
    controlsMenuOpen, setControlsMenuOpen, controlsRowRef, controlsStacked, thinkingDropdownRef,
    controlsMenuRef,
  } = controls;
  const { attachedImages, bashMode, fileInputRef } = draft;
  const { stopInRunRow } = submission;
  const { modelOptions } = editor;
  const { resolvedThinkingLevel, thinkingDisplayLabel, isStrayClick, sendButton } = toolbar;
  return (
    <>
      {/* Bottom bar: left | center (context) | right */}
      {!compact && <div
        ref={controlsRowRef}
        className="chat-input-controls"
        data-stacked={!isMobile && controlsStacked ? "true" : undefined}
        style={{
          marginTop: isMobile ? 4 : 13,
          display: isMobile ? "grid" : undefined,
          gridTemplateColumns: isMobile ? "minmax(0, 1fr) auto" : undefined,
          alignItems: isMobile ? "center" : undefined,
          gap: isMobile ? 6 : undefined,
        }}
      >

        {/* LEFT: attach + model selector (idle) or steer/followup toggle (streaming) */}
        <div className="composer-controls-primary" style={{
          flex: isMobile ? "1 1 auto" : "0 1 auto",
          minWidth: 0,
          maxWidth: "100%",
          display: "flex",
          alignItems: "center",
          gap: 2,
        }}>
          <button
            onClick={() => fileInputRef.current?.click()}
           title={t("chat.attachFiles")}
            style={{
              flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center",
              width: controlSize, height: controlSize, padding: 0,
              background: "var(--tool-bg)", border: "1px solid var(--border)",
              borderRadius: 8,
              color: attachedImages.length ? "var(--accent)" : "var(--text-muted)",
              cursor: "pointer",
              opacity: 1,
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "var(--bg-hover)";
              e.currentTarget.style.color = attachedImages.length ? "var(--accent)" : "var(--text)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "var(--tool-bg)";
              e.currentTarget.style.color = attachedImages.length ? "var(--accent)" : "var(--text-muted)";
            }}
          >
            <span className="composer-add" aria-hidden="true" />
          </button>
          {/* Model selector - visible always, busy while a switch is pending; a switch during a run applies from its next request */}
          {(modelOptions.length > 0 || model || modelError) && onModelChange && (
            <ModelSelector
              options={modelOptions}
              value={model}
              onChange={onModelChange}
              onReselect={onModelChange}
              busy={modelSwitching}
              isAutoSelection={isAutoModelSelection}
              defaultValue={defaultModel}
              onSetDefault={onSetDefaultModel}
              allOptions={allModelList?.map((m) => ({ provider: m.provider, providerName: m.providerName, modelId: m.id, name: m.name }))}
              onShowAll={onLoadAllModels}
            />
          )}
        </div>

        {/* The desktop terminal stays beside sound during a run, too. */}
        <div ref={controlsMenuRef} className="composer-controls-secondary" style={{
          flex: isMobile ? "0 0 auto" : "0 1 auto",
          minWidth: 0,
          maxWidth: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: isMobile ? "flex-end" : undefined,
          position: "relative",
        }}>
          {isMobile && (
            <button
              type="button"
               title={controlsMenuOpen ? undefined : t("chat.moreControls")}
               aria-label={t("chat.moreControls")}
              aria-expanded={controlsMenuOpen}
              aria-hidden={controlsMenuOpen || undefined}
              tabIndex={controlsMenuOpen ? -1 : undefined}
              onClick={() => {
                setControlsMenuOpen(true);
              }}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: "100%",
                height: controlSize,
                padding: "8px 10px",
                background: "none",
                border: "none",
                borderRadius: 9,
                color: "var(--text-muted)",
                cursor: controlsMenuOpen ? "default" : "pointer",
                fontSize: 12,
                fontWeight: 500,
                visibility: controlsMenuOpen ? "hidden" : "visible",
                pointerEvents: controlsMenuOpen ? "none" : "auto",
              }}
              onMouseEnter={(e) => {
                if (controlsMenuOpen) return;
                e.currentTarget.style.background = "var(--bg-hover)";
                e.currentTarget.style.color = "var(--text)";
              }}
              onMouseLeave={(e) => {
                if (controlsMenuOpen) return;
                e.currentTarget.style.background = "none";
                e.currentTarget.style.color = "var(--text-muted)";
              }}
            >
              {t("chat.moreControls")}
            </button>
          )}
          <div className="composer-controls-secondary-inner" style={{
            display: isMobile ? (controlsMenuOpen ? "flex" : "none") : "flex",
            ...(showTerminal && !isMobile ? { minWidth: 0 } : null),
            alignItems: "center",
            gap: isMobile ? 1 : 2,
            ...(isMobile ? {
              position: "absolute",
              right: 0,
              bottom: 0,
              zIndex: 60,
              padding: 1,
              width: "max-content",
              maxWidth: "calc(100vw - 32px)",
              flexWrap: "nowrap",
              justifyContent: "flex-end",
              border: "1px solid color-mix(in srgb, var(--border) 72%, transparent)",
              borderRadius: 10,
              background: "color-mix(in srgb, var(--bg-panel) 92%, var(--bg))",
              boxShadow: "0 8px 24px rgba(0,0,0,0.14)",
              backdropFilter: "blur(10px)",
            } : null),
          }}>
          {onThinkingLevelChange && (
            <div ref={thinkingDropdownRef} style={{ position: "relative" }}>
              <button
                onClick={() => setThinkingDropdownOpen((v) => !v)}
                title={isStreaming
                  ? t("chat.currentReasoning", { level: thinkingDisplayLabel })
                  : t("chat.changeReasoning", { level: thinkingDisplayLabel })}
                aria-label={t("chat.changeReasoningLabel")}
                style={{
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 5,
                  padding: isMobile ? "0 10px" : "8px 12px",
                  width: isMobile ? "auto" : undefined,
                  height: controlSize,
                  background: thinkingDropdownOpen ? "var(--bg-hover)" : "none",
                  border: "none",
                  borderRadius: 9,
                  color: "var(--text-muted)",
                  cursor: "pointer",
                  fontSize: "calc(12px + var(--ui-font-size-offset, 0px))",
                  fontWeight: 500,
                  lineHeight: "16px",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = "var(--bg-hover)";
                  e.currentTarget.style.color = "var(--text)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = thinkingDropdownOpen ? "var(--bg-hover)" : "none";
                  e.currentTarget.style.color = "var(--text-muted)";
                }}
              >
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9.5 2A5.5 5.5 0 0 0 4 7.5c0 1.7.78 3.21 2 4.21V14a1 1 0 0 0 1 1h5a1 1 0 0 0 1-1v-2.29c1.22-1 2-2.51 2-4.21A5.5 5.5 0 0 0 9.5 2z" />
                  <line x1="7" y1="18" x2="12" y2="18" />
                  <line x1="8" y1="21" x2="11" y2="21" />
                </svg>
                {(!isMobile || controlsMenuOpen) && <span style={{ whiteSpace: "nowrap" }}>{thinkingDisplayLabel}</span>}
              </button>
              {thinkingDropdownOpen && (
                <div className="motion-open-up" style={{
                  position: "absolute", bottom: "calc(100% + 6px)",
                  ...(isMobile ? { left: 0 } : { right: 0 }),
                  zIndex: 100, background: "var(--bg)", border: "1px solid var(--border)",
                  borderRadius: 8, boxShadow: "0 -4px 16px rgba(0,0,0,0.10)",
                  overflow: "hidden", minWidth: 180,
                }}>
                  {THINKING_LEVELS.filter((lvl) => {
                    if (!availableThinkingLevels) return true;
                    if (lvl === "auto") return true;
                    return availableThinkingLevels.includes(lvl);
                  }).map((lvl) => {
                    const isActive = lvl === "auto"
                      ? isAutoThinkingSelection
                      : !isAutoThinkingSelection && resolvedThinkingLevel === lvl;
                    const desc = t(THINKING_LEVEL_DESC_KEYS[lvl]);
                    const mappedVal = (lvl !== "auto" && thinkingLevelMap) ? thinkingLevelMap[lvl] : undefined;
                    const displayLabel = (mappedVal != null && mappedVal !== lvl) ? mappedVal : lvl;
                    const showOriginal = mappedVal != null && mappedVal !== lvl;
                    return (
                      <SelectorRow
                        key={lvl}
                        active={isActive}
                        onSelect={() => {
                          setThinkingDropdownOpen(false);
                          if (lvl === "auto") {
                            if (!isAutoThinkingSelection) onThinkingLevelChange("auto");
                            return;
                          }
                          if (!isActive || isAutoThinkingSelection) onThinkingLevelChange(lvl);
                        }}
                        gutter={Boolean(onSetDefaultThinkingLevel)}
                        star={onSetDefaultThinkingLevel && lvl !== "auto"
                          ? {
                              isDefault: savedDefaultThinkingLevel === lvl,
                              saveLabel: t("chat.saveDefaultThinking"),
                              defaultLabel: t("chat.defaultThinking"),
                              onSave: () => {
                                setThinkingDropdownOpen(false);
                                onSetDefaultThinkingLevel(lvl);
                              },
                            }
                          : undefined}
                      >
                        <span style={{ flex: 1 }}>
                          {displayLabel}
                          {showOriginal && <span style={{ fontSize: 10, color: "var(--text-dim)", fontFamily: "var(--font-mono)", marginLeft: 5 }}>({lvl})</span>}
                        </span>
                        <span style={{ fontSize: 11, color: "var(--text-dim)", marginLeft: 8 }}>{desc}</span>
                      </SelectorRow>
                    );
                  })}
                </div>
              )}
            </div>
          )}
          {(!isStreaming || isCompacting) && onCompact && (
            <div>
              <button
                onClick={isCompacting ? onAbortCompaction : (e) => { if (!isStrayClick(e)) onCompact(); }}
                style={{
                  display: "flex", alignItems: "center", justifyContent: "center", gap: 5,
                  padding: isMobile ? "0 10px" : "8px 12px",
                  width: isMobile ? "auto" : undefined,
                  height: controlSize,
                  background: isCompacting ? "rgba(239,68,68,0.08)" : "none",
                  border: "none",
                  borderRadius: 9,
                  color: isCompacting ? "var(--danger)" : "var(--text-muted)",
                  cursor: "pointer",
                  fontSize: "calc(12px + var(--ui-font-size-offset, 0px))",
                  fontWeight: 500,
                  lineHeight: "16px",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = isCompacting ? "rgba(239,68,68,0.16)" : "var(--bg-hover)";
                  e.currentTarget.style.color = isCompacting ? "var(--danger)" : "var(--text)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = isCompacting ? "rgba(239,68,68,0.08)" : "none";
                  e.currentTarget.style.color = isCompacting ? "var(--danger)" : "var(--text-muted)";
                }}
                 title={isCompacting ? t("chat.stopCompaction") : t("chat.compactContext")}
                 aria-label={isCompacting ? t("chat.stopCompaction") : t("chat.compactContext")}
              >
                {isCompacting ? (
                  <><svg width="10" height="10" viewBox="0 0 10 10" fill="none"><rect x="2" y="2" width="6" height="6" rx="1" fill="currentColor" /></svg>{(!isMobile || controlsMenuOpen) && <span style={{ whiteSpace: "nowrap" }}>{t("chat.compacting")}</span>}</>
                ) : (
                  <><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="4 14 10 14 10 20" /><polyline points="20 10 14 10 14 4" />
                    <line x1="10" y1="14" x2="3" y2="21" /><line x1="21" y1="3" x2="14" y2="10" />
                  </svg>{(!isMobile || controlsMenuOpen) && <span style={{ whiteSpace: "nowrap" }}>{t("chat.compact")}</span>}</>
                )}
              </button>
            </div>
          )}

          {isStreaming && !stopInRunRow && (
            <button
              onClick={onAbort}
               title={t("chat.stopAgent")}
              style={{
                display: "flex", alignItems: "center", gap: 6,
                padding: "8px 14px",
                height: controlSize,
                background: "rgba(239,68,68,0.08)",
                border: "1px solid rgba(239,68,68,0.3)",
                borderRadius: 9,
                color: "var(--danger)",
                cursor: "pointer",
                fontSize: 12, fontWeight: 600,
                whiteSpace: "nowrap", letterSpacing: "-0.01em",
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = "rgba(239,68,68,0.16)"; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = "rgba(239,68,68,0.08)"; }}
            >
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <rect x="1.5" y="1.5" width="7" height="7" rx="1.5" fill="currentColor" />
              </svg>
               {t("chat.stop")}
            </button>
          )}

          {isMobile && onSoundToggle !== undefined && (
            <button
              onClick={onSoundToggle}
               title={soundEnabled ? t("chat.disableSound") : t("chat.enableSound")}
               aria-label={soundEnabled ? t("chat.disableSound") : t("chat.enableSound")}
              style={{
                display: "flex", alignItems: "center", justifyContent: "center", gap: 5,
                width: controlSize,
                height: controlSize,
                padding: 0,
                background: "none",
                border: "none",
                borderRadius: 9,
                color: soundEnabled ? "var(--text-muted)" : "var(--text-dim)",
                cursor: "pointer",
                opacity: soundEnabled ? 1 : 0.55,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "var(--bg-hover)";
                e.currentTarget.style.color = "var(--text)";
                e.currentTarget.style.opacity = "1";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "none";
                e.currentTarget.style.color = soundEnabled ? "var(--text-muted)" : "var(--text-dim)";
                e.currentTarget.style.opacity = soundEnabled ? "1" : "0.55";
              }}
            >
              {soundEnabled ? (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </svg>
              ) : (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </svg>
              )}
            </button>
          )}
          {!isMobile && sessionStatsSlot}
          {showTerminal && (
            <button
              type="button"
              onClick={onToggleTerminal}
              title={t(terminalOpen ? "terminal.hide" : "terminal.open")}
              aria-label={t(terminalOpen ? "terminal.hide" : "terminal.open")}
              aria-expanded={terminalOpen}
              className="composer-terminal-button flex cursor-pointer items-center justify-center gap-1.5 rounded-[9px] px-2 font-medium whitespace-nowrap text-text-muted hover:bg-bg-hover hover:text-text aria-expanded:bg-bg-selected aria-expanded:text-accent"
              style={{ height: controlSize, fontSize: "calc(12px + var(--ui-font-size-offset, 0px))", lineHeight: "16px" }}
            >
              <TerminalIcon size={14} />
              {t("terminal.title")}
            </button>
          )}
          {isMobile && controlsMenuOpen && (
            <button
              type="button"
               title={t("chat.collapseControls")}
               aria-label={t("chat.collapseControls")}
              aria-expanded={true}
              onClick={() => {
                setThinkingDropdownOpen(false);
                setControlsMenuOpen(false);
              }}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                width: isMobile ? controlSize : 36,
                height: controlSize,
                padding: 0,
                marginLeft: 0,
                background: "var(--bg-hover)",
                border: "none",
                borderLeft: "1px solid color-mix(in srgb, var(--border) 72%, transparent)",
                borderRadius: "0 9px 9px 0",
                color: "var(--text)",
                cursor: "pointer",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "var(--bg-selected)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "var(--bg-hover)";
              }}
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}
          </div>
        </div>
        {!touchRows && (!isStreaming || bashMode) && (
          <div className="composer-controls-send">{sendButton}</div>
        )}
      </div>}
    </>
  );
}
