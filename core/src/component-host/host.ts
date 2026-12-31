import {
  COMPONENT_PROTOCOL, isComponentId,
  type ComponentList, type ComponentServerEntry,
} from "@pi-web-desktop/contracts/components";
import { isRecord } from "@pi-web-desktop/contracts/is-record";

type ServerEntry = ComponentServerEntry<AbortSignal>;

interface HostOptions {
  disabled?: readonly string[];
  saveDisabled?: (ids: string[]) => void;
  signal: AbortSignal;
  timeoutMs?: number;
}

export class ComponentError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function createComponentHost(entries: readonly ServerEntry[], options: HostOptions) {
  const catalog = new Map<string, ServerEntry>();
  for (const entry of entries) {
    if (catalog.has(entry.id)) throw new Error("Duplicate component id");
    if (entry.protocol !== COMPONENT_PROTOCOL) throw new Error("Unsupported component protocol");
    catalog.set(entry.id, entry);
  }
  let disabled = new Set(options.disabled);
  const grants = new Map<string, AbortController>();

  function list(): ComponentList {
    return {
      components: entries.map(({ id, protocol, capabilities }) => ({
        id, protocol, capabilities, enabled: !disabled.has(id),
      })),
    };
  }

  function target(body: unknown) {
    if (!isRecord(body) || !isComponentId(body.id)) throw new ComponentError(400, "Invalid component id");
    const entry = catalog.get(body.id);
    if (!entry) throw new ComponentError(404, "Component is not installed");
    if (body.protocol !== entry.protocol) throw new ComponentError(409, "Unsupported component protocol");
    if (options.signal.aborted) throw new ComponentError(503, "Server is shutting down");
    return { entry, body };
  }

  function update(request: unknown): ComponentList {
    const { entry, body } = target(request);
    if (typeof body.enabled !== "boolean") throw new ComponentError(400, "Expected enabled to be a boolean");
    const enabled = !disabled.has(entry.id);
    if (body.enabled === enabled) return list();

    // Commit the preference before publishing the new state. Keep disabled ids for absent packages.
    const next = new Set(disabled);
    if (body.enabled) next.delete(entry.id);
    else next.add(entry.id);
    options.saveDisabled?.([...next].sort());
    disabled = next;
    if (!body.enabled) {
      const grant = grants.get(entry.id);
      grants.delete(entry.id);
      grant?.abort();
    }
    return list();
  }

  function authorize(request: unknown, capability: "call" | "tunnel" | "endpoint") {
    const { entry, body } = target(request);
    if (disabled.has(entry.id) || body.capability !== capability || !entry.capabilities.includes(capability)) {
      throw new ComponentError(403, "Component call is not allowed");
    }
    return { entry, body };
  }

  function grantSignal(id: string) {
    const grant = grants.get(id) ?? new AbortController();
    grants.set(id, grant);
    return grant.signal;
  }

  // Unlike a JSON call, an HTTP stream can still be producing data after its
  // handler has returned. Keep the grant attached until cancellation or EOF.
  function endpointSignal(request: unknown, caller: AbortSignal) {
    const { entry } = authorize(request, "endpoint");
    return AbortSignal.any([grantSignal(entry.id), caller, options.signal]);
  }

  async function call(request: unknown, requestSignal: AbortSignal): Promise<unknown> {
    const { entry, body } = authorize(request, "call");
    const load = entry.load;
    if (!load) throw new ComponentError(403, "Component call is not allowed");

    // A re-enabled component gets a fresh grant. Its predecessor cannot finish a pending import
    // and invoke the new component, even when the importer ignores cancellation.
    const deadline = new AbortController();
    const signal = AbortSignal.any([grantSignal(entry.id), requestSignal, options.signal, deadline.signal]);
    const timer = setTimeout(() => deadline.abort(), options.timeoutMs ?? 30_000);
    try {
      signal.throwIfAborted();
      const stop = new Promise<void>(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
      const invoke = async () => {
        const handler = await load();
        signal.throwIfAborted();
        return handler.call(body.input, { signal });
      };
      const result = await Promise.race([invoke(), stop]);
      signal.throwIfAborted();
      return result ?? null;
    } catch {
      if (deadline.signal.aborted) throw new ComponentError(504, "Component timed out");
      if (signal.aborted) throw new ComponentError(409, "Component call cancelled");
      // Component errors may contain private service details.
      throw new ComponentError(500, "Component call failed");
    } finally {
      clearTimeout(timer);
      deadline.abort();
    }
  }

  return { list, update, call, authorize, endpointSignal };
}
