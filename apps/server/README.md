# Independent HTTP service

See [module ownership](../../docs/architecture/boundaries.md) for the API boundary and [runtime](../../docs/architecture/runtime.md) for session lifecycle.

From the repository root, run `npm ci`, then `npm run build`. The production
service serves the sibling `apps/web/dist` build. Use `npm start` for normal use,
or launch the service directly for an isolated test.

```sh
service_dir="$PWD/apps/server/dist"
lab=$(mktemp -d)
HOME="$lab" PI_CODING_AGENT_DIR="$lab/agent" node "$service_dir/server.mjs" --hostname 127.0.0.1 --port 0
```

The first JSON line identifies the process and its actual listening address. The
default bind is 127.0.0.1 on port 30141. Use a separate HOME and PI_CODING_AGENT_DIR
when comparing the service with an existing installation. The API has no login.
A non-loopback deployment requires external access control.

The registry in `src/routes/index.ts` connects the typed handlers in
`src/routes/<group>/`. Its path and method coverage is compared with the
original API in `tests/contracts/p5-2-web.test.mjs`. Unknown API paths return
JSON errors. Vite middleware runs only in development and handles the UI.

## Route handlers

Use `route(path, handlers, jsonMethods)` from `src/http/routes.ts`. Each handler
takes a Fetch Request and an optional context with a promise for the decoded
path parameters. Return a Response or a promise for one. Include a method in
`jsonMethods` if it accepts only JSON. Binary uploads and multipart forms reach
the handler as the original stream. Pass `request.signal` to the underlying work.

Static routes take priority over named parameters and catch-all routes. The
transport handles HEAD, OPTIONS, client disconnects and backpressure. API
origin checks and page framing run in `createApp`. The HTML preview token and
sandbox policy remain the preview handler's responsibility.

## Verification

```sh
node --experimental-strip-types --test tests/contracts/p4-2-http.test.mjs
node --experimental-strip-types tests/contracts/p4-2-compare.mjs "$installed_baseline_cli" "$service_dir"
```

The comparison uses two isolated homes and one fixed Git repository. Chrome
loads the existing page and switches only the history read to the candidate.
The SSE probe runs the same terminal event handler in a separate process and
checks listener cleanup. It opens no shell. Results, logs, and graph screenshots
go to `test-results/p4-2/`. The Git cancellation check uses a POSIX named pipe.

For the file and project comparison, run the following on a POSIX system with
Git, ps and lsof. Pass `--smoke` as the last argument to debug the fixtures
without the full-size uploads or performance thresholds.

```sh
node --experimental-strip-types --test tests/contracts/p4-3-http.test.mjs 'apps/server/src/routes/**/*.test.mjs'
node --experimental-strip-types tests/contracts/p4-3-compare.mjs "$installed_baseline_cli" "$service_dir"
```

The comparison records the two services' contracts and timing samples in
`test-results/p4-3/`. Each operation alternates the two services after one
warm-up. It measures an acknowledged 4 KiB save with a watch event, a fresh
32-file index, a cached project index, and the first bytes of an 8 MiB file.
The upload comparison samples the process tree of each server while receiving
a 100 MiB file. The client sends generated chunks and runs outside those trees.
