import { createEventBus } from "@earendil-works/pi-coding-agent";
import { WebPluginHost } from "./web-plugins.ts";

/** Listen before the SDK loads extensions so registrations from their factories are visible. */
export function createSessionEventBus() {
  const eventBus = createEventBus();
  return { eventBus, webPlugins: new WebPluginHost(eventBus) };
}
