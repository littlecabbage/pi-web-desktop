import { componentRequest } from "@/lib/component-host/http";
import { componentHost } from "@/lib/component-host/server";

function handle(request: Request) {
  return componentRequest(request, componentHost);
}

export { handle as GET, handle as HEAD, handle as POST, handle as PUT };
