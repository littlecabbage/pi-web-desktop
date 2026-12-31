import { isRecord } from "./is-record.ts";

export type ModelRef = { provider: string; id: string };

export function isModelRef(value: unknown): value is ModelRef {
  return isRecord(value) && Object.keys(value).length === 2
    && typeof value.provider === "string" && !!value.provider.trim()
    && typeof value.id === "string" && !!value.id.trim();
}

export function parseModelRef(raw: string): ModelRef | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    return isModelRef(value) ? value : null;
  } catch {
    return null;
  }
}

/** Only legacy imports impose size and control-character limits on saved choices. */
export function cleanModelChoice(raw: string): ModelRef | null {
  if (raw.length > 2048) return null;
  const choice = parseModelRef(raw);
  if (!choice) return null;
  const { provider, id } = choice;
  if (provider.length > 256 || id.length > 512 || /[\p{Cc}]/u.test(provider + id)) return null;
  return { provider, id };
}
