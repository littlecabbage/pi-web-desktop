import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SessionTitleActionProps } from "@pi-web-desktop/component-sdk/web";
import { errorMessage } from "@pi-web-desktop/contracts/errors";

type AutoNameStatus =
  | { kind: "idle" }
  | { kind: "naming" }
  | { kind: "success" }
  | { kind: "error"; message: string };

export function useTitleGeneration(
  { sessionId, saved, hasMessages, onStart, onTitle, signal }: SessionTitleActionProps & { signal: AbortSignal },
  requestTitle: (sessionId: string, signal: AbortSignal) => Promise<string>,
) {
  const [autoNameStatus, setAutoNameStatus] = useState<AutoNameStatus>({ kind: "idle" });
  const pending = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    const cancel = () => {
      pending.current?.abort();
      pending.current = null;
    };
    setAutoNameStatus((current) => current.kind === "idle" ? current : { kind: "idle" });
    signal.addEventListener("abort", cancel);
    return () => {
      signal.removeEventListener("abort", cancel);
      cancel();
    };
  }, [signal, sessionId]);

  useEffect(() => {
    if (autoNameStatus.kind !== "success" && autoNameStatus.kind !== "error") return;
    const timer = setTimeout(() => setAutoNameStatus({ kind: "idle" }), autoNameStatus.kind === "success" ? 1800 : 5000);
    return () => clearTimeout(timer);
  }, [autoNameStatus.kind]);

  async function generate() {
    if (!sessionId || disabled || pending.current || signal.aborted) return;
    const controller = new AbortController();
    pending.current = controller;
    onStart();
    setAutoNameStatus({ kind: "naming" });
    try {
      const title = await requestTitle(sessionId, controller.signal);
      if (controller.signal.aborted) return;
      onTitle(title);
      setAutoNameStatus({ kind: "success" });
    } catch (error) {
      if (!controller.signal.aborted) setAutoNameStatus({ kind: "error", message: errorMessage(error) });
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }

  const disabled = !saved || !hasMessages || autoNameStatus.kind === "naming";
  return { autoNameStatus, disabled, generate };
}
