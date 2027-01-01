// Independent transport exercise only. This process is never imported by apps/server.
import { once } from "node:events";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { tsconfigPaths: true });
const { createApp } = await jiti.import("../../apps/server/src/create-app.ts");
const { createHttpServer } = await jiti.import("../../apps/server/src/http/server.ts");
const { route } = await jiti.import("../../apps/server/src/http/routes.ts");
const { GET } = await jiti.import("../../apps/server/src/routes/terminal/events.ts");
const { listPageStreams } = await jiti.import("../../apps/server/src/http/page-stream-registry.ts");

const server = createHttpServer(createApp([
  route("/api/terminal/events", { GET }),
  route("/api/test-listeners", { GET: () => Response.json(listPageStreams().length) }),
]));
server.listen(0, "127.0.0.1");
await once(server, "listening");
process.once("SIGTERM", () => {
  server.close();
  server.closeAllConnections();
});
console.log(JSON.stringify({ pid: process.pid, ...server.address() }));
