import type { ActiveSession, SessionEvents, SessionState } from "@pi-web-desktop/core/ports/agent";

interface PiSession<Event, Message> extends SessionEvents<Event, Message> {
  send(command: Record<string, unknown>): Promise<unknown>;
  isAlive(): boolean;
  isRunning(): boolean;
  isAwaitingInput(): boolean;
  renewIdleTimer?(): void;
}

/** Keep the writable SDK session and its lifetime out of request handlers. */
export function activeSession<Event, Message>(
  wrapper: PiSession<Event, Message>,
): ActiveSession<SessionEvents<Event, Message>> {
  return {
    state: () => wrapper.send({ type: "get_state" }) as Promise<SessionState>,
    submit: command => wrapper.send(command),
    stop: type => wrapper.send({ type }),
    renew() {
      // Wrappers created before a hot reload may only have their own timer.
      wrapper.renewIdleTimer?.();
      return { running: wrapper.isRunning(), awaitingInput: wrapper.isAwaitingInput() };
    },
    events: () => ({
      get isStreaming() { return wrapper.isStreaming; },
      get streamingMessage() { return wrapper.streamingMessage; },
      isAlive: () => wrapper.isAlive(),
      isExtensionShutdownRequested: () => wrapper.isExtensionShutdownRequested?.() ?? false,
      extensionFrameEvents: () => wrapper.extensionFrameEvents?.() ?? [],
      onEvent: listener => wrapper.onEvent(listener),
    }),
  };
}
