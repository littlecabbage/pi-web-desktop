import { existsSync } from "fs";
import { agentSessions } from "../../services/agent/agent-sessions.ts";
import { cwdMissingBody } from "@pi-web-desktop/contracts/missing-cwd";
import { isThinkingLevel } from "@pi-web-desktop/contracts/thinking-levels";
import { errorMessage, httpErrorStatus, refusal } from "@pi-web-desktop/contracts/errors";

function parseThinkingLevel(value: unknown) {
  if (value === undefined) return undefined;
  if (isThinkingLevel(value)) return value;
  throw refusal(`Invalid thinking level: ${String(value)}`, 400);
}
// POST /api/agent/new  body: { cwd: string; type: string; message?: string; ... }
// Spawns a brand-new pi session. Most calls immediately send the first command;
// type:"ensure_session" only creates the runtime so clients can query commands.
// Returns pi's real session id plus the model/thinking state selected at startup.
export async function POST(req: Request) {
  let commandType: string | undefined;
  let promptAccepted = false;
  try {
    const body = await req.json().catch(() => {
      throw refusal("Request body must be JSON", 400);
    }) as { cwd?: string; [key: string]: unknown };
    const { cwd, ...command } = body;
    commandType = typeof command.type === "string" ? command.type : undefined;

    if (!cwd || typeof cwd !== "string") {
      return Response.json({
        error: "cwd is required",
        ...(commandType === "prompt"
          ? { code: "prompt_rejected", accepted: false }
          : {}),
      }, { status: 400 });
    }
    if (!existsSync(cwd)) {
      return Response.json({
        ...cwdMissingBody(cwd),
        ...(commandType === "prompt"
          ? { code: "prompt_rejected", accepted: false }
          : {}),
      }, { status: 400 });
    }

    const { provider, modelId, toolNames, thinkingLevel, ...promptCommand } = command as { provider?: string; modelId?: string; toolNames?: string[]; thinkingLevel?: unknown; [key: string]: unknown };
    if ((provider && !modelId) || (!provider && modelId)) {
      throw refusal("provider and modelId must be provided together", 400);
    }
    const explicitThinkingLevel = parseThinkingLevel(thinkingLevel);

    const result = await agentSessions.create(cwd, {
      ...(toolNames ? { toolNames } : {}),
      ...(provider && modelId ? { initialModel: { provider, modelId } } : {}),
      ...(explicitThinkingLevel ? { thinkingLevel: explicitThinkingLevel } : {}),
    }, promptCommand);
    promptAccepted = promptCommand.type === "prompt";
    return Response.json({ success: true, ...result });
  } catch (error) {
    return Response.json({
      error: errorMessage(error),
      ...(commandType === "prompt" && !promptAccepted
        ? { code: "prompt_rejected", accepted: false }
        : {}),
    }, { status: httpErrorStatus(error) });
  }
}
