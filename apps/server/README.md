# Independent HTTP service

Run the workspace build from a checkout with its development dependencies installed.
Use a clean output directory outside the checkout to check runtime dependencies.

```sh
service_dir=$(mktemp -d)
node apps/server/build.mjs "$service_dir"
npm --prefix "$service_dir" install --omit=dev --ignore-scripts
node "$service_dir/server.mjs" --hostname 127.0.0.1 --port 0
```

The first JSON line identifies the process and its actual listening address. The
default bind is 127.0.0.1 on port 30141. Use a separate HOME and PI_CODING_AGENT_DIR
when comparing the service with an existing installation. The API has no login.
A non-loopback deployment requires external access control.

The pilot mounts `GET /api/git/log`. It uses the same session grants and read-only
Git environment as the installed CLI. Missing API paths return JSON errors. No
request is forwarded to another service.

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
node --experimental-strip-types tests/contracts/p4-2-compare.mjs "$installed_next_cli" "$service_dir"
```

The comparison uses two isolated homes and one fixed Git repository. Chrome
loads the existing page and switches only the history read to the candidate.
The SSE probe runs the same terminal event handler in a separate process and
checks listener cleanup. It opens no shell. Results, logs, and graph screenshots
go to `test-results/p4-2/`. The Git cancellation check uses a POSIX named pipe.
