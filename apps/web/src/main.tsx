import { createRoot } from "react-dom/client";
import { startBackEntries } from "@/lib/back-entries";
import { AppShell } from "./app/AppShell";
import { PwaRegistration } from "./app/PwaRegistration";
import { I18nProvider } from "./hooks/useI18n";
import "@fontsource-variable/noto-sans-mono";
import "katex/dist/katex.min.css";
import "./styles/globals.css";
import "./styles/settings.css";
import "./styles/sidebar.css";
import "./styles/sidebar-menu.css";
import "./styles/debug-panel.css";
import "./styles/system-panels.css";
import "./styles/session-info.css";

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
