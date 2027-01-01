import { DirectoryInputError, selectDirectory } from "../../services/files/directory-browser.ts";
import { allowFileRoot } from "../../security/file-access.ts";
import { cwdMissingBody } from "@pi-web-desktop/contracts/missing-cwd";
import { projectIdentityKey } from "@pi-web-desktop/core/git/project-identity";
import { resolveProject } from "@pi-web-desktop/core/git/workspace";

export async function POST(req: Request) {
  try {
    const body = await req.json() as { cwd?: unknown };
    const cwd = typeof body.cwd === "string" ? body.cwd.trim() : "";
    if (!cwd) return Response.json({ error: "Path is required" }, { status: 400 });

    const selected = await selectDirectory(cwd, { allowFileRoot, resolveProject });
    if (!selected) return Response.json(cwdMissingBody(cwd), { status: 400 });
    return Response.json({ success: true, ...selected, projectKey: projectIdentityKey(selected.projectRoot) });
  } catch (error) {
    if (error instanceof DirectoryInputError) return Response.json({ error: error.message }, { status: 400 });
    return Response.json({ error: String(error) }, { status: 500 });
  }
}
