import { randomUUID } from "node:crypto";
import { linkSync, lstatSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { normalizeSessionUiState } from "@pi-web-desktop/contracts/session-ui-state";

export const STATE_FILENAME = "pi-web-desktop-session-state.json";

export interface LegacySessionSource {
  nightlyFilename: string;
  readRegularFileText(path: string, maxBytes: number): string | undefined;
}

// Called only on a missing destination. A reader can race another reader or
// the first locked edit. Publish a complete, independent file with create-only
// semantics: rename would replace the winner, linking the old file would share it.
export function seedSessionState(path: string, maxBytes: number, files: LegacySessionSource): boolean {
  if (basename(path) !== STATE_FILENAME) return false;
  // An existing nightly file supersedes upstream, even if empty or damaged:
  // falling back to older flags could restore pins or archives since cleared.
  let legacy = join(dirname(path), files.nightlyFilename);
  let source = lstatSync(legacy, { throwIfNoEntry: false });
  if (!source) {
    legacy = join(dirname(path), "pi-web-session-state.json");
    source = lstatSync(legacy, { throwIfNoEntry: false });
  }
  if (!source?.isFile() || source.size > maxBytes) return false;
  const text = files.readRegularFileText(legacy, maxBytes);
  if (!text) return false;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return false;
  }
  const state = normalizeSessionUiState(raw);
  if (!state) return false;
  const contents = JSON.stringify(state) + "\n";
  if (Buffer.byteLength(contents) > maxBytes) return false;
  const temp = path + "." + randomUUID() + ".tmp";
  writeFileSync(temp, contents, { flag: "wx", mode: 0o600, flush: true });
  try {
    linkSync(temp, path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
  } finally {
    unlinkSync(temp);
  }
  return true;
}
