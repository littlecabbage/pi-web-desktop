import { isModelRef, type ModelRef } from "@pi-web-desktop/contracts/model-choice";
import { isRecord } from "@pi-web-desktop/contracts/is-record";

export const modes = ["quick", "deep", "clarify"] as const;
export type Mode = (typeof modes)[number];
export type RewriteMode = Exclude<Mode, "clarify">;
export type RewriteRequest = {
  mode: RewriteMode;
  model: ModelRef;
  draft: string;
  cwd: string;
  sessionId?: string;
  chatOnly?: boolean;
};

export const maxDraftLength = 8000;
export const timeoutMs = { quick: 8000, deep: 30000 };
export type Failure = "failed" | "unavailable" | "timeout" | "tooLong" | "truncated";
export type RewriteEvent =
  | { type: "delta" | "done"; text: string }
  | { type: "error"; code: Failure };

function nonempty(value: unknown): value is string {
  return typeof value === "string" && !!value.trim();
}

export function isRewriteRequest(value: unknown): value is RewriteRequest {
  return isRecord(value)
    && Object.keys(value).every((k) => ["mode", "model", "draft", "cwd", "sessionId", "chatOnly"].includes(k))
    && (value.mode === "quick" || value.mode === "deep")
    && isModelRef(value.model) && nonempty(value.draft) && nonempty(value.cwd)
    && (value.sessionId === undefined || nonempty(value.sessionId))
    && (value.chatOnly === undefined || typeof value.chatOnly === "boolean");
}
