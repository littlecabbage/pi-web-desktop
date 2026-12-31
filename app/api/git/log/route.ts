import { NextRequest, NextResponse } from "next/server";
import { readGitLog } from "@pi-web-desktop/core/git/log";
import { errorMessage } from "@/lib/errors";
import { getAllowedFileRoots } from "@/lib/file-access";
import { readOnlyGitEnvironment } from "@/lib/git-environment";

const scope = { getAllowedRoots: getAllowedFileRoots, readOnlyGitEnvironment };

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const { body, status } = await readGitLog({
      cwd: searchParams.get("cwd"),
      limit: searchParams.get("limit"),
    }, scope, request.signal);
    return NextResponse.json(body, { status });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
