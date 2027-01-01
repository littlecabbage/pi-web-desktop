import { stat } from "fs/promises";
import { resolve } from "path";
import { getAllowedFileRoots, isExistingFilePathAllowed } from "../../security/file-access.ts";
import { cwdMissingBody } from "@pi-web-desktop/contracts/missing-cwd";
import { createTerminal } from "../../services/terminal/terminal-manager.ts";
import { errorMessage } from "@pi-web-desktop/contracts/errors";

export async function POST(req: Request) {
  try {
    const body = await req.json() as { id?: unknown; cwd?: unknown; cols?: unknown; rows?: unknown };
    if (body.id !== undefined && (typeof body.id !== "string" || !/^[a-f0-9]{32}$/.test(body.id))) {
      return Response.json({ error: "Invalid terminal id" }, { status: 400 });
    }
    if (typeof body.cwd !== "string" || !body.cwd.trim()) {
      return Response.json({ error: "cwd required" }, { status: 400 });
    }
    const cwd = resolve(body.cwd);
    let cwdStat;
    try {
      cwdStat = await stat(cwd);
    } catch (error) {
      // A project folder deleted or moved outside pi-web: the typed refusal the
      // other routes give, not a 500 with the OS error text (#1422).
      const code = (error as NodeJS.ErrnoException).code;
      if (code === "ENOENT" || code === "ENOTDIR") return Response.json(cwdMissingBody(cwd), { status: 400 });
      throw error;
    }
    if (!cwdStat.isDirectory()) {
      return Response.json({ error: "cwd must be a directory" }, { status: 400 });
    }
    const roots = await getAllowedFileRoots();
    if (!isExistingFilePathAllowed(cwd, roots)) {
      return Response.json({ error: "Access denied" }, { status: 403 });
    }
    const id = createTerminal(
      cwd,
      typeof body.cols === "number" ? body.cols : 80,
      typeof body.rows === "number" ? body.rows : 24,
      body.id as string | undefined,
    );
    return Response.json({ id });
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: 500 });
  }
}
