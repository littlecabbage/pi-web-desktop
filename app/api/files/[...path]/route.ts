import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { FileError } from "@pi-web-desktop/core/files/error";
import { MAX_TEXT_EDIT_REQUEST_BYTES } from "@pi-web-desktop/core/files/text-edit";
import { MAX_UPLOAD_TOTAL_BYTES, parseUploadConflictStrategy } from "@pi-web-desktop/core/files/upload";
import { hasJsonContentType, isApiRequestAllowed } from "@/lib/request-security";
import { parseFormDataWithinLimit, readBodyWithinLimit, RequestBodyTooLargeError } from "@/lib/bounded-form-data";
import { workspaceFiles } from "@/lib/files";
import { filePathFromApiSegments } from "@/lib/paths";
import { streamFile } from "@/lib/file-stream-response";
import { watchFile } from "@/lib/file-watch-response";
import { docxPreview } from "@/lib/docx-preview-response";
import { grantHtmlPreview, htmlPreviewUrl } from "@/lib/html-preview";
import { errorMessage } from "@/lib/errors";

type Params = { params: Promise<{ path: string[] }> };

// Multipart headers and per-file paths also need a bound.
const MAX_UPLOAD_REQUEST_BYTES = MAX_UPLOAD_TOTAL_BYTES + 16 * 1024 * 1024;

function failure(status: number, error: string) {
  return NextResponse.json({ error }, { status });
}

async function save(request: NextRequest, file: string) {
  let body: { text?: unknown; base?: unknown } | null;
  try {
    const bytes = await readBodyWithinLimit(request, MAX_TEXT_EDIT_REQUEST_BYTES);
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) return failure(413, "File too large to edit here");
    return failure(400, "Invalid JSON");
  }
  return NextResponse.json(await workspaceFiles.change(file, { type: "write", text: body?.text, base: body?.base }));
}

async function upload(request: NextRequest, file: string, type: string) {
  // Authorize the folder before reading any multipart bytes.
  const uploads = await workspaceFiles.uploads(file);
  if (type === "upload-check") {
    const body = await request.json().catch(() => null) as { paths?: unknown } | null;
    if (!Array.isArray(body?.paths) || !body.paths.every(item => typeof item === "string")) {
      return failure(400, "paths must be an array of strings");
    }
    return NextResponse.json(uploads.check(body.paths));
  }
  if (type !== "upload") return failure(400, "Invalid upload request type");
  const strategy = parseUploadConflictStrategy(request.nextUrl.searchParams.get("conflict"));
  if (!strategy) return failure(400, "Invalid conflict strategy");

  let form: FormData;
  try {
    form = await parseFormDataWithinLimit(request, MAX_UPLOAD_REQUEST_BYTES);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) return failure(413, "Uploads must total 100MB or less");
    throw error;
  }
  const files = form.getAll("files").filter((entry): entry is File => typeof entry !== "string");
  const result = await uploads.write(files, form.getAll("paths"), strategy);
  return NextResponse.json(result, { status: "error" in result ? 409 : result.errors.length ? 207 : 200 });
}

export async function POST(request: NextRequest, { params }: Params) {
  if (!isApiRequestAllowed(request)) return failure(403, "Untrusted API request");
  try {
    const file = filePathFromApiSegments((await params).path);
    const type = request.nextUrl.searchParams.get("type") ?? "upload";
    if (type !== "allow-link" && type !== "mkdir" && type !== "move" && type !== "delete" && type !== "write") {
      return await upload(request, file, type);
    }
    if (!hasJsonContentType(request)) return failure(415, "Content-Type must be application/json");
    if (type === "write") return await save(request, file);

    const body = await request.json().catch(() => null) as {
      target?: unknown; name?: unknown; destination?: unknown; isDir?: unknown;
    } | null;
    if (type === "allow-link") {
      if (typeof body?.target !== "string" || !body.target) return failure(400, "target must be the link target shown in the listing");
      return NextResponse.json(await workspaceFiles.allowLink(file, body.target));
    }
    if (type === "move") {
      if (typeof body?.destination !== "string" || !body.destination) return failure(400, "destination must be a folder path");
      return NextResponse.json(await workspaceFiles.change(file, { type, name: body.name, destination: body.destination }));
    }
    return NextResponse.json(await workspaceFiles.change(file,
      type === "mkdir" ? { type, name: body?.name } : { type, asFile: body?.isDir === false },
    ));
  } catch (error) {
    if (error instanceof FileError) return failure(error.status, error.message);
    return failure(500, errorMessage(error));
  }
}

export async function GET(request: NextRequest, { params }: Params) {
  try {
    const filePath = filePathFromApiSegments((await params).path);
    const query = request.nextUrl.searchParams;
    const result = await workspaceFiles.read({
      filePath, type: query.get("type") ?? "list", sessionId: query.get("sessionId"),
      offset: query.get("offset"), showHidden: query.get("hidden") === "1",
    });
    switch (result.kind) {
      case "json": return NextResponse.json(result.body);
      case "stream": return streamFile(filePath, result.stat, result.mime, request.headers, result.download);
      case "watch": return watchFile(request, filePath, result.stat);
      case "docx": return await docxPreview(filePath);
      case "html": {
        const token = grantHtmlPreview(result.root, path.dirname(result.realFile));
        return NextResponse.json(
          { url: htmlPreviewUrl(token, result.root, result.realFile) },
          { headers: { "Cache-Control": "no-store" } },
        );
      }
    }
  } catch (error) {
    if (error instanceof FileError) return failure(error.status, error.message);
    return failure(500, String(error));
  }
}
