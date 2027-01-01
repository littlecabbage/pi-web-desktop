import { lazyPanel } from "./lazy-panel";

// Lazy-load default-closed heavy panels (xterm, FileViewer, Settings, Debug, etc.)
// so the initial `/` route avoids parsing and shipping their bundles until opened.
export const FileViewer = lazyPanel(() => import("../workspace/files/viewer/FileViewer").then((mod) => mod.FileViewer));
export const SettingsPanel = lazyPanel(() => import("../settings/SettingsPanel").then((mod) => mod.SettingsPanel));
export const ProjectTrustDialog = lazyPanel(() => import("../settings/security/ProjectTrustDialog").then((mod) => mod.ProjectTrustDialog));
export const SystemPromptPanel = lazyPanel(() => import("../chat/SystemPromptPanel").then((mod) => mod.SystemPromptPanel));
export const ToolDefinitionsPanel = lazyPanel(() => import("../chat/tools/ToolDefinitionsPanel").then((mod) => mod.ToolDefinitionsPanel));
export const DebugPanel = lazyPanel(() => import("../debug/DebugPanel").then((mod) => mod.DebugPanel));
export const TerminalPanel = lazyPanel(() => import("../workspace/terminal/TerminalPanel").then((mod) => mod.TerminalPanel));
