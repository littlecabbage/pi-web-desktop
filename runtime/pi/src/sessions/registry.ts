import { isServiceClosing, serviceLifecycle } from "@pi-web-desktop/core/events/service-lifecycle";

interface RegisteredSession {
  readonly sessionId: string;
  isAlive(): boolean;
  isChatOnly(): boolean;
  start(): void;
  beginExtensionBinding(): void;
  onDestroy(callback: () => void): void;
  destroy(): void;
  shutdown(): Promise<void>;
  waitUntilDisposed(timeoutMs: number): Promise<boolean>;
}

type Started<S> = { session: S; realSessionId: string };
type ClosingWait = { done: boolean; promise: Promise<void> };

// Each route bundle has its own module instance. Keep the existing keys on the
// process-wide host so reloads share the sessions and their outstanding work.
interface RegistryHost<S extends RegisteredSession> {
  process: Pick<NodeJS.Process, "once" | "off">;
  __piSessions?: Map<string, S>;
  __piStartLocks?: Map<string, Promise<Started<S>>>;
  __piStartRegisteredIds?: Map<string, string>;
  __piStartingSessionCwds?: Map<string, number>;
  __piClosingSessionWaits?: WeakMap<S, ClosingWait>;
}

export function createSessionRegistry<S extends RegisteredSession>(host: RegistryHost<S>, shutdownDeadlineMs: number) {
  function sessions(): Map<string, S> {
    if (!host.__piSessions) {
      host.__piSessions = new Map();
      serviceLifecycle(host.process).onShutdown(
        async () => {
          const active = Array.from(host.__piSessions?.values() ?? []);
          await Promise.allSettled(active.map((session) => session.shutdown()));
        },
        () => host.__piSessions?.forEach((session) => session.destroy()),
      );
    }
    return host.__piSessions;
  }

  function register(wrapper: S, startKey = wrapper.sessionId): void {
    // SDK creation can finish after the signal has drained the live registry.
    if (isServiceClosing(host.process)) {
      wrapper.destroy();
      throw new Error("pi-web server shutting down");
    }
    const registry = sessions();
    const id = wrapper.sessionId;
    wrapper.onDestroy(() => {
      if (registry.get(id) === wrapper) registry.delete(id);
    });
    // A pre-reload wrapper may still unregister by id alone.
    const previous = registry.get(id);
    if (previous && previous !== wrapper && typeof previous.onDestroy === "function") {
      previous.onDestroy(() => {});
    }
    registry.set(id, wrapper);
    wrapper.start();
    if (!wrapper.isChatOnly()) wrapper.beginExtensionBinding();
    if (startKey !== id) {
      try {
        if (!(host.__piStartRegisteredIds instanceof Map)) host.__piStartRegisteredIds = new Map();
        host.__piStartRegisteredIds.set(startKey, id);
      } catch { /* Debug bookkeeping cannot fail a start. */ }
    }
  }

  function startingIds(): string[] {
    const locks = host.__piStartLocks;
    if (!(locks instanceof Map)) return [];
    const registered = host.__piStartRegisteredIds;
    const ids: string[] = [];
    for (const key of locks.keys()) {
      const registeredId = registered instanceof Map ? registered.get(key) : undefined;
      const id = typeof registeredId === "string" && registeredId ? registeredId : key;
      const wrapper = host.__piSessions instanceof Map ? host.__piSessions.get(id) : undefined;
      try {
        if (wrapper?.isAlive?.() === true) continue;
      } catch { /* A stale wrapper is still starting. */ }
      ids.push(key);
    }
    return ids;
  }

  function closingWait(id: string): Promise<void> | null {
    const closing = sessions().get(id);
    if (!closing || closing.isAlive() || typeof closing.waitUntilDisposed !== "function") return null;
    const waits = host.__piClosingSessionWaits ??= new WeakMap<S, ClosingWait>();
    let wait = waits.get(closing);
    if (!wait) {
      // The closing wrapper owns the file through extension binding and
      // session_shutdown. Both have their own deadline. All callers share
      // one bound so a stalled dispose cannot postpone the next start forever.
      const entry = { done: false, promise: Promise.resolve() };
      entry.promise = closing.waitUntilDisposed(2 * shutdownDeadlineMs + 1_000)
        .then((disposed) => {
          if (!disposed) console.warn(`[pi-web] session ${id} is still shutting down; starting it again anyway`);
        })
        .finally(() => { entry.done = true; });
      waits.set(closing, entry);
      wait = entry;
    }
    return wait.done ? null : wait.promise;
  }

  function start(key: string, create: (trackCwd: (cwd: string) => void) => Promise<S>): Promise<Started<S>> {
    if (isServiceClosing(host.process)) return Promise.reject(new Error("pi-web server shutting down"));
    // A session_start dialog can be answered through the registered wrapper
    // before its original start promise resolves.
    const existing = sessions().get(key);
    if (existing?.isAlive()) return Promise.resolve({ session: existing, realSessionId: key });
    const locks = host.__piStartLocks ??= new Map<string, Promise<Started<S>>>();
    const pending = locks.get(key);
    if (pending) return pending;

    const { promise, resolve, reject } = Promise.withResolvers<Started<S>>();
    locks.set(key, promise);
    let startingCwd: string | undefined;
    function trackCwd(cwd: string) {
      const cwds = host.__piStartingSessionCwds ??= new Map<string, number>();
      cwds.set(cwd, (cwds.get(cwd) ?? 0) + 1);
      startingCwd = cwd;
    }
    async function launch() {
      try {
        for (let wait = closingWait(key); wait; wait = closingWait(key)) {
          await wait;
          const replacement = sessions().get(key);
          if (replacement?.isAlive()) return { session: replacement, realSessionId: key };
        }
        if (isServiceClosing(host.process)) throw new Error("pi-web server shutting down");
        const session = await create(trackCwd);
        return { session, realSessionId: session.sessionId };
      } finally {
        if (locks.get(key) === promise) locks.delete(key);
        try { host.__piStartRegisteredIds?.delete(key); } catch { /* Debug only. */ }
        const cwds = host.__piStartingSessionCwds;
        if (startingCwd !== undefined && cwds) {
          const remaining = (cwds.get(startingCwd) ?? 1) - 1;
          if (remaining > 0) cwds.set(startingCwd, remaining);
          else cwds.delete(startingCwd);
        }
      }
    }
    void launch().then(resolve, reject);
    return promise;
  }

  return {
    all: (): ReadonlyMap<string, S> => sessions(),
    peek: (): ReadonlyMap<string, S> | undefined => host.__piSessions,
    pendingStart: (id: string) => host.__piStartLocks?.get(id),
    isStartingIn: (cwd: string) => host.__piStartingSessionCwds?.has(cwd) ?? false,
    closingWait,
    register,
    start,
    startingIds,
  };
}
