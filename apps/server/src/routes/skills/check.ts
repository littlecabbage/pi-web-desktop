import type { SkillInstallScope } from "@pi-web-desktop/contracts/api-types";
import { checkSkillUpdates } from "@pi-web-desktop/pi-runtime/tools/skill-updates";
import { loadSkillsWithInstallInfo } from "@pi-web-desktop/pi-runtime/tools/skills-service";
import { cwdAccessRefusal } from "../../security/file-access.ts";
import { errorMessage } from "@pi-web-desktop/contracts/errors";

export async function POST(req: Request) {
  try {
    const body = await req.json() as {
      cwd?: unknown;
      package?: unknown;
      scope?: unknown;
    };
    const cwd = typeof body.cwd === "string" ? body.cwd : "";
    const refused = await cwdAccessRefusal(cwd);
    if (refused) return refused;

    const pkg = typeof body.package === "string" ? body.package : undefined;
    const scope = body.scope === "global" || body.scope === "project"
      ? body.scope as SkillInstallScope
      : undefined;
    if ((pkg && !scope) || (!pkg && scope)) {
      return Response.json({ error: "package and scope must be provided together" }, { status: 400 });
    }

    const { skills } = await loadSkillsWithInstallInfo(cwd);
    const installs = skills
      .map((skill) => skill.install)
      .filter((install): install is NonNullable<typeof install> => Boolean(install))
      .filter((install) => !pkg || (install.package === pkg && install.scope === scope));

    if (pkg && installs.length === 0) {
      return Response.json({ error: "Installed skill not found" }, { status: 404 });
    }

    const updates = await checkSkillUpdates(installs, {
      githubToken: process.env.GITHUB_TOKEN || process.env.GH_TOKEN,
    });
    return Response.json({ updates });
  } catch (error) {
    return Response.json(
      { error: errorMessage(error) },
      { status: 500 },
    );
  }
}
