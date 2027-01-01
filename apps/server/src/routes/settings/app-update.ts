import type { AppUpdateResponse } from "@pi-web-desktop/contracts/api-types";
import { getPiWebReleaseUrl, isNewerStableVersion, LATEST_RELEASE_URL, releaseVersion } from "../../services/app-update.ts";
import { createRefreshingCache } from "@pi-web-desktop/core/config/refreshing-cache";
import { errorMessage } from "@pi-web-desktop/contracts/errors";
import { isPiOffline } from "../../services/settings/pi-offline.ts";
import { desktopEnv } from "@/bin/desktop-env";

const CURRENT_VERSION = process.env.PI_WEB_DESKTOP_VERSION ?? "0.0.0";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5_000;

async function fetchLatestVersion(): Promise<AppUpdateResponse> {
  const response = await fetch(LATEST_RELEASE_URL, {
    cache: "no-store",
    headers: { Accept: "application/vnd.github+json" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  // GitHub returns 404 before the first stable release is published.
  if (response.status === 404) {
    return { currentVersion: CURRENT_VERSION, latestVersion: "", updateAvailable: false, releaseUrl: "" };
  }
  if (!response.ok) throw new Error(`GitHub Releases returned HTTP ${response.status}`);

  const body = await response.json() as { tag_name?: unknown; draft?: boolean; prerelease?: boolean };
  const latestVersion = body.draft || body.prerelease ? "" : releaseVersion(body.tag_name) ?? "";
  const releaseUrl = getPiWebReleaseUrl(latestVersion);
  if (!releaseUrl) throw new Error("GitHub Releases returned an invalid version");

  return {
    currentVersion: CURRENT_VERSION,
    latestVersion,
    updateAvailable: isNewerStableVersion(latestVersion, CURRENT_VERSION),
    releaseUrl,
  };
}

const loadUpdateStatus = createRefreshingCache("pi-web-desktop:app-update", CACHE_TTL_MS, fetchLatestVersion);

export async function GET() {
  if (desktopEnv("SKIP_VERSION_CHECK") === "1" || isPiOffline()) {
    return Response.json({
      currentVersion: CURRENT_VERSION,
      latestVersion: CURRENT_VERSION,
      updateAvailable: false,
      releaseUrl: "",
    } satisfies AppUpdateResponse);
  }
  try {
    return Response.json(await loadUpdateStatus());
  } catch (error) {
    return Response.json(
      { error: errorMessage(error) },
      { status: 502 },
    );
  }
}
