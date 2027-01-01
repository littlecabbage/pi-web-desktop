import { apiFetch as fetch } from "@pi-web-desktop/component-sdk/client";
import type { FreshFolderTrustBreadth, McpErrorResponse, McpRefusalReason, McpResponse, ProjectTrustStatus } from "@pi-web-desktop/contracts/api-types";
import type { McpImportNote } from "@pi-web-desktop/mcp-import";
import { errorMessage } from "@pi-web-desktop/contracts/errors";

// ---------------------------------------------------------------------------
// Loading GET /api/mcp
// ---------------------------------------------------------------------------

/** Why loading failed: a route refusal carries its `reason`; a network failure has none. */
export interface McpLoadFailure {
  error: string;
  reason?: McpRefusalReason;
  /** No answer within `MCP_OVERVIEW_TIMEOUT_MS`; the request was aborted. */
  timedOut?: boolean;
}

/**
 * How long a load may take, both requests included. Refresh is disabled while
 * one runs, so without a deadline a request that never answers (a stalled
 * compile, a slow scan of large skill folders) would leave the panel loading
 * with no way to retry until Settings is closed.
 */
export const MCP_OVERVIEW_TIMEOUT_MS = 15_000;

type McpLoadResult =
  | {
      ok: true;
      data: McpResponse;
      /** The route refused the project folder, so only the global file was read. */
      projectError?: McpLoadFailure;
    }
  | { ok: false; error: McpLoadFailure };

export type FetchLike = (input: string, init?: RequestInit) => Promise<Pick<Response, "ok" | "status" | "json">>;

const isStringList = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === "string");

/**
 * A refusal's diagnostic and reason code (with the file and server it names,
 * and what an add refusal carries), or the HTTP status when the body has none.
 */
function refusalFailure(data: unknown, status: number): McpActionFailure {
  const refusal = (data ?? {}) as Partial<Record<keyof McpErrorResponse, unknown>>;
  const breadth = refusal.breadth as Partial<FreshFolderTrustBreadth> | undefined;
  const trust = refusal.trust as Partial<ProjectTrustStatus> | undefined;
  return {
    error: typeof refusal.error === "string" ? refusal.error : `HTTP ${status}`,
    ...(typeof refusal.reason === "string" ? { reason: refusal.reason as McpRefusalReason } : {}),
    ...(typeof refusal.path === "string" ? { path: refusal.path } : {}),
    ...(typeof refusal.name === "string" ? { name: refusal.name } : {}),
    ...(typeof refusal.suggestedName === "string" ? { suggestedName: refusal.suggestedName } : {}),
    ...(isStringList(refusal.names) ? { names: refusal.names } : {}),
    ...(isStringList(refusal.fields) ? { fields: refusal.fields } : {}),
    ...(Array.isArray(refusal.notes) ? { notes: refusal.notes.filter((note): note is McpImportNote => typeof note?.code === "string") } : {}),
    ...(typeof breadth?.kind === "string" && typeof breadth.path === "string" ? { breadth: breadth as FreshFolderTrustBreadth } : {}),
    ...(typeof trust?.requiresTrust === "boolean" && typeof trust.trusted === "boolean" ? { trust: trust as ProjectTrustStatus } : {}),
    ...(refusal.trustKept === true ? { trustKept: true } : {}),
  };
}

/**
 * One request to an MCP route, as every Settings › MCP request makes it: never
 * cached, the answer read as JSON and kept when `accept` takes it, else the
 * refusal it carries, or the network error or HTTP status when it carries none.
 */
export async function requestMcpJson<T>(
  url: string,
  init: RequestInit,
  fetchImpl: FetchLike,
  accept: (data: unknown) => T | undefined,
): Promise<{ ok: true; data: T } | { ok: false; error: McpActionFailure }> {
  let response: Awaited<ReturnType<FetchLike>>;
  try {
    response = await fetchImpl(url, { ...init, cache: "no-store" });
  } catch (error) {
    return { ok: false, error: { error: errorMessage(error) } };
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return { ok: false, error: { error: `HTTP ${response.status}` } };
  }
  const value = response.ok ? accept(data) : undefined;
  if (value !== undefined) return { ok: true, data: value };
  return { ok: false, error: refusalFailure(data, response.status) };
}

