import { existsSync } from "node:fs";
import { getGlobalSettingsPath, readGlobalSettings, updateGlobalSettings } from "@pi-web-desktop/pi-runtime/tools/global-settings-file";
import { hasJsonContentType, isApiRequestAllowed } from "../../security/request-security.ts";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import { isRecord } from "@pi-web-desktop/contracts/is-record";
import { DEFAULT_NOTICE_SETTINGS, isNoticeSettingKey, type NoticeSettings } from "@pi-web-desktop/contracts/transcript-notices";
import { migrateNoticeSettings, noticeSettingsOf } from "@pi-web-desktop/pi-runtime/sessions/transcript-notices-server";

// Settings › General's switches for pi's own `notices.*` (#1265, pi 1.6.1), in
// the global settings.json under the lock pi's SettingsManager takes. A save
// writes one key, as pi's `setNotice()` does, after pi's migration of the
// legacy `showCacheMissNotices`. A project's .pi/settings.json still
// overrides each key, as in pi.

async function readNotices(): Promise<NoticeSettings> {
  return readGlobalSettings(getGlobalSettingsPath(), (settings) => ({ ...DEFAULT_NOTICE_SETTINGS, ...noticeSettingsOf(settings) }));
}

function errorResponse(error: unknown) {
  return Response.json({ error: errorMessage(error) }, { status: 500 });
}

export async function GET() {
  try {
    return Response.json({ notices: await readNotices() });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(req: Request) {
  if (!isApiRequestAllowed(req)) {
    return Response.json({ error: "Untrusted API request" }, { status: 403 });
  }
  if (!hasJsonContentType(req)) {
    return Response.json({ error: "Content-Type must be application/json" }, { status: 415 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const { key, shown } = isRecord(body) ? body : {};
  if (!isNoticeSettingKey(key)) {
    return Response.json({ error: "key must be one of pi's notices settings" }, { status: 400 });
  }
  if (typeof shown !== "boolean") {
    return Response.json({ error: "shown must be a boolean" }, { status: 400 });
  }
  try {
    // Off with no settings file is already pi's default: nothing to create.
    if (!shown && !existsSync(getGlobalSettingsPath())) return Response.json({ notices: { ...DEFAULT_NOTICE_SETTINGS } });
    await updateGlobalSettings(getGlobalSettingsPath(), (settings) => {
      migrateNoticeSettings(settings);
      settings.notices = { ...(isRecord(settings.notices) ? settings.notices : {}), [key]: shown };
    });
    return Response.json({ notices: await readNotices() });
  } catch (error) {
    return errorResponse(error);
  }
}
