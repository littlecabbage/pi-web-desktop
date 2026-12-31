import type { ComponentHandler, ComponentServerEntry } from "@pi-web-desktop/contracts/components";

export type ServerComponent = ComponentHandler<AbortSignal>;
export type ServerComponentContext = Parameters<ServerComponent["call"]>[1];
export type ServerComponentEntry = ComponentServerEntry<AbortSignal>;
