import type { AgentSessionLike } from "../tools/pi-types.ts";
import { resolveShellTools } from "../tools/powershell-settings.ts";

/** What `send()` checks of a command before it runs it. A command not listed has none of these. */
type CommandRule = {
  /**
   * Reads, or answers the page: allowed while a fork or clone copies the session, and not
   * counted among the session commands that a copy waits out.
   */
  readOnly?: true;
  /** Waits until the extensions are bound: their commands, completions and input hooks. */
  waitsForExtensions?: true;
  /** Carries images for the model, checked before anything else. */
  carriesImages?: true;
  /** Copies the session: refused while another session command runs. */
  copiesSession?: true;
};

const COMMAND_RULES: Readonly<Record<string, CommandRule>> = {
  prompt: { waitsForExtensions: true, carriesImages: true },
  steer: { waitsForExtensions: true, carriesImages: true },
  follow_up: { waitsForExtensions: true, carriesImages: true },
  get_commands: { readOnly: true, waitsForExtensions: true },
  get_argument_completions: { readOnly: true, waitsForExtensions: true },
  get_state: { readOnly: true },
  get_session_stats: { readOnly: true },
  get_last_assistant_text: { readOnly: true },
  get_tools: { readOnly: true },
  extension_ui_response: { readOnly: true },
  extension_ui_input: { readOnly: true },
  extension_ui_resize: { readOnly: true },
  extension_footer_resize: { readOnly: true },
  custom_ui_result: { readOnly: true },
  custom_ui_message: { readOnly: true },
  fork: { copiesSession: true },
  clone: { copiesSession: true },
};

export function commandRule(type: string): CommandRule {
  return Object.hasOwn(COMMAND_RULES, type) ? COMMAND_RULES[type] : {};
}

/**
 * True for a command that only reads or answers the page: it appends nothing to the session
 * file and branches from nothing, so it cannot leave another process's entries behind.
 */
export function isReadOnlyCommand(type: string): boolean {
  return commandRule(type).readOnly === true;
}

export const CODING_TOOL_NAMES = ["read", "bash", "powershell", "edit", "write", "grep", "find", "ls"];
/**
 * The active tools for a coding tool selection. The selection replaces only the coding
 * tools: every other tool named in `carry` that is still registered and not withdrawn stays
 * active, so a tool an extension, `tool_search`, or `defaultTools` activated survives, and a
 * tool one switched off stays off. Nothing else is added: pi itself activates the extension
 * tools it registers (all of them when it builds or reloads a session, then each new one), so
 * `carry` already holds them. An empty selection is Chat only.
 *
 * Order follows `carry`, the order the `pi` CLI declares for the same set: regrouping the
 * coding tools ahead rewrites the prompt's `<tools>` section and drops the provider's prompt
 * cache on every harness switch (#1405). Newly selected coding tools go at the end.
 */
export function resolveActiveToolNames(
  session: AgentSessionLike,
  requested: readonly string[],
  carry: readonly string[],
): string[] {
  if (requested.length === 0) return [];

  const codingToolNames = new Set(CODING_TOOL_NAMES);
  const registered = new Map(session.getAllTools().map((tool) => [tool.name, tool]));
  const selectedToolNames = resolveShellTools(
    requested.filter((name) => codingToolNames.has(name)),
    session.settingsManager.getDefaultTools(),
  );
  const carriedToolNames = carry.filter((name) => {
    if (codingToolNames.has(name)) return selectedToolNames.includes(name);
    const tool = registered.get(name);
    return tool !== undefined && tool.exposure !== "hidden";
  });

  return [...new Set([...carriedToolNames, ...selectedToolNames])];
}
