import { isRecord } from "./is-record.ts";

export const COMPONENT_PROTOCOL = 1;
export type ComponentCapability = "panel" | "call" | "tunnel" | "endpoint";

export interface ComponentDescriptor {
  readonly id: string;
  readonly protocol: typeof COMPONENT_PROTOCOL;
  readonly capabilities: readonly ComponentCapability[];
}

export interface ComponentManifest extends ComponentDescriptor {
  readonly endpoint?: string;
  readonly web: string;
  readonly server?: string;
}

export interface ComponentStatus extends ComponentDescriptor {
  readonly enabled: boolean;
}

export interface ComponentList {
  readonly components: readonly ComponentStatus[];
}

export type ComponentTarget = Pick<ComponentDescriptor, "id" | "protocol">;
export type ComponentSwitch = ComponentTarget & { enabled: boolean };
export type ComponentCall = ComponentTarget & { capability: "call"; input: unknown };

export interface ComponentHandler<Signal> {
  call(input: unknown, context: { signal: Signal }): unknown | Promise<unknown>;
}

export interface ComponentServerEntry<Signal> extends ComponentDescriptor {
  /** A panel-only component has no server module. */
  load?: () => Promise<ComponentHandler<Signal>>;
}

export function isComponentId(value: unknown): value is string {
  return typeof value === "string" && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(value);
}

function isEntry(value: unknown): value is string {
  return typeof value === "string" && /^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:[jt]sx?|mjs)$/.test(value);
}

/** Only bundled source files can be entry points. The assembler checks their real locations. */
export function parseComponentManifest(value: unknown): ComponentManifest {
  if (!isRecord(value) || !isComponentId(value.id)) throw new Error("Invalid component id");
  if (value.protocol !== COMPONENT_PROTOCOL) throw new Error("Unsupported component protocol");
  const { id, protocol, capabilities, web, server, endpoint } = value;
  if (!Array.isArray(capabilities) || !capabilities.includes("panel") ||
      capabilities.some(cap => cap !== "panel" && cap !== "call" && cap !== "tunnel" && cap !== "endpoint") ||
      new Set(capabilities).size !== capabilities.length) {
    throw new Error("Invalid component capabilities");
  }
  if (!isEntry(web) || (server !== undefined && !isEntry(server))) throw new Error("Invalid component entry");
  if (web === server) throw new Error("Conflicting component entries");
  const dedicated = capabilities.includes("endpoint");
  if (dedicated ? !isComponentId(endpoint) || capabilities.includes("call") : endpoint !== undefined) {
    throw new Error("Invalid component endpoint");
  }
  if ((dedicated || capabilities.includes("call")) !== (server !== undefined)) throw new Error("Invalid server capability");
  return { id, protocol, capabilities, web, ...(typeof endpoint === "string" && { endpoint }), ...(server === undefined ? {} : { server }) };
}
