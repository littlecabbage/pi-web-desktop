import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import { missingCwdFromBody } from "@pi-web-desktop/contracts/missing-cwd";
import type { NewSessionTarget } from "@pi-web-desktop/contracts/workspace";

interface WorkspaceActions {
  resume: () => void;
  start: (target: NewSessionTarget) => void;
}

interface Actions extends WorkspaceActions {
  chooseFolder: () => void;
}

export function openHomeTarget(target: NewSessionTarget, freshCwd: string | null, actions: WorkspaceActions) {
  // Reuse the mounted composer, including its draft and attachments, when
  // a recent card or the directory picker selected its working directory.
  if (target.cwd === freshCwd) actions.resume();
  else actions.start(target);
}

export async function openHomeProject(root: string, freshCwd: string | null, actions: Actions, signal: AbortSignal) {
  const response = await fetch("/api/cwd/validate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cwd: root }),
    signal,
  });
  const data = await response.json().catch(() => null) as NewSessionTarget | null;
  if (signal.aborted) return;

  if (!response.ok && missingCwdFromBody(data)) {
    actions.chooseFolder();
    return;
  }
  if (!response.ok || !data?.cwd || !data.projectRoot || !data.projectKey) {
    throw new Error("Project folder validation failed");
  }

  openHomeTarget({ cwd: data.cwd, projectRoot: data.projectRoot, projectKey: data.projectKey }, freshCwd, actions);
}
