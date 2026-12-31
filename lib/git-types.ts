export type GitFileStatusKind =
  | "modified"
  | "added"
  | "deleted"
  | "renamed"
  | "untracked"
  | "conflict";

export interface GitFileStatus {
  filePath: string;
  status: GitFileStatusKind;
  code: "M" | "A" | "D" | "R" | "U" | "C";
  indexStatus: string;
  worktreeStatus: string;
}

export interface GitStatusResponse {
  isGitRepository: boolean;
  repositoryRoot: string | null;
  files: GitFileStatus[];
  additions: number;
  deletions: number;
}

export interface GitFileDiffResponse {
  supported: boolean;
  status?: GitFileStatusKind;
  patch?: string;
}

export interface GitLogCommit {
  hash: string;
  shortHash: string;
  parents: string[];
  refs: string[];
  subject: string;
  author: string;
  authorEmail?: string;
  body?: string;
  timestamp: number;
}

export interface GitLogResponse {
  isGitRepository: boolean;
  branch: string | null;
  commits: GitLogCommit[];
}
