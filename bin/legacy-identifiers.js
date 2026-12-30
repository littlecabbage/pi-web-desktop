"use strict";

// Read-only migration keys and environment filters for the retired nightly.
// Never use this identity for new files, settings, commands or downloads.
const previousName = "pi-wb";
const previousEnv = previousName.toUpperCase().replace("-", "_");
module.exports = { previousName, previousEnv };
