// Which key stops the run: pi's own `app.interrupt` binding (`~/.pi/agent/keybindings.json`),
// Escape by default. The page reads it once from `GET /api/keybindings`; the global shortcut
// and the composer both ask `isInterruptKey()`.

export const DEFAULT_INTERRUPT_KEYS: readonly string[] = ["escape"];

/** The part of a keydown a binding is matched against. */
export interface InterruptKeyPress {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
}

export interface ParsedKey {
  /** The DOM's `event.key`; letters in lower case. */
  key: string;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  super: boolean;
}

const NAMED_KEYS: Record<string, string> = {
  escape: "Escape", esc: "Escape", enter: "Enter", return: "Enter", tab: "Tab", space: " ",
  backspace: "Backspace", delete: "Delete", insert: "Insert", clear: "Clear", home: "Home", end: "End",
  pageUp: "PageUp", pageDown: "PageDown", up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight",
};
const MODIFIERS = ["ctrl", "shift", "alt", "super"] as const;

/** pi's key syntax (`ctrl+shift+x`, `escape`, `f5`), or null for what pi would refuse. */
export function parseKeyId(id: string): ParsedKey | null {
  const parsed: ParsedKey = { key: "", ctrl: false, shift: false, alt: false, super: false };
  let rest = id;
  for (;;) {
    const modifier = MODIFIERS.find((name) => rest.startsWith(`${name}+`));
    if (!modifier) break;
    if (parsed[modifier]) return null;
    parsed[modifier] = true;
    rest = rest.slice(modifier.length + 1);
  }
  const key = Object.hasOwn(NAMED_KEYS, rest) ? NAMED_KEYS[rest]
    : /^f(?:[1-9]|1[0-2])$/.test(rest) ? rest.toUpperCase()
      : /^[a-z0-9`\-=[\]\\;',./!@#$%^&*()_+|~{}:<>?]$/.test(rest) ? rest
        : null;
  return key === null ? null : { ...parsed, key };
}

export function matches(binding: ParsedKey, press: InterruptKeyPress): boolean {
  const { key } = binding;
  // A key that types or edits would stop the run in the middle of a draft.
  if (!binding.ctrl && !binding.alt && !binding.super && !/^(?:Escape|F\d+)$/.test(key)) return false;
  if (binding.ctrl !== Boolean(press.ctrlKey) || binding.alt !== Boolean(press.altKey) || binding.super !== Boolean(press.metaKey)) return false;
  // Shift is part of how a symbol is typed, so `ctrl+?` does not name it.
  const symbol = key.length === 1 && !/[a-z0-9 ]/.test(key);
  if (!symbol && binding.shift !== Boolean(press.shiftKey)) return false;
  if ((press.key.length === 1 ? press.key.toLowerCase() : press.key) === key) return true;
  // macOS types a character with Option (`≈` for Option+X), so the physical key decides there.
  // Never with Ctrl held: Windows reports AltGr as Ctrl+Alt, and its character is the user's text.
  return binding.alt && !binding.ctrl && /^[a-z]$/.test(key) && press.code === `Key${key.toUpperCase()}`;
}
