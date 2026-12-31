import type { EndpointContext, SessionText } from "@pi-web-desktop/component-sdk/server";
import { errorMessage, httpErrorStatus, refusal } from "@pi-web-desktop/contracts/errors";
import { isRecord } from "@pi-web-desktop/contracts/is-record";
import { isModelRef, type ModelRef } from "@pi-web-desktop/contracts/model-choice";

const MAX_TITLE_LENGTH = 80;

const TITLE_SYSTEM_PROMPT =
  "You name chat sessions from a transcript. Reply with the title only.";

const TITLE_PROMPT = `Create a concise title for this session based on the conversation above.

Requirements:
- Match the primary language used by the user.
- Describe the user's concrete goal or the outcome, not the act of chatting.
- Use 4-12 words for space-separated languages, or 8-24 characters for CJK text when practical.
- Do not call any tools.
- Return only the title as plain text, with no quotes, label, markdown, or explanation.`;

export async function readTitleModelChoice(req: Request): Promise<ModelRef | undefined> {
  const text = await req.text();
  if (!text) return;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw refusal("Invalid JSON body", 400);
  }
  if (isRecord(body) && !Object.keys(body).length) return;
  if (isRecord(body) && isModelRef(body.model)) return body.model;
  throw refusal("Expected a title model with provider and id", 400);
}

function stripWrappingQuotes(value: string): string {
  const pairs: Array<[string, string]> = [
    ['"', '"'],
    ["'", "'"],
    ["`", "`"],
    ["\u201c", "\u201d"],
    ["\u300c", "\u300d"],
    ["\u300e", "\u300f"],
  ];
  for (const [start, end] of pairs) {
    if (value.startsWith(start) && value.endsWith(end) && value.length > start.length + end.length) {
      return value.slice(start.length, -end.length).trim();
    }
  }
  return value;
}

export function parseGeneratedSessionTitle(raw: string): string {
  let value = raw.trim();
  // The word after an opening fence on its own line is the info string
  // (```markdown, ```plaintext), never the title; a one-line fence has none.
  const fenced = value.match(/^```(?:[^\s`]*[ \t]*\r?\n|json|text)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) value = fenced[1].trim();

  if (value.startsWith("{")) {
    try {
      const parsed = JSON.parse(value) as { title?: unknown };
      if (typeof parsed.title === "string") value = parsed.title.trim();
    } catch {
      // Fall back to plain-text cleanup below.
    }
  }

  value = value.split(/\r?\n/, 1)[0] ?? "";
  value = value.replace(/^(?:session\s+title|title|标题)\s*[:：-]\s*/i, "");
  value = stripWrappingQuotes(value).replace(/\s+/g, " ").trim();
  value = value.replace(/[。.!]+$/u, "").trim();

  if (!/[\p{L}\p{N}]/u.test(value)) {
    throw new Error("The model did not return a usable session title");
  }

  const characters = Array.from(value);
  if (characters.length > MAX_TITLE_LENGTH) {
    value = characters.slice(0, MAX_TITLE_LENGTH).join("").trim();
  }
  return value;
}

export const titlePrompt = { system: TITLE_SYSTEM_PROMPT, instruction: TITLE_PROMPT, limit: 256 };

export async function generateSessionTitle(session: Pick<SessionText, "complete">) {
  const result = await session.complete(titlePrompt);
  return { title: parseGeneratedSessionTitle(result.text), usage: result.usage };
}

export default async function nameSession(request: Request, { openSessionText, signal }: EndpointContext) {
  if (!openSessionText) return Response.json({ error: "Session access is unavailable" }, { status: 403 });
  try {
    const session = await openSessionText(await readTitleModelChoice(request));
    if (session instanceof Response) return session;
    const result = await generateSessionTitle(session);
    signal.throwIfAborted();
    session.rename(result.title);
    return Response.json({ title: result.title, usage: result.usage ?? null });
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: httpErrorStatus(error) });
  }
}
