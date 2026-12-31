import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Credential } from "@earendil-works/pi-ai";
import { getAgentDir, type ModelRuntime } from "@earendil-works/pi-coding-agent";
import lockfile from "proper-lockfile";
import { isRecord } from "@pi-web-desktop/contracts/is-record";

const AUTH_FILE_WRITE_OPTIONS = { encoding: "utf-8" as const, mode: 0o600 };

export type CredentialRemovalResult =
  | { status: "removed" }
  | { status: "not_found" }
  | { status: "type_mismatch"; storedType: string };

function ensureAuthFile(authPath: string): void {
  const parent = dirname(authPath);
  if (!existsSync(parent)) mkdirSync(parent, { recursive: true, mode: 0o700 });
  if (!existsSync(authPath)) {
    writeFileSync(authPath, "{}", AUTH_FILE_WRITE_OPTIONS);
    chmodSync(authPath, 0o600);
  }
}

async function updateStoredCredentials<T>(
  authPath: string,
  update: (credentials: Record<string, unknown>) => { result: T; changed: boolean },
): Promise<T> {
  ensureAuthFile(authPath);

  let lockCompromisedError: Error | undefined;
  const release = await lockfile.lock(authPath, {
    retries: {
      retries: 10,
      factor: 2,
      minTimeout: 100,
      maxTimeout: 10_000,
      randomize: true,
    },
    stale: 30_000,
    onCompromised: (error) => {
      lockCompromisedError = error;
    },
  });

  const throwIfCompromised = () => {
    if (lockCompromisedError) throw lockCompromisedError;
  };

  try {
    throwIfCompromised();
    // Read as pi's AuthStorage does: an empty file holds no credentials, and a
    // byte-order mark (Notepad, Windows PowerShell 5.1's UTF-8) is not JSON.
    const content = readFileSync(authPath, "utf-8").replace(/^\uFEFF/, "");
    const parsed: unknown = content ? JSON.parse(content) : {};
    if (!isRecord(parsed)) throw new Error("Invalid auth.json: expected an object");

    const { result, changed } = update(parsed);
    if (changed) {
      throwIfCompromised();
      writeFileSync(authPath, JSON.stringify(parsed, null, 2), AUTH_FILE_WRITE_OPTIONS);
      chmodSync(authPath, 0o600);
      throwIfCompromised();
    }
    return result;
  } finally {
    try {
      await release();
    } catch {
      // The compromised-lock error above is more useful than an unlock error.
    }
  }
}

/** Store a provider credential without triggering a model-catalog refresh. */
export function storeProviderCredential(
  providerId: string,
  credential: Credential,
  authPath = join(getAgentDir(), "auth.json"),
): Promise<void> {
  return updateStoredCredentials(authPath, (credentials) => {
    credentials[providerId] = credential;
    return { result: undefined, changed: true };
  });
}

/**
 * Removes a provider credential only when its current stored type matches.
 *
 * The comparison and write share the same proper-lockfile lock used by pi's
 * AuthStorage, so a concurrent login cannot be deleted by a stale UI request.
 */
export async function removeStoredCredentialIfType(
  providerId: string,
  expectedType: Credential["type"],
  authPath = join(getAgentDir(), "auth.json"),
): Promise<CredentialRemovalResult> {
  return updateStoredCredentials<CredentialRemovalResult>(authPath, (credentials) => {
    if (!Object.hasOwn(credentials, providerId)) {
      return { result: { status: "not_found" }, changed: false };
    }

    const credential = credentials[providerId];
    const storedType = isRecord(credential) && typeof credential.type === "string"
      ? credential.type
      : "unknown";
    if (storedType !== expectedType) {
      return { result: { status: "type_mismatch", storedType }, changed: false };
    }

    delete credentials[providerId];
    return { result: { status: "removed" }, changed: true };
  });
}

/** Use the provider's API-key prompts, including the optional llama.cpp router URL. */
export async function saveProviderApiKey(
  modelRuntime: ModelRuntime,
  provider: string,
  apiKey: string,
  routerUrl: URL | null,
  signal: AbortSignal,
): Promise<void> {
  signal.throwIfAborted();
  const apiKeyAuth = modelRuntime.getProvider(provider)?.auth.apiKey;
  if (!apiKeyAuth?.login) {
    throw new Error(`${provider} does not support API key login`);
  }
  let keySubmitted = false;
  const credential = await apiKeyAuth.login({
    signal,
    notify: () => {},
    prompt: async (prompt) => {
      if (routerUrl && prompt.type === "text") return routerUrl.href;
      if (prompt.type === "select") {
        const keyOption = prompt.options.find((option) => option.id === "api-key" || option.id === "bearer-token");
        if (keyOption) return keyOption.id;
        throw new Error(`${provider} requires interactive authentication setup`);
      }
      if (!keySubmitted && prompt.type === "secret") {
        keySubmitted = true;
        return apiKey.trim();
      }
      throw new Error(`${provider} requires additional authentication settings`);
    },
  });
  // ModelRuntime.login() persists the credential and then performs an
  // unbounded network catalog refresh. Store the returned credential
  // directly so a slow catalog cannot leave the save request hanging.
  signal.throwIfAborted();
  await storeProviderCredential(provider, credential);
}
