# Sessions, branching and live events

Start at `apps/web/src/sessions/useAgentSession.ts` for the public groups.
`apps/web/src/sessions/lifecycle/useSessionBindings.ts` holds session-scoped callbacks and identities.
`apps/web/src/sessions/commands/usePromptCommands.ts` submits a prompt. Keep uncertain delivery in
`apps/web/src/sessions/recovery/useSendRecovery.ts` and reconcile through
`apps/web/src/sessions/stream/useSessionReconciliation.ts`. Only
`apps/web/src/sessions/stream/useSessionEventStream.ts` owns the selected session lease.

`apps/server/src/services/server-services.ts` starts the server once per process. It shares one shutdown
handler with the session registry and terminals through `core/src/events/service-lifecycle.ts`. Each route
can register a stream in `core/src/events/agent-streams.ts`. The session wrapper still schedules parked
prompts. SDK queue reads and mode changes live in `runtime/pi/src/sessions/queue.ts`.

The chat transcript and composer are in [chat-transcript.md](chat-transcript.md); the session sidebar, search
and the new-session bar in [session-sidebar.md](session-sidebar.md).

## AgentSession lifecycle

`runtime/pi/src/sessions/command-policy.ts` classifies commands and resolves the active tools.
`runtime/pi/src/sessions/session-timeouts.ts` reads the two lifecycle deadlines. The wrapper still owns
timers, admission, cancellation and disposal. The widget host in `runtime/pi/src/extensions/widget-host.ts`
tracks generations and disposes superseded renderers. The UI host owns dialogs, custom UI and web-card
claims.

`apps/server/src/services/agent/agent-sessions.ts` connects the Node service's command, state, event, lease
and activity routes to the same runtime. `core/src/agent/sessions.ts` coordinates requests through
`core/src/ports/agent.ts`. `runtime/pi/src/sessions/active.ts` exposes commands and listener access without
exposing the writable SDK object. State reads and renewals never open a session. A dropped event stream
releases only its listener. When a submission loses its response, do not retry it automatically.

`runtime/pi/src/sessions/registry.ts` owns the live wrappers, startup locks and disposal waits.
`startRpcSession()` in `apps/server/src/services/agent/rpc-manager.ts` validates the tool selection and
enters the registry lock. Inside that lock, `runtime/pi/src/sessions/start.ts` constructs the SDK session
with the server’s registration, notification, subagent and cache callbacks. Register the wrapper before
waiting for deferred model selection so startup dialogs can receive replies. The wrapper class is
`runtime/pi/src/sessions/agent-session-wrapper.ts`, whose public names `rpc-manager` re-exports. The Debug
panel's per-session starts and closes are `runtime/pi/src/sessions/rpc-session-lifecycle.ts`. `send()` runs a
command after the checks `COMMAND_RULES` names for it (read-only commands pass during a fork or clone and do
not count as session commands; some wait for the extensions to bind; prompts carry images; fork and clone
refuse beside another session command); the long commands are methods of their own (`runPrompt()`,
`runFork()`, `runClone()`, `runBash()`, …). A wrapper's extension UI (dialogs, custom UIs and their web
cards, widgets, statuses) is its `ui`, an `ExtensionUiHost`
(`runtime/pi/src/extensions/extension-ui-host.ts`), which reaches the session only through the callbacks the
wrapper gives it.

- One `AgentSessionWrapper` per session id in `globalThis.__piSessions`. Concurrent `startRpcSession()` calls
  share one start Promise (`globalThis.__piStartLocks`). Idle timeout: 10 minutes
  (`PI_WEB_DESKTOP_IDLE_TIMEOUT_MS`, `0` disables).

- Stop must remain bounded even if a tool ignores cancellation. Arm the idle fallback for `abort` and
  `abort_bash`. Signal cancellation to pending extension UI as well as model and shell work. Never treat an
  aborted request alone as proof that an SDK mutation was undone.
- Mark a closing wrapper unavailable immediately. Keep its slot until disposal finishes. A new start waits
  for binding and shutdown within the deadline. Only remove the same wrapper from the registry. A late
  disposer must never delete a replacement. Keep `PI_WEB_DESKTOP_SHUTDOWN_DEADLINE_MS` bounded, default 5 s.
- Distinguish a known refusal from a fault. Use the typed body fields `code`, `accepted` and `reason`. An
  unrelated provider status must not leak into the HTTP status. Reject reload and clone while busy. For an
  extension reloading from its own command, check streaming and compaction without waiting for that same
  command to finish.

### Binding and extension UI

