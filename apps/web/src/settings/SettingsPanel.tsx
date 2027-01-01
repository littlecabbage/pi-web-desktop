import { apiFetch as fetch, readJsonOrThrow } from "@pi-web-desktop/component-sdk/client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AboutSettings } from "./about/AboutSettings";
import { MigrationSettings } from "./general/MigrationSettings";
import { activeSettingsPages, ComponentBoundary, ComponentGeneralSettings, useComponentSettings } from "../component-host/ComponentHost";
import { ComponentSettings } from "../component-host/ComponentSettings";
import { useBackToClose } from "@pi-web-desktop/component-sdk/useBackToClose";
import { dropPageEntries } from "@pi-web-desktop/component-sdk/back-entries";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useEnterSendMode, setEnterSendMode } from "@web/platform/useEnterSendMode";
import { sendAgentCommand } from "../client/agent-client";
import type { ProjectTrustStatus, ToolSettingsResponse } from "@pi-web-desktop/contracts/api-types";
import { SETTINGS_BUILTIN_TOOLS } from "@pi-web-desktop/contracts/tool-presets";
import { NOTICE_SETTING_KEYS, type NoticeSettingKey, type NoticeSettings } from "@pi-web-desktop/contracts/transcript-notices";
import {
  setLastSettingsSection,
  settingsSectionRequiresProject,
  type ModelsSettingsTarget,
  type SettingsSection,
} from "@pi-web-desktop/component-sdk/settings-navigation";
import { focusModalPanel, listenForPanelEscape } from "@web/platform/stacked-dialog";
import {
  isThinkingExpandedByDefault,
  setThinkingExpandedByDefault,
} from "@web/sessions/preferences/thinking-expansion-preference";
import { ModelsConfig } from "./models/ModelsConfig";
import { setupPushSubscription } from "@web/client/push-client";
import { setNotificationPreference, useNotificationPreferences } from "@web/platform/useNotificationPreferences";
import { SkillsConfig } from "./skills/SkillsConfig";
import { AgentsConfig } from "./agents/AgentsConfig";
import { PluginsConfig } from "./plugins/PluginsConfig";
import { McpConfig } from "./mcp/McpConfig";
import { ConfigDetailNavigationContext, ConfigSwitch, type ConfigDetailNavigation } from "@pi-web-desktop/ui/SettingsUi";
import { Button, Dialog, DialogBackdrop, DialogPopup, DialogPortal } from "@pi-web-desktop/ui/ui";
import { AppearanceSettings } from "./appearance/AppearanceSettings";
import { HttpProxyForm } from "./general/HttpProxyForm";
import { SettingsSectionIcon } from "./SettingsSectionIcon";
import { PersonalizationSettings } from "./general/PersonalizationSettings";
import { personalizationLabels } from "@web/models/selector/personalization-labels";
import { errorMessage } from "@pi-web-desktop/contracts/errors";

interface Props {
  cwd: string | null;
  sessionId: string | null;
  initialSection: SettingsSection;
  /** The pane Settings › Models opens on, when `initialSection` is "models". */
  modelsTarget?: ModelsSettingsTarget | null;
  /** A phone opens on the list of sections instead of `initialSection` (the plain Settings button). */
  openAtHome?: boolean;
  onClose: () => void;
  onSessionReloaded: () => void;
  quoteSelectionEnabled: boolean;
  onQuoteSelectionChange: (enabled: boolean) => void;
  /** The page's trust status for `cwd`; Settings › MCP reloads when it changes, as after trusting. */
  projectTrust?: ProjectTrustStatus | null;
  /** Opens the page's trust dialog for `cwd`, above Settings; Settings › MCP's trust notice offers it. */
  onOpenTrustDialog?: () => void;
  /** Settings › MCP added a project server, which changed `cwd`'s trust (and may have trusted a fresh folder). */
  onProjectTrustChanged?: (cwd: string, status: ProjectTrustStatus) => void;
}

