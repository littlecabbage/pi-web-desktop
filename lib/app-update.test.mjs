import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const { getPiWebReleaseUrl, isNewerStableVersion, LATEST_RELEASE_URL, releaseVersion } = await jiti.import("./app-update.ts");

test("web updates use the fork's published desktop release tags", () => {
  assert.equal(LATEST_RELEASE_URL, "https://api.github.com/repos/littlecabbage/pi-web-desktop/releases/latest");
  assert.equal(releaseVersion("v0.25.1579"), "0.25.1579");
  for (const tag of [undefined, 42, "v0.25.1-rc.1", "v0.25.1/other", "latest", "0.25.1"]) {
    assert.equal(releaseVersion(tag), null);
  }
});

test("detects newer stable Pi Web Desktop versions", () => {
  assert.equal(isNewerStableVersion("0.8.8", "0.8.7"), true);
  assert.equal(isNewerStableVersion("0.9.0", "0.8.7"), true);
  assert.equal(isNewerStableVersion("1.0.0", "0.9.9"), true);
});

test("does not report equal, older, or unsupported versions as updates", () => {
  assert.equal(isNewerStableVersion("0.8.7", "0.8.7"), false);
  assert.equal(isNewerStableVersion("0.8.6", "0.8.7"), false);
  assert.equal(isNewerStableVersion("0.8.8-beta.1", "0.8.7"), false);
  assert.equal(isNewerStableVersion("invalid", "0.8.7"), false);
});

test("builds a release-notes URL only for stable versions", () => {
  assert.equal(
    getPiWebReleaseUrl("0.8.8"),
    "https://github.com/littlecabbage/pi-web-desktop/releases/tag/v0.8.8",
  );
  assert.equal(getPiWebReleaseUrl("0.8.8-beta.1"), null);
});
