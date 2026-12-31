import { execFileSync } from "node:child_process";

export function git(cwd, ...args) {
  return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" }).trim();
}

// A fixed tree of 65 empty commits, imported in one subprocess. The tips of
// main and topic split at 62 and are joined in commit 65.
export function createHistory(cwd) {
  git(cwd, "init", "--quiet", "--initial-branch=main", "--object-format=sha1");
  git(cwd, "config", "core.abbrev", "7");
  let stream = "";
  for (let n = 1; n <= 65; n++) {
    const branch = n === 64 ? "topic" : "main";
    const subject = n === 65 ? "Merge topic" : `Commit ${n}`;
    stream += `commit refs/heads/${branch}\nmark :${n}\n`;
    stream += `committer Test Author <test@example.invalid> ${1700000000 + n} +0000\n`;
    stream += `data ${subject.length}\n${subject}\n`;
    if (n === 64) stream += "from :62\n";
    if (n === 65) stream += "merge :64\n";
    stream += "\n";
  }
  execFileSync("git", ["-C", cwd, "fast-import", "--quiet"], { input: stream });
}
