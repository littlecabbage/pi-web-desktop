import { createRoot } from "react-dom/client";
import { startBackEntries } from "@pi-web-desktop/component-sdk/back-entries";
import { AppShell } from "./app/AppShell";
import { PwaRegistration } from "@web/app/bootstrap/PwaRegistration";
import { I18nProvider } from "@web/platform/I18nProvider";
import "katex/dist/katex.min.css";
import "./styles/globals.css";
import "./settings/settings.css";
import "./workspace/sidebar/sidebar.css";
import "./workspace/sidebar/sidebar-menu.css";
import "./debug/debug-panel.css";
import "./chat/system-panels.css";
import "./app/toolbar/session-info.css";

startBackEntries();
const root = document.getElementById("root");
if (!root) throw new Error("Missing workspace mount");
createRoot(root).render(
  <>
    <I18nProvider waitForLocale>
      <AppShell />
    </I18nProvider>
    <PwaRegistration />
  </>,
);
