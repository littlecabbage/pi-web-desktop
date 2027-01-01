import { getAllowedFileRoots } from "../../security/file-access.ts";
import { readOnlyGitEnvironment } from "@pi-web-desktop/core/git/environment";

export const gitReadScope = { getAllowedRoots: getAllowedFileRoots, readOnlyGitEnvironment };
