import assert from "node:assert/strict";
import test from "node:test";
import { parseGitLogLimit } from "./src/git-log.ts";

test("Git log limits preserve the HTTP default, rounding and bounds", () => {
  for (const [input, count] of [
    [undefined, 25], [null, 25], ["invalid", 25], ["Infinity", 25],
    ["20", 20], ["2.5", 3], ["", 1], ["0", 1], ["-1", 1], ["60", 60], ["100", 100], ["101", 100],
  ]) {
    assert.equal(parseGitLogLimit(input), count, String(input));
  }
});
