import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { copyFileSync, cpSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const load = createRequire(import.meta.url);
const { THEME_INIT_SCRIPT } = load("../../lib/theme.ts");
const root = join(import.meta.dirname, "../..");
const publicDir = join(root, "public");
const font = dirname(load.resolve("@fontsource-variable/noto-sans-mono"));
const { version, dependencies } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const rewriteEmail: (source: string) => string = load("../../lib/gfm-autolink-email-loader.cjs");

function browserAssets(): Plugin {
  return {
    name: "pi-browser-assets",
    enforce: "pre",
    transformIndexHtml(html, { bundle }) {
      const latin = Object.keys(bundle ?? {}).find(name => name.startsWith("assets/noto-sans-mono-latin-wght-normal-"));
      return html
        .replace("<!-- initial-theme -->", "<script>" + THEME_INIT_SCRIPT + "</script>")
        .replace("<!-- preload-mono -->", latin ? `<link rel="preload" href="/${latin}" as="font" type="font/woff2" crossorigin />` : "");
    },
    transform(source, id) {
      if (id.endsWith("/mdast-util-gfm-autolink-literal/lib/index.js")) return rewriteEmail(source);
    },
    generateBundle(_, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type !== "chunk") continue;
        for (const id of file.moduleIds) {
          if (/\/(?:runtime\/pi|apps\/server|core\/src|app\/api|node_modules\/(?:next|@earendil-works\/pi-coding-agent))\//.test(id)) {
            this.error("Server dependency in browser chunk: " + id);
          }
        }
      }
    },
    writeBundle({ dir }) {
      if (!dir) throw new Error("Missing web output directory");
      cpSync(publicDir, dir, { recursive: true, filter: file => !file.endsWith(".test.mjs") });
      copyFileSync(join(root, "app/favicon.ico"), join(dir, "favicon.ico"));
      copyFileSync(join(font, "LICENSE"), join(dir, "Noto-Sans-Mono-LICENSE.txt"));

      // Nightlies and component selections can share a package version. Include
      // public assets as well as generated chunks in the worker cache identity.
      const hash = createHash("sha256");
      const files = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter(entry => entry.isFile())
        .map(entry => join(entry.parentPath, entry.name).slice(dir.length + 1).replaceAll("\\", "/")).sort();
      for (const name of files) hash.update(name).update(readFileSync(join(dir, name)));
      const index = join(dir, "index.html");
      const build = hash.digest("hex").slice(0, 20);
      writeFileSync(index, readFileSync(index, "utf8").replace("<!-- build-id -->", `<meta name="pi-web-build" content="${build}" />`));
    },
  };
}

export default defineConfig({
  root: import.meta.dirname,
  publicDir,
  resolve: { tsconfigPaths: true },
  plugins: [react(), browserAssets()],
  define: {
    "process.env.NEXT_PUBLIC_APP_VERSION": JSON.stringify(version),
    "process.env.NEXT_PUBLIC_PI_VERSION": JSON.stringify(dependencies["@earendil-works/pi-coding-agent"]),
  },
  optimizeDeps: { exclude: ["mdast-util-gfm-autolink-literal"] },
  build: {
    target: ["chrome111", "edge111", "firefox111", "safari16.2", "ios16.2"],
    copyPublicDir: false,
    reportCompressedSize: false,
  },
});
