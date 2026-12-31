import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { ServerComponentEntry } from "@pi-web-desktop/component-sdk/server";
import { createComponentHost } from "@pi-web-desktop/core/component-host/host";
import { defaultAgentDir } from "@pi-web-desktop/core/config/http-settings";
import { readRegularFileText } from "@pi-web-desktop/core/config/regular-file";
import { serviceLifecycle } from "@pi-web-desktop/core/events/service-lifecycle";
import { writePrivateFileAtomicSync } from "@pi-web-desktop/core/storage/atomic-file";
import { isComponentId } from "@pi-web-desktop/contracts/components";
import { isRecord } from "@pi-web-desktop/contracts/is-record";
import { serverComponents } from "./manifest.generated";

function disabledComponents(path: string): string[] {
  const text = readRegularFileText(path);
  if (text === undefined) return [];
  const value: unknown = JSON.parse(text);
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.disabled) || !value.disabled.every(isComponentId)) {
    throw new Error("Invalid component preferences");
  }
  return value.disabled;
}

export function createServerHost(entries: readonly ServerComponentEntry[], directory: string) {
  const path = join(directory, "pi-web-desktop-components.json");
  return createComponentHost(entries, {
    signal: serviceLifecycle().signal,
    disabled: entries.length ? disabledComponents(path) : [],
    saveDisabled(disabled) {
      mkdirSync(directory, { recursive: true });
      writePrivateFileAtomicSync(path, JSON.stringify({ version: 1, disabled }));
    },
  });
}

// Resolve the agent directory and load preferences only on the first component request.
// Next can bundle each route separately. Settings and in-flight streams
// must share the same grants and revocations in this process.
const key = Symbol.for("pi-web-desktop:component-host");
const shared = globalThis as typeof globalThis & { [key]?: ReturnType<typeof createServerHost> };
export function componentHost() {
  return shared[key] ??= createServerHost(serverComponents, defaultAgentDir());
}
