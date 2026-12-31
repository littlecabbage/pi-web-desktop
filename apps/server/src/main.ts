import { agentRoutes } from "./routes/agent/index.ts";
import { sessionRoutes } from "./routes/sessions/index.ts";
import { terminalRoutes } from "./routes/terminal/index.ts";
import { POST as autoName } from "./routes/sessions/auto-name.ts";
import { once } from "node:events";
import { serviceLifecycle } from "@pi-web-desktop/core/events/service-lifecycle";
import { parseLaunchOptions, isLoopbackHostname } from "../../../bin/pi-web-options.js";
import { discardLegacyPasswords } from "../../../bin/desktop-env.js";
import { createApp } from "./create-app.ts";
import { createHttpServer } from "./http/server.ts";
import { gitRoutes } from "./routes/git/index.ts";
import { fileRoutes } from "./routes/files/index.ts";
import { projectRoutes } from "./routes/projects/index.ts";

async function main() {
  discardLegacyPasswords();
  const options = parseLaunchOptions();
  if (!("port" in options)) {
    console.log("node server.mjs [-H hostname] [-p port]");
    return;
  }
  const { hostname, port, hostnameWarning } = options;
  if (hostnameWarning) console.warn(hostnameWarning);
  if (!isLoopbackHostname(hostname)) {
    console.warn("Pi Web Desktop is listening without authentication. Restrict access to trusted devices.");
  }
  process.env.PI_WEB_DESKTOP_HOSTNAME = hostname;
  const host = hostname.replace(/^\[(.*)\]$/, "$1");
  const server = createHttpServer(createApp([...fileRoutes, ...projectRoutes, ...gitRoutes, ...agentRoutes, ...sessionRoutes(autoName), ...terminalRoutes]));
  server.listen(Number(port), host);
  await once(server, "listening");
  serviceLifecycle().onShutdown(() => new Promise<void>(resolve => {
    server.close(() => resolve());
    server.closeAllConnections();
  }), () => server.closeAllConnections());
  const address = server.address();
  if (address && typeof address !== "string") console.log(JSON.stringify({ pid: process.pid, ...address }));
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
