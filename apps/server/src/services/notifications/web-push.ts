import { existsSync, mkdirSync, readFileSync } from "fs";
import { dirname, join } from "path";
import webpush from "web-push";
import { desktopEnv } from "../../../../../bin/desktop-env.js";
import { REPO_URL } from "@pi-web-desktop/contracts/brand";
import { writePrivateFileAtomicSync } from "@pi-web-desktop/core/storage/atomic-file";
import { enLocale } from "@pi-web-desktop/i18n/messages/en";
import { getLocalePlugin } from "@pi-web-desktop/i18n/registry";
import { getAgentDir } from "@pi-web-desktop/pi-runtime/sessions/session-reader";
import {
  createWebPushNotifier as createNotifier,
  type PushStateFile, type PushSubscriptionRecord, type PushTextKey, type WebPushEnvironment, type WebPushNotifier,
} from "@pi-web-desktop/core/events/web-push";

export { subscriptionWants, type PushSubscriptionRecord, type WebPushNotifier } from "@pi-web-desktop/core/events/web-push";

function stateFilePath(): string {
  return join(getAgentDir(), "pi-web-desktop-push.json");
}

/**
 * VAPID subject must be a valid `mailto:` or `https:` URL. Apple's push
 * service rejects requests whose subject is not a syntactically valid URL
 * (e.g. the previously used `mailto:pi-web@localhost`, which Apple answers
 * with 403 BadJwtToken), so default to the project homepage and let operators
 * override it via PI_WEB_DESKTOP_PUSH_SUBJECT.
 */
export function vapidSubject(): string {
  const configured = desktopEnv("PUSH_SUBJECT")?.trim();
  if (configured) return configured;
  return REPO_URL;
}

// Ask the push service to deliver immediately. Lower urgencies let idle
// devices (especially iOS) defer delivery to an arbitrary later window.
export const PUSH_OPTIONS = { TTL: 2419200, urgency: "high" as const };

function getDefaultEnvironment(): WebPushEnvironment {
  return {
    async send(subscription, payload, vapidKeys) {
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: subscription.keys },
        payload,
        {
          vapidDetails: {
            subject: vapidSubject(),
            publicKey: vapidKeys.publicKey,
            privateKey: vapidKeys.privateKey,
          },
          TTL: PUSH_OPTIONS.TTL,
          urgency: PUSH_OPTIONS.urgency,
        },
      );
    },
    loadState() {
      const path = stateFilePath();
      if (!existsSync(path)) return null;
      try {
        return JSON.parse(readFileSync(path, "utf8")) as PushStateFile;
      } catch {
        return null;
      }
    },
    saveState(state) {
      const path = stateFilePath();
      mkdirSync(dirname(path), { recursive: true });
      writePrivateFileAtomicSync(path, JSON.stringify(state));
    },
    generateVapidKeys: () => webpush.generateVAPIDKeys(),
  };
}

export function localeText(locale: string, key: PushTextKey): string {
  const messageKey = `i18n.${key}` as const;
  return getLocalePlugin(locale)?.messages[messageKey] || enLocale.messages[messageKey];
}

export function createWebPushNotifier(environment: WebPushEnvironment): WebPushNotifier {
  return createNotifier(environment, localeText);
}

declare global {
  var __piWebDesktopPushNotifier: Promise<WebPushNotifier> | undefined;
}

function getNotifier(): Promise<WebPushNotifier> {
  if (!globalThis.__piWebDesktopPushNotifier) {
    globalThis.__piWebDesktopPushNotifier = Promise.resolve().then(() => createWebPushNotifier(getDefaultEnvironment()));
  }
  return globalThis.__piWebDesktopPushNotifier;
}

export function getVapidPublicKey(): Promise<string> {
  return getNotifier().then((notifier) => notifier.getVapidPublicKey());
}

export function addSubscription(subscription: PushSubscriptionRecord): Promise<void> {
  return getNotifier().then((notifier) => notifier.addSubscription(subscription));
}

export function removeSubscription(endpoint: string): Promise<void> {
  return getNotifier().then((notifier) => notifier.removeSubscription(endpoint));
}

export async function notifySessionComplete(sessionId: string, title?: string, failed?: boolean): Promise<void> {
  const notifier = await getNotifier();
  await notifier.notifySessionComplete(sessionId, title, failed);
}

export async function notifySessionWaiting(sessionId: string, title: string | undefined, requestId: string, message: string): Promise<void> {
  const notifier = await getNotifier();
  await notifier.notifySessionWaiting(sessionId, title, requestId, message);
}
