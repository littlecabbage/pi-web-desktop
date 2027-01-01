import { readInterruptKeys } from "@pi-web-desktop/pi-runtime/tools/pi-keybindings";

/** The one of pi's keybindings the page follows: what stops the run. */
export async function GET() {
  return Response.json({ interrupt: readInterruptKeys() });
}
