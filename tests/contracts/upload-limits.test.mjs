import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";
const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { MAX_UPLOAD_TOTAL_BYTES } = await jiti.import("../../core/src/files/upload.ts");
const { MAX_UPLOAD_TOTAL_BYTES: browserLimit } = await jiti.import("../../apps/web/src/client/file-upload-client.ts");
const { MAX_UPLOAD_REQUEST_BYTES } = await jiti.import("../../apps/server/src/http/bounded-form-data.ts");
const { parseFormDataWithinLimit, RequestBodyTooLargeError } = await jiti.import("../../apps/server/src/http/bounded-form-data.ts");

test("the multipart envelope accommodates 100 MiB files with bounded metadata", async () => {
  assert.equal(browserLimit, MAX_UPLOAD_TOTAL_BYTES);
  assert.equal(MAX_UPLOAD_TOTAL_BYTES, 100 * 1024 * 1024);
  assert.equal(MAX_UPLOAD_REQUEST_BYTES, MAX_UPLOAD_TOTAL_BYTES + 16 * 1024 * 1024);
  const request = new Request("http://localhost/upload", {
    method: "POST", headers: { "Content-Length": String(MAX_UPLOAD_REQUEST_BYTES + 1) },
    body: new Uint8Array(1),
  });
  await assert.rejects(parseFormDataWithinLimit(request, MAX_UPLOAD_REQUEST_BYTES), RequestBodyTooLargeError);
});
