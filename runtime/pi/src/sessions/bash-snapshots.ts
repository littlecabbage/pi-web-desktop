import type { PiWebAgentEvent } from "@pi-web-desktop/session-content/agent-events";
import { liveOutputPreview } from "@pi-web-desktop/session-content/message-display";

/** A running `!` command's output tail kept for the page (UTF-16 units), and how often its last lines go out (createBashOutputSnapshots). */
const BASH_OUTPUT_TAIL_CHARS = 16 * 1024;
const BASH_OUTPUT_INTERVAL_MS = 150;

/**
 * A running `!` command's output for the page, as pi's TUI draws it while it runs:
 * the lines the page shows (`liveOutputPreview()` of the last `BASH_OUTPUT_TAIL_CHARS`) at
 * most every `BASH_OUTPUT_INTERVAL_MS`, as `bash_output` snapshots a later one replaces,
 * never pi's per-chunk deltas, which a command printing megabytes would pile up in a slow stream.
 */
export function createBashOutputSnapshots(command: string, emit: (event: PiWebAgentEvent) => void): { onChunk: (chunk: string) => void; stop: () => void } {
  let tail = "";
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    onChunk: (chunk) => {
      tail = (tail + chunk).slice(-BASH_OUTPUT_TAIL_CHARS);
      // A cut through a surrogate pair would start the tail with half a character.
      if (/^[\uDC00-\uDFFF]/.test(tail)) tail = tail.slice(1);
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        emit({ type: "bash_output", command, output: liveOutputPreview(tail) });
      }, BASH_OUTPUT_INTERVAL_MS);
    },
    stop: () => {
      if (timer) clearTimeout(timer);
      timer = null;
    },
  };
}
