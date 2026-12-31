import type { ModelRef } from "@pi-web-desktop/contracts/model-choice";

export function titleRequestOptions(model: ModelRef | null): RequestInit {
  if (!model) return { method: "POST" };
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ model }) };
}
