import { getAllowedFileRoots } from "./file-access";
import { readOnlyGitEnvironment } from "./git-environment";

export const gitReadScope = { getAllowedRoots: getAllowedFileRoots, readOnlyGitEnvironment };
