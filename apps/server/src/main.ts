import { claimWriter } from "./agent-writer.ts";
import { apiRoutes } from "./routes/index.ts";
import type { RequestListener, Server } from "node:http";
import { resolve } from "node:path";
import { webPages } from "./http/web-pages.ts";
import { once } from "node:events";
import { serviceLifecycle } from "@pi-web-desktop/core/events/service-lifecycle";
import { parseLaunchOptions, isLoopbackHostname } from "../../../bin/pi-web-options.js";
import { startServerServices } from "./services/server-services.ts";
import { createApp } from "./create-app.ts";
import { createHttpServer } from "./http/server.ts";

interface DevelopmentUI {
  middlewares: RequestListener;
  close(): Promise<void>;
}

export async function startServer(args?: string[], development?: (server: Server) => Promise<DevelopmentUI>) {
  const options = parseLaunchOptions(args);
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
  const pages = webPages(development ? undefined : resolve(import.meta.dirname, "../../web/dist"));
  await claimWriter();
  startServerServices();
  // The launcher channel still signals disconnect, but cannot hold an idle
  // service open once shutdown has closed the HTTP listener.
  process.channel?.unref();
  let ui: DevelopmentUI;
  const server = createHttpServer(createApp(apiRoutes, pages), development && ((input, output) => ui.middlewares(input, output)));
  try {
    if (development) {
      ui = await development(server);
      serviceLifecycle().onShutdown(() => ui.close(), () => server.closeAllConnections());
    }
    server.listen(Number(port), host);
    await once(server, "listening");
  } catch (error) {
    await serviceLifecycle().close();
    throw error;
  }
  serviceLifecycle().onShutdown(() => new Promise<void>(resolve => {
    server.close(() => resolve());
    server.closeAllConnections();
  }), () => server.closeAllConnections());
  const address = server.address();
  if (address && typeof address !== "string") console.log(JSON.stringify({ pid: process.pid, ...address }));
}

if (import.meta.main) startServer().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
