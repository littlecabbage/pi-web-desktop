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

export interface GitLogQuery {
  cwd?: string | null;
  limit?: string | null;
}

export type GitLogResult =
  | { status: 200; body: GitLogResponse }
  | { status: 400 | 403 | 404; body: { error: string } };

export function parseGitLogLimit(limit: GitLogQuery["limit"]): number {
  const value = Number(limit ?? 25);
  return Number.isFinite(value) ? Math.max(1, Math.min(100, Math.round(value))) : 25;
}
