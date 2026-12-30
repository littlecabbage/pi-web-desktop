const primary = [
  { os: "macos", arch: "arm64", runner: "macos-15" },
  { os: "windows", arch: "x64", runner: "windows-latest" },
];
const all = [
  ...primary,
  { os: "macos", arch: "x64", runner: "macos-15" },
  { os: "windows", arch: "arm64", runner: "windows-latest" },
];

function selectTargets(target) {
  if (target === "default") return primary;
  if (target === "all") return all;
  const match = all.find(({ os, arch }) => `${os}-${arch}` === target);
  if (!match) throw new Error(`Unknown desktop target: ${target}`);
  return [match];
}

console.log(JSON.stringify({ include: selectTargets(process.argv[2] || "default") }));
