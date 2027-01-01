import assert from "node:assert/strict";
import test from "node:test";
import { createJiti } from "jiti";

test("VAPID uses the fork URL, legacy subject and new override in order", async (t) => {
  for (const key of ["PI_WEB_PUSH_SUBJECT", "PI_WEB_DESKTOP_PUSH_SUBJECT"]) {
    const saved = process.env[key];
    t.after(() => { if (saved === undefined) delete process.env[key]; else process.env[key] = saved; });
    delete process.env[key];
  }
  const { vapidSubject } = await createJiti(import.meta.url).import("../../server/src/services/notifications/web-push.ts");
  const subject = vapidSubject();
  assert.equal(subject, "https://github.com/littlecabbage/pi-web-desktop");
  process.env.PI_WEB_PUSH_SUBJECT = "mailto:old@example.org";
  assert.equal(vapidSubject(), "mailto:old@example.org");
  process.env.PI_WEB_DESKTOP_PUSH_SUBJECT = " mailto:new@example.org ";
  assert.equal(vapidSubject(), "mailto:new@example.org");
  process.env.PI_WEB_DESKTOP_PUSH_SUBJECT = "";
  assert.equal(vapidSubject(), subject);
});
