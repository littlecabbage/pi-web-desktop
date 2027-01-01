import { hasJsonContentType, isApiRequestAllowed } from "../../security/request-security.ts";
import { browseDirectory, createDirectory, DirectoryInputError } from "../../services/files/directory-browser.ts";

export async function GET(request: Request) {
  try {
    const listing = await browseDirectory(new URL(request.url).searchParams.get("path")?.trim());
    if (!listing) return Response.json({ error: "Directory does not exist" }, { status: 404 });
    return Response.json(listing);
  } catch (error) {
    if (error instanceof DirectoryInputError) return Response.json({ error: error.message }, { status: 400 });
    return Response.json({ error: String(error) }, { status: 500 });
  }
}

// POST /api/cwd/browse  body: { path: string, name: string }
// Creates one direct child of the currently browsed directory.
export async function POST(request: Request) {
  if (!isApiRequestAllowed(request)) {
    return Response.json({ error: "Untrusted API request" }, { status: 403 });
  }
  if (!hasJsonContentType(request)) {
    return Response.json({ error: "Content-Type must be application/json" }, { status: 415 });
  }

  try {
    const body = await request.json() as { path?: unknown; name?: unknown };
    const parentPath = typeof body.path === "string" ? body.path.trim() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";

    if (!parentPath) {
      return Response.json({ error: "Parent path is required" }, { status: 400 });
    }
    if (!name) {
      return Response.json({ error: "Directory name is required" }, { status: 400 });
    }

    const createdPath = await createDirectory(parentPath, name);
    return Response.json({ success: true, path: createdPath });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error
      ? String(error.code)
      : "";
    if (code === "EEXIST") {
      return Response.json({ error: "A file or directory with this name already exists" }, { status: 409 });
    }
    if (code === "ENOENT") {
      return Response.json({ error: "Parent directory does not exist" }, { status: 404 });
    }
    if (code === "EACCES" || code === "EPERM") {
      return Response.json({ error: "Permission denied" }, { status: 403 });
    }
    if (code === "EINVAL" || code === "ENAMETOOLONG") {
      return Response.json({ error: "Directory name is invalid" }, { status: 400 });
    }
    if (error instanceof DirectoryInputError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    return Response.json({ error: String(error) }, { status: 500 });
  }
}
