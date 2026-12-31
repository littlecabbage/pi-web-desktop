#!/usr/bin/env node
"use strict";

/* eslint-disable @typescript-eslint/no-require-imports */
const { existsSync } = require("node:fs");
const { join } = require("node:path");
const { getUnsupportedNodeVersionMessage, isNodeVersionSupported } = require("./node-version");

if (!isNodeVersionSupported(process.versions.node)) {
  console.error(getUnsupportedNodeVersionMessage(process.versions.node));
  process.exit(1);
}

const cli = join(__dirname, "../apps/cli/dist/main.mjs");
if (existsSync(cli)) {
  require(cli).main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
} else if (existsSync(join(__dirname, "next-cli.js"))) {
  // Transitional checkout only. The standalone distribution excludes this file.
  require("./next-cli.js");
} else {
  console.error("Pi Web Desktop CLI build is missing. Reinstall the package.");
  process.exitCode = 1;
}
