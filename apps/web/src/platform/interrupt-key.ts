import { DEFAULT_INTERRUPT_KEYS, matches, parseKeyId, type ParsedKey, type InterruptKeyPress } from "@pi-web-desktop/contracts/interrupt-key";
export { DEFAULT_INTERRUPT_KEYS } from "@pi-web-desktop/contracts/interrupt-key";

let interruptKeys: ParsedKey[] = [];

/** The bindings in effect; an empty list leaves Stop to the button. */
export function setInterruptKeys(ids: readonly string[]): void {
  interruptKeys = ids.map(parseKeyId).filter((key) => key !== null);
}
setInterruptKeys(DEFAULT_INTERRUPT_KEYS);

/** Whether text is selected in the page, or in the field that has the focus. */
function hasSelectedText(): boolean {
  if (typeof document === "undefined") return false;
  const field = document.activeElement;
  if (field instanceof HTMLTextAreaElement) return field.selectionStart !== field.selectionEnd;
  return document.getSelection()?.isCollapsed === false;
}

/** Whether a keydown is the key that stops the run. Ctrl/Cmd+C with text selected copies it. */
export function isInterruptKey(press: InterruptKeyPress): boolean {
  if (!interruptKeys.some((binding) => matches(binding, press))) return false;
  const copies = (press.ctrlKey || press.metaKey) && !press.altKey && press.key.toLowerCase() === "c";
  return !(copies && hasSelectedText());
}
