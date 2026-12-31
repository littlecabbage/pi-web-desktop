import { getBuiltinSlashCommand } from "@/lib/composer-slash-commands";
import { isRecord } from "@/lib/is-record";
import type { Failure, RewriteRequest } from "../contract";

type Commands = ReadonlyArray<{ name: string }> | undefined;

export function isCommand(text: string, commands: Commands) {
  const draft = text.trimStart();
  if (draft.startsWith("!")) return true;
  if (!draft.startsWith("/")) return false;
  const name = draft.slice(1).split(/\s/, 1)[0];
  return !!getBuiltinSlashCommand(draft) || name === "mcp" || name.startsWith("skill:")
    || !!commands?.some((command) => command.name === name);
}

// When exact literals change, even a quick rewrite needs human review.
function literals(text: string) {
  return text.match(/```[\s\S]*?```|`[^`\n]+`|(?:https?:\/\/|[\w.~-]*[\\/])[^\s，。；、！？]+|(?:npm|pnpm|yarn|git|node|curl|python3?|cargo|go)\s+[^\n，。；、！？]+|--[\w-]+|[+-]?\d+(?:[.:,/-]\d+)*%?/g) ?? [];
}

export function disposition(input: RewriteRequest, result: string, commands: Commands) {
  if (!result.trim() || isCommand(result, commands)) return "failed";
  // A command can register after the menu was loaded. Never introduce a command-shaped prefix.
  const prefix = result.trimStart().match(/^\/[^\s/]+(?=\s|$)/)?.[0];
  if (prefix && input.draft.trimStart().split(/\s/, 1)[0] !== prefix) return "failed";
  if (input.draft.trim() === result.trim()) return "unchanged";
  if (input.mode === "deep" || JSON.stringify(literals(input.draft)) !== JSON.stringify(literals(result))) return "review";
  return "apply";
}

function errorEvent(code: unknown): { type: "error"; code: Failure } {
  return { type: "error", code: code === "unavailable" || code === "timeout" || code === "tooLong" || code === "truncated" ? code : "failed" };
}

// Only a complete terminal event can authorize a replacement. Never use partial deltas as a fallback.
export async function rewrite(input: RewriteRequest, signal: AbortSignal, preview: (text: string) => void) {
  try {
    if (signal.aborted) return errorEvent("failed");
    const res = await fetch("/api/prompt-optimization", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input), signal,
    });
    if (!res.ok) return errorEvent((await res.json()).code);
    if (!res.body || !res.headers.get("content-type")?.startsWith("application/x-ndjson")) return errorEvent("failed");
    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let buffer = "";
    let partial = "";
    let finalText: string | undefined;
    try {
      while (!signal.aborted) {
        const { done, value } = await reader.read();
        if (signal.aborted) return errorEvent("failed");
        if (done) {
          buffer += decoder.decode();
          if (finalText && !buffer.trim()) return { type: "done", text: finalText } as const;
          break;
        }
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop()!;
        for (const line of lines) {
          const event: unknown = JSON.parse(line);
          if (finalText || !isRecord(event)) return errorEvent("failed");
          if (event.type === "error") return errorEvent(event.code);
          if (typeof event.text !== "string") return errorEvent("failed");
          if (event.type === "done" && event.text.trim()) {
            finalText = event.text;
            continue;
          }
          if (event.type !== "delta") return errorEvent("failed");
          partial += event.text;
        }
        if (lines.length && !finalText) preview(partial);
      }
    } finally {
      void reader.cancel().catch(() => {});
    }
  } catch { /* Keep network and provider error details out of the UI. */ }
  return errorEvent("failed");
}
