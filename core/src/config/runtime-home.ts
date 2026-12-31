import { homedir } from "node:os";

// Resolve the current user at runtime, including isolated launches.
export function runtimeHome(): string {
  return homedir();
}
