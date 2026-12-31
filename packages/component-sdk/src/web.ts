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

export interface ComposerActionProps {
  readonly draft: string;
  readonly revision: number;
  readonly draftKey?: string;
  readonly cwd: string;
  readonly sessionId?: string;
  readonly chatOnly: boolean;
  readonly model?: { provider: string; modelId: string } | null;
  readonly modelSwitching?: boolean;
  readonly commands?: readonly { name: string }[];
  readonly commandsLoading?: boolean;
  readonly attachments: { readonly images: number; readonly references: number };
  readonly blocked: boolean;
  readonly host: HTMLElement;
  readonly mobile: boolean;
  isCurrent(): boolean;
  isEditor(target: EventTarget | null): boolean;
  focus(): void;
  /** Applies to this snapshot only. Returns the next revision, or null if stale. */
  replace(text: string): number | null;
  openSettings?(): void;
}

export interface PersonalizationProps {
  options: { provider: string; providerName?: string; modelId: string; name: string }[];
  loading: boolean;
  failed: boolean;
}

export interface SessionTitleActionProps {
  readonly sessionId?: string;
  readonly saved: boolean;
  readonly hasMessages: boolean;
  readonly mobile: boolean;
  onStart(): void;
  onTitle(title: string): void;
}

export interface GitSectionProps {
  readonly cwd: string;
  readonly refreshKey: number;
}

export interface ComponentContributions {
  GitSection?: ComponentType<GitSectionProps>;
  SessionTitleAction?: ComponentType<SessionTitleActionProps>;
  ComposerAction?: ComponentType<ComposerActionProps>;
  Personalization?: { order: number; Section: ComponentType<PersonalizationProps> };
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
