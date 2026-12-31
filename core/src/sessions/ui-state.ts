import {
  applySessionUiStateRequest,
  MAX_PROJECT_NAMES,
  PROJECT_NAMES_MAX_BYTES,
  storedProjectName,
  type SessionUiState,
  type SessionUiStateRequest,
} from "@pi-web-desktop/contracts/session-ui-state";

// Only the server can forget deleted sessions. The wire format accepts no such request.
export type SessionUiChange = SessionUiStateRequest | { action: "forget"; ids: readonly string[] };

export function hasSessionUiEntries(state: SessionUiState, ids: readonly string[]): boolean {
  return ids.some(id => Object.hasOwn(state.sessions, id) || (state.readAt && Object.hasOwn(state.readAt, id)));
}

function forget(state: SessionUiState, ids: readonly string[]): SessionUiState | undefined {
  if (!hasSessionUiEntries(state, ids)) return;
  const sessions = { ...state.sessions };
  const readAt = { ...state.readAt };
  for (const id of ids) {
    delete sessions[id];
    delete readAt[id];
  }
  const next = { ...state, sessions };
  if (Object.keys(readAt).length > 0) next.readAt = readAt;
  else delete next.readAt;
  return next;
}

/** A no-op has no new revision or document to persist. */
export function nextSessionUiState(state: SessionUiState, change: SessionUiChange, now: number): SessionUiState | undefined {
  let next;
  if (change.action === "forget") next = forget(state, change.ids);
  else {
    const result = applySessionUiStateRequest(state, change, now);
    if (result.changed) next = result.state;
  }
  return next && { ...next, revision: state.revision + 1 };
}

/** A full names list keeps the previous value. Tell the client that its optimistic edit did not stick. */
export function projectNameRefusal(state: SessionUiState, request: SessionUiStateRequest): string | undefined {
  if (request.action === "rename-project" && request.name !== null && storedProjectName(state, request.projectKey) !== request.name) {
    return `No room for another project name (at most ${MAX_PROJECT_NAMES}, ${PROJECT_NAMES_MAX_BYTES / 1024} KiB in all)`;
  }
}
