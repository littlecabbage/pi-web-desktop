import { configureHttpDispatcherFromSettings } from "../http/http-dispatcher.ts";
import { closeAllAgentEventStreams } from "@pi-web-desktop/core/events/agent-streams";
import { applyCodemodeWorkerDefault } from "@pi-web-desktop/pi-runtime/tools/codemode-workers";
import { exitWithLauncher, ignoreClosedOutput } from "./server-process.ts";
import { discardLegacyPasswords } from "../../../../bin/desktop-env.js";
import { serviceLifecycle } from "@pi-web-desktop/core/events/service-lifecycle";
import { warmPiSdk } from "@pi-web-desktop/pi-runtime/warmup";

function initialize(): void {
  // Before anything else: a dead stdout or stderr must not become an
  // uncaughtException loop, and a server whose launcher is gone shuts down.
  ignoreClosedOutput();
  exitWithLauncher();
  discardLegacyPasswords();

  // Before any session can run a codemode script (runtime/pi/src/tools/codemode-workers.ts).
  applyCodemodeWorkerDefault();

  // The pi CLI applies settings' `httpIdleTimeoutMs` to the same undici
  // body/header timeouts, so a Web UI session gets the timeout the user
  // configured. Without it the built-in five minutes aborts a provider stream
  // that stays quiet for longer, which a CLI session tolerates.
  configureHttpDispatcherFromSettings();

  // A server waiting for open connections cannot finish until SSE closes.
  serviceLifecycle().onShutdown(closeAllAgentEventStreams, closeAllAgentEventStreams);
  warmPiSdk();
}

/** Both HTTP hosts share one process lifetime, including lazily opened sessions and PTYs. */
export function startServerServices(): () => Promise<void> {
  const lifecycle = serviceLifecycle();
  lifecycle.start(initialize);
  return lifecycle.close;
}
