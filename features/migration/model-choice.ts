import { isRecord } from "../../lib/is-record";
import type { ModelRef } from "../prompt-optimization/contract";

/** The same bounded, two-field allow-list for title and rewrite model choices. */
export function cleanModelChoice(raw: string): ModelRef | null {
  if (!raw || raw.length > 2048) return null;
  let value: unknown;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!isRecord(value) || Object.keys(value).length !== 2) return null;
  const { provider, id } = value;
  if (typeof provider !== "string" || !provider.trim() || provider.length > 256
    || typeof id !== "string" || !id.trim() || id.length > 512 || /[\p{Cc}]/u.test(provider + id)) return null;
  return { provider, id };
}
