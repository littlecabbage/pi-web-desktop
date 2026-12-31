import { NextRequest, NextResponse } from "next/server";
import { readGitFileDiff } from "@pi-web-desktop/core/git/changes";
import { errorMessage } from "@/lib/errors";
import { gitReadScope } from "@/lib/git-queries";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const { body, status } = await readGitFileDiff({
      cwd: searchParams.get("cwd"),
      path: searchParams.get("path"),
    }, gitReadScope, request.signal);
    return NextResponse.json(body, { status });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
