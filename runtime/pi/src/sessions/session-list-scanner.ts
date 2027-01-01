import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { listSessionsIncremental as scan } from "@pi-web-desktop/core/sessions/scanner";

export { checkSessionMembership, flushSessionScanIndexForTests, resetSessionScanIndexForTests,
  scanSessionFileInfo, SESSION_MEMBERSHIP_CHECK_MS, type ScannedSessionInfo } from "@pi-web-desktop/core/sessions/scanner";

export function listSessionsIncremental(options?: { deferDetails?: boolean }) {
  return scan(getAgentDir(), options);
}
