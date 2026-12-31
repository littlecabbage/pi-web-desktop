import { NextResponse } from "next/server";
import { workspaceWorktrees, WorktreeAccessError, WorktreeBranchInUseError, worktreeRemovalRequiresForce } from "@/lib/worktree";
import { getAllowedFileRoots } from "@/lib/file-access";
import { projectIdentityKey } from "@/lib/project-identity";
import { errorMessage } from "@/lib/errors";
import { cwdMissingBody } from "@/lib/missing-cwd";

// GET /api/worktrees?cwd=  →  { projectRoot, projectKey, isGit, isTopLevel, currentWorktreePath, worktrees, removedWorktree? }
export async function GET(req: Request) {
  try {
    const cwd = new URL(req.url).searchParams.get("cwd");
    if (!cwd) {
      return NextResponse.json({ error: "cwd is required" }, { status: 400 });
    }
    const listing = await workspaceWorktrees.list(cwd, await getAllowedFileRoots());
    if (!listing) return NextResponse.json(cwdMissingBody(cwd), { status: 400 });
    const { projectRoot, ...details } = listing;
    return NextResponse.json({ projectRoot, projectKey: projectIdentityKey(projectRoot), ...details });
  } catch (error) {
    if (error instanceof WorktreeAccessError) return NextResponse.json({ error: error.message }, { status: 403 });
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

// POST /api/worktrees  body: { cwd, branch }  →  { path, branch }
//   409 { code: "branch_in_use", branch, worktreePath } when another worktree has the branch,
//   code "branch_worktree_missing" when that worktree's folder is gone (git worktree prune clears it)
export async function POST(req: Request) {
  try {
    const body = await req.json() as { cwd?: string; branch?: string };
    if (!body.cwd || typeof body.cwd !== "string") {
      return NextResponse.json({ error: "cwd is required" }, { status: 400 });
    }
    if (!body.branch || typeof body.branch !== "string") {
      return NextResponse.json({ error: "branch is required" }, { status: 400 });
    }
    const result = await workspaceWorktrees.add(body.cwd, body.branch, await getAllowedFileRoots());
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof WorktreeAccessError) return NextResponse.json({ error: error.message }, { status: 403 });
    const message = errorMessage(error);
    if (error instanceof WorktreeBranchInUseError) {
      return NextResponse.json(
        {
          error: message,
          code: error.missing ? "branch_worktree_missing" : "branch_in_use",
          branch: error.branch,
          worktreePath: error.worktreePath,
        },
        { status: 409 },
      );
    }
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

// DELETE /api/worktrees  body: { cwd, path, force? }
export async function DELETE(req: Request) {
  try {
    const body = await req.json() as { cwd?: string; path?: string; force?: boolean };
    if (!body.cwd || typeof body.cwd !== "string") {
      return NextResponse.json({ error: "cwd is required" }, { status: 400 });
    }
    if (!body.path || typeof body.path !== "string") {
      return NextResponse.json({ error: "path is required" }, { status: 400 });
    }
    await workspaceWorktrees.remove(body.cwd, body.path, body.force === true, await getAllowedFileRoots());
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof WorktreeAccessError) return NextResponse.json({ error: error.message }, { status: 403 });
    const message = errorMessage(error);
    // Git refuses some worktree removals without --force, including worktrees
    // with submodule state. Surface that so the UI can offer confirmation.
    const dirty = worktreeRemovalRequiresForce(message);
    return NextResponse.json({ error: message, dirty }, { status: dirty ? 409 : 400 });
  }
}
