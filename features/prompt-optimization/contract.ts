import { isRecord } from "@/lib/is-record";

export const modes = ["quick", "deep", "clarify"] as const;
export type Mode = (typeof modes)[number];
export type RewriteMode = Exclude<Mode, "clarify">;
export type ModelRef = { provider: string; id: string };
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

export function isModelRef(value: unknown): value is ModelRef {
  return isRecord(value) && Object.keys(value).length === 2
    && nonempty(value.provider) && nonempty(value.id);
}

export function isRewriteRequest(value: unknown): value is RewriteRequest {
  return isRecord(value)
    && Object.keys(value).every((k) => ["mode", "model", "draft", "cwd", "sessionId", "chatOnly"].includes(k))
    && (value.mode === "quick" || value.mode === "deep")
    && isModelRef(value.model) && nonempty(value.draft) && nonempty(value.cwd)
    && (value.sessionId === undefined || nonempty(value.sessionId))
    && (value.chatOnly === undefined || typeof value.chatOnly === "boolean");
}
