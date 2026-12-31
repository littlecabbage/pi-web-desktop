import type { ComponentType } from "react";
import type { ComponentDescriptor } from "@pi-web-desktop/contracts/components";

export type {
  ComponentCapability, ComponentCall, ComponentList, ComponentManifest, ComponentStatus, ComponentSwitch,
} from "@pi-web-desktop/contracts/components";

export interface WebComponentContext {
  /** Abort on disable, timeout, failure or unmount. Bind listeners and other cleanup to this signal. */
  readonly signal: AbortSignal;
  call(input: unknown): Promise<unknown>;
}

export interface WebComponent {
  activate(context: WebComponentContext): ComponentType | Promise<ComponentType>;
}

export interface WebComponentEntry extends ComponentDescriptor {
  load(): Promise<WebComponent>;
}
