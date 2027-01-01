import { componentRequest } from "../../component-host/http.ts";
import { componentHost } from "../../component-host/server.ts";

function handle(request: Request) {
  return componentRequest(request, componentHost);
}

export { handle as GET, handle as HEAD, handle as POST, handle as PUT };
