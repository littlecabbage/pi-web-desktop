import type { ComponentHandler, ComponentServerEntry } from "@pi-web-desktop/contracts/components";

export type ServerComponent = ComponentHandler<AbortSignal>;
export type ServerComponentContext = Parameters<ServerComponent["call"]>[1];
export type ServerComponentEntry = ComponentServerEntry<AbortSignal> & {
  readonly endpoint?: string;
  readonly loadEndpoint?: () => Promise<ComponentEndpoint>;
};

export interface TextRequest {
  cwd: string;
  model: { provider: string; id: string };
  sessionId?: string;
  chatOnly?: boolean;
}

export type TextEvent =
  | { type: "delta"; text: string }
  | { type: "done"; text: string }
  | { type: "truncated" }
  | { type: "failed" };

export type RunText = (instruction: string, input: string) => AsyncIterable<TextEvent>;

export interface SummaryPrompt {
  system: string;
  instruction: string;
  limit: number;
}

export interface SummaryResult {
  text: string;
  usage?: { input: number; output: number; cacheRead: number; cacheWrite: number; total: number };
}

export interface SessionText {
  complete(prompt: SummaryPrompt): Promise<SummaryResult>;
  rename(title: string): void;
}

export interface EndpointContext {
  readJson?: (maxBytes: number) => Promise<{ status: 200; value: unknown } | { status: 400 | 403 | 413 | 415 }>;
  openSessionText?: (model?: TextRequest["model"]) => Promise<SessionText | Response>;
  signal: AbortSignal;
  prepareText?: (input: TextRequest, signal: AbortSignal) => Promise<number | RunText>;
}

export type ComponentEndpoint = (request: Request, context: EndpointContext) => Promise<Response>;
