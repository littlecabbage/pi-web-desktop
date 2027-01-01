import { HOME_KEY, readHome } from "@pi-web-desktop/component-sdk/home-state";

// Keep both entry and dismissal across AppShell remounts in the same document.
const openInDocument = new WeakMap<Window, boolean>();

function restore(linked: boolean) {
  const remembered = openInDocument.get(window);
  if (remembered !== undefined) return remembered;
  if (!linked) return true;
  // Only a reload may restore a view over the current workspace address.
  try {
    const [navigation] = window.performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    return navigation?.type === "reload" && readHome(window.sessionStorage, window.location.pathname);
  } catch {
    return false;
  }
}

function remember(open: boolean) {
  if (openInDocument.get(window) === open) return;
  openInDocument.set(window, open);
  try {
    window.sessionStorage.setItem(HOME_KEY, open ? window.location.pathname : "");
  } catch { /* Same-tab reload recovery is optional. */ }
}

export const homePreference = { restore, remember };
