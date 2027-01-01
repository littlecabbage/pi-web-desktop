import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import "../../__fixtures__/css-modules.mjs";

const jiti = createJiti(import.meta.url, { jsx: { runtime: "automatic" }, tsconfigPaths: true });
const { I18nProvider } = await jiti.import("@web/platform/I18nProvider");
const { ModelChoiceField } = await jiti.import("./ModelChoiceField.tsx");

function field(value, overrides) {
  return renderToStaticMarkup(h(I18nProvider, null, h(ModelChoiceField, {
    options: [{ provider: "local", modelId: "small", name: "Small model" }],
    label: "Model", description: "Choose a model.", loading: false, failed: false,
    unavailable: "Choose another model.", onChange() {}, value, ...overrides,
  })));
}

test("model fields distinguish following the session, loading and an available provider", () => {
  assert.match(field(null), />Use current session model</);
  assert.match(field(null, { loading: true }), /disabled=""[^>]*title="Loading models\.\.\."/);
  const selected = field({ provider: "local", id: "small" }, { tip: { help: "Details", info: "What this does" } });
  assert.match(selected, />Small model</);
  assert.match(selected, /aria-label="Details"/);
  assert.match(selected, /role="tooltip".*What this does/);
  assert.doesNotMatch(selected, /role="alert"/);
});

test("missing and invalid choices stay visible without silently falling back to the session", () => {
  const missing = { provider: "other", id: "small" };
  assert.match(field(missing), /other\/small.*role="alert">Choose another model\./);
  assert.doesNotMatch(field(missing, { failed: true }), /role="alert"/);
  assert.match(field("invalid"), /Select model.*role="alert">Choose another model\./);
  assert.match(field("invalid", { saveError: "Save failed" }), /role="alert">Save failed</);
});
