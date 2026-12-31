// Both native menus (Cmd+N / Ctrl+N) use the web app's existing shortcut,
// including its active-project and missing-folder handling.
window.addEventListener("pi-desktop-new", () => {
  window.dispatchEvent(new KeyboardEvent("keydown", {
    key: "n", code: "KeyN", ctrlKey: true, altKey: true, cancelable: true,
  }));
});

// The pinned Web release's sidebar footer ends with the General settings
// icon and label. Invoke its existing handler, including when it's collapsed.
window.addEventListener("pi-desktop-settings", () => {
  const icon = document.querySelector("button:last-child > svg.settings-section-icon:first-child");
  icon?.closest("button")?.click();
});

// Tauri injects this only in the local main frame. An external link must
// never replace a running session or inherit its native window.
document.addEventListener("click", (event) => {
  const link = event.target.closest?.("a[href]");
  if (!link || event.defaultPrevented || link.hasAttribute("download")) return;
  const url = new URL(link.href, location.href);
  if (url.origin !== location.origin && /^https?:$/.test(url.protocol)) {
    event.preventDefault();
    window.open(url.href, "_blank", "noopener,noreferrer");
  } else if (url.origin === location.origin && link.target === "_blank") {
    link.target = "_self";
  }
});
