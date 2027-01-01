import { getVapidPublicKey } from "../../services/notifications/web-push.ts";
import type { PushConfigResponse } from "@pi-web-desktop/contracts/api-types";

// GET /api/push/config - VAPID public key for client-side push subscriptions.
// The private key never leaves the server.
export async function GET(): Promise<Response> {
  const publicKey = await getVapidPublicKey();
  const body: PushConfigResponse = { publicKey };
  return Response.json(body);
}
