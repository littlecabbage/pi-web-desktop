import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { parseModelRef } = await jiti.import("@pi-web-desktop/contracts/model-choice");
const { modelOptions } = await jiti.import("@web/models/selector/model-options");
const { titleRequestOptions } = await jiti.import("./model.ts");

test("only a valid stored choice changes the original empty title POST", () => {
  for (const raw of ["", "{", "null", "[]", '{"provider":"a","id":" "}', '{"provider":"a","id":"b","baseUrl":"other"}']) {
    assert.deepEqual(titleRequestOptions(parseModelRef(raw)), { method: "POST" });
  }
  const model = { provider: "gateway", id: "vendor/model" };
  const request = titleRequestOptions(parseModelRef(JSON.stringify(model)));
  assert.equal(request.method, "POST");
  assert.equal(request.headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(request.body), { model });
});

test("the picker accepts project models or just enabled global models without a project", () => {
  const model = { id: "vendor/model", name: "Example" };
  const provider = { id: "local", name: "Local", models: [
    { id: "disabled", enabled: false }, { ...model, enabled: true },
  ] };
  const expected = [{ provider: "local", providerName: "Local", modelId: model.id, name: model.name }];
  assert.deepEqual(modelOptions({ providers: [provider] }), expected);
  assert.deepEqual(modelOptions({ modelList: [{ ...model, provider: "local", providerName: "Local" }] }), expected);
});
