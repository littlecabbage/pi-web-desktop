export interface SessionOptions<Level extends string> {
  toolNames?: string[];
  initialModel?: { provider: string; modelId: string };
  thinkingLevel?: Level;
}

export interface SessionState extends Record<string, unknown> {
  model?: { id: string; provider: string };
  thinkingLevel?: string;
}

/** A subscription can release its own listener, never the session or its commands. */
export interface SessionEvents<Event, Message> {
  readonly isStreaming: boolean;
  readonly streamingMessage: Message | null | undefined;
  isAlive?(): boolean;
  isExtensionShutdownRequested?(): boolean;
  extensionFrameEvents?(): Event[];
  onEvent(listener: (event: Event) => void): () => void;
}

export interface ActiveSession<Events> {
  state(): Promise<SessionState>;
  submit(command: Record<string, unknown>): Promise<unknown>;
  stop(type: "abort" | "abort_bash" | "abort_compaction"): Promise<unknown>;
  events(): Events;
  renew(): { running: boolean; awaitingInput: boolean };
}

export interface AgentRuntime<Events, Level extends string> {
  create(cwd: string, options: SessionOptions<Level>): Promise<{ sessionId: string; session: ActiveSession<Events> }>;
  live(id: string, commandType?: string): ActiveSession<Events> | undefined;
  resume(id: string, file: string, toolNames?: string[]): Promise<ActiveSession<Events>>;
  setTools(id: string, toolNames?: string[]): Promise<{ sessionId: string; recreated: boolean }>;
  resolvePath(id: string): Promise<string | null | undefined>;
  wasDeleted(id: string): boolean;
  subagentsActive(id: string): boolean;
}