/** A JSON body sent with `method`. */
export function jsonRequest(method: string, body: unknown, signal?: AbortSignal): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal };
}

/**
 * Runs `run` until `timeoutMs`, then settles with `timedOut()` and aborts the
 * signal `run` was given, unless `abortAtDeadline` is false: then the request
 * goes on unanswered, for a route whose work must not stop because the panel
 * stopped waiting. The caller's `signal` is forwarded by hand, not with
 * `AbortSignal.any()`, which Safari supports only from 17.4 (this app
 * supports 16.2). The deadline resolves the race itself, so a fetch that
 * ignores its signal cannot outlast it.
 */
export async function withinDeadline<T>(
  run: (signal: AbortSignal) => Promise<T>,
  timedOut: () => T,
  timeoutMs: number,
  signal?: AbortSignal,
  { abortAtDeadline = true }: { abortAtDeadline?: boolean } = {},
): Promise<T> {
  const controller = new AbortController();
  const forward = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener("abort", forward, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<T>((resolve) => {
    timer = setTimeout(() => {
      // Settled before aborting, so the aborted fetch's failure cannot win the race.
      resolve(timedOut());
      if (abortAtDeadline) controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([run(controller.signal), deadline]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", forward);
  }
}

export function isMcpResponse(value: unknown): value is McpResponse {
  if (value === null || typeof value !== "object") return false;
  const data = value as Partial<McpResponse>;
  return typeof data.mcp === "object" && data.mcp !== null && typeof data.codemode === "object" && data.codemode !== null
    && Array.isArray(data.files) && Array.isArray(data.servers);
}

/** The URL of the overview: the global file alone without a project. */
export function mcpOverviewUrl(cwd: string | null): string {
  return cwd ? `/api/mcp?cwd=${encodeURIComponent(cwd)}` : "/api/mcp";
}

async function requestMcpOverview(cwd: string | null, fetchImpl: FetchLike, signal?: AbortSignal): Promise<McpLoadResult> {
  return requestMcpJson(mcpOverviewUrl(cwd), { signal }, fetchImpl, (data) => (isMcpResponse(data) ? data : undefined));
}

const CWD_REFUSALS = new Set<McpRefusalReason>(["cwd-invalid", "cwd-denied", "cwd-not-directory"]);

async function loadWithin(cwd: string | null, fetchImpl: FetchLike, signal: AbortSignal): Promise<McpLoadResult> {
  const first = await requestMcpOverview(cwd, fetchImpl, signal);
  if (first.ok || !cwd || !first.error.reason || !CWD_REFUSALS.has(first.error.reason)) return first;
  const global = await requestMcpOverview(null, fetchImpl, signal);
  return global.ok ? { ...global, projectError: first.error } : global;
}

/**
 * Loads the overview for the panel's project, or the global file alone without
 * one. A project folder the route refuses (removed since, or outside the
 * folders Pi Web may read) does not hide the global servers: they are loaded
 * again without it, and the refusal is kept for the Project group to explain.
 * The whole load ends by `timeoutMs`, aborting what is still on its way
 * (`withinDeadline()`).
 */
export async function loadMcpOverview(
  cwd: string | null,
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
  signal?: AbortSignal,
  timeoutMs: number = MCP_OVERVIEW_TIMEOUT_MS,
): Promise<McpLoadResult> {
  return withinDeadline<McpLoadResult>(
    (deadlineSignal) => loadWithin(cwd, fetchImpl, deadlineSignal),
    () => ({ ok: false, error: { error: `GET /api/mcp did not answer within ${timeoutMs} ms`, timedOut: true } }),
    timeoutMs,
    signal,
  );
}

/** A refused change: the reason, plus the file and the server it names, and what a refused add says. */
export interface McpActionFailure extends McpLoadFailure {
  path?: string;
  name?: string;
  suggestedName?: string;
  names?: string[];
  fields?: string[];
  notes?: McpImportNote[];
  breadth?: FreshFolderTrustBreadth;
  trust?: ProjectTrustStatus;
  /** The add trusted the fresh folder and could not take that back after its write failed. */
  trustKept?: boolean;
}
