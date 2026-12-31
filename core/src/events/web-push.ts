import { sliceText } from "@pi-web-desktop/contracts/text-cut";

type NotificationKind = "turnComplete" | "needsInput";

/**
 * A browser's subscription. `turnComplete` / `needsInput` are its notification switches
 * (#2165): `false` means it turned that kind off; a record from before them has neither and
 * gets both.
 */
export interface PushSubscriptionRecord {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  locale: string;
  turnComplete?: boolean;
  needsInput?: boolean;
}

export interface PushStateFile {
  vapidKeys: { publicKey: string; privateKey: string };
  subscriptions: PushSubscriptionRecord[];
}

export interface WebPushEnvironment {
  send: (
    subscription: PushSubscriptionRecord,
    payload: string,
    vapidKeys: PushStateFile["vapidKeys"],
  ) => Promise<void>;
  loadState: () => PushStateFile | null;
  saveState: (state: PushStateFile) => void;
  generateVapidKeys: () => PushStateFile["vapidKeys"];
}

export interface WebPushNotifier {
  getVapidPublicKey: () => string;
  addSubscription: (subscription: PushSubscriptionRecord) => void;
  /** The browser turned notifications off; an endpoint not on record is ignored. */
  removeSubscription: (endpoint: string) => void;
  /**
   * A run ended: `title` (the session's title, sessionNotificationTitle()) titles it, else it reads
   * "Session complete"; the body says whether the run `failed`, never what the error was.
   */
  notifySessionComplete: (sessionId: string, title?: string, failed?: boolean) => Promise<void>;
  /**
   * A run waits on a dialog: the session's title titles it (else "Pi needs your attention"),
   * what the dialog asks is the body (else "An extension is waiting for your input.").
   */
  notifySessionWaiting: (sessionId: string, title: string | undefined, requestId: string, message: string) => Promise<void>;
}

/**
 * What the service worker shows. `renotify: false`: the tag names one event, so a notification
 * already showing it (the page's own, from its stream) is replaced without a second alert.
 */
type PushPayload = { title: string; body: string; url: string; tag: string; renotify?: false };

/** Longest body sent: a notification shows a line or two, and a push payload is capped at 4 KB. */
const MAX_PUSH_BODY_CHARS = 160;

function pushStatusCode(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null || !("statusCode" in error)) return undefined;
  const statusCode = (error as { statusCode?: unknown }).statusCode;
  return typeof statusCode === "number" ? statusCode : undefined;
}

/**
 * Locale lookup for push payloads. The browser reports its UI locale when it
 * subscribes; unknown locales fall back to English.
 */
export type PushTextKey = "sessionComplete" | "taskFinished" | "taskFailed" | "attentionNeeded" | "extensionInputNeeded";

/** Whether a subscription wants pushes of `kind`; only an explicit `false` opts out. */
export function subscriptionWants(subscription: PushSubscriptionRecord, kind: NotificationKind): boolean {
  return subscription[kind] !== false;
}

export function createWebPushNotifier(
  environment: WebPushEnvironment,
  localeText: (locale: string, key: PushTextKey) => string,
): WebPushNotifier {
  const state: PushStateFile = (() => {
    const loaded = environment.loadState();
    if (loaded?.vapidKeys?.publicKey && loaded.vapidKeys.privateKey) return loaded;
    return { vapidKeys: environment.generateVapidKeys(), subscriptions: [] };
  })();
  const saveState = () => {
    environment.saveState(state);
  };

  return {
    getVapidPublicKey() {
      saveState();
      return state.vapidKeys.publicKey;
    },
    addSubscription(subscription) {
      state.subscriptions = [
        ...state.subscriptions.filter((s) => s.endpoint !== subscription.endpoint),
        subscription,
      ];
      saveState();
    },
    removeSubscription(endpoint) {
      const kept = state.subscriptions.filter((s) => s.endpoint !== endpoint);
      if (kept.length === state.subscriptions.length) return;
      state.subscriptions = kept;
      saveState();
    },
    notifySessionComplete(sessionId, title, failed = false) {
      return sendAll("turnComplete", (locale) => ({
        title: title ?? localeText(locale, "sessionComplete"),
        body: localeText(locale, failed ? "taskFailed" : "taskFinished"),
        url: `/?session=${encodeURIComponent(sessionId)}`,
        tag: `pi-session-complete:${sessionId}`,
      }));
    },
    notifySessionWaiting(sessionId, title, requestId, message) {
      return sendAll("needsInput", (locale) => ({
        title: title ?? localeText(locale, "attentionNeeded"),
        body: sliceText(message.trim(), 0, MAX_PUSH_BODY_CHARS) || localeText(locale, "extensionInputNeeded"),
        url: `/?session=${encodeURIComponent(sessionId)}`,
        // The page's own notification for this dialog (AppShell's handleAttentionNeeded) has the
        // same tag: one question, one alert.
        tag: `pi-extension-ui:${requestId}`,
        renotify: false,
      }));
    },
  };

  /**
   * One push per subscription that wants `kind`, in its locale; a subscription the push service
   * no longer knows is dropped.
   */
  async function sendAll(kind: NotificationKind, payloadFor: (locale: string) => PushPayload): Promise<void> {
    let pruned = false;
    for (const subscription of state.subscriptions.filter((s) => subscriptionWants(s, kind))) {
      try {
        await environment.send(
          subscription,
          JSON.stringify(payloadFor(subscription.locale)),
          state.vapidKeys,
        );
      } catch (error) {
        const statusCode = pushStatusCode(error);
        if (statusCode === 404 || statusCode === 410) {
          state.subscriptions = state.subscriptions.filter((s) => s.endpoint !== subscription.endpoint);
          pruned = true;
        }
      }
    }
    if (pruned) saveState();
  }
}
