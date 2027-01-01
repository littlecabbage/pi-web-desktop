import { randomUUID } from "node:crypto";
import type { Agent, AgentMessage } from "@earendil-works/pi-agent-core";
import {
  normalizeContext,
  type Api,
  type AssistantMessage,
  type Context,
  type Model,
  type SimpleStreamOptions,
} from "@earendil-works/pi-ai";
import type { AgentSession } from "@earendil-works/pi-coding-agent";
import { isHiddenCustomMessage } from "@pi-web-desktop/session-content/message-display";
import { oneShotCacheRetention, oneShotThinkingLevel } from "@pi-web-desktop/pi-runtime/models/one-shot-request";
import type { SessionText, SummaryPrompt, SummaryResult } from "@pi-web-desktop/component-sdk/server";
import type { ModelRef } from "@pi-web-desktop/contracts/model-choice";
import { getRpcSession, startRpcSession } from "../services/agent/rpc-manager.ts";
import { invalidateSessionListCache, resolveSessionPath } from "@pi-web-desktop/pi-runtime/sessions/session-reader";
import { withDeferredProviderModels } from "@pi-web-desktop/pi-runtime/models/deferred-provider-models";
import { createSettingsManagerForCwd } from "@pi-web-desktop/pi-runtime/models/model-runtime";
import { resolveVisibleModels } from "@pi-web-desktop/pi-runtime/models/model-scope";
import { bindRename } from "@pi-web-desktop/core/sessions/conditional-rename";

// Per-message caps. A title needs what the user asked for (every user turn,
// including mid-session pivots) and what came out of it (the last reply); the
// replies in between only need their opening line. Tool calls and results are
// dropped outright: they dominate the token count and say nothing about intent.
const USER_CHARS = 800;
const ASSISTANT_CHARS = 300;
const LAST_ASSISTANT_CHARS = 600;
const SUMMARY_CHARS = 600;
// Total budget across all messages. Without it the transcript still grows with
// the session, and a long session ends up costing more than replaying a cached
// prefix would have.
const TRANSCRIPT_CHARS = 6000;
// Share of the budget reserved for the opening turns. A session often states
// its goal early and then drifts into routine follow-ups, so spending the whole
// budget on the newest turns can title a session after its last chore.
const TRANSCRIPT_HEAD_CHARS = Math.round(TRANSCRIPT_CHARS * 0.4);

const ELISION = "[…]";
const IMAGE_PLACEHOLDER = "[image]";

export interface SummaryRequest {
  model: Model<Api>;
  context: Context;
  options: SimpleStreamOptions;
}

export function buildSummaryRequest(source: Agent, transcript: string, prompt: SummaryPrompt, model = source.state.model): SummaryRequest {
  const thinkingLevel = oneShotThinkingLevel(model);
  return {
    model,
    context: {
      systemPrompt: prompt.system,
      messages: [{
        role: "user",
        content: [{ type: "text", text: `${transcript}\n\n${prompt.instruction}` }],
        timestamp: Date.now(),
      }],
    },
    options: {
      ...(thinkingLevel === "off" ? { maxTokens: prompt.limit } : {}),
      cacheRetention: oneShotCacheRetention(model),
      sessionId: randomUUID(),
      transport: source.transport,
      thinkingBudgets: source.thinkingBudgets,
      maxRetryDelayMs: source.maxRetryDelayMs,
      ...(thinkingLevel !== "off" ? { reasoning: thinkingLevel } : {}),
    },
  };
}

function textOf(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  const parts: string[] = [];
  let images = 0;
  for (const block of content) {
    if (typeof block !== "object" || block === null) continue;
    const type = (block as { type?: string }).type;
    if (type === "text" && typeof (block as { text?: unknown }).text === "string") {
      parts.push((block as { text: string }).text);
    } else if (type === "image") {
      images += 1;
    }
  }
  const text = parts.join("\n").trim();
  if (images === 0) return text;
  const marker = images === 1 ? IMAGE_PLACEHOLDER : `${IMAGE_PLACEHOLDER} ×${images}`;
  return text ? `${text}\n${marker}` : marker;
}

function clip(text: string, max: number): string {
  const characters = Array.from(text);
  return characters.length <= max ? text : `${characters.slice(0, max).join("")}…`;
}

/**
 * A title needs the goal the session opened with and the outcome it reached.
 * The middle is what makes a long session expensive, so keep both ends and drop
 * it. Cost and latency then stop tracking session length.
 */
function boundTranscript(lines: string[]): string {
  const joined = lines.join("\n\n");
  if (joined.length <= TRANSCRIPT_CHARS || lines.length < 2) return joined;

  const head: string[] = [];
  let used = ELISION.length + 4;
  let next = 0;
  // The first line always survives, however long the session is.
  for (; next < lines.length; next++) {
    const size = used + lines[next].length + 2;
    if (head.length > 0 && size > TRANSCRIPT_HEAD_CHARS) break;
    head.push(lines[next]);
    used = size;
  }

  const tail: string[] = [];
  for (let i = lines.length - 1; i >= next; i--) {
    const size = used + lines[i].length + 2;
    if (size > TRANSCRIPT_CHARS) break;
    tail.unshift(lines[i]);
    used = size;
  }

  // Everything fit after all: the budget only looked tight because of joins.
  if (next + tail.length >= lines.length) return joined;
  return [...head, ELISION, ...tail].join("\n\n");
}

