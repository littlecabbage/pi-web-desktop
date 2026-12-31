import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useI18n } from "@/hooks/useI18n";
import { disposition, isCommand, rewrite } from "./client";
import type { ModelRef } from "@pi-web-desktop/contracts/model-choice";
import { maxDraftLength, timeoutMs, type RewriteMode } from "./contract";
import { labels } from "./labels";
import { parsePreference, readPreference, usePreference } from "./preference";
import styles from "./optimizer.module.css";

interface Props {
  draft: string;
  draftKey?: string;
  cwd: string;
  sessionId?: string;
  chatOnly: boolean;
  model?: { provider: string; modelId: string } | null;
  modelSwitching?: boolean;
  commands?: { name: string }[];
  commandsLoading?: boolean;
  images: readonly unknown[];
  references: readonly unknown[];
  blocked: boolean;
  host: HTMLDivElement;
  mobile: boolean;
  composing: RefObject<boolean>;
  textarea: RefObject<HTMLTextAreaElement | null>;
  replace: (text: string) => void;
  openSettings?: (section: "personalization") => void;
}

type Panel =
  | { kind: "menu" }
  | { kind: "message"; message: string; error?: boolean }
  | { kind: "undo"; original: string; applied: string }
  | { kind: "running"; mode: RewriteMode; text: string }
  | { kind: "review"; mode: RewriteMode; text: string };

function name(model: ModelRef | null | "invalid", fallback: string) {
  return model && model !== "invalid" ? model.provider + "/" + model.id : fallback;
}

