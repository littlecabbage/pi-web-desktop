// Route bundles and hot reload can evaluate this module more than once.
const lifecycleKey = Symbol.for("pi-web.serviceLifecycle");
type Shutdown = () => void | Promise<void>;
type ServiceProcess = Pick<NodeJS.Process, "once" | "off"> & {
  [lifecycleKey]?: ReturnType<typeof createLifecycle>;
};

function createLifecycle(proc: ServiceProcess) {
  const stop = new AbortController();
  let started = false;
  let closing: Promise<void> | undefined;
  const resources = new Map<Shutdown, () => void>();

  function exit() {
    stop.abort();
    // Node cannot await cleanup at exit. Force any still-live resources down.
    for (const destroy of resources.values()) {
      try { destroy(); } catch (error) { console.error("[pi-web] exit", error); }
    }
    resources.clear();
  }

  function close(): Promise<void> {
    if (closing) return closing;
    proc.off("SIGINT", close);
    proc.off("SIGTERM", close);
    // Publish the promise before invoking hooks: a stream may close synchronously.
    let finish!: () => void;
    closing = new Promise<void>((resolve) => { finish = resolve; });
    stop.abort();
    const pending = Array.from(resources.keys(), async (shutdown) => {
      try {
        const result = shutdown();
        if (result) await result;
        resources.delete(shutdown);
      } catch (error) {
        console.error("[pi-web] shutdown", error);
      }
    });
    void Promise.all(pending).then(() => {
      if (!resources.size) proc.off("exit", exit);
      finish();
    });
    return closing;
  }

  proc.once("exit", exit);
  proc.once("SIGINT", close);
  proc.once("SIGTERM", close);
  return {
    signal: stop.signal,
    start(initialize: () => void) {
      if (started || closing) return;
      initialize();
      started = true;
    },
    onShutdown(shutdown: Shutdown, destroy: () => void) {
      if (closing) {
        destroy();
        return;
      }
      resources.set(shutdown, destroy);
    },
    close,
  };
}

export function serviceLifecycle(proc: ServiceProcess = process) {
  return proc[lifecycleKey] ??= createLifecycle(proc);
}

/** A late request must not open a resource after the shutdown snapshot. */
export function isServiceClosing(proc: ServiceProcess = process): boolean {
  return proc[lifecycleKey]?.signal.aborted === true;
}
