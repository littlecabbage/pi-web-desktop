import type { PluginScope } from "@pi-web-desktop/contracts/api-types";
import { cwdAccessRefusal } from "../../security/file-access.ts";
import { checkPluginUpdates } from "../../services/settings/plugin-updates.ts";
import { errorMessage } from "@pi-web-desktop/contracts/errors";

export async function POST(req: Request) {
  try {
    const body = await req.json() as {
      cwd?: unknown;
      source?: unknown;
      scope?: unknown;
    };
    const cwd = typeof body.cwd === "string" ? body.cwd : "";
    const refused = await cwdAccessRefusal(cwd);
    if (refused) return refused;

    const source = typeof body.source === "string" ? body.source : undefined;
    const scope = body.scope === "global" || body.scope === "project"
      ? body.scope as PluginScope
      : undefined;
    if ((source && !scope) || (!source && scope)) {
      return Response.json({ error: "source and scope must be provided together" }, { status: 400 });
    }

    const updates = await checkPluginUpdates(cwd, source && scope ? { source, scope } : undefined);
    if (source && scope && updates.length === 0) {
      return Response.json({ error: "Configured package not found" }, { status: 404 });
    }

    return Response.json({ updates });
  } catch (error) {
    return Response.json(
      { error: errorMessage(error) },
      { status: 500 },
    );
  }
}