export default function PromptOptimizer({
  draft, draftKey, cwd, sessionId, chatOnly, model, modelSwitching, commands, commandsLoading, images, references,
  blocked, host, mobile, composing, textarea, replace, openSettings,
}: Props) {
  const { locale, t } = useI18n();
  const copy = labels[locale];
  const [panel, setPanel] = useState<Panel | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const raw = { quick: usePreference("quick"), deep: usePreference("deep") };
  const current = model && { provider: model.provider, id: model.modelId };
  const choice = (mode: RewriteMode) => parsePreference(raw[mode]) ?? current ?? null;
  const caption = (mode: RewriteMode) => name(choice(mode), raw[mode] === null ? t("chat.selectModel") : copy.unavailable);
  const hidden = isCommand(draft, commands);
  // Loading slash commands can assign a real session ID to a new draft.
  const disabled = hidden || blocked || (!!commandsLoading && draft.trimStart().startsWith("/"));
  const canStart = (mode: RewriteMode) => !disabled && !(modelSwitching && raw[mode] === null);

  const cancel = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setPanel(null);
  }, []);

  useLayoutEffect(() => {
    cancel();
    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [cancel, draftKey, cwd, sessionId, chatOnly, model?.provider, model?.modelId, modelSwitching,
    raw.quick, raw.deep, images, references, disabled]);

  // An input event invalidates the request even if the next edit restores the original text.
  useLayoutEffect(() => {
    const field = textarea.current;
    field?.addEventListener("input", cancel);
    field?.addEventListener("compositionstart", cancel);
    return () => {
      field?.removeEventListener("input", cancel);
      field?.removeEventListener("compositionstart", cancel);
    };
  }, [textarea, cancel]);

  const previousDraft = useRef(draft);
  useLayoutEffect(() => {
    // Programmatic draft changes, including sending and recalling a queued message.
    if (previousDraft.current !== draft && panel && !(panel.kind === "undo" && draft === panel.applied)) cancel();
    previousDraft.current = draft;
  }, [draft, panel, cancel]);

  const kind = panel?.kind;
  useEffect(() => {
    if (!kind) return;
    if (kind === "menu") popup.current?.querySelector<HTMLButtonElement>("button:enabled")?.focus({ preventScroll: true });
    const inside = (target: EventTarget | null) => target instanceof Node
      && (controls.current?.contains(target) || popup.current?.contains(target));
    function outside(e: PointerEvent) {
      if (kind === "menu" && !inside(e.target)) cancel();
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape" || e.isComposing || composing.current || e.defaultPrevented) return;
      if (!inside(e.target) && e.target !== textarea.current && e.target !== document.body) return;
      e.preventDefault();
      e.stopPropagation();
      cancel();
      textarea.current?.focus();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [kind, textarea, composing, cancel]);

  function apply(text: string) {
    if (textarea.current?.value !== draft || composing.current) return cancel();
    replace(text);
    setPanel({ kind: "undo", original: draft, applied: text });
  }

  async function start(mode: RewriteMode) {
    if (request.current || !canStart(mode) || composing.current || textarea.current?.value !== draft) return;
    const fail = (message: string) => setPanel({ kind: "message", message, error: true });
    const selected = choice(mode);
    if (!selected) return fail(t("chat.selectModel"));
    if (selected === "invalid" || readPreference(mode) !== raw[mode]) return fail(copy.unavailable);
    if (Array.from(draft).length > maxDraftLength) return fail(copy.tooLong);
    const input = { mode, draft, model: selected, cwd, sessionId, chatOnly };
    const controller = new AbortController();
    request.current = controller;
    const stillCurrent = () => request.current === controller && !controller.signal.aborted
      && textarea.current?.value === draft && !composing.current;
    const timer = window.setTimeout(() => {
      if (request.current !== controller) return;
      cancel();
      fail(copy.timeout);
    }, timeoutMs[mode]);
    setPanel({ kind: "running", mode, text: "" });
    try {
      const result = await rewrite(input, controller.signal, (text) => {
        if (stillCurrent()) setPanel({ kind: "running", mode, text });
      });
      if (!stillCurrent()) return;
      request.current = null;
      if (readPreference(mode) !== raw[mode]) return cancel();
      if (result.type === "error") return fail(copy[result.code]);
      const text = result.text.replace(/\r\n?/g, "\n");
      switch (disposition(input, text, commands)) {
        case "failed": return fail(copy.failed);
        case "unchanged": return setPanel({ kind: "message", message: copy.unchanged });
        case "review": return setPanel({ kind: "review", mode, text });
        case "apply": return apply(text);
      }
    } finally {
      window.clearTimeout(timer);
      if (request.current === controller) request.current = null;
    }
  }

  if (hidden) return null;
  const busy = kind === "running" || kind === "review";
  const settings = openSettings && (
    <button type="button" onClick={() => { cancel(); openSettings("personalization"); }}>{copy.settings}</button>
  );
  const toggle = () => kind === "menu" ? cancel() : setPanel({ kind: "menu" });
  const title = mobile ? copy.title : copy.quick + " · " + caption("quick");
  const buttons = (
    <div className={styles.controls} ref={controls}>
      <button type="button" title={title} aria-label={title} aria-expanded={mobile ? kind === "menu" : undefined}
        disabled={busy || (mobile ? disabled : !canStart("quick"))} onClick={mobile ? toggle : () => start("quick")}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
          <path d="M10 4C11 10 12 11 18 12C12 13 11 14 10 20C9 14 8 13 2 12C8 11 9 10 10 4Z" />
          <path d="M19 2V8M16 5H22M19 16V21M16.5 18.5H21.5" strokeLinecap="round" />
        </svg>
      </button>
      {!mobile && <button type="button" disabled={busy || disabled} title={copy.title} aria-label={copy.title}
        aria-expanded={kind === "menu"} onClick={toggle}>
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="m2 4 4 4 4-4" /></svg>
      </button>}
    </div>
  );
  if (!panel) return buttons;

  const preview = panel.kind === "running" || panel.kind === "review";
  const content = (
    <div ref={popup} className={styles.popup} data-kind={panel.kind} role="group" aria-label={copy.title}>
      {panel.kind === "menu" ? <>
        {(["quick", "deep"] as const).map((mode) => (
          <button type="button" key={mode} disabled={!canStart(mode)} onClick={() => start(mode)}>
            {copy[mode]}<small dir="auto">{caption(mode)}</small>
          </button>
        ))}
        {settings}
      </> : <>
        {preview && panel.text && <div className={styles.text} dir="auto">{panel.text}</div>}
        <div className={styles.actions}>
          <span role={panel.kind === "message" && panel.error ? "alert" : "status"}>
            {preview ? copy[panel.mode] + (panel.kind === "running" ? "…" : "") :
              panel.kind === "undo" ? copy.applied : panel.message}
          </span>
          {panel.kind === "message" && panel.error && settings}
          {panel.kind === "undo" && <button type="button" onClick={() => {
            if (textarea.current?.value === panel.applied && !composing.current) replace(panel.original);
            cancel();
          }}>{t("sidebar.undo")}</button>}
          <button type="button" onClick={cancel}>{preview ? t("i18n.cancel") : t("i18n.close")}</button>
          {panel.kind === "review" && <button type="button" className={styles.apply}
            onClick={() => apply(panel.text)}>{copy.apply}</button>}
        </div>
      </>}
    </div>
  );
  return <>{buttons}{createPortal(content, host)}</>;
}
