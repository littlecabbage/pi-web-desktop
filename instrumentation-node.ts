import { startServerServices } from "./lib/server-services";

export function registerNodeInstrumentation(): void {
  startServerServices();
}
