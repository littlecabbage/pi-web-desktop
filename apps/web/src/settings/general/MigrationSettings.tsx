import { useRef, useState } from "react";
import { ConfigDetailActions } from "@pi-web-desktop/ui/SettingsUi";
import { Button } from "@pi-web-desktop/ui/ui";
import { useI18n } from "@pi-web-desktop/component-sdk/i18n";
import { canImportComponentData } from "@web/component-host/ComponentHost";
import { MACHINE_KEY } from "@pi-web-desktop/component-sdk/stored-machines";
import { flushStoredDrafts } from "@web/storage/draft-store";
import { importStatus, migrationLabels } from "@web/storage/migration/labels";
import { exportMigration, importMigration, MAX_TRANSFER_BYTES, type BrowserData } from "@web/storage/migration/transfer";

function browserData(): BrowserData {
  let tab: Storage | null = null;
  try { tab = window.sessionStorage; } catch { /* Home is optional. */ }
  return { local: window.localStorage, tab, origin: location.origin, pathname: location.pathname };
}

/** Mount inside Settings › General, alongside the other settings-general-section elements. */
export function MigrationSettings() {
  const { locale } = useI18n();
  const labels = migrationLabels[locale];
  const input = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  function download() {
    try {
      flushStoredDrafts();
      const text = exportMigration(browserData());
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      link.download = "pi-web-desktop-browser.json";
      try { link.click(); } finally { setTimeout(() => URL.revokeObjectURL(link.href), 1000); }
      setStatus("");
    } catch {
      setStatus(labels.exportError);
    }
  }

  async function upload(file: File) {
    setBusy(true);
    try {
      if (file.size > MAX_TRANSFER_BYTES) throw new Error("File too large");
      const text = await file.text();
      if (!window.confirm(labels.confirm)) return;
      flushStoredDrafts();
      setStatus(importStatus(labels, importMigration(text, browserData(), canImportComponentData(MACHINE_KEY))));
    } catch {
      setStatus(labels.importError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="settings-general-section">
      <h3 className="settings-general-heading">{labels.heading}</h3>
      <p className="settings-general-description">{labels.description}</p>
      <ConfigDetailActions>
        <Button variant="secondary" disabled={busy} onClick={download}>{labels.download}</Button>
        <Button variant="secondary" disabled={busy} onClick={() => input.current?.click()}>{labels.upload}</Button>
        <input hidden type="file" accept="application/json,.json" ref={input} onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void upload(file);
        }} />
      </ConfigDetailActions>
      {status && <p className="settings-general-description" role="status">{status}</p>}
    </section>
  );
}
