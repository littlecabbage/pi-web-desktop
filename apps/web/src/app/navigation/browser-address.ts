import { useEffect, useMemo, useSyncExternalStore } from "react";
import { sidebarSearchQuery } from "../../workspace/sidebar/sidebar-open.ts";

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

// A session pick rebuilds the query. Reapply this tab's desktop choice
// without adding a history entry or persisting the phone drawer's state.
export function useSidebarAddress(searchParams: URLSearchParams, isMobile: boolean, open: boolean) {
  useEffect(() => {
    if (isMobile) return;
    const query = sidebarSearchQuery(searchParams.toString(), open);
    if (query === null) return;
    const { pathname } = window.location;
    browserAddress.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [isMobile, open, searchParams]);
}
