import { NextResponse } from "next/server";
import { DirectoryInputError, selectDirectory } from "@/lib/directory-browser";
import { allowFileRoot } from "@/lib/file-access";
import { cwdMissingBody } from "@/lib/missing-cwd";
import { projectIdentityKey } from "@/lib/project-identity";
import { resolveProject } from "@/lib/worktree";

export async function POST(req: Request) {
  try {
    const body = await req.json() as { cwd?: unknown };
    const cwd = typeof body.cwd === "string" ? body.cwd.trim() : "";
    if (!cwd) return NextResponse.json({ error: "Path is required" }, { status: 400 });

    const selected = await selectDirectory(cwd, { allowFileRoot, resolveProject });
    if (!selected) return NextResponse.json(cwdMissingBody(cwd), { status: 400 });
    return NextResponse.json({ success: true, ...selected, projectKey: projectIdentityKey(selected.projectRoot) });
  } catch (error) {
    if (error instanceof DirectoryInputError) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
