import { agentRoutes } from "./agent/index.ts";
import { sessionRoutes } from "./sessions/index.ts";
import { terminalRoutes } from "./terminal/index.ts";
import { POST as autoName } from "./sessions/auto-name.ts";
import { platformRoutes } from "./platform.ts";
import * as components from "./components/index.ts";
import { POST as optimize } from "./components/optimize.ts";
import { gitRoutes } from "./git/index.ts";
import { fileRoutes } from "./files/index.ts";
import { projectRoutes } from "./projects/index.ts";

export const apiRoutes = [
  ...fileRoutes, ...projectRoutes, ...gitRoutes,
  ...agentRoutes, ...sessionRoutes(autoName), ...terminalRoutes,
  ...platformRoutes({ components, optimize }),
];
