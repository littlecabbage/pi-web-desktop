import assert from "node:assert/strict";
import test from "node:test";
import { bindRename } from "../src/sessions/conditional-rename.ts";

test("an automatic rename only commits to the original, still open and unchanged session", () => {
  let name = "before";
  let current = true;
  const abort = new AbortController();
  const bind = () => bindRename({ current: () => current, name: () => name, apply: next => { name = next; } }, abort.signal);
  const first = bind(), second = bind();
  first("first");
  assert.throws(() => second("second"), { status: 409 });
  assert.equal(name, "first");
  const pending = bind();
  name = "manual";
  assert.throws(() => pending("late"), { status: 409 });
  const closed = bind();
  current = false;
  assert.throws(() => closed("late"), { status: 409 });
  current = true;
  const disabled = bind();
  abort.abort();
  assert.throws(() => disabled("late"), { status: 409 });
  assert.equal(name, "manual");
});
