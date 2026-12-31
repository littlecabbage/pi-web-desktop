import { refusal } from "../config/errors.ts";

interface SessionName {
  current(): boolean;
  name(): string | undefined;
  apply(title: string): void;
}

// Snapshot before asynchronous model selection. No await is allowed between
// checking the active session and committing the new name through the SDK.
export function bindRename(session: SessionName, signal: AbortSignal) {
  const original = session.name();
  return (title: string) => {
    if (signal.aborted || !session.current()) throw refusal("The session is no longer active.", 409);
    if (session.name() !== original) throw refusal("The session was renamed while the title was being generated.", 409);
    session.apply(title);
  };
}
