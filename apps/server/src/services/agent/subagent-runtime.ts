import {
  createSubagentController as createController,
  type SubagentRuntimeDependencies,
} from "@pi-web-desktop/pi-runtime/tools/subagent-runtime";
import { addWorktree, isWorktreeRoot, removeWorktree } from "@pi-web-desktop/core/git/workspace";

export {
  getLiveSubagentStatus,
  getSessionIdsWithUnsettledSubagentRuns,
  hasUnsettledSubagentRun,
  parseSubagentModel,
  subagentDebugSnapshot,
  type SubagentController,
  type SubagentRuntimeDependencies,
} from "@pi-web-desktop/pi-runtime/tools/subagent-runtime";

export function createSubagentController(dependencies: SubagentRuntimeDependencies) {
  return createController(dependencies, { addWorktree, isWorktreeRoot, removeWorktree });
}