type QueueMode = "one-at-a-time" | "all";
type QueueModes = { steeringMode: QueueMode; followUpMode: QueueMode };
const QUEUE_MODE_SETTINGS = [
  ["steeringMode", "settings.steeringMode"],
  ["followUpMode", "settings.followUpMode"],
] as const;
const QUEUE_MODES = [
  ["one-at-a-time", "settings.queueModeOneAtATime"],
  ["all", "settings.queueModeAll"],
] as const;
const NOTIFICATION_KIND_SWITCHES = [
  ["turnComplete", "settings.notifyTurnComplete"],
  ["needsInput", "settings.notifyNeedsInput"],
] as const;

function GeneralSettings({ sessionId, onSessionReloaded, quoteSelectionEnabled, onQuoteSelectionChange }: Pick<Props, "sessionId" | "onSessionReloaded" | "quoteSelectionEnabled" | "onQuoteSelectionChange">) {
  const { locale, setLocale, supportedLocales, t } = useI18n();
  const enterSendMode = useEnterSendMode();
  const [shellSettings, setShellSettings] = useState<ToolSettingsResponse | null>(null);
  const [shellSaving, setShellSaving] = useState(false);
  const [shellError, setShellError] = useState<string | null>(null);
  const [builtinToolsSaving, setBuiltinToolsSaving] = useState(false);
  const [builtinToolsError, setBuiltinToolsError] = useState<string | null>(null);
  const [thinkingExpanded, setThinkingExpanded] = useState(false);
  const [notices, setNotices] = useState<NoticeSettings | null>(null);
  const [noticeSaving, setNoticeSaving] = useState<NoticeSettingKey | null>(null);
  const [noticesError, setNoticesError] = useState<string | null>(null);
  const [queueModes, setQueueModes] = useState<QueueModes | null>(null);
  const [queueModesSaving, setQueueModesSaving] = useState(false);
  const [queueModesError, setQueueModesError] = useState<string | null>(null);
  const notificationPreferences = useNotificationPreferences();
  const [pushRegistering, setPushRegistering] = useState(false);
  const [pushStatus, setPushStatus] = useState<{ kind: "ok" | "error"; message: string } | null>(null);

  useEffect(() => {
    setThinkingExpanded(isThinkingExpandedByDefault());
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/tools/settings")
      .then(async (response) => {
        const data = await readJsonOrThrow<ToolSettingsResponse>(response);
        if (!cancelled) setShellSettings(data);
      })
      .catch((cause) => {
        if (!cancelled) setShellError(errorMessage(cause));
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/notices")
      .then(async (response) => {
        const data = await readJsonOrThrow<{ notices: NoticeSettings }>(response);
        if (!cancelled) setNotices(data.notices);
      })
      .catch((cause) => {
        if (!cancelled) setNoticesError(errorMessage(cause));
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/queue-modes")
      .then(async (response) => {
        const data = await readJsonOrThrow<QueueModes>(response);
        if (!cancelled) setQueueModes(data);
      })
      .catch((cause) => {
        if (!cancelled) setQueueModesError(errorMessage(cause));
      });
    return () => { cancelled = true; };
  }, []);

  // pi's steeringMode (#1771) and followUpMode; the server applies them to the open sessions too.
  const chooseQueueMode = async (key: keyof QueueModes, mode: QueueMode) => {
    setQueueModesSaving(true);
    setQueueModesError(null);
    try {
      const response = await fetch("/api/queue-modes", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [key]: mode }),
      });
      setQueueModes(await readJsonOrThrow<QueueModes>(response));
    } catch (cause) {
      setQueueModesError(errorMessage(cause));
    } finally {
      setQueueModesSaving(false);
    }
  };

  // pi's notices.* (#1265); the open chat is read again to show or drop them.
  const toggleNotice = async (key: NoticeSettingKey, shown: boolean) => {
    setNoticeSaving(key);
    setNoticesError(null);
    try {
      const response = await fetch("/api/notices", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, shown }),
      });
      const data = await readJsonOrThrow<{ notices: NoticeSettings }>(response);
      setNotices(data.notices);
      if (sessionId) onSessionReloaded();
    } catch (cause) {
      setNoticesError(errorMessage(cause));
    } finally {
      setNoticeSaving(null);
    }
  };

  const togglePowerShell = async (enabled: boolean) => {
    setShellSaving(true);
    setShellError(null);
    try {
      const response = await fetch("/api/tools/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
      });
      const data = await readJsonOrThrow<ToolSettingsResponse>(response);
      setShellSettings(data);
      if (sessionId) {
        await sendAgentCommand(sessionId, { type: "reload" });
        onSessionReloaded();
      }
    } catch (cause) {
      setShellError(errorMessage(cause));
    } finally {
      setShellSaving(false);
    }
  };

  // The global defaultTools the configured preset follows: new sessions only.
  const toggleBuiltinTool = async (name: string, enabled: boolean) => {
    if (!shellSettings) return;
    setBuiltinToolsSaving(true);
    setBuiltinToolsError(null);
    try {
      const builtinTools = enabled ? [...shellSettings.builtinTools, name] : shellSettings.builtinTools.filter((tool) => tool !== name);
      const response = await fetch("/api/tools/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ builtinTools }),
      });
      const data = await readJsonOrThrow<ToolSettingsResponse>(response);
      setShellSettings(data);
    } catch (cause) {
      setBuiltinToolsError(errorMessage(cause));
    } finally {
      setBuiltinToolsSaving(false);
    }
  };

  const registerPush = async () => {
    if (pushRegistering) return;
    setPushRegistering(true);
    setPushStatus(null);
    try {
      if (typeof window === "undefined" || !("Notification" in window)) {
        throw new Error("unsupported or not permitted");
      }
      const permission = Notification.permission === "default"
        ? await Notification.requestPermission()
        : Notification.permission;
      if (permission !== "granted") throw new Error("unsupported or not permitted");
      const ok = await setupPushSubscription(locale, notificationPreferences);
      if (!ok) throw new Error("unsupported or not permitted");
      setPushStatus({ kind: "ok", message: t("settings.pushRegistered") });
    } catch (cause) {
      setPushStatus({ kind: "error", message: `${t("settings.pushRegisterFailed")} ${errorMessage(cause)}` });
    } finally {
      setPushRegistering(false);
    }
  };

  return (
    <div className="settings-general">
      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.chat")}</h3>
        <div className="settings-chat-options">
          <div className="settings-chat-option settings-chat-switch-option">
            <span>{t("settings.thinkingExpandedDefault")}</span>
            <ConfigSwitch
              checked={thinkingExpanded}
              label={t("settings.thinkingExpandedDefault")}
              onChange={(enabled) => {
                setThinkingExpandedByDefault(enabled);
                setThinkingExpanded(enabled);
              }}
            />
          </div>
          <div className="settings-chat-option settings-chat-switch-option">
            <span>{t("settings.quoteSelection")}</span>
            <ConfigSwitch
              checked={quoteSelectionEnabled}
              label={t("settings.quoteSelection")}
              onChange={onQuoteSelectionChange}
            />
          </div>
          <div className="settings-chat-option settings-chat-switch-option" role="radiogroup" aria-label={t("settings.enterSendMode")}>
            <span>{t("settings.enterSendMode")}</span>
            <div className="settings-send-mode-options">
              <label className="settings-send-mode-option">
                <input
                  type="radio"
                  name="enter-send-mode"
                  value="enter"
                  checked={enterSendMode === "enter"}
                  onChange={() => setEnterSendMode("enter")}
                  className="sr-only"
                />
                <span className="settings-send-mode-label">{t("settings.enterSendModeEnter")}</span>
              </label>
              <label className="settings-send-mode-option">
                <input
                  type="radio"
                  name="enter-send-mode"
                  value="ctrlEnter"
                  checked={enterSendMode === "ctrlEnter"}
                  onChange={() => setEnterSendMode("ctrlEnter")}
                  className="sr-only"
                />
                <span className="settings-send-mode-label">{t("settings.enterSendModeCtrlEnter")}</span>
              </label>
            </div>
          </div>
          {QUEUE_MODE_SETTINGS.map(([key, heading]) => (
            <div key={key} className="settings-chat-option settings-chat-switch-option" role="radiogroup" aria-label={t(heading)}>
              <span>{t(heading)}</span>
              <div className="settings-send-mode-options">
                {QUEUE_MODES.map(([mode, label]) => (
                  <label key={mode} className="settings-send-mode-option">
                    <input
                      type="radio"
                      name={key}
                      value={mode}
                      checked={queueModes?.[key] === mode}
                      disabled={queueModes === null || queueModesSaving}
                      onChange={() => void chooseQueueMode(key, mode)}
                      className="sr-only"
                    />
                    <span className="settings-send-mode-label">{t(label)}</span>
                  </label>
                ))}
              </div>
            </div>
          ))}
        </div>
        {queueModesError && <p role="alert" className="settings-general-error">{queueModesError}</p>}
      </section>

      {shellSettings && (
        <section className="settings-general-section">
          <h3 className="settings-general-heading">{t("settings.builtinTools")}</h3>
          <p id="settings-builtin-tools-description" className="settings-general-description">{t("settings.builtinToolsDescription")}</p>
          <div className="settings-send-mode-options settings-builtin-tools" role="group" aria-label={t("settings.builtinTools")} aria-describedby="settings-builtin-tools-description">
            {SETTINGS_BUILTIN_TOOLS.map((name) => (
              <label key={name} className="settings-send-mode-option">
                <input
                  type="checkbox"
                  checked={shellSettings.builtinTools.includes(name)}
                  disabled={builtinToolsSaving}
                  onChange={(event) => void toggleBuiltinTool(name, event.target.checked)}
                  className="sr-only"
                />
                <span className="settings-send-mode-label">{name === "bash" && shellSettings.powerShellEnabled ? "powershell" : name}</span>
              </label>
            ))}
          </div>
          {builtinToolsError && <p role="alert" className="settings-general-error">{builtinToolsError}</p>}
        </section>
      )}

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.notices")}</h3>
        <div className="settings-chat-options">
          {NOTICE_SETTING_KEYS.map((key) => (
            <div key={key} className="settings-chat-option settings-chat-switch-option">
              <span>{t(`settings.notice.${key}`)}</span>
              <ConfigSwitch
                checked={notices?.[key] === true}
                loading={(notices === null && !noticesError) || noticeSaving === key}
                disabled={noticeSaving !== null}
                label={t(`settings.notice.${key}`)}
                describedBy="settings-notices-description"
                onChange={(shown) => void toggleNotice(key, shown)}
              />
            </div>
          ))}
        </div>
        <p id="settings-notices-description" className="settings-general-description">{t("settings.noticesDescription")}</p>
        {noticesError && <p role="alert" className="settings-general-error">{noticesError}</p>}
      </section>

      {shellSettings?.isWindows && (
        <section className="settings-general-section">
          <h3 className="settings-general-heading">{t("settings.shellTool")}</h3>
          <p className="settings-general-description">{t("settings.shellToolDescription")}</p>
          <div className="settings-shell-option">
            <span>{t("settings.usePowerShell")}</span>
            <ConfigSwitch
              checked={shellSettings.powerShellEnabled}
              loading={shellSaving}
              label={t("settings.usePowerShell")}
              onChange={(enabled) => void togglePowerShell(enabled)}
            />
          </div>
          {shellError && <p role="alert" className="settings-general-error">{shellError}</p>}
        </section>
      )}

      <section className="settings-general-section">
        <HttpProxyForm label={t("settings.httpProxy")} />
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("settings.notifications")}</h3>
        {/* AppShell follows these: it re-sends the push subscription or removes it (#2165). */}
        <div className="settings-chat-options">
          <div className="settings-chat-option settings-chat-switch-option">
            <span>{t("settings.browserNotifications")}</span>
            <ConfigSwitch
              checked={notificationPreferences.enabled}
              label={t("settings.browserNotifications")}
              onChange={(on) => {
                setPushStatus(null);
                setNotificationPreference("enabled", on);
              }}
            />
          </div>
          {NOTIFICATION_KIND_SWITCHES.map(([kind, label]) => (
            <div
              key={kind}
              className={`settings-chat-option settings-chat-switch-option is-nested${notificationPreferences.enabled ? "" : " is-disabled"}`}
            >
              <span>{t(label)}</span>
              <ConfigSwitch
                checked={notificationPreferences[kind]}
                disabled={!notificationPreferences.enabled}
                label={t(label)}
                onChange={(on) => setNotificationPreference(kind, on)}
              />
            </div>
          ))}
          <ComponentGeneralSettings />
        </div>
        <div className="settings-shell-option">
          <span>{t("settings.pushPermissionDescription")}</span>
          <button
            type="button"
            className="config-button config-button-small config-button-secondary"
            disabled={pushRegistering || !notificationPreferences.enabled}
            onClick={() => void registerPush()}
          >
            {pushRegistering ? t("settings.pushRegisterLoading") : t("settings.pushRegister")}
          </button>
        </div>
        {pushStatus && (
          <p
            role="status"
            className="settings-general-error"
            style={pushStatus.kind === "ok" ? { color: "var(--accent)" } : undefined}
          >
            {pushStatus.message}
          </p>
        )}
      </section>

      <section className="settings-general-section">
        <h3 className="settings-general-heading">{t("common.language")}</h3>
        <div role="radiogroup" aria-label={t("common.language")} className="settings-language-options">
          {supportedLocales.map((plugin) => {
            const selected = locale === plugin.id;
            return (
              <button
                key={plugin.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setLocale(plugin.id as typeof locale)}
                className="settings-language-option"
              >
                <span className="settings-language-radio">
                  {selected && <span className="settings-language-radio-dot" />}
                </span>
                <span className="settings-language-label">{plugin.label}</span>
                <span className="settings-language-code">{plugin.id}</span>
              </button>
            );
          })}
        </div>
      </section>

      <MigrationSettings />
      <AboutSettings />
      <ComponentSettings />
    </div>
  );
}

