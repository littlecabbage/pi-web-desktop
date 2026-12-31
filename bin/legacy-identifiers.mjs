// Read-only migration keys and environment filters for the retired nightly.
// Never use this identity for new files, settings, commands or downloads.
export const previousName = "pi-wb";
export const previousEnv = previousName.toUpperCase().replace("-", "_");
