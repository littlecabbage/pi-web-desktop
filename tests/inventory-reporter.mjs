import { readFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const testMoves = JSON.parse(readFileSync(new URL("./fixtures/web-test-moves.json", import.meta.url), "utf8"));

const renamed = JSON.parse(readFileSync(new URL("./fixtures/renamed-tests.json", import.meta.url), "utf8"));

export function movedCases(cases) {
  return cases.map(item => {
    const file = testMoves[item.file] ?? item.file;
    return { ...item, file, name: renamed[file]?.[item.name] ?? item.name };
  });
}

// Pair with the standard spec reporter. Record outcomes from the runner, including
// generated and nested tests, rather than guessing names from test source.
export default async function* report(source) {
  for await (const { type, data } of source) {
    if (type !== "test:pass" && type !== "test:fail") continue;
    if (data.details.type === "suite") continue;
    const file = relative(process.cwd(), data.file).split(sep).join("/");
    const outcome = data.skip ? "skip" : data.todo ? "todo" : type.slice(5);
    yield JSON.stringify({ file, name: data.name, outcome }) + "\n";
  }
}

export function missingCases(baseline, candidate) {
  const key = ({ file, name, outcome }) => JSON.stringify([file, name, outcome]);
  const counts = new Map();
  for (const item of candidate) {
    const id = key(item);
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const take = (item) => {
    const id = key(item);
    const count = counts.get(id);
    if (!count) return false;
    counts.set(id, count - 1);
    return true;
  };
  // Reserve matching outcomes first. A formerly skipped or failing test may now pass.
  return baseline.filter(item => !take(item))
    .filter(item => item.outcome === "pass" || !take({ ...item, outcome: "pass" }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const read = (file) => readFileSync(file, "utf8").trim().split("\n").map(line => JSON.parse(line));
  const baseline = read(process.argv[2]);
  const candidate = read(process.argv[3]);
  const missing = missingCases(movedCases(baseline), candidate);
  console.log(`Baseline ${baseline.length}, candidate ${candidate.length}, missing or changed ${missing.length}`);
  for (const item of missing) console.error(JSON.stringify(item));
  if (missing.length) process.exitCode = 1;
}