- `get_state` waits for `session_start` like prompts and `get_commands` do, but not past a blocking dialog
  (`waitForStateRead()`; `startRpcSession()` waits the same way for a deferred model's switch, which runs as
  the binding's last step): pi's TUI starts its UI first so `session_start` may ask one, and only the event
  stream shows it, which a fresh composer can open once `/api/agent/new` has answered with that state
  (#1678). Every request that waits for `session_start` in a fresh composer opens the stream first: a prompt
  and a `!` command keep it, `get_commands` holds it only while it is out (`withSessionStartStream()`), so a
  background tab that typed `/` holds no connection. The System and Tools panels' `get_state` and `get_tools`
  open none; a dialog `session_start` asks then shows with the next `/` or send. The composer's history, `/`
  and `@` menus hide while an extension dialog or panel is open (`extensionUiOpen`) and come back once it
  closes: they sit above its layer and it takes the focus, so the `/` that showed the dialog left it under
  the menu, and Enter answered it unseen. Answering a dialog in a fresh composer reads `get_state` again
  (model, level, system prompt), since the handler may pick the model next. Past `destroy()` an extension's
  dialog is refused at once, as after Stop: a cancelled answer would let a handler that asks until answered
  spin.
- **Extension argument completion** (#1805) follows pi's TUI: with the caret after `/<name> ` of an
  `extension` command, the composer asks `get_argument_completions` (100 ms after the last edit;
  `session.extensionRunner.getCommand(name).getArgumentCompletions(prefix)`, never the handler), with
  `prefix` = all text from the first space to the caret. It shows `label` and `description`, Tab or Enter
  inserts `value` over that prefix and keeps the text after the caret, and the accepted text does not reopen
  the menu until the next edit. A reply is dropped once the text, caret, draft or IME state moved on; Escape
  also cancels a request still out. Commands without the callback answer `null`, so nothing shows. The effect
  behind it runs after every keystroke, so it sets state only when there are completions to clear: an
  unconditional `setArgumentCompletions([])` queued a normal-priority render that fast key events
  (automation, Linux dictation) never let finish, and after 50 keystroke commits with it waiting React threw
  "Maximum update depth exceeded" from the next `onChange`, losing that character (about 1 in 80;
  `tests/e2e/composer-focus.mjs` types 1,900 characters at full speed).
- **Extensions are bound in `"tui"` mode** (`EXTENSION_MODE`), not `"rpc"`. pi's docs tell authors to guard
  `ctx.ui.custom()` with `ctx.mode === "tui"`, and pi's own RPC mode answers `custom()` with nothing; the
  page renders it, so under `"rpc"` every extension written that way (13 of pi's examples,
  `pi-dynamic-workflows`, #1551) refused or fell back to text. What `"tui"` also turns on, checked in the
  browser:

- Keep input events sourced as `rpc`. Preserve pi's mutable terminal
  interface and the no-op hooks without a web surface. Never take over the server's terminal on behalf of one
  page. Keep CLI options unchanged, including custom UI and MCP login.
- Redraw header and footer on session and status changes. Reconnect must replay the latest frame even when
  unchanged. Dispose both on reload, ignore callbacks from the old generation and release status listeners.
  Keep extension-owned state per session.
- `ctx.shutdown()` affects only the invoking wrapper. Defer until its work settles, let the page observe
  termination and release its resources. A disappearing page cannot block shutdown.

### Deleted directories and external writes

- A session whose cwd was deleted outside pi-web still opens (its transcript, the event stream's wrapper),
  but `send("prompt")` refuses with `Directory does not exist: <cwd>`, the text `/api/agent/new` answers for
  a fresh composer's missing cwd (#1061): a run would reach the model only for its tools to fail, and pi's
  `write` would recreate the folder. The composer keeps the draft; `ensureNewSession()` passes the server's
  `error` on, never a bare `HTTP 400`. That refusal, `/api/agent/new`'s and `/api/models`' for a missing
  folder all add `reason: "cwd-missing"` and the folder (`packages/contracts/src/missing-cwd.ts`, #1422): the
  composer then shows a translated "Project folder not found" banner naming it, not the models' "Model error"
  banner nor an English notice, since nothing reached a model. The wrapper throws a plain Error with those
  fields and the route reads them, never `instanceof`: the wrapper may come from another route's bundle. The
  banner's two sources stay apart: a refused prompt, steer or follow-up keeps it until a send succeeds, and a
  model list load clears only what it set. A removed worktree's list loads from the main repo
  (`inferRemovedWorktree()`) while the folder is still gone, so `/api/models` adds `missingCwd` (the asked
  folder) to that 200 reply and the banner shows at open, as for any other gone folder, not only after a
  refused prompt (#1891). pi's TUI asks Continue, Fork or Cancel (pi 1.5.2, `promptForMissingSessionCwd()`):
  Continue runs the session in the shell's cwd without storing it (`switchSession(…, { cwdOverride })`), and
  pi-web has no such cwd, so it offers only Fork. The banner's "Fork into another folder…" (not for a
  subagent or side chat, nor a fresh composer) opens the directory picker, then
  `POST /api/sessions/[id]/fork { cwd }` → `forkSessionIntoCwd()` runs pi's `switchToForkedSession()` copy,
  `SessionManager.forkFrom(source, cwd)`: the whole file (every branch, its names and labels, not one leaf
  branch like the sidebar's Fork) into a new session filed under the chosen folder's session directory,
  header `parentSession` = the source, no runtime started; the copy keeps the source's title (no fork
  suffix). The route allows the folder as a file root, as `/api/agent/new` does. Refusals: `cwd-invalid`
  (400: not absolute, missing, not a folder; the picker shows the error and stays open), `cwd-exists` (409:
  the source's own folder is back, where pi asks nothing), and the sidebar Fork's `not_found`, `subagent`,
  `side`, `empty`. The page then opens the copy (`onSessionForked`), moving the composer's draft to it first,
  so the prompt the refusal gave back is ready to send there.
- **A command that writes never goes through a wrapper the file has moved past** (#2075). The page reads the
  file itself (`GET /api/sessions/[id]`, `?force=1` on mount and refresh), while a live wrapper's
  `SessionManager` holds only what this process appended. When the pi CLI pushes the same session forward and
  quits, the wrapper is behind: it is still alive, so `POST /api/agent/[id]` took its fast path and appended
  the command under the leaf pi-web last wrote, which made the CLI's turns a dead branch and the transcript
  regress to the point pi-web had seen. `evictStaleRpcSession()`
  (`apps/server/src/services/agent/rpc-manager.ts`) now runs before that fast path for every command but a
  read-only one (`isReadOnlyCommand()`, the `readOnly` of `COMMAND_RULES`): `evictIfDiskAhead()` drops the
  wrapper as a `?force=1` read does, and the start that follows opens the file to its end (its
  `sessionRegistry.closingWait()` keeps the replacement from opening the file while the old wrapper's
  `session_shutdown` may still append). A read-only command writes nothing and keeps the wrapper it has,
  since a rebuild would drop an extension's overlay for a status read; post-turn reads make no probe, two
  processes writing one JSONL being unsupported. Tests:
  `apps/server/src/routes/agent/stale-wrapper.integration.test.mjs` (and
  `runtime/pi/src/sessions/session-reader-external-write.test.mjs` for the SDK contract under it).

## Startup notices

Collect provider, extension, tool and resource diagnostics at startup. Preserve pi's wording and extension
identity. Log every issue. Limit displayed notices to eight including an overflow count. Replay fixed IDs for
each connecting page without duplicating notices on reconnect. Keep later extension errors scoped to
listening streams. Re-evaluate extension diagnostics after reload.

Report a model fallback only if it still applies after deferred selection. Drop the exact `models.json`
diagnostic already shown by the models banner. Keep unrelated failures. Side and subagent wrappers do not
repeat the parent's startup issues.

## Shell commands

- Open the event stream before the first `!` request, including for a fresh composer. Ask `user_bash`
  handlers first. Their dialogs must be answerable and cancellable. Track the wait even though pi starts its
  running flag later. Preserve the
  [command environment](../adr/0001-isolate-project-command-environments.md).
- Keep the output card pending through execution. Throttle `bash_output` snapshots, keep the tail on valid
  Unicode boundaries and show the last 20 lines. Replace preview with the authoritative result. Place
  full-output links inside the expanded card when truncated.

- A command may run while the agent does, as in pi's TUI: pi holds a result recorded during a run
  (`recordBashResult()`) and writes it when the run ends, so a tool call never loses its result's place. The
  wrapper refuses one only beside a compaction, another command, or a prompt on its way to a run: admitted
  but not streaming yet, or still waiting on the extensions or its admission (`arrivingPromptCount`, counted
  from `send()`'s start), so a `!` sent right after a prompt is refused instead of the prompt. A `!` whose
  request reaches the server before the prompt's still runs first, and the prompt is refused. In the composer
  a `!` draft is never steered as text: Enter and Send run it (`sendQueued()` → `handleSend()`; the Steer and
  Follow-up buttons give way to Send while the draft is a command), one at a time: a second one goes back to
  the composer with pi's TUI warning (`chat.bashAlreadyRunning`). A result that comes back while the run goes
  on stays in the `pendingBash` card with its output (`PendingBash.result`), with no session read. pi writes
  it before the run settles, so the card goes with the first session read that started after the run's end
  and after the result came back (`afterRun`, `deferredBashReadSeqRef`). The run's end starts one: once
  `agentRunning` is false, a held card's effect makes a forced read, since `prompt_done` and
  `finishPromptWithoutStream()` read before they settle and any unforced read would join the one `agent_end`
  started while the run went on; counting identical entries in the view would miss one that a long run pushed
  out of the 50-entry window. Beside both, Stop stops the run first (pi's TUI Esc checks `isStreaming` before
  bash), the command with the next Stop; a steer or follow-up joins the run while the command goes on (only a
  prompt that would start a run waits for it); and a run that ended while the command ran reports its end
  when the command does (`notifyAgentRunCompleteIfIdle()`, which `isRunning()` held back).

## Fork, clone and branch navigation

| Action | Source and result |
| --- | --- |
| New session from a user message | Copy the branch **before** the message. Seed the new draft with the original input. |
| Sidebar Fork | Copy through the leaf, even while running. Preserve the source and name the independent copy. |
| `/clone` | Copy through the leaf after the extension veto check. Replace the source only after success. |
| Edit from here or switch branch | Navigate within the same file. Preserve sibling entries and the shared parent chain. |

`runtime/pi/src/sessions/copy-commands.ts` checks the source and dispatches the extension veto before
acquiring the wrapper’s replacement lock. A branch copy keeps its source. A clone shuts down its source only
after the copy has succeeded.
Never fork through `AgentSession.fork()` / `AgentSessionRuntime.fork()`: they replace the session in place
(`inner.sessionId` becomes the new id; the current run is aborted first), so a wrapper registered under the
old id would serve the forked state and corrupt the `parentSession` chain.

`send("fork")` / `send("fork_branch")` open a separate `SessionManager` on the source file and
`createBranchedSession()` from it. Every copy (these, `clone`, the sidebar's Fork, a side chat) is filed
beside its source: the `SessionManager` is opened with the source's folder as `sessionDir`, since pi 1.8's
`open()` without one files new sessions under the default folder of the session's cwd. A session file pi has
not written yet (a shell-only session, a copy of a shell-only branch, an empty fork, a subagent at dispatch)
is written by `writeUnflushedSession()` (`runtime/pi/src/sessions/write.ts`), which creates the folder first:
since pi 1.8 `SessionManager` creates it only with its first write. A live session written that way
(`persistBashOnlySession()`) then gets `setSessionFile()` on its own manager, which reloads the file and
makes pi append to it; pi would otherwise create it again with `"wx"` at its first message and fail
(`apps/server/src/services/agent/rpc-manager-shell-first.integration.test.mjs`). So forking works **while the
source runs** (only a running `!` shell command refuses): pi appends each finished entry synchronously in
this process, and the in-flight assistant message lands after the fork point. A source with no file yet is
refused with the upstream "has not been saved yet" wording. After a `fork` (never `fork_branch`) an idle
source is shut down, since the browser moves to the child; a running one keeps its run and its running row.
`clone` refuses a running session: it copies the current branch, which is the run in progress, and then shuts
the source down. The copy's id comes from the manager that wrote it (`createBranchedSession()` moves it onto
the copy), never from opening the new file, which parses all of it.

### Cancellation and replacement

The chat's `fork` (a user message's "New session") and `clone` (`/clone`) ask `session_before_fork` handlers
first, as `AgentSessionRuntime.fork()` does (`forkCancelledByExtension()`: only when a handler listens;
`position: "before"` for `fork`, `"at"` and the leaf for `clone`, as pi's `/clone`): one may cancel it
(`{ cancelled: true }`, nothing written) or ask in a dialog, such as pi's git-checkpoint example offering to
restore the code. `clone`'s cancel adds `byExtension: true`: its plain `{ cancelled: true }` refuses an empty
or unsaved session, which the composer reports, while a handler's cancel says nothing more, as in pi (the
handler tells why, if it wants to). `clone` asks only once those refusals have passed. The hook waits for the
extensions to be bound (a handler sees `ctx.hasUI` only then) and runs before the copy's
`withSessionReplacement()` lock, which only covers the file work: a dialog waits on the user, and Stop or a
steer for a running source must go through meanwhile; `fork` checks the entry and a running `!` command again
after it, `clone` the running state. Unlike pi, the source is not torn down after the hook (a running one
keeps its run), so a handler that restores code does so beside it. A page reloaded while the dialog waits
gets the dialog back, but the copy it confirms is not opened for it (the sidebar lists it). `session_fork`
has no counterpart: the copy gets its runtime later, when it is opened.

The hook fails closed on Stop. Stop rejects every extension dialog shown under `extensionUiAbortController`
(it unwinds extension commands), and pi's runner logs a handler that throws and goes on as if it had not
answered, so a guard's dialog would read as a yes. `renewExtensionUiStop()` renews a controller an earlier
Stop left aborted (`prompt` and `reload` renew it too), so after a stopped run the dialog still shows; a Stop
while the hook runs (a forked source may be running) cancels the copy, as pi's TUI answers a closed dialog
with `undefined` and a guard reads that as no; it does so even after the dialog was answered, while the
handler finishes. `navigate_tree` and `compact` renew it as well before pi runs `session_before_tree` /
`session_before_compact`. A Stop during the tree hook still lets the move through (pi moves inside
`navigateTree()` right after the hook); the page shows Stop then only when a prompt was sent while the dialog
waited.
- A dialog's `timeout` is a deadline only when it is a positive finite number, as in pi's TUI
  (`opts.timeout > 0`, counted down in seconds): `Infinity`, `Number.MAX_SAFE_INTEGER` or a 30-day timeout
  waits for the person. `requestExtensionUi()` waits a long one in steps, since a `setTimeout` past 2^31 - 1
  ms fires after 1 ms and would answer a confirm with `false` at once.

An extension command's `ctx.newSession()` (#2155; pi's `AgentSessionRuntime.newSession()`, which
`pi-agent-handoff` calls from `/handoff-new` after the agent settles) follows the same rule: it never swaps
the wrapper's AgentSession in place. `runExtensionNewSession()` answers `{ cancelled: true }`, all the
extension API can say, for a side chat or a subagent (`startRpcSession()` gives neither a `startNewSession`),
a closing wrapper, a replacement already under way, and a source that is streaming, compacting or running a
`!` command; it checks again after the hook, since a handler may wait on a dialog. It asks
`session_before_switch` handlers first (`reason: "new"`); a cancel writes nothing. The new file is created
beside the source (`SessionManager.create(cwd, dirname(source))`), header `parentSession` = the caller's
`parentSession`, else the source, and written at once with `writeUnflushedSession()`; `setup` then runs on
the new session's manager. The new session is a wrapper of its own, started by `startRpcSession()` with the
source's model, thinking level and tool selection, and `withSession` gets its
`createReplacedSessionContext()`. The source sends `session_replaced { sessionId, newSessionId }` on its
stream before `withSession` runs (and to every stream that opens later), and the page follows it as it
follows a fork, draft included (`onSessionForked`, `rekeyDraft()`). The source shuts down only once the
command that called `newSession()` has returned (`shutdownAfterReplacingCommand()`). `fork` and
`switchSession` from an extension command stay `{ cancelled: true }`.

The page follows `session_replaced` to the new ID. Never switch the live wrapper's manager under the old ID.
The sidebar fork reads the file outside the live extension flow. Preserve labels, compactions, model changes
and names along the branch. Give only the sidebar copy a distinct
[name](../../packages/session-content/src/session-fork-name.ts), return its catalog row and reveal it
immediately. Sort by last message, with a header fallback for empty copies. Do not inherit archive or pin
flags.

Wait for the running operation to finish before `navigate_tree`. Lock branch selection during a run, hide
Edit from here and reject a stale callback. Do nothing for the current leaf. Load the selected context by
`leafId`. Keep `parentSession` as display metadata. Use `writeSessionFileAtomicSync` when reparenting after
deletion.

## History, events and HTTP

Keep SDK entries typed through [session content](../../packages/session-content/src/types.ts). Normalize
separately for display and retain the mapping from displayed rows to entry IDs. Convert `ServerAgentEvent` to
`AgentWireEvent` through [the event adapter](../../packages/session-content/src/agent-events.ts) before
serialization. Check saved and streamed forms together. The [HTTP transport](../../apps/server/README.md)
owns backpressure and request cancellation. Release an event subscription on disconnect without killing the
underlying session.

## Recovery after reconnect

Read history and state on mount. Restore streaming or prompt-running, compaction and thinking level
independently. Open SSE before each prompt. A terminal `prompt_done` settles the UI and triggers at most one
notification. Skip notifications on abort and retain the selected session's stream. Guard connection attempts
and async results by mounted hook, session and monotonic run identity across Strict Mode replay.

### Hidden pages and leases

- **A page hidden for `HIDDEN_PAGE_GRACE_MS` (30 s, `apps/web/src/hooks/usePageHidden.ts`) lets go of the
  selected session's idle stream** (#1283): over HTTP/1.1 a browser has six connections per origin for all
  its tabs, and a few background tabs holding streams left Settings and message sync queued in the browser
  until one closed. A visible page always keeps its stream (it may send at any moment, and an idle session
  still streams extension statuses, widgets, names and runs an extension starts), and a quick tab switch
  closes nothing. A run, `!` command, compaction, open extension dialog or custom UI in the page keeps the
  stream without asking. Otherwise the grace ends with a lease request (next point; the renewal tick shares
  one in flight, `requestLease()`), and the stream closes only if `canReleaseHiddenEventStream()`
  (`apps/web/src/client/agent-event-connection.ts`) finds nothing under way in its reply: no run (`running`,
  the wrapper's `isRunning()`: a prompt, a queued one, a `!` command, a compaction), no extension dialog
  waiting for an answer (`awaitingInput`, `isAwaitingInput()`), and no unsettled subagent run under the
  session at any depth (`subagentsActive`, `hasUnsettledSubagentRun()`: a run counts until its parent
  notification is steered into a running parent or the turn it triggers starts, or the delivery is dropped or
  fails, past the moment it leaves the run map), since a subagent's end starts a turn in its parent
  (`notifyParent()`, `triggerTurn`). An error reply keeps the stream; either way it asks again each grace
  while hidden. The request is bounded (`SESSION_LEASE_TIMEOUT_MS`, 5 s): over HTTP/1.1 a request queued
  behind six open streams never leaves the browser, so no answer in time, like no network, releases. Waiting
  for it would keep every hidden tab's stream in exactly the starved pool the release exists for. A run that
  settles while hidden starts the grace again, which covers an extension's follow-up right after
  `prompt_done`. `releasedRef` (`apps/web/src/sessions/stream/useSessionEventStream.ts`, which holds the
  stream, the lease and the release) keeps `shouldMaintain()` from reopening it. **A released page still
  hears the session:** each renewal reply that shows activity (`sessionLeaseShowsActivity()`: a run another
  tab, a device or an extension's timer started, a dialog) opens the stream again while the page stays hidden
  (`reattachEventStream()`), so the run's completion chime and browser notification, and an extension
  dialog's attention notification (replayed after `connected`), reach the hidden page as before the release;
  the reopen arms the grace again (`reattachCount`), so the stream is let go a grace after the activity ends.
  The page's return reopens it at once. Both have `useAgentSession` read the session with its state
  (`onReattached`, `loadSession(…, includeState)`), applied as the mount does (`applyLoadedAgentState()`: a
  command, a `!` command or a compaction under way shows as such), and `connected` resumes a streaming run.
  Nothing is resent. What a released page can still miss: a run that starts and settles between two renewals
  (30 s; Chrome runs a page hidden for 5 minutes on a one-a-minute timer budget) has no chime or in-page
  notification there; web push still announces it when the browser is subscribed. Terminal streams are left
  alone: a shell without a listener is killed after `TERMINAL_RECONNECT_MS` (2 minutes), unless it is still
  running a program in the foreground (`expire()` in `apps/server/src/services/terminal/terminal-manager.ts`;
  [docs/terminal.md](../terminal.md), "Lifecycle").
- **The page, not its event stream, keeps the selected session alive.** It renews the session
  (`POST /api/agent/[id]/lease`) when it is selected, every 30 s and on return to the page, whether or not
  the stream is open, and each renewal resets the session's one idle countdown to the full
  `PI_WEB_DESKTOP_IDLE_TIMEOUT_MS` (`AgentSessionWrapper.renewIdleTimer()`). pi-web keeps no lease records: a
  hidden page that let go of its stream keeps the wrapper, and an extension's timer in it, as warm as before,
  and a closed tab's session is reaped one idle timeout after its last renewal. A renewal never starts a
  wrapper (an unknown id answers 200 like an idle one), never moves Stop's forced deadline
  (`resetIdleTimer()` returns early for it), never revives a closing wrapper (`isAlive()` first) and is not a
  command (`lastCommand` unchanged). When the countdown ends, a run, an extension's liveness provider or a
  subagent run of this session waiting for its start (#1590) still re-arms it. Why one countdown: a 90 s
  lease record per page used to be a second clock that the idle timer consulted only when it fired, so a
  closed tab's session went at the first check after its lease lapsed, anywhere up to a full idle timeout
  later; now it goes at the last renewal plus the timeout, and the Debug panel's idle bar is the whole story.
  The reply (`running`, `awaitingInput`, `subagentsActive`) reads wrapper fields only. Nothing reads the
  renewal to judge the stream (a renewal that found no lease once meant a dead stream): the server sends
  `{ type: "heartbeat" }` every `AGENT_EVENT_HEARTBEAT_MS` (30 s) as a data event, which an SSE comment is
  not to `EventSource`, and `AgentEventConnection` drops a ready stream silent for `staleAfterMs` (75 s) and
  reconnects, catching a half-open connection or a proxy that dropped it. The heartbeat never reaches
  `onEvent`.

### Replaying pending work

The resume reads only say that the run is active, not what it is waiting on. Right after `connected` the
server replays each top-level tool call still running (`AgentSessionWrapper.activeToolEvents`: its start,
with `elapsedMs`, then its latest update; an update after the 150 ms coalescing), and the mount's state read,
which waits for the history read, often lands after that replay: setting `waiting_model` there showed
"Waiting for model…" for the rest of a tool that may run for minutes without another event. So the state
reads go through `runStatePhase()` (`apps/web/src/sessions/stream/chat-phase-label.ts`), which keeps a
`running_tools` phase the stream already reported: the mount's and a released page's return
(`applyLoadedAgentState()`) and the stream-close re-check. `connected` does not: it sets `waiting_model` and
lets the replay list the calls, since `tool_execution_start` / `_update` add to the listed tools and a call
that ended while the stream was down (its end never reached the page) would stay, or show beside the replayed
ones (`apps/web/src/sessions/stream/agent-phase.test.mjs` plays both orders and the reconnect). A listed call
is stale only when the stream missed its end, and the reconnect that follows clears it at `connected`.
Completed calls waiting for their canonical result messages are replayed too (`completedToolEvents`), with
their display result. `connected` leaves `activeToolResults` alone: a canonical result message shadows an
early result, and a stream that drops before the batch's messages keeps the finished cards' output rather
than blanking it. A canonical tool-result `message_end` removes its completed replay entry; `agent_end` and
destruction clear both caches.

A stream that was live and dropped (a network change, a phone going offline, the stale watchdog) loses every
event sent until it reconnects: a tool's result, whole assistant messages, a run that settled. The server
replays only what is still under way, so the reconnect reads the rest: `AgentEventConnection` remembers the
session whose ready stream it lost and, after the next `connected` for it, calls `onResumed`, which runs the
released stream's read (`onReattached`: `loadSession(…, includeState)`, `applyLoadedAgentState()`). A
deliberate close (deselecting, a release, `session_ended`) forgets it: the mount and the reattach read for
themselves. Those reads go out at once and may get no answer (a page shown again before the network is back,
a server restarting, a proxy's 502 for it): such a read marks its session the same way (`readAgain()`), so
the stream's next `connected` reads again. One that fails only after `connected`, hung on a connection that
died while the phone slept, is read again after the reconnect delay, once per stream, so nothing loops. The
chat and the composer stay on screen meanwhile. The error takes the chat's place only when Pi Web itself
refused the read (a sign-in that ended, a session file it cannot read), or while nothing of the session shows
yet. Waiting for the reopened stream's `connected` before every return read would delay each normal return by
the session's resume. Replaying stored tool results from the server instead fills the cards but still leaves
the missed assistant messages out until the run ends.
- That read is out while the run goes on, so it can come back after the run ended: its history lacks the
  run's last messages and its state still shows the run. `loadSession()` is single-flight, so `agent_end`'s
  and `agent_settled`'s own reads would join it, and setting its messages dropped the final reply until the
  session was opened again. `agent_end` calls `invalidateSessionReads()` first (and `agent_settled` when no
  read started since, so a normal run's end does not read twice): reads already out are let go from the
  flight map (the event's read starts fresh) and, when they return, read again (`rereadAfterRunEnd()`)
  instead of applying, the state read included. The settle poll the reconnect may start carries its run id
  (`waitForPromptSettlement(sid, runId)`), so a late idle answer cannot end the next prompt.

## Compaction and queued prompts

pi's SDK refuses prompts during a manual compaction ("Cannot submit a prompt while compaction is in
progress"; auto-compaction runs inside a run, where prompts queue as steer / follow-up anyway). The wrapper
**parks** a refused prompt (`parkedDuringCompaction`) and flushes FIFO at `compaction_end`, whatever its
outcome, as pi's TUI's `compactionQueuedMessages` (interactive-mode.js). The composer keeps taking text
(`chat.compactingPlaceholder`), and the status line reads "Compacting… · N queued", for a manual compaction
too.
- Parking happens on the SDK's refusal, before preflight, never before `inner.prompt()`: an extension command
  typed meanwhile still runs. The refusal handler runs a microtask after the refusal, so it can land after
  that compaction's end already flushed: it then flushes itself (`!inner.isCompacting`). A plain parked
  prompt is a steer, as the TUI parks Enter, so the rows, Recall and Stop keep arrival order. A parked prompt
  is acked `{ queued: true }` (`handleSend` drops its optimistic bubble; the queue rows show it) and keeps
  its admission's `pendingPromptCount` until it settles (`ParkedPrompt.settle`, the admission's own
  idempotent `finishPrompt`), so `isRunning()`, idle shutdown and the `reload` / `clone` refusals see it.
- The flush (`deliverParkedPrompt()`) goes through `acquirePromptAdmission()` one prompt at a time, each with
  a `streamingBehavior` (a plain one as `steer`): the first starts a run, the rest join it. An entry stays in
  `parkedDuringCompaction` (a queue row Recall and Stop take back) until its delivery holds admission; a
  delivery whose entry is gone skips it, and `delivering` keeps a second flush from scheduling it twice.
  Calling `inner.prompt()` for all at once let an `input` handler that took longer on the first prompt
  reorder them. The delivery that started the run sends `prompt_done` when it ends. A refused delivery
  settles its admission, reports `prompt_error` and stays a queue row for Recall or the next compaction end
  (the TUI's `restoreQueue()`); refused by another compaction, it parks again.
- `get_state.queuedMessages` and `queue_update` merge pi's queue with the parked ones; `clear_queue` (Recall)
  returns both, plus the `images` of either, which the client restores with the texts
  (`restoreRecalledPrompts()`, through `restoreSubmission`). pi's `clearQueue()` returns texts only, so
  `queuedAgentImages()` reads the user messages' images off the agent's queues first. Stop (`abort`) takes
  back pi's queue (`clearQueue()`) and the parked ones before `inner.abort()`, and returns them for the
  composer, as the TUI's Esc clears every queue before it aborts and puts the texts in the editor (#1576): a
  steer left queued was still sent at the stopped run's turn boundary (every steer in `all` mode), the rest
  with the next prompt, and a parked one would go out when the compaction Stop ends does
  (`apps/server/src/services/agent/rpc-manager-stop-queue.integration.test.mjs`). Stop compaction
  (`abort_compaction`) flushes them, as Esc during compaction does in the TUI. A recalled plain prompt gets
  `prompt_done` with `aborted`.
- `/compact` completes at once and runs the compaction detached (`handleCompact`, the button's path):
  `runBuiltinCommand` holds the composer's `<fieldset disabled>` until a builtin command resolves, and
  awaiting the blocking compact POST there disabled the input and Stop compaction for the whole compaction. A
  failed compaction puts `/compact <instructions>` back in the composer, where the awaited command used to
  leave it. Tests: `apps/server/src/services/agent/rpc-manager-compaction-queue*.test.mjs`,
  `apps/web/src/sessions/commands/compact-command.test.mjs`.

## Polling and uncertain delivery

- While visible, poll `/api/agent/running` for running IDs, waiting dialogs, subagents and catalog revisions.
  A nonblocking panel card must not show a waiting dot. Reconcile on foregrounding as well as per-run polls.
  Check run identity after every await. Never let an older read overwrite a completed run.
- At `agent_end` invalidate once before notifying. Name changes also invalidate the listing. Keep the
  previous scan as an incremental baseline. Bound `firstMessage` as a list title for persisted and live
  entries, separate from fork naming.
- An idle visible extension message is a reason to reread the live manager. Coalesce reads, allow a trailing
  refresh and drop results after a new run or session switch. Keep the late-event guard for hidden or
  ordinary messages.

### Lost replies and drafts

- The composer clears before the prompt request, so a failed send gives its text and images back through
  `restoreSubmission` (merged in front of what was typed since, into the sending session's draft; images
  within the attachment limits), and nothing is ever sent again (#1432). Only `prompt_rejected` +
  `accepted: false` says the prompt was not sent: the text comes back at once with the error. A network error
  or a proxy's non-JSON answer after dispatch may hide an accepted prompt:
  - A steer or follow-up has no bubble, so its text comes back at once, with `chat.sendUnconfirmed` (could
    not confirm; check the conversation before sending again).
  - A failure before the request (the stream could not be opened: the server is away) settles at once: the
    text comes back and the run state ends, as nothing is out, while the open session's stream keeps
    reconnecting and shows a run another tab started. After a `prompt_rejected` the run state waits for the
    server instead (`reconcileAgentState()`), since another tab's run may be going.
  - A normal send keeps its bubble (copyable) and the run state, and records the send (`unconfirmedSendRef`).
    Its text comes back, with `chat.sendNotReceived`, only once the server is idle
    (`finishPromptWithoutStream()`, reached from the settle poll or, after its 20 s, from
    `reconcileAgentState()` on the 15 s tick, `online` or the page's return) and a session read started after
    that (`lastReadContextRef`) does not show the prompt. Arrival takes positive proof, never just a context
    that changed: one of the run's events (`agent_start`, `prompt_done`, `queue_update`, a user `message_end`
    while its bubble waits), before or after the request failed (`markPromptLanded()`), or in the read more
    user messages with the bubble's `userMessageKey()` after the view's last saved entry at the send than the
    view already had there (the stream's unsaved run messages count, so the same text sent before is not this
    prompt). Any other outcome gives the text back: `chat.sendNotReceived` only when the read ends on that
    entry and the prompt is no slash command; otherwise `chat.sendUnconfirmed`: the read moved on (a reply
    the view had not saved, more than its 50-entry window), it failed, or a command or template need not
    become that user message. With the text back, the bubble leaves the view and the session's cached view
    whenever that read succeeded (`dropUnconfirmedBubble()`): a read of a file the prompt never changed has
    the same `snapshotRevision`, so `loadSession()` keeps the view's messages, bubble included, and the
    notice would contradict the transcript. A failed read keeps it. A baseline that is stale (the view
    lagging after a navigation) only makes it unconfirmed. Known misses: a prompt an extension's `input`
    handler rewrote, sent while the stream was down too, comes back as unconfirmed though it arrived; a stray
    event of another client's run reads as arrived.
  - Unmounting with the send unsettled (a session switch) gives the text back unless one of the run's events
    arrived first. The stream closes with the hook and nothing settles it later, so a prompt that did arrive
    comes back too, without a notice (the draft is all the next view shows): the price of losing nothing. It
    goes to the session's draft, or for a fresh composer to its cwd's parked draft
    (`parkedNewSessionDraftKey()`), which the next fresh composer there takes back. The bubble leaves the
    cached view (the release runs after the unmount's snapshot save, and again for a request that fails after
    it), so coming back to an unchanged file shows no bubble beside the restored text. Not to its new
    session's id through `promoteNewSession()`: a session the prompt never reached is never listed
    (`getRpcSessionInfos()` leaves out an idle unsaved session without a user message), so a draft under its
    id could not be reached.
- A fresh composer's first send outlives the composer: switching sessions while it runs unmounts the hook and
  closes its stream, but `handleSend` still posts the prompt (skipping the stream wait once unmounted) and
  promotes the session, so it runs and gets its sidebar row. Before #1146 a switch during the `connected`
  handshake rejected the wait, and `restoreSubmission` drops an abandoned composer's draft, so the text was
  lost.
- `apps/web/src/storage/migration/storage.ts` reads legacy draft keys such as `pi-web:draft:<session id>`
  during migration. New writes use `DRAFT_PREFIX`.
- A session's draft text survives a reload (#1718): `apps/web/src/storage/draft-store.ts` writes it through
  to localStorage (`pi-web-desktop:draft:<session id>`, at most every 300 ms while typing and at once on
  `pagehide`/hidden, removed at once when cleared or sent) and reads it once per key on the page's first
  `getDraft()`; images and text over 20,000 code units stay in memory only, the 50 most recent drafts are
  kept, and two tabs on one session simply overwrite each other. A fresh composer's draft is stored as its
  cwd's parked draft (`pi-web-desktop:draft:parked-new:<cwd>`; its `new:<id>:<cwd>` key comes from
  `newSessionDraftKeyFor()`, which remembers the cwd, since an id may hold colons), so after a reload the
  next fresh composer there takes it back as any parked draft (`rekeyDraft(parkedNewSessionDraftKey(cwd), …)`
  in `handleCwdChange`, `handleNewSession`, `handleSessionDeleted` and the `?cwd=` start); a fresh key never
  reads storage itself. The two keys of a cwd share that copy, so only the key that last wrote it removes it
  (`storedOwners`): `rekeyDraft()` writes the next key before it clears the previous one, and the unmount's
  clear of a composer that was parked or left by New removes nothing the next one wrote. Two tabs fresh in
  one cwd share it too: the second opens with the first's text, and a send in either removes it while the
  other's composer keeps its text in memory. `holdStoredDraft()` keeps text a reload would misread out of
  storage: a pending Edit from here (its target lives only in the page, so the text would come back as a
  plain append) and a built-in command while it runs (already issued). A session's draft goes when the
  sidebar or the Agents switcher deletes it.

## Labels, toolbar and debug panel

- Resolve labels by entry ID on both load and refresh after extension commands. Associate tool result labels
  with the visible tool row. Update the transcript and branch controls together. Retain bookmark semantics
  and accent styling.
- The main chat publishes through [one toolbar feed](../../apps/web/src/chat/chat-toolbar-feed.ts). Side tabs
  cannot replace it. Keep registered actions stable. Reset loading on loader replacement and retain an
  auto-generated title until fresh stats arrive.
- [Debug](../../apps/web/src/debug/DebugPanel.tsx) is observational. Take a synchronous
  [snapshot](../../apps/server/src/services/agent/debug-snapshot.ts) without creating a registry, loading a
  session, touching leases or asking every extension to run. Count closing wrappers, keep lifecycle records
  bounded and distinguish page IDs from socket peers. Never authorize access using a forwarding header.
- Keep panel clocks local. Stop polling while closed, ignore stale results and represent unavailable fields
  honestly. Show issues ahead of detail. Preserve selection, scroll and stable tooltip text while refreshing.
  Escape closes the panel. Do not dismiss it on an unrelated click.

## Catalog, history and deferred work

`runtime/pi/src/sessions/session-reader.ts` resolves paths, scans entries and owns catalogue access.
`runtime/pi/src/sessions/history-context.ts` projects a branch for display, including paging, model settings
and deferred images. Keep writes on the SDK’s existing session file queue.

- `runtime/pi/src/sessions/session-reader.ts` connects the scanner, path cache and project lookup to
  `core/src/sessions/catalog.ts`. Capture the list version before awaiting the scan. Disk rows replace
  matching live rows. The live snapshot in `runtime/pi/src/sessions/live.ts` includes accepted prompts that
  have no file yet and omits unused, idle sessions.
- `apps/server/src/services/sessions/session-queries.ts` reads a live manager first. Only a forced detail
  refresh may evict an idle manager when the file has advanced. `runtime/pi/src/sessions/manager.ts` caches
  read-only managers and bypasses the cache for writes. Forks use a separate manager in
  `runtime/pi/src/sessions/fork.ts`.
- `core/src/sessions/history.ts` walks the selected branch, keeps entry IDs paired with their messages and
  counts turns with the same rules as the browser (`packages/contracts/src/turns.ts`).
  `core/src/sessions/search.ts` resumes after complete lines and skips inherited side-chat history.
- Run `tests/e2e/session-catalog.mjs` against the installed CLI to check external pi writes, search
  navigation and concurrent tab edits. `tests/performance/sessions.mjs` measures cold scans and warm
  searches.

- External file creation and deletion cannot increment an in-process version.
  [Scan membership](../../core/src/sessions/scanner.ts) from the running poll. Share one in-flight filename
  check, rate-limit it and invalidate on membership changes. Avoid recursive per-file watches. Appends do not
  change membership.
- Keep the index disposable. Resume only a proven append. Check boundaries and previous tail when data may
  have changed, including incomplete lines and file replacement. Throttle index writes and keep them in the
  scanning profile. Bound reads of subagent metadata.
- On a sidebar pick restore a cached view before paint. Force an authoritative read even on a hit, check
  freshness and selection before applying it, and retain snapshot size accounting while evicting. Never let
  prefetch of an old view override a live run.
- Defer tool images, user uploads and thinking by session, entry and block. Check access, type, bounds and
  the exact source entry before serving bytes. Keep private cache policy and preserve normal reads for
  clients without the deferred flag. Highlight visible code first, queue work in small batches and load Prism
  dependencies serially. Streaming can keep a plain, chunked preformatted view.

## Verification

Run `node --test runtime/pi/src/sessions/*.test.mjs apps/server/src/services/agent/*.test.mjs` and the
affected stream, recovery and route tests. Reproduce simultaneous opens, startup dialogs, a dropped reply
after acceptance, an external file rewrite and a branch switch during a run. Use the
[browser suite](../../tests/e2e/README.md) for visible recovery and paging.
