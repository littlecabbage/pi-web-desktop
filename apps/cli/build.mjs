import { build } from "esbuild";

await build({
  absWorkingDir: import.meta.dirname,
  entryPoints: ["src/main.ts"],
  outfile: "dist/main.mjs",
  platform: "node",
  format: "esm",
  target: "node22.19",
  bundle: true,
  packages: "external",
  // The helper modules are shared with the installer and desktop preloads.
  external: ["../../../bin/*"],
});
