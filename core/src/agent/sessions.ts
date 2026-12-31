import type { ActiveSession, AgentRuntime, SessionOptions } from "../ports/agent.ts";

type Command = Record<string, unknown>;

type Subscription<Events> =
  | { kind: "missing" }
  | { kind: "ended" }
  | { kind: "cancelled" }
  | { kind: "open"; source: Promise<Events> };

function dispatch<Events>(session: ActiveSession<Events>, command: Command) {
  const { type } = command;
  if (type === "abort" || type === "abort_bash" || type === "abort_compaction") {
    return session.stop(type);
  }
  return session.submit(command);
}

export function createAgentSessions<Events, Level extends string>(runtime: AgentRuntime<Events, Level>) {
  return {
    async create(cwd: string, options: SessionOptions<Level>, command: Command) {
      const { sessionId, session } = await runtime.create(cwd, options);
      // State is available at the first blocking startup dialog. The page needs
      // the real id before it can connect and answer that dialog.
      const { model, thinkingLevel } = await session.state();
      const data = command.type === "ensure_session" ? null : await dispatch(session, command);
      return { sessionId, data, model: model ? { provider: model.provider, modelId: model.id } : null, thinkingLevel };
    },

    async submit(id: string, command: Command & { type: string }, toolNames?: string[]) {
      if (command.type === "set_tools") return { data: await runtime.setTools(id, toolNames) };

      // A registered session may still be binding extensions. In particular,
      // never queue a dialog answer or Stop behind the startup it unblocks.
      let session = runtime.live(id, command.type);
      if (!session) {
        const file = await runtime.resolvePath(id);
        if (!file) return null;
        session = await runtime.resume(id, file, toolNames);
      }
      return { data: await dispatch(session, command) };
    },

    async subscribe(id: string, signal: AbortSignal): Promise<Subscription<Events>> {
      if (signal.aborted) return { kind: "cancelled" };
      const session = runtime.live(id);
      if (session) return { kind: "open", source: Promise.resolve(session.events()) };
      const file = await runtime.resolvePath(id);
      if (!file) return { kind: runtime.wasDeleted(id) ? "ended" : "missing" };
      if (signal.aborted) return { kind: "cancelled" };
      // Send stream headers while a cold start is pending. A request's signal
      // must not cancel the shared startup that other pages are waiting on.
      return { kind: "open", source: runtime.resume(id, file).then(active => active.events()) };
    },

    state(id: string) {
      return runtime.live(id)?.state();
    },

    renew(id: string) {
      const activity = runtime.live(id)?.renew() ?? { running: false, awaitingInput: false };
      return { ...activity, subagentsActive: runtime.subagentsActive(id) };
    },
  };
}
