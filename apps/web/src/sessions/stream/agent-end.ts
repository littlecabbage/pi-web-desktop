import type { AgentEndInfo } from "../session-types";

/** How the run behind a `prompt_done` or `agent_settled` ended, as the wrapper marked it. */
export function agentEndInfo(event: { aborted?: boolean; failed?: true; subagentsActive?: true }): AgentEndInfo {
  return {
    aborted: event.aborted === true,
    ...(event.failed === true ? { failed: true } : {}),
    ...(event.subagentsActive === true ? { subagentsActive: true } : {}),
  };
}
