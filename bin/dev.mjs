import { resolve } from "node:path";
import { createServer } from "vite";
import { startServer } from "../apps/server/dist/server.mjs";
import { desktopEnv } from "./desktop-env.js";

const args = process.argv.slice(2);
const lan = args.indexOf("--lan");
if (lan >= 0) args.splice(lan, 1, "--hostname", "0.0.0.0");

// The service owns the listener, request policy, API and shutdown. Only this
// entry imports Vite. HMR uses the page's port, including an ephemeral port.
await startServer(args, server => {
  server.once("listening", () => {
    const { address, port } = server.address();
    const host = address.includes(":") ? `[${address}]` : address;
    console.log(`Pi Web Desktop  http://${host}:${port}/`);
  });
  return createServer({
    configFile: resolve(import.meta.dirname, "../apps/web/vite.config.ts"),
    server: {
      middlewareMode: true,
      ws: { server },
      cors: false,
      allowedHosts: [desktopEnv("HOSTNAME"), ...(desktopEnv("ALLOWED_HOSTS") ?? "").split(",")]
        .map(host => host?.trim()).filter(Boolean),
    },
  });
});
