import { useMemo, useSyncExternalStore } from "react";

const changed = "pi-web:address";
function subscribe(notify: () => void) {
  window.addEventListener("popstate", notify);
  window.addEventListener(changed, notify);
  return () => {
    window.removeEventListener("popstate", notify);
    window.removeEventListener(changed, notify);
  };
}

// Session changes replace the current entry. Keep the history state owned by
// open dialogs, and never send a synthetic Back event to dismiss them.
export const browserAddress: { replace(url: string, options?: { scroll: false }): void } = {
  replace(url) {
    if (new URL(url, window.location.href).href === window.location.href) return;
    window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new Event(changed));
  },
};

export function useAddressQuery() {
  const query = useSyncExternalStore(subscribe, () => window.location.search, () => "");
  return useMemo(() => new URLSearchParams(query), [query]);
}
