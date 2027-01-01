import type { SessionScope } from "../session-types";
import { useRef, useLayoutEffect } from "react";
import { getPreferredToolPreset, setPreferredToolPreset } from "@web/sessions/preferences/tool-preset-preference";
import { workspaceKeyOf } from "@web/storage/workspace-memory";
import type { ToolPreset } from "@pi-web-desktop/contracts/tool-presets";
import type { useRunState } from "../lifecycle/useRunState";
import type { useSessionBindings } from "../lifecycle/useSessionBindings";

export function useSessionPreset({ scope, run, bindings }: {
  scope: SessionScope;
  run: ReturnType<typeof useRunState>;
  bindings: ReturnType<typeof useSessionBindings>;
}) {
  const { session, newSessionCwd, newSessionDraftKey, isNew } = scope;
  const { setToolPreset } = run;
  const { sessionIdRef, ensuringNewSessionRef, newSessionPromotedRef } = bindings;

  const setToolPresetState = scope.setToolPreset ?? setToolPreset;
  const existingSessionId = session?.id;

  // The tool preset is remembered per project (#2204). A fresh composer's project can be known only
  // after its first renders (a worktree's key is its cwd until the sidebar's listing answers): what
  // was picked meanwhile is remembered for the real project too, else that project's pick is shown.
  // An existing session shows the pick only until its own selection has loaded, so it reads it once.
  const presetProjectKey = scope.projectKey ?? (session ? workspaceKeyOf(session) : newSessionCwd);
  const presetProjectKeyRef = useRef(presetProjectKey);
  const pickedToolPresetRef = useRef<ToolPreset | null>(null);
  useLayoutEffect(() => {
    presetProjectKeyRef.current = presetProjectKey;
    if (!presetProjectKey) return;
    if (pickedToolPresetRef.current) {
      setPreferredToolPreset(presetProjectKey, pickedToolPresetRef.current);
      return;
    }
    // A session started, or starting, has the preset the composer showed then.
    if (!isNew || sessionIdRef.current || ensuringNewSessionRef.current) return;
    setToolPresetState(getPreferredToolPreset(presetProjectKey));
  }, [isNew, presetProjectKey, setToolPresetState, ensuringNewSessionRef, sessionIdRef]);
  useLayoutEffect(() => {
    if (!existingSessionId || newSessionPromotedRef.current || !presetProjectKeyRef.current) return;
    setToolPresetState(getPreferredToolPreset(presetProjectKeyRef.current));
  }, [existingSessionId, setToolPresetState, newSessionPromotedRef]);

  const composerDraftKey = session?.id ?? newSessionDraftKey ?? undefined;

  return { setToolPresetState, composerDraftKey, presetProjectKeyRef, pickedToolPresetRef };
}
