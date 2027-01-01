/** A word a POSIX shell reads back unchanged: as is when safe, else single-quoted. */
function quoteShellWord(word) {
  if (word !== "" && /^[A-Za-z0-9_@%+=:,./~-]+$/.test(word)) return word;
  return `'${word.replace(/'/g, `'\\''`)}'`;
}

/** Words joined into one display line that `splitShellWords` splits back into the same words. */
export function formatShellCommand(words) {
  return words.map(quoteShellWord).join(" ");
}