// A phone shows Settings one level at a time: the sections, a section (its list), a row's detail.
type PhoneLevel = "home" | "section" | "detail";

const PHONE_PARENT_LEVEL: Record<PhoneLevel, PhoneLevel> = { home: "home", section: "home", detail: "section" };
const PHONE_LEVEL_DEPTH: Record<PhoneLevel, number> = { home: 0, section: 1, detail: 2 };
const PHONE_LEVEL_EASING = "cubic-bezier(0.2, 0.8, 0.2, 1)";

/**
 * A phone's level change slides the new level in: from the right going in,
 * from the left (a shorter way, fading up) going back, as a navigation stack
 * does. The header's Back and title fade in with it. Only the new level moves
 * (the old one is gone at once), so the main area clips it; nothing moves
 * under prefers-reduced-motion.
 */
function animatePhoneLevelChange(main: HTMLElement | null, header: HTMLElement | null, from: PhoneLevel, to: PhoneLevel) {
  if (!main || typeof main.animate !== "function") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const forward = PHONE_LEVEL_DEPTH[to] > PHONE_LEVEL_DEPTH[from];
  main.animate(forward
    ? [
      { transform: "translateX(100%)", boxShadow: "-12px 0 24px rgba(0, 0, 0, 0.12)" },
      { transform: "translateX(0)", boxShadow: "-12px 0 24px rgba(0, 0, 0, 0)" },
    ]
    : [{ transform: "translateX(-30%)", opacity: 0.4 }, { transform: "translateX(0)", opacity: 1 }], {
    duration: 280,
    easing: PHONE_LEVEL_EASING,
  });
  header?.querySelectorAll<HTMLElement>(".settings-phone-back, .settings-dialog-title").forEach((element) => {
    element.animate([
      { opacity: 0, transform: `translateX(${forward ? 16 : -16}px)` },
      { opacity: 1, transform: "translateX(0)" },
    ], { duration: 220, easing: PHONE_LEVEL_EASING });
  });
}

