import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { machineLabel, aliasIssue } = await jiti.import("./machine-label.ts");
const { blankMachine } = await jiti.import("./machines.ts");

const machine = (name, alias) => ({ ...blankMachine, name, address: `https://${encodeURIComponent(name)}.example.com`, ...(alias === undefined ? {} : { alias }) });

test("labels keep short names and aliases intact", () => {
  assert.equal(machineLabel(machine("开发机")), "开发机");
  assert.equal(machineLabel(machine("ABC123")), "ABC123");
  assert.equal(machineLabel(machine("上海机房一号", "沪一")), "沪一");
  assert.equal(machineLabel(machine("上海机房一号")), "…一号");
  assert.equal(machineLabel(machine("上海机房二号")), "…二号");
  assert.equal(machineLabel(machine("京GPU")), "京GPU");
});

test("labels fall back to the full name when the stored alias is unusable", () => {
  assert.equal(machineLabel(machine("上海机房一号", "太长太长太长")), "…一号");
  assert.equal(machineLabel(machine("上海机房一号", "a\u0007b")), "…一号");
  assert.equal(machineLabel(machine("上海机房一号", "   ")), "…一号");
  assert.equal(machineLabel(machine("开发机", " 沪一 ")), "沪一");
});

test("long labels keep the last two graphemes without splitting clusters", () => {
  assert.equal(machineLabel(machine("ABCDEFG")), "…FG");
  assert.equal(machineLabel(machine("测试机e\u0301号")), "…e\u0301号");
  assert.equal(machineLabel(machine("测试机器👨‍👩‍👧‍👦号")), "…👨‍👩‍👧‍👦号");
  assert.equal(machineLabel(machine("测试👨‍👩‍👧‍👦甲乙丙")), "…乙丙");
});

test("hand-filled alias rejects control characters and widths over 6", () => {
  const others = [];
  for (const alias of ["\u200B", "a\u202Eb", "a\u2028b"]) {
    assert.deepEqual(aliasIssue(machine("x", alias), others, "本机"), { kind: "invalid" });
  }
  assert.deepEqual(aliasIssue(machine("x", "a\u0007b"), others, "本机"), { kind: "invalid" });
  assert.deepEqual(aliasIssue(machine("x", "上海一号"), others, "本机"), { kind: "invalid" });
  assert.deepEqual(aliasIssue(machine("x", "ABC1234"), others, "本机"), { kind: "invalid" });
  assert.equal(aliasIssue(machine("x", "京GPU"), others, "本机"), null);
  assert.equal(aliasIssue(machine("x", "沪一号"), others, "本机"), null);
  assert.equal(aliasIssue(machine("x", "ABC123"), others, "本机"), null);
  assert.equal(aliasIssue(machine("x", "WWWWWW"), others, "本机"), null);
});

test("hand-filled duplicates compare NFC, case and surrounding whitespace", () => {
  const other = machine("上海机房二号", "沪一");
  assert.deepEqual(aliasIssue(machine("上海机房一号", " 沪一 "), [other], "本机"), { kind: "duplicate", name: "上海机房二号" });
  assert.deepEqual(aliasIssue(machine("x", "abc"), [machine("y", "ABC")], "本机"), { kind: "duplicate", name: "y" });
  assert.deepEqual(aliasIssue(machine("x", "Cafe\u0301"), [machine("y", "Caf\u00e9")], "本机"), { kind: "duplicate", name: "y" });
  assert.deepEqual(aliasIssue(machine("x", "本机"), [], "本机"), { kind: "duplicate", name: "本机" });
  assert.equal(aliasIssue(machine("x", "沪二"), [other], "本机"), null);
});

test("editing a machine does not conflict with itself", () => {
  const self = machine("上海机房一号", "沪一");
  assert.equal(aliasIssue(self, [], "本机"), null);
});

test("automatic labels report collisions without blocking", () => {
  const other = machine("北京一号");
  assert.deepEqual(aliasIssue(machine("上海一号"), [other], "本机"), { kind: "collision", name: "北京一号" });
  assert.deepEqual(aliasIssue(machine("上海一号"), [machine("上海二号")], "本机"), null);
  assert.deepEqual(aliasIssue(machine("本地"), [], "本地"), { kind: "collision", name: "本地" });
});
