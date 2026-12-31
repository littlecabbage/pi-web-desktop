// Numeric and case-blind, as the app's other lists: step2 before step10.
const FILE_NAME_COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/**
 * The order of names in a file listing. Names the collator holds equal
 * (README and readme, 01 and 1) fall back to their code units, so they keep
 * one order wherever they are listed.
 */
export function compareFileNames(a: string, b: string): number {
  return FILE_NAME_COLLATOR.compare(a, b) || (a < b ? -1 : a > b ? 1 : 0);
}
