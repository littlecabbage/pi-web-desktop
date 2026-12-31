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

export interface EndpointContext {
  signal: AbortSignal;
  prepareText?: (input: TextRequest, signal: AbortSignal) => Promise<number | RunText>;
}

export type ComponentEndpoint = (request: Request, context: EndpointContext) => Promise<Response>;
