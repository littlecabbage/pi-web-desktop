import type { Handler } from "../create-app.ts";
import { route } from "../http/routes.ts";
import { authRoutes } from "./auth/index.ts";
import { extensionsRoutes } from "./extensions/index.ts";
import { mcpRoutes } from "./mcp/index.ts";
import { modelsRoutes } from "./models/index.ts";
import { settingsRoutes } from "./settings/index.ts";
import { skillsRoutes } from "./skills/index.ts";
import { subagentsRoutes } from "./subagents/index.ts";

interface ComponentHandlers {
  components?: Record<"GET" | "HEAD" | "POST" | "PUT", Handler>;
  optimize?: Handler;
}

export function platformRoutes({ components, optimize }: ComponentHandlers = {}) {
  return [
    ...authRoutes,
    ...extensionsRoutes,
    ...mcpRoutes,
    ...modelsRoutes,
    ...settingsRoutes,
    ...skillsRoutes,
    ...subagentsRoutes,
    ...(components ? [route("/api/components", components)] : []),
    ...(optimize ? [route("/api/prompt-optimization", { POST: optimize })] : []),
  ];
}
