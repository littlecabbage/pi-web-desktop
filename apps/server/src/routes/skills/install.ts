import { getAgentDir } from "@earendil-works/pi-coding-agent";
import { stripAnsi } from "@pi-web-desktop/session-content/ansi";
import { runNpx } from "../../services/settings/npx.ts";
import { getAllowedFileRoots, isExistingFilePathAllowed } from "../../security/file-access.ts";
import { hasJsonContentType, isApiRequestAllowed } from "../../security/request-security.ts";
import { getProjectTrustStatus } from "@pi-web-desktop/pi-runtime/extensions/project-trust";

// POST /api/skills/install  body: { package: string; scope: "global" | "project"; cwd?: string }
export async function POST(req: Request) {
  if (!isApiRequestAllowed(req)) {
    return Response.json({ error: "Untrusted API request" }, { status: 403 });
  }
  if (!hasJsonContentType(req)) {
    return Response.json({ error: "Content-Type must be application/json" }, { status: 415 });
  }

  try {
    const { package: pkg, scope, cwd } = await req.json() as { package?: string; scope?: string; cwd?: string };
    if (!pkg?.trim()) return Response.json({ error: "package required" }, { status: 400 });

    const isGlobal = scope !== "project";
    if (!isGlobal) {
      if (!cwd) return Response.json({ error: "cwd required for project install" }, { status: 400 });
      const allowedRoots = await getAllowedFileRoots();
      if (!isExistingFilePathAllowed(cwd, allowedRoots)) {
        return Response.json({ error: "Access denied" }, { status: 403 });
      }
      if (!getProjectTrustStatus(cwd, getAgentDir()).trusted) {
        return Response.json(
          { error: "Project resources must be trusted before installing project skills" },
          { status: 403 },
        );
      }
    }
    const args = ["skills", "add", pkg.trim(), "-y", "--agent", "pi"];
    if (isGlobal) args.push("-g");

    console.log(`[skills/install] running: npx ${args.join(" ")}`);
    const { stdout, stderr } = await runNpx(args, {
      timeout: 60000,
      cwd: !isGlobal && cwd ? cwd : undefined,
    });

    const output = stripAnsi(stdout + stderr);
    const success = /Installation complete|Installed \d+ skill/.test(output);
    if (!success) {
      return Response.json({ error: output.slice(-300) || "Install failed" }, { status: 500 });
    }
    return Response.json({ success: true, output });
  } catch (e: unknown) {
    const err = e as { stdout?: string; stderr?: string; message?: string };
    const output = stripAnsi((err.stdout ?? "") + (err.stderr ?? ""));
    return Response.json({ error: output || (err.message ?? String(e)) }, { status: 500 });
  }
}
