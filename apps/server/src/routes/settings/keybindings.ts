import { readInterruptKeys } from "@/lib/pi-keybindings";

/** The one of pi's keybindings the page follows: what stops the run. */
export async function GET() {
  return Response.json({ interrupt: readInterruptKeys() });
}
