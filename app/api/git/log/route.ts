import { NextRequest, NextResponse } from "next/server";
import { readGitLog } from "@pi-web-desktop/core/git/log";
import { errorMessage } from "@/lib/errors";
import { gitReadScope } from "@/lib/git-queries";

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl;
    const { body, status } = await readGitLog({
      cwd: searchParams.get("cwd"),
      limit: searchParams.get("limit"),
    }, gitReadScope, request.signal);
    return NextResponse.json(body, { status });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
