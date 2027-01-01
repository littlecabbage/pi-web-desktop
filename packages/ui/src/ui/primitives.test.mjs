import assert from "node:assert/strict";
import test from "node:test";
import { cn } from "../lib/cn.ts";

test("cn merges conflicting Tailwind utilities and ignores falsy inputs", () => {
  assert.equal(cn("px-2 py-1", false && "hidden", "px-4"), "py-1 px-4");
  assert.equal(cn("bg-primary text-primary-foreground", "bg-secondary"), "text-primary-foreground bg-secondary");
});
