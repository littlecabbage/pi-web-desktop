import type { ComponentType } from "react";
import type { ComponentDescriptor } from "@pi-web-desktop/contracts/components";

export type {
  ComponentCapability, ComponentCall, ComponentList, ComponentManifest, ComponentStatus, ComponentSwitch,
} from "@pi-web-desktop/contracts/components";

export interface WebComponentContext {
  /** Abort on disable, timeout, failure or unmount. Bind listeners and other cleanup to this signal. */
  readonly signal: AbortSignal;
  call(input: unknown): Promise<unknown>;
  readonly openTunnel?: (address: string) => void;
}

export interface ComponentSettingsPage {
  readonly id: `component:${string}`;
  readonly labels: Readonly<Record<string, string>>;
  Icon: ComponentType<{ size: number }>;
  Section: ComponentType<{ active: boolean; onDirtyChange(dirty: boolean): void }>;
}

export interface ComponentContributions {
  Panel?: ComponentType;
  Sidebar?: ComponentType<{ onLocal(): void }>;
  GeneralSetting?: ComponentType;
  settings?: ComponentSettingsPage;
  /** Browser data that can be applied immediately when this component is active. */
  importKeys?: readonly string[];
}

type Activation = ComponentType | ComponentContributions;

export interface WebComponent {
  activate(context: WebComponentContext): Activation | Promise<Activation>;
}

export interface WebComponentEntry extends ComponentDescriptor {
  load(): Promise<WebComponent>;
}
