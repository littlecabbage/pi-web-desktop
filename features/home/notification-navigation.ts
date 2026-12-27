/** A reused service-worker client received an explicit notification click. */
export function listenForNotificationNavigation(close: () => void, target: EventTarget | undefined = globalThis.navigator?.serviceWorker) {
  const onMessage = (event: Event) => {
    const data = (event as MessageEvent<unknown>).data;
    if (data && typeof data === "object" && "type" in data && data.type === "notification-navigation") close();
  };
  target?.addEventListener("message", onMessage);
  return () => target?.removeEventListener("message", onMessage);
}
