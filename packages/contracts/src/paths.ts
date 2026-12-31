const WINDOWS_ABSOLUTE_RE = /^[a-zA-Z]:[\\/]/;
const UNC_RE = /^\\\\/;
/** `C:\`, `C:/`, `\\host\share`: a backslash separates inside these only. */
export function isWindowsPathSyntax(value: string): boolean {
  return WINDOWS_ABSOLUTE_RE.test(value) || UNC_RE.test(value);
}

/** `C:\\`, `C:/`, `\\\\host\\share` or `//host/share`. */
export function isWindowsAbsolutePath(filePath: string): boolean {
  return isWindowsPathSyntax(filePath) || filePath.startsWith("//");
}
