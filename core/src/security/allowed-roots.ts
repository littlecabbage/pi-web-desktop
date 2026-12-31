import { toSlashPath } from "./paths.ts";

interface SessionDirectory {
  cwd?: string;
  projectRoot?: string;
}

export interface FileRootState {
  __piAllowedRootsCache?: { roots: Set<string>; expiresAt: number };
  __piAdditionalAllowedRoots?: Set<string>;
}

// Cache the names only. Every operation resolves links again before access.
const ROOT_TTL_MS = 5_000;

export function createFileRoots(state: FileRootState) {
  function additional() {
    return state.__piAdditionalAllowedRoots ??= new Set<string>();
  }

  function allow(root: string): void {
    if (!root) return;
    const key = toSlashPath(root);
    additional().add(key);
    state.__piAllowedRootsCache?.roots.add(key);
  }

  async function read(listSessions: () => Promise<readonly SessionDirectory[]>): Promise<Set<string>> {
    const now = Date.now();
    const cached = state.__piAllowedRootsCache;
    if (cached && cached.expiresAt > now) return cached.roots;

    const roots = new Set<string>();
    for (const session of await listSessions()) {
      if (session.cwd) roots.add(toSlashPath(session.cwd));
      // A checkout also makes the main project available in the picker.
      if (session.projectRoot) roots.add(toSlashPath(session.projectRoot));
    }
    // A directory may have been selected while the session index was loading.
    for (const root of additional()) roots.add(root);
    state.__piAllowedRootsCache = { roots, expiresAt: now + ROOT_TTL_MS };
    return roots;
  }

  return { allow, read, additional };
}