function lineForMessage(message: AgentMessage, lastAssistant?: AgentMessage): string | undefined {
  if (message.role === "compactionSummary" || message.role === "branchSummary") {
    const summary = message.summary.trim();
    if (!summary) return undefined;
    return `[Earlier summary] ${clip(summary, SUMMARY_CHARS)}`;
  }
  if (message.role === "custom") {
    const text = textOf(message.content).trim();
    return text ? `[Extension message] ${clip(text, USER_CHARS)}` : undefined;
  }
  if (message.role === "bashExecution") {
    const command = message.command.trim();
    return command ? `User: ${clip(`Ran \`${command}\``, USER_CHARS)}` : undefined;
  }
  if (message.role !== "user" && message.role !== "assistant") return undefined;
  const text = textOf(message.content).trim();
  if (!text) return undefined;
  if (message.role === "user") return `User: ${clip(text, USER_CHARS)}`;
  return `Assistant: ${clip(text, message === lastAssistant ? LAST_ASSISTANT_CHARS : ASSISTANT_CHARS)}`;
}

/**
 * Flatten the session into the plain-text transcript the title model reads.
 *
 * What an extension sent (`role: "custom"`) is not the user's words: loaded
 * context, check notices and subagent reports would use up the budget and set the
 * title's language (#2196). A message shown in the chat still names a session that
 * has nothing from the user, such as one an extension command started; a hidden
 * one never does.
 */
export function buildSessionSummary(messages: AgentMessage[]): string {
  let lastAssistant: AgentMessage | undefined;
  for (const message of messages) {
    if (message.role === "assistant" && textOf(message.content).trim()) lastAssistant = message;
  }

  const hasUserWords = messages.some((message) =>
    message.role === "user" || message.role === "compactionSummary" || message.role === "branchSummary");
  const lines: string[] = [];
  for (const message of messages) {
    if (message.role === "custom" && (hasUserWords || isHiddenCustomMessage(message))) continue;
    const line = lineForMessage(message, lastAssistant);
    if (line) lines.push(line);
  }
  return boundTranscript(lines);
}

function summaryFromAssistant(message: AssistantMessage): SummaryResult {
  if (message.stopReason === "error") {
    throw new Error(message.errorMessage || "The title model request failed");
  }
  if (message.stopReason === "aborted") {
    throw new Error("Session title generation timed out");
  }
  const text = message.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n")
    .trim();
  if (!text) throw new Error("The model did not return a session title");
  return {
    text,
    ...(message.usage ? {
      usage: {
        input: message.usage.input,
        output: message.usage.output,
        cacheRead: message.usage.cacheRead,
        cacheWrite: message.usage.cacheWrite,
        total: message.usage.totalTokens,
      },
    } : {}),
  };
}

export async function completeSummary(
  source: AgentSession, prompt: SummaryPrompt, caller: AbortSignal, titleModel?: Model<Api>,
): Promise<SummaryResult> {
  const sourceAgent = source.agent;
  // Snapshot whatever the session holds right now. The transcript is plain
  // text the model reads once, so a turn still in flight only means the
  // newest reply is missing from it; there is nothing to wait for.
  const transcript = buildSessionSummary([...sourceAgent.state.messages]);
  if (!transcript.trim()) {
    throw new Error("The session has no usable text to name");
  }

  const { model, context, options } = buildSummaryRequest(sourceAgent, transcript, prompt, titleModel);
  const apiKey = await sourceAgent.getApiKey?.(model.provider);
  const deadline = AbortSignal.timeout(90_000);
  const signal = AbortSignal.any([caller, deadline]);
  signal.throwIfAborted();
  const requestOptions: SimpleStreamOptions = {
    ...options, signal, ...(apiKey ? { apiKey } : {}),
  };
  const reply = async () => {
    const stream = await sourceAgent.streamFunction(model, normalizeContext(context), requestOptions);
    const result = await stream.result();
    signal.throwIfAborted();
    return summaryFromAssistant(result);
  };
  const aborted = () => { throw new Error("Session title generation timed out"); };
  const { promise, resolve } = Promise.withResolvers<void>();
  const stop = () => resolve();
  signal.addEventListener("abort", stop, { once: true });
  try {
    return await Promise.race([reply(), promise.then(aborted)]);
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

export async function openSessionText(id: string, signal: AbortSignal, choice?: ModelRef): Promise<SessionText | Response> {
  signal.throwIfAborted();
  const filePath = await resolveSessionPath(id);
  if (!filePath) return Response.json({ error: "Session not found" }, { status: 404 });
  signal.throwIfAborted();
  const existing = getRpcSession(id);
  const wrapper = existing?.isAlive() ? existing : (await startRpcSession(id, filePath, undefined)).session;
  await wrapper.waitUntilReady?.();
  signal.throwIfAborted();
  const session = wrapper.inner as unknown as AgentSession;
  const rename = bindRename({
    current: () => getRpcSession(id) === wrapper && wrapper.isAlive(),
    name: () => session.sessionManager.getSessionName(),
    apply(title) {
      session.setSessionName(title);
      invalidateSessionListCache();
    },
  }, signal);
  let selected: Model<Api> | undefined;
  if (choice) {
    const { provider, id } = choice;
    const runtime = session.modelRuntime;
    await runtime.refresh({ allowNetwork: false, providers: [provider], signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) });
    const settings = createSettingsManagerForCwd(session.sessionManager.getCwd());
    // Match the picker's scope, but only a provider registered in this session may receive text.
    const { visible } = await resolveVisibleModels(withDeferredProviderModels(runtime), settings.getEnabledModels());
    const model = visible.some((m) => m.provider === provider && m.id === id) && runtime.getModel(provider, id);
    if (!model || runtime.getError?.()) {
      return Response.json({ error: "The selected title model is unavailable.", code: "TITLE_MODEL_UNAVAILABLE" }, { status: 400 });
    }
    selected = model;
  }
  signal.throwIfAborted();
  return {
    complete(prompt) {
      signal.throwIfAborted();
      return completeSummary(session, prompt, signal, selected);
    },
    rename,
  };
}
