import type { SubagentSessionStatus } from "./sessions.ts";
import type { ThinkingLevel } from "./thinking-levels.ts";

export type SubagentCodemode = "inherit" | "on" | "off";
export type SubagentMcp = "on" | "off";
export type SubagentScope = "builtin" | "global" | "workspace" | "project";
export type SubagentWritableScope = Extract<SubagentScope, "global" | "project">;

export interface SubagentProfile {
  name: string;
  displayName: string;
  description: string;
  systemPrompt: string;
  tools: string[];
  extensionTools?: string[];
  /** Raw `ext:` deny selectors, resolved against the loaded extensions at spawn time. */
  disallowedExtensionTools?: string[];
  /** Omitted = SDK on-demand discovery; [] = explicitly no selected skills. */
  skills?: string[];
  /** Omitted = every enabled extension; [] = none. Names only, resolved like `ext:` selectors. */
  extensions?: string[];
  loadSkills: boolean;
  loadExtensions: boolean;
  /** Whether this profile enables Pi Web's codemode tool. Omitted profiles are disabled. */
  codemode?: SubagentCodemode;
  /** Whether its children connect the servers in `mcp.json`. Omitted profiles do not. */
  mcp?: SubagentMcp;
  model?: string;
  thinking?: ThinkingLevel;
  maxTurns?: number;
  inheritContext: boolean;
  runInBackground: boolean;
  promptMode: "replace" | "append";
  color?: string;
  isolation?: "worktree" | "off";
  persistSession?: boolean;
  enabled: boolean;
  scope: SubagentScope;
  filePath?: string;
}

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
export interface SubagentToolDetails {
  kind: "pi-web-subagent";
  sessionId: string;
  profile: string;
  description: string;
  status: SubagentSessionStatus;
  runInBackground: boolean;
  createdAt: string;
  completedAt?: string;
  error?: string;
  worktreePath?: string;
  worktreeBranch?: string;
  worktreeCleanupError?: string;
}
