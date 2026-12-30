import { randomUUID } from "node:crypto";
import { linkSync, lstatSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { errorCode } from "../../lib/errors";
import { readRegularFileText } from "../../lib/regular-file";
import { normalizeSessionUiState } from "../../lib/session-ui-state-shared";
import { NIGHTLY_STATE_FILENAME } from "./legacy";

export const STATE_FILENAME = "pi-web-desktop-session-state.json";

// Called only on a missing destination. A reader can race another reader or
// the first locked edit. Publish a complete, independent file with create-only
// semantics: rename would replace the winner, linking the old file would share it.
export function seedSessionState(path: string, maxBytes: number): boolean {
  if (basename(path) !== STATE_FILENAME) return false;
  // An existing nightly file supersedes upstream, even if empty or damaged:
  // falling back to older flags could restore pins or archives since cleared.
  let legacy = join(dirname(path), NIGHTLY_STATE_FILENAME);
  let source = lstatSync(legacy, { throwIfNoEntry: false });
  if (!source) {
    legacy = join(dirname(path), "pi-web-session-state.json");
    source = lstatSync(legacy, { throwIfNoEntry: false });
  }
  if (!source?.isFile() || source.size > maxBytes) return false;
  const text = readRegularFileText(legacy, maxBytes);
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
    if (errorCode(error) !== "EEXIST") throw error;
  } finally {
    unlinkSync(temp);
  }
  return true;
}
