import type { ModelRef } from "@pi-web-desktop/contracts/model-choice";
import type { ComponentType, Ref } from "react";
import type { SessionFamily } from "@pi-web-desktop/contracts/sessions";
import type { SessionUiState, SessionUiStateRequest } from "@pi-web-desktop/contracts/session-ui-state";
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

export interface ModelOptions {
  options: { provider: string; providerName?: string; modelId: string; name: string }[];
  loading: boolean;
  failed: boolean;
}

export interface ModelChoiceProps extends ModelOptions {
  label: string;
  description: string;
  tip?: { help: string; info: string };
  value: ModelRef | null | "invalid";
  onChange: (model: ModelRef | null) => void;
  unavailable: string;
  saveError?: string;
}

export interface PersonalizationProps extends ModelOptions {
  ModelChoiceField: ComponentType<ModelChoiceProps>;
}

export interface WorkspaceToolbarProps {
  onSearch(): void;
  onSettings?: () => void;
  ThemeSwitch: ComponentType<{ className?: string }>;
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

export interface WorkspaceCatalog {
  families: readonly SessionFamily[];
  uiState: SessionUiState | null;
  runningIds: ReadonlySet<string>;
  detailsReady: boolean;
  failed: boolean;
}

type FolderTarget = { cwd: string; projectKey?: string; projectRoot?: string };
export type ProjectPinRequest = Extract<SessionUiStateRequest, { action: "pin-project" }>;

export interface WorkspaceContentProps {
  catalog: WorkspaceCatalog | null;
  freshCwd: string | null;
  onOpenSession(id: string): boolean;
  onNewSession(target: FolderTarget): void;
  onPickFolder(opener: HTMLElement, onPicked: (target: FolderTarget) => void): void;
  searchRef: Ref<() => void>;
  onSearch(): void;
  onPinProject(request: ProjectPinRequest): Promise<boolean>;
  onAllProjects(): void;
  onReturn(): void;
}

export interface WorkspaceView {
  restore(linked: boolean): boolean;
  remember(open: boolean): void;
  Entry: ComponentType<{ active: boolean; onOpen(): void; onWidthChange(): void }>;
  Toolbar: ComponentType<WorkspaceToolbarProps>;
  Heading: ComponentType;
  Content: ComponentType<WorkspaceContentProps>;
  containerClass: string;
  composerClass: string;
}

export interface TurnRailProps {
  readonly turns: readonly {
    readonly labels: readonly string[];
    readonly timestamp?: number;
    /** Only the hovered turn needs its prompt and reply text. */
    preview(): { title: string; replies: readonly string[] };
  }[];
  readonly activeIndex: number | null;
  readonly turnsBefore: number;
  onSelectTurn(index: number, behavior: ScrollBehavior): void;
  onEarlier(behavior: ScrollBehavior): void;
}

export interface ComponentContributions {
  TurnRail?: ComponentType<TurnRailProps>;
  WorkspaceView?: WorkspaceView;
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
