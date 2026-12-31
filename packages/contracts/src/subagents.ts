export interface DebugSubagentRun {
  sessionId: string;
  parentSessionId: string;
  status: string;
  profile: string | null;
  background: boolean;
  resumed: boolean;
  /** When this run (or resume) entered the run map. */
  dispatchedAt: number | null;
  abortRequested: boolean;
  mcpWaiting: boolean;
}

/** A background run's completion still being delivered to its parent (`notifyParent()`). */
export interface DebugParentNotification {
  sessionId: string;
  parentSessionId: string;
  since: number | null;
}
