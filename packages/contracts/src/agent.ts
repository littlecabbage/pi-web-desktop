export const EXTENSION_REPORTED_CODE = "extension_reported";

/** Only a refusal with code prompt_rejected and accepted false rules out delivery. */
export type AgentReply<T> =
  | { success: true; data?: T }
  | { success?: false; error: string; code?: string; accepted?: boolean; reason?: string; cwd?: string };
