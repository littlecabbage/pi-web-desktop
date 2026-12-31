import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, tsconfigPaths: true });
const React = await jiti.import("react");
const { renderToStaticMarkup } = await jiti.import("react-dom/server");
const { I18nProvider } = await jiti.import("@/hooks/useI18n");
const { AboutSettings } = await jiti.import("./AboutSettings.tsx");

test("General shows About without a project", async () => {
  const source = await readFile(new URL("../../apps/web/src/settings/SettingsPanel.tsx", import.meta.url), "utf8");
  const start = source.indexOf("function GeneralSettings(");
  const general = source.slice(start, source.indexOf("\n}", start));
  assert.match(general, /<AboutSettings \/>/);
});

test("About shows the build version, fork links and the original MIT credit", () => {
  const previous = process.env.NEXT_PUBLIC_APP_VERSION;
  try {
    process.env.NEXT_PUBLIC_APP_VERSION = "0.26.0";
    const html = renderToStaticMarkup(React.createElement(I18nProvider, null, React.createElement(AboutSettings)));
    assert.match(html, /<h3[^>]*>About<\/h3>/);
    assert.ok(html.includes("Pi Web Desktop v0.26.0"));
    assert.ok(html.includes("Based on Pi Web · © 2026 agegr"));
    const links = [...html.matchAll(/<a\b([^>]*)>([^<]+)<\/a>/g)];
    assert.deepEqual(links.map(([, attributes, label]) => [label, attributes.match(/href="([^"]+)"/)?.[1]]), [
      ["Release notes", "https://github.com/littlecabbage/pi-web-desktop/releases"],
      ["Report an issue", "https://github.com/littlecabbage/pi-web-desktop/issues"],
      ["MIT", "https://github.com/agegr/pi-web/blob/HEAD/LICENSE"],
    ]);
    for (const [, attributes] of links) {
      assert.match(attributes, /target="_blank"/);
      assert.match(attributes, /rel="noopener noreferrer"/);
    }
  } finally {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_APP_VERSION;
    else process.env.NEXT_PUBLIC_APP_VERSION = previous;
  }
});