/**
 * The phone's level, with an entry in the browser history for each level
 * entered, so the system Back gesture goes up one level instead of leaving the
 * page. The entry copies the current history state
 * and keeps the URL. Closing Settings drops the entries it added.
 */
function usePhoneSettingsLevel(isPhone: boolean, openAtHome: boolean) {
  const [level, setLevel] = useState<PhoneLevel>(openAtHome ? "home" : "section");
  // A desktop shows a section, so a window narrowed to a phone's width stays
  // on it instead of falling back to the level the panel opened at.
  if (!isPhone && level !== "section") setLevel("section");
  const levelRef = useRef(level);
  levelRef.current = level;
  const pushedRef = useRef(0);

  useEffect(() => {
    if (!isPhone) return;
    const onPopState = () => {
      if (pushedRef.current === 0) return;
      pushedRef.current -= 1;
      setLevel((current) => PHONE_PARENT_LEVEL[current]);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [isPhone]);

  const enter = useCallback((next: PhoneLevel) => {
    if (!isPhone) return;
    window.history.pushState(window.history.state, "");
    pushedRef.current += 1;
    setLevel(next);
  }, [isPhone]);

  const goUp = useCallback(() => {
    // An entry this panel added: popstate goes up, as the system Back does.
    if (pushedRef.current > 0) window.history.back();
    else setLevel((current) => PHONE_PARENT_LEVEL[current]);
  }, []);

  const dropHistory = useCallback(() => {
    const pushed = pushedRef.current;
    pushedRef.current = 0;
    if (pushed > 0) dropPageEntries(pushed);
  }, []);

  return { level, levelRef, enter, goUp, dropHistory };
}

export function SettingsPanel({
  cwd,
  sessionId,
  initialSection,
  modelsTarget = null,
  openAtHome = false,
  onClose: closeSettings,
  onSessionReloaded,
  quoteSelectionEnabled,
  onQuoteSelectionChange,
  projectTrust,
  onOpenTrustDialog,
  onProjectTrustChanged,
}: Props) {
  const { t, locale } = useI18n();
  const { slots } = useComponentSettings();
  const pages = activeSettingsPages(slots);
  const personalized = slots.some(slot => slot.contributions?.Personalization);
  if (initialSection.startsWith("component:") && !pages.some(page => page.id === initialSection)) initialSection = "general";
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [mountedSections, setMountedSections] = useState<ReadonlySet<SettingsSection>>(
    () => new Set([section]),
  );
  // Which sections need a project is decided once, in packages/component-sdk/src/settings-navigation.ts.
  const sections: { id: SettingsSection; label: string; requiresProject: boolean }[] = ([
    { id: "general", label: t("settings.general") },
    { id: "appearance", label: t("settings.appearanceAndTheme") },
    ...(personalized ? [{ id: "personalization" as const, label: personalizationLabels[locale].tab }] : []),
    { id: "models", label: t("common.models") },
    { id: "skills", label: t("common.skills") },
    { id: "agents", label: t("common.agents") },
    { id: "plugins", label: t("common.plugins") },
    { id: "mcp", label: t("settings.mcp") },
    ...pages.map(({ id, labels }) => ({ id, label: labels[locale] ?? labels.en })),
  ] as const).map((item) => ({ ...item, requiresProject: settingsSectionRequiresProject(item.id) }));
  const available = sections.some(item => item.id === section && (!item.requiresProject || cwd));
  function sectionIcon(id: SettingsSection, size = 16) {
    const page = pages.find(page => page.id === id);
    return page
      ? <ComponentBoundary id={page.componentId}><page.Icon size={size} /></ComponentBoundary>
      : <SettingsSectionIcon section={id} size={size} />;
  }
  const isPhone = useIsMobile();
  const phone = usePhoneSettingsLevel(isPhone, openAtHome);
  const { dropHistory, enter: enterPhoneLevel, goUp: goUpPhoneLevel, levelRef: phoneLevelRef } = phone;
  const headerRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  /** Sections whose draft would be lost by closing, reported by their panels. */
  const dirtySectionsRef = useRef(new Set<SettingsSection>());
  const reportDirty = useCallback((section: SettingsSection, dirty: boolean) => {
    if (dirty) dirtySectionsRef.current.add(section);
    else dirtySectionsRef.current.delete(section);
  }, []);
  const reportModelsDirty = useCallback((dirty: boolean) => reportDirty("models", dirty), [reportDirty]);
  const reportAgentsDirty = useCallback((dirty: boolean) => reportDirty("agents", dirty), [reportDirty]);
  const shownPhoneLevelRef = useRef(phone.level);
  // Before paint, so the new level never shows in place first.
  useLayoutEffect(() => {
    const from = shownPhoneLevelRef.current;
    shownPhoneLevelRef.current = phone.level;
    if (isPhone && from !== phone.level) animatePhoneLevelChange(mainRef.current, headerRef.current, from, phone.level);
  }, [isPhone, phone.level]);
  const onClose = useCallback(() => {
    if (dirtySectionsRef.current.size > 0 && !window.confirm(t("settings.discardChanges"))) return;
    dropHistory();
    closeSettings();
  }, [closeSettings, dropHistory, t]);
  // The system Back: up a level, as the header's Back, then out of Settings.
  // Held at every level, so the entries under Settings' own ones stay put.
  useBackToClose(isPhone, () => {
    if (phone.level === "home") onClose();
    else goUpPhoneLevel();
  });
  const sectionLabel = sections.find((item) => item.id === section)?.label ?? t("settings.title");
  // Named by the detail's active row (ConfigSidebarItem); none until one reports.
  const [detailTitle, setDetailTitle] = useState<string | null>(null);
  const detailNavigation = useMemo<ConfigDetailNavigation>(() => ({
    detailOpen: phone.level === "detail",
    openDetail: () => {
      if (phoneLevelRef.current !== "section") return;
      setDetailTitle(null);
      enterPhoneLevel("detail");
    },
    closeDetail: () => {
      if (phoneLevelRef.current === "detail") goUpPhoneLevel();
    },
    reportDetailTitle: setDetailTitle,
  }), [enterPhoneLevel, goUpPhoneLevel, phone.level, phoneLevelRef]);

  useEffect(() => setLastSettingsSection(initialSection), [initialSection]);

  // Bubble phase, unless something nearer handled the key. The trust dialog,
  // which opens above Settings, takes Escape in the capture phase and stops it,
  // so one Escape closes that dialog and leaves Settings open.
  useEffect(() => listenForPanelEscape(document, onClose), [onClose]);

  // Focus moves into Settings as it opens and back to what had it once it closes. Left
  // on the chat composer (a bare /mcp opens Settings from there), Escape would reach the
  // composer first and stop a running agent, which also kept Settings open. A layout
  // effect, so the opener is read before a section focuses its own search box.
  const dialogRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => focusModalPanel(document, dialogRef.current, {
    restoreTextEntry: !window.matchMedia?.("(pointer: coarse)").matches,
  }), []);

  useEffect(() => {
    if (available) return;
    setSection("general");
    setMountedSections((current) => new Set(current).add("general"));
    setLastSettingsSection("general");
  }, [available]);

  const activateSection = (nextSection: SettingsSection) => {
    setMountedSections((current) => new Set(current).add(nextSection));
    setSection(nextSection);
    setLastSettingsSection(nextSection);
  };

  const openSectionFromHome = (nextSection: SettingsSection) => {
    activateSection(nextSection);
    enterPhoneLevel("section");
  };

  const sectionHost = (id: SettingsSection, content: ReactNode) => mountedSections.has(id) ? (
    <div
      key={id}
      hidden={section !== id || phone.level === "home"}
      data-phone-level={isPhone ? phone.level : undefined}
      className="settings-section-host"
    >
      {content}
    </div>
  ) : null;

  return (
    <Dialog
      open
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogPortal>
        <DialogBackdrop className="settings-dialog-backdrop z-[1000]" />
        <DialogPopup
          ref={dialogRef}
          aria-label={t("settings.title")}
          viewportClassName="z-[1000] p-0 sm:p-2"
          onKeyDown={(event) => {
            if (event.key === "Escape") event.stopPropagation();
          }}
          className="settings-dialog-surface"
        >
        <div ref={headerRef} className="settings-dialog-header">
          {isPhone && phone.level !== "home" && (() => {
            const backName = phone.level === "detail" ? sectionLabel : t("settings.title");
            return (
              <button
                type="button"
                className="settings-phone-back"
                onClick={goUpPhoneLevel}
                aria-label={t("settings.backTo", { name: backName })}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m15 18-6-6 6-6" />
                </svg>
                <span>{backName}</span>
              </button>
            );
          })()}
          {/* A phone names the level it shows: Settings, the section, the detail's row. */}
          <strong className="settings-dialog-title">
            {!isPhone || phone.level === "home"
              ? t("settings.title")
              : phone.level === "section" ? sectionLabel : detailTitle}
          </strong>
          <nav aria-label={t("settings.title")} className="settings-section-tabs">
            {sections.map((item) => {
              const selected = section === item.id;
              const disabled = item.requiresProject && !cwd;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="settings-section-tab"
                  disabled={disabled}
                  title={disabled ? t("settings.projectRequired") : item.label}
                  aria-current={selected ? "page" : undefined}
                  onClick={() => activateSection(item.id)}
                >
                  {sectionIcon(item.id)}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
          <Button variant="ghost" size="icon" onClick={onClose} title={t("i18n.close")} aria-label={t("i18n.close")} className="config-close-button settings-dialog-close">×</Button>
        </div>

        <main ref={mainRef} className="settings-dialog-main">
          <h2 className="settings-section-title">{sectionLabel}</h2>
          {isPhone && phone.level === "home" && (
            <nav aria-label={t("settings.title")} className="settings-phone-home">
              {sections.map((item) => {
                const disabled = item.requiresProject && !cwd;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="settings-phone-home-item"
                    disabled={disabled}
                    aria-describedby={disabled ? `settings-phone-home-${item.id}-note` : undefined}
                    onClick={() => openSectionFromHome(item.id)}
                  >
                    {sectionIcon(item.id, 20)}
                    <span className="settings-phone-home-label">
                      <span>{item.label}</span>
                      {disabled && (
                        <span id={`settings-phone-home-${item.id}-note`} className="settings-phone-home-note">
                          {t("settings.projectRequired")}
                        </span>
                      )}
                    </span>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="settings-phone-home-chevron">
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                );
              })}
            </nav>
          )}
          <ConfigDetailNavigationContext.Provider value={detailNavigation}>
          {sectionHost("general", <GeneralSettings sessionId={sessionId} onSessionReloaded={onSessionReloaded} quoteSelectionEnabled={quoteSelectionEnabled} onQuoteSelectionChange={onQuoteSelectionChange} />)}
          {sectionHost("appearance", <AppearanceSettings />)}
          {personalized && section === "personalization" && phone.level !== "home" && sectionHost(section, <PersonalizationSettings cwd={cwd} />)}
          {sectionHost("models", <ModelsConfig embedded cwd={cwd} onClose={onClose} onDirtyChange={reportModelsDirty} initialTarget={initialSection === "models" ? modelsTarget : null} />)}
          {/* Visited sections stay mounted, so the ones whose answer depends on trust take the page's
              status and load again in place when trusting from Settings › MCP changes it. */}
          {cwd && sectionHost("skills", <SkillsConfig embedded key={cwd} cwd={cwd} trust={projectTrust} onClose={onClose} />)}
          {cwd && sectionHost("agents", <AgentsConfig embedded key={cwd} cwd={cwd} sessionId={sessionId} trust={projectTrust} onClose={onClose} onReloaded={onSessionReloaded} onDirtyChange={reportAgentsDirty} />)}
          {cwd && sectionHost("plugins", <PluginsConfig embedded key={cwd} cwd={cwd} sessionId={sessionId} trust={projectTrust} onClose={onClose} onReloaded={onSessionReloaded} />)}
          {/* No project needed: the global mcp.json is listed alone, and a project adds its group. */}
          {sectionHost("mcp", <McpConfig embedded key={cwd ?? ""} cwd={cwd} trust={projectTrust} onTrustProject={onOpenTrustDialog} onProjectTrustChanged={onProjectTrustChanged} onClose={onClose} />)}
          {pages.map(({ id, componentId, Section }) => sectionHost(id,
            <ComponentBoundary id={componentId}>
              <Section active={section === id} onDirtyChange={dirty => reportDirty(id, dirty)} />
            </ComponentBoundary>,
          ))}
          </ConfigDetailNavigationContext.Provider>
        </main>
        </DialogPopup>
      </DialogPortal>
    </Dialog>
  );
}
