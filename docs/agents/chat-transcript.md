# Chat transcript and composer

`apps/web/src/chat/ChatWindow.tsx` composes the saved rows in `apps/web/src/chat/transcript/Transcript.tsx`
and the live tail in `apps/web/src/chat/transcript/LiveTurn.tsx`. Keep fragment subscriptions local. For
editing and sending, follow `apps/web/src/chat/composer/useComposerDraft.ts`,
`apps/web/src/chat/composer/useComposerKeyboard.ts` and `apps/web/src/chat/composer/useComposerSubmit.ts`.

For lifecycle and delivery see [sessions](sessions.md). For file navigation and `#` references see
[the sidebar](session-sidebar.md). For command cards see [web plugins](web-plugins.md).

## One display shape for saved and live messages

Pi stores `{type:"toolCall", id, name, arguments}`; `ToolCallContent` uses `{toolCallId, toolName, input}`.
`normalizeToolCalls()` (`packages/session-content/src/normalize.ts`) converts in both `session-reader.ts`
(file load) and `handleAgentEvent` (`apps/web/src/sessions/stream/useAgentEvents.ts`, streaming).

Browser display copies omit content-block `thinkingSignature`, `textSignature`, and `thoughtSignature`
through `packages/session-content/src/message-signatures.ts`. OpenAI reasoning signatures can contain
`encrypted_content` needed for model continuation. `entryToUiMessage()` covers history and context pages;
`projectTreeForResponse()` covers full navigation trees; `toClientAgentEvent()` covers assistant starts/ends
and standalone tool calls. Reconnect snapshots pass through that event projection, while snapshot
deduplication compares the original SDK message reference. The projection copies signed assistant messages
and blocks, preserving visible content, display flags, and nested tool arguments. SDK state, persisted
sessions, forks, and the raw entries embedded in HTML/JSONL exports retain their provider signatures for
restoration and continuation.

pi's built-in tools put the whole truncation result into `details.truncation`, so a cut output (up to 50 KB)
is in the result twice: as its text and as `truncation.content`. A running command repeated both in every
progress update. `withoutRepeatedDetails()` (`packages/session-content/src/tool-result-display.ts`) leaves
`content` out of `truncation` on browser copies, for pi's own tools only and only while the result's text
really starts with it (an extension's `tool_result` handler may have replaced the text). It also leaves out
an `edit`'s `diff` where there is a `patch`, the one a card draws. `toClientAgentEvent()` applies it to
updates, early ends and result messages, `entryToUiMessage()` to history. The rest of `details` stays, and so
does everything in another tool's: its card (ADR 0008) gets the details its extension wrote. Session files,
the model's context and exports keep pi's own objects.

## Paging and turn navigation

- Page by branch cursor. A row may contain several messages. Keep enough visible rows for the loaded content
  and an earlier-history sentinel until both client and server are exhausted. Preserve the first visible
  entry and offset on prepend. Refresh the last page after a run or compaction, retaining loaded history if
  the reader scrolled up.
- For a search jump beyond the loaded range ask for context `through` the target and an extra tail in one
  read. Reject stale responses after navigation. Derive global turn numbers from `turnsBefore` plus loaded
  anchors. Include anchors that depend on a preceding reply across the page boundary. Test compaction, labels
  and missing hits.

- The desktop rail is an optional `TurnRail` contribution from `turn-preview`. `ChatWindow` mounts the
  adapter through the component host. `ChatMinimap` supplies the active index, labels, timestamps, lazy
  preview data and jump callbacks. The component owns dot placement, dragging and the single hover card.
  Hovering the empty rail below the stack should leave the reading turn alone (#2244). Keep space for the
  earlier-turn button above the first dot even when enough turns load to compress the stack. Run
  `node tests/e2e/turn-preview.mjs <installed-package> <report-dir>` with an installed full build to test
  navigation and toggling. Add `--absent` for a core build to test chat, search and phone navigation without
  the component.
- pi's entry labels (sessions.md, Entry labels) show above the message they mark, on its side:
  `EntryLabelMark` in `renderMessage()`. A step inside Process details draws none: a folded group would hide
  it, so the steps' labels sit above the group, folded or open, and the final message's above its answer, as
  its notices go under it. In the minimap a turn takes the labels of all its messages (`TurnInfo.labels`,
  from `messageLabels` index for index with the messages, as `turnAnchors` is): its rail node turns
  `--accent` and the labels list under its prompt in the preview and the phone's list. `messageLabels` is
  memoized: `ChatMinimap` is `memo`'d.
- On phones (`max-width: 640px`), the top bar's list button opens `MobileMinimap`, a full-screen panel
  independent of the desktop rail. The button stays in place beside the file toggle and disables when there
  are no turns. `ChatMinimapTurnsList` shows the turn number, tool count, prompt, labels, answer jumps,
  earlier turns and the outline. `useTurnNavigation()` owns the shared measurements, active turn and pending
  jump for a target outside the rendered window. A pending jump keeps measuring after the phone panel closes.
  A heading jump counts all rendered h1-h3 elements. `AssistantOutline` lists only top-level headings, so
  `renderedHeadingIndexes()` includes headings in a quote or list and raw HTML when mapping each button to
  its position. Escape and focus use the stacked-dialog helpers.

## Composer input and focus

`runBuiltinCommand` (`runLockedBuiltinCommand()` in `apps/web/src/chat/composer/composer-send.ts`) briefly
disables the fieldset even for a detached `/compact`, which blurs its textarea. It remembers the focused
textarea before locking and restores it in a layout effect after the enabling commit
(`builtinCommandFocusEffect()`), never in the async `finally` while the DOM may still be disabled. The
request is consumed once. A disconnected textarea, a pointer press elsewhere while locked, focus moved to
another control, or an open modal prevents restoration; a composer that did not have focus never takes it.
This restores existing focus on phones too, rather than autofocusing a newly opened composer.
`ChatInput.focus.test.mjs` covers the lock and focus handoff; `tests/e2e/composer-focus.mjs` checks actual
typing through `/compact` on desktop and phone widths. `handleCompact` refreshes history without
`showLoading`: the loading screen unmounts `ChatInput`, losing its focus and selection again at completion
even if its draft text survives.

A page load puts the caret in the main composer once it renders, as pi's TUI editor holds the keys from the
start (#1973). Once per page (`composerFocusedOnPageLoad`, module state): opening another session from the
sidebar leaves focus on the row, and a new session focuses its own composer (#1313, `AppShell`). It skips a
panel chat, a phone (`useIsMobile`) or a coarse pointer (a tablet would raise its keyboard), and focus
already moved off `body`. `tests/e2e/composer-focus.mjs` checks both widths.

`ChatInput` offers a versioned draft to `apps/web/src/component-host/ComposerActions.tsx`. Optional actions
cannot replace a stale snapshot, and unloading one cancels its active request. Loading the module on the
first keystroke can suspend the controlled textarea and drop characters during fast typing
(`checkComposerFastTyping`). Only an explicit click sends the draft text to the chosen model through
`apps/server/src/routes/components/optimize.ts`. Attachments, references and session history stay out of that
request. Editing, composing with an IME or switching sessions invalidates an in-flight result. Only a
completed response can replace text through the composer's undoable `setText`. Deep rewrites and quick
rewrites that change detected literals require confirmation. Sending remains a separate action.

### Keyboard priority

- What a key does in the composer is decided by `composerKeyAction(event, state)`, a pure function;
  `handleKeyDown` only builds its state and carries out the action it returns (every action but `native`
  prevents the default). The order is the decision: an Enter that ends an IME composition (or comes within
  `COMPOSITION_END_ENTER_GRACE_MS` after one) first, then an argument completion's Esc, the menus (argument
  completions, history, slash, `@`, `#`), then PageUp and PageDown, ArrowUp for history in an empty draft,
  Esc to stop, the send shortcut. All menus give their keys to the IME during composition. A `/` or `#` menu
  without rows still takes Esc while loading, but never the arrows. Once the catalogue is ready a nonempty
  query without matches hides the menu; the token still drives loading and remembers Esc, so a pasted query
  can find its first matches without reopening a dismissed menu. Its table test in
  `apps/web/src/chat/composer/ChatInput.test.mjs` calls the function directly.
- The send shortcut is `useEnterSendMode()`'s: the Send key chosen in Settings on this browser (localStorage
  `pi-enter-send-mode`), else Enter on a desktop and Ctrl/Cmd+Enter on a phone (`useIsMobile`), whose Enter
  is its only way to break a line; the Send button sends there. A phone sends on Enter once Enter is chosen
  on it (#1993), so the stored value keeps "no choice" (`unset`) apart from an explicit `enter`, and Settings
  selects the mode in effect, never a default the keys ignore. The menus and the IME guard take plain Enter
  on a desktop in either mode; on a phone they take the send shortcut, since a plain Enter there breaks the
  line unless Enter sends. Alt+Enter (follow-up) adds Ctrl/Cmd in Ctrl/Cmd+Enter mode, and the follow-up
  button's hint says so.
- PageUp and PageDown scroll the transcript while the composer has focus (#2351), as
  `tui.altScreen.pageUp`/`pageDown` do in pi's fullscreen TUI, which take the keys from its editor. Here a
  draft taller than its box keeps them, since the browser has no other key for that (Ctrl+PageUp switches
  tabs), as do an open menu and a modifier (Shift selects). The scroll (`scrollByPage()`) is instant: a held
  key restarts a smooth scroll from wherever it is and loses pages, and streamed output would cancel it
  before its first scroll event detaches the live follow.
- While an extension's question waits beside a run (`awaitsAnswer`), the composer neither steers nor queues:
  the send key keeps the draft (`queueDraft()`), Steer and Follow-up are disabled, and the placeholder points
  at the question. pi's TUI puts the question in the editor's place; here an answer typed in the composer
  reached the agent as a message of its own. A question is a dialog, or the `custom()` panel or web card a
  run opened and waits for. A panel a command opened for itself (often a viewer, such as `/context`) and an
  overlay that leaves the keys to the editor (`nonCapturing`) are none, and messages go on beside them: the
  server marks those `besideRun` on the request, by the same test as the push for a waiting run
  (`isCommandsOwnUi()`). A command's own dialog still holds them, since a dialog always asks. A `!` command
  and the composer's own commands (`/copy`) run either way, being no message to the agent. Esc has its own
  flag (`extensionUiWaiting`): in the TUI any open extension UI holds that key.
- The slash, `@` and `#` menus follow their token in the draft (`useTokenMenu(tokenKey, itemCount)`): a new
  token opens the menu on its first row in the same render, Esc closes it until the token changes (typing a
  character and deleting it is a change), and fewer rows than the selection move it to the last row, a move
  that stays when the rows come back (the clamp is stored while rendering, as the clamp effects it replaced
  stored it). History and argument completions keep their own state: history opens on ArrowUp, completions
  follow a request.

Align the composer and transcript on their common content width. Keep the empty heading and location picker
usable at narrow widths. Avoid layout jumps when a scrollbar appears. Measure the text box after edits,
restoring drafts and width changes. Grow to the cap then scroll inside the box, preserving the caret and
viewport across paste and IME updates.

- Use `beforeinput` for Markdown list continuation including mobile input. Preserve marker style,
  indentation, ordered numbering and task checkboxes. An empty item ends the list. Tab and Shift+Tab adjust
  only selected list items. Preserve ordinary focus traversal elsewhere.
- Show extension completions only for the active command, caret and argument prefix. Discard stale responses.
  A menu must not consume the first character after a fast series of changes.

### Paths and mentions

- Filter the project index in the client. Debounce directory reads, key by current URL and ignore superseded
  responses. Filter the previous result only within the same path context. Preserve shallow-first order,
  fuzzy fallback for paths with separators, result caps and accurate match counts.

- The `@` only opens the menu and never stays in the text, as in the TUI since pi 1.11.0: its file tools take
  a path as given, so a model that copies `@src/app.ts` into `read` names a folder called `@src`. Every path
  Pi Web puts in the composer (menu rows, Mention, drops, line ranges, picked elements) goes through
  `pathText()` in `packages/component-sdk/src/file-fuzzy.ts`: quoted when it has spaces, and `./!date` or
  `"/export"` where the bare path would start the prompt as a command.
- A directory row inserts its typed prefix and a slash (`buildAtInsertText()`, `../shared/`), leaving the
  menu open for the next segment; a path with spaces gets the `"…"` form with the caret inside the quote.
  With no `@` left to find, the query remembers the folder it inserted (`AtQueryMatch.folder`) and
  `nextAtQuery()` goes on while the text still continues it; anything that sets the query to null forgets it.
  A picked file is remembered until the next edit (`pickedFileRef` in ChatInput): a backspace over its space
  reopens the menu on it, as in the TUI. The slash menu stays closed meanwhile, since `/Users/` can start the
  draft.

## Compaction, retry and stop

- Consume `compaction_start` and `compaction_end` for both manual and automatic work. Keep the manual button
  busy until its request returns and route cancellation to `abort_compaction`. A detached `/compact` must
  release the composer. Make Stop reachable on phones and keep the recovery action on an output-limit reply
  without an answer.
- Render summary cards collapsed initially with the summary available on expansion. Preserve older entries
  and scroll position while reloading. Do not confuse a branch change with compaction.
- Show retry count and budget during backoff. Clear on success, exhaustion, stop or session replacement.
  Account for summarizer retries separately. Distinguish `stopReason: "aborted"` from an empty or failed
  answer. Keep partial content, usage and a visible Stopped marker.
- Compute duration with pi timestamps from the turn anchor through the last response. The optimistic browser
  timestamp may use a different clock. Key estimated streaming rate and the reply view by reply identity.
  Opening or reconnecting mid-reply must not count already received tokens as a fresh burst. Keep usage
  scoped to that response.

## Turn structure and notices

- A turn runs from one anchor to the next (`getTurnAnchors()`, over the whole message list); its last
  assistant answer shows, everything before it folds into Process details. Anchors without context
  (`isMessageGroupAnchor()`): user messages, the compaction summary, and background subagent completions:
  pi-web's `pi-web:subagent-notification` and `@tintinweb/pi-subagents`' bare `subagent-notification` (#891,
  #1075). Besides those, any extension message that started a run of its own after the answer
  (`sendMessage(…, { triggerTurn: true })` while idle, a follow-up): pi stores no trigger flag, in the file
  or the events, so the order says it. A stretch of messages other than user, assistant and tool result
  (custom messages, `!` commands) that follows a reply its run ended on (`stopReason` stop or aborted) and is
  followed by a reply starts a turn at its last shown custom message, else at its last custom message,
  hidden. A `!` command after the last shown message stays above the anchor, then the hidden message below
  it: between a turn's anchor and its answer only replies and custom messages render, so the command's card
  would be gone. A hidden anchor renders nothing and gets no scroll ref (`hasTurnRef()`); the minimap places
  its turn at the first reply and labels it with the custom type. Stretches after a reply cut at the output
  limit or ended by an error stay in the turn (pi-error-retry continues the same run), and so does a stretch
  holding a context-free anchor. While a run goes (`openTail`) a stretch at the end opens the turn before the
  reply lands. Without this, the reply to such a message became the turn's answer and the real one folded
  away: pi-background-bash's shown completion (`triggerTurn: false`) plus hidden wake-up
  (`triggerTurn: true`). The minimap shares the transcript's turn array, so grouping and ref order cannot drift; the
  timestamp shows on each turn's last reply.
- A custom message without `display` (`display: false` keeps it for the model alone) stays in `messages` and
  `entryIds`, from the reader and from `message_end`, but renders nothing, as in pi's TUI:
  `isHiddenCustomMessage()` makes `renderMessage()` return null, keeps it out of the Process details count,
  and it is never one of `isMessageGroupAnchor()`'s anchors; it opens a turn only as the hidden message that
  started a run (above), still showing nothing. An extension may send one on every `session_start`, i.e. on
  each idle restart (#1043).
- A user message with no text and no image shows nothing either, as pi's TUI draws nothing for it
  (`isBlankUserMessage()`). pi-context-view's `/context` sends one when no request was captured yet: a probe
  run it aborts before the model, storing a blank prompt and an empty reply (#2222). The reader leaves such a
  pair out of `messages`, `entryIds` and the turn count (`getBlankExchanges()`), so it takes no minimap row,
  and a page is never cut between the two. A blank message the model did answer stays and opens its answer's
  turn, hidden. Live, `message_end` drops the blank message, so the command's own bubble is not replaced by
  it. The session's row title skips it too.

Only collapse process details initially when the visible answer has text or an image. An error or truncation
alone must leave earlier output readable. Preserve manual disclosure choices across updates. Bound individual
blocks inside long user messages, leaving images, invoked skills, reference chips and text accessible. Keep
user-supplied HTML literal. Visible custom messages start expanded, with an accessible header toggle and
preserved line breaks.

- A new session's first request persists a `message` entry with `role: "system"` (prompt sections, tool
  declarations); prompt or tool changes append more, announced with `message_start` / `message_end`. They are
  provider input, never conversation: `toClientAgentEvent()` drops them (they carry every tool schema),
  `handleAgentEvent` skips strays, `entryToUiMessage()` returns null, and `BranchNavigator` /
  `packages/session-content/src/project-tree.ts` never label or preview a branch with one. They still count
  toward `messageCount` and `totalMessages`, as in the SDK.
- `usage` entries (`kind: "cache_warm"`): billed prompt-cache warming outside model context;
  `computeSessionStats()` adds them like compaction usage so counters match the TUI's `/session`.
- `context_edit` entries omit or replace an earlier entry's model context without changing raw history; the
  UI ignores them. A retain-none compaction stores its own id in `firstKeptEntryId`.

### Cost and cache feedback

- pi's own settings, one per kind since pi 1.6.1 (`cacheMisses`, `cacheWarming`, `compactionCosts`,
  `reasoningDrops`; before, one `showCacheMissNotices`, which pi migrates into all four with keys already in
  `notices` winning). Each key comes from the project `.pi/settings.json` over the global one, off by
  default, as pi's `getNotices()` (`packages/contracts/src/transcript-notices.test.mjs` compares the two);
  read on every history read and every assistant `message_end` by `readNoticeSettings()`: a plain
  `JSON.parse` of each file cached by inode, size and mtime, never `SettingsManager.create()`, which locks
  each file (a `settings.json.lock` directory in the project) and busy-waits up to ~200 ms when another
  writer holds it. The history routes and the live reply drop the kinds that are off (`shownNotices()`);
  Settings › General's Notices switches (`/api/notices`) write the global keys. The four notices are the
  TUI's (`interactive-mode.js`): a significant cache miss (from 20k re-billed tokens or $0.10; "after model
  switch", "after Nm idle" past the 5-minute TTL), cache warming (`usage` entries, `kind: "cache_warm"`;
  back-to-back warms with the same note are one line with their total, as pi 1.5.1 draws them), a
  compaction's or branch summary's billed usage, and a provider dropping reasoning from the request:
  Anthropic thinking blocks (`anthropic_input_transformations`, `thinking_dropped`) or OpenAI reasoning items
  (`openai_input_transformations`, `reasoning`), with the reasons the transformations name, shown unless the
  response before reported the same provider's drop with at least as many (pi 1.6.0's
  `getDroppedReasoning()`). Unlike the TUI, the reasoning drop also shows in history: a reload is routine
  here.
- Cache misses are never persisted, so everything is derived from the entries: `collectTranscriptNotices()`
  (`runtime/pi/src/sessions/transcript-notices-server.ts`) keys them by the entry whose chat message they
  follow, and both history routes hang them on a copy of that message (`transcriptNotices`,
  `attachTranscriptNotices()`); a reload, a reconnect or an older page gives the same lines, never twice.
  `scanCacheMisses()` ports the SDK's unexported `core/cache-stats.js` (every entry in file order, as
  `getEntries()` gives it); `packages/contracts/src/transcript-notices.test.mjs` compares it with the
  installed SDK's module and `formatTokens()`, so an upgrade that changes either fails there. Cache warming
  follows the nearest ancestor the chat shows (a tool result is drawn inside its call), so it lands on the
  same message on any page; it counts only when the usage entry is on the shown leaf's branch, since that
  ancestor is shared with every branch forked below it.
- A total miss (`cacheRead` 0) prices the cache read from what the session's own replies paid for one with
  that model (`withSessionPrices()`), then an open wrapper's `modelRuntime`, else at 0 like the SDK. The live
  reply and every later read price it alike. Never the shared extension-loaded runtime: building or
  refreshing it runs extensions with no deadline, and a history read would wait on it. The switch's state is
  part of `snapshotRevision`'s source id, or turning it on would keep the cached messages without notices.
- Live, the wrapper adds `transcriptNotices` beside an assistant `message_end` (never on the message: pi
  writes that object to the file), skipping the message if pi already appended it; `useAgentSession` hangs
  them on the message it appends. Cache warming and summary costs arrive with the reload after `agent_end` or
  the compaction; an idle-mode warming with no run shows on the next read.
- `Transcript` draws each message's notices under it (`TranscriptNoticeLines`; amber, cache warming dim) from
  the stored message, not a turn view's copy, so the final answer's go under the answer and not again inside
  Process details. A step that shows nothing else keeps its notice lines, not counted as a message. Folded,
  Process details adds the cache misses inside it to its header (`summarizeCacheMisses()`); open, the header
  drops that part and each line shows under its step. A compaction's cost is a line in its card.

Pause toast lifetime while it cannot be read or the user is interacting with it. Dismiss the chosen notice
independently and keep queue order. Keep persisted notice policies independent of transient UI feedback.

## Tool execution

- Calls made through `ctx.executeTool()` (a codemode script's) emit `tool_execution_*` with
  `parentToolCallId` and ids `<parent>/<n>`. `toClientAgentEvent()` sends their start and end slim and drops
  their updates; test for nesting *before* rebuilding an update, which keeps only `toolCallId`, `toolName`
  and `partialResult` (a nested update would reach the browser as a top-level tool). `handleAgentEvent` keeps
  them out of the running-tools phase; `AgentSessionWrapper` never records them for replay, a parent's end
  forgets every id under `<parent>/`, and `agent_end` clears the replay set.
- A live top-level `tool_execution_end` carries its display `result` (`content`, `details`, `usage`) only
  while another call in its parallel batch is pending. Single calls, sequential batches and the last
  completed call keep a slim end with pi's `durationMs`; their canonical tool-result messages follow without
  waiting for a sibling. The wrapper seeds pending ids from the assistant's complete call list, respecting
  pi's agent strategy and any called tool's `executionMode`: an immediate preparation error can finish before
  the next sibling even starts. An aborted run does not count calls that never started. The hook keeps an
  early result in `activeToolResults` on the original card; the canonical `message_end` replaces it without
  changing history order or persistence. The wrapper caches full completion events before slimming live
  copies, so reconnect replay always has the complete display result until the canonical message arrives. Raw
  `structuredContent` is never forwarded, and nested ends remain slim. A non-assistant `message_start` (that
  tool result, a delivered user message) goes as `{ role }` only: the loop sends it right before its
  `message_end`, and the browser builds only an assistant reply from a start, so an image read's base64 went
  out twice. `entry_appended` is omitted. A codemode update's `details.calls` keeps the newest 200,
  `omittedCalls` counting the rest.
- `createAgentEventStream()` coalesces `tool_execution_update` per `toolCallId` (latest wins,
  `TOOL_UPDATE_COALESCE_MS`) and discards that id's pending update before forwarding its `tool_execution_end`
  (`agent_end` discards all), or the tool would read as running again. Everything else goes at once, so a
  pending update can arrive after unrelated events.
- Each update holds the tool's whole partial result, for a shell command the last 50 KB of its output, of
  which a line or two is new. The page opens its stream with `?outputDeltas=1` and gets the change to the
  last output it has (`outputDelta`, `packages/session-content/src/tool-output-delta.ts`): the part of it to
  keep, then the new text. `AgentEventConnection` puts the whole output back before anyone reads the event,
  so nothing past it knows. Both ends keep one output per running call, on one stream only: a new stream
  starts whole, and an update that backpressure dropped was never noted, so the next one is told against what
  the page really has. Only a partial result of one plain text block is told as a change, and only when that
  saves half of it. A client that does not ask (another program reading the stream, a page from before an
  upgrade) gets whole updates as before.

- Match by call ID across reconnect and final history. Keep the running clock until the result arrives,
  prefer SDK duration when present and keep a stable start time in the tooltip. Avoid ticking every hidden
  card.
- Tool cards start neutral and collapse to the header only. Show a command or argv preview, prefer a nonempty
  pattern for grep and find, keep scalar arguments legible and structured ones expandable. A codemode card
  exposes its script and associated calls. Preserve error state and accessible labels. Keep an indication
  when an image cannot reach the model.
- Show prospective edits only when arguments are complete. On a result replace the preview with the applied
  diff or failure. Show outputs, images and diffs when expanded. Highlight read and write bodies with the
  file's language. Keep links to full truncated output accessible.
- [Patch rendering](../../apps/web/src/content/diff/PatchDiffView.tsx) is shared between tool results and
  Markdown. Strip only the relevant leading git prefix on each side. Treat `/dev/null` as absent. Retain
  paths for rename and creation, use a narrow layout where necessary and keep plain text for an invalid
  patch.

## Extension UI

- Session status cells and widgets follow pi event order. Replay current values and clear on wrapper
  replacement. Omit empty ANSI-only cells. Keep command cells keyboard operable, route them through the same
  submission path as typed commands and preserve any draft. `set_editor_text` updates the actual composer.
  Keep the extension API independent of browser UI.
- Respect the extension's title, prompt, options, default and cancellation semantics. Use the terminal theme
  and contrast rules for widgets and custom dialogs. A custom footer replaces status rendering and a header
  goes above the first message. Render terminal lines with preserved spaces, wide glyphs and cell-aware
  clipping. Keep a fallback on touch where hover is unavailable.

- Reverse video (SGR 7) in statuses, widgets and custom panels (`apps/web/src/chat/tools/AnsiText.tsx`). A
  terminal input draws its cursor that way: pi-tui's `Editor` and `Input` put it between fake-cursor markers,
  which pi's TUI turns into `\x1b[7m…\x1b[27m` while the terminal's own cursor is hidden
  (`resolveFakeCursors()`), and some extensions write `\x1b[7m` themselves (rpiv-ask-user-question's
  own-answer row). A page has no terminal cursor, so `resolveTuiCursorMarkers()` always resolves the markers
  that way. ansi_up drops SGR 7, which left the input with no cursor at all, so `splitReverseVideo()` cuts
  the text into runs and writes a reversed run's colours on the other plane, and `AnsiText` wraps it in
  `.ansi-reverse`, the default colours swapped. A reversed space shows, so trimming a panel line and
  `isBlankAnsiLine()` keep it. `normalizeCustomPanelLines()` drops only first and last rows that are blank by
  `isBlankAnsiLine()`: a row of painted spaces is part of the panel (the vertical padding of pi-tui's `Box`,
  an input that is only its cursor).
- OSC 8 hyperlinks in statuses, widgets and custom panels (`apps/web/src/chat/tools/AnsiText.tsx`) open in a
  new tab, like chat Markdown's links: a preview link must not navigate the page away from its session, and a
  phone has no modifier-click (#1374).

## Streaming and scroll performance

- Keep [transcript scroll](../../apps/web/src/chat/transcript/useTranscriptScroll.ts) attached to chat
  lifetime. Respect a reader who scrolls away. Preserve the prompt anchor during growth and avoid repeated
  synchronous layout reads. Memoize rows, input and minimap. Pass stable callbacks and update the active
  reply through a local streaming subscription.
- Keep loaded rows in the DOM for selection and find. Use block formatting contexts and
  [offscreen measurement](../../apps/web/src/chat/transcript/useSkipOffscreenRows.ts) to skip distant layout.
  Invalidate cached dimensions on width, font or content changes. Restore layout before jumps and selection.
  Keep the scroll position stable through expansion.
- Saved rows use entry IDs. Before confirmation keep stable keys relative to the last saved anchor. Reconcile
  each optimistic send and child block without remounting a live tool or losing its disclosure state. Never
  infer persisted identity from identical message text.
- Render long thinking as plain pre-wrapped chunks. Prefer line boundaries. Split very long lines without
  cutting surrogate pairs and preserve exact copy text. Strip terminal escapes from display copies of
  ordinary answers and thinking. Preserve structured ANSI in extension surfaces.

## Markdown, fragments and previews

[MarkdownBody](../../apps/web/src/content/markdown/MarkdownBody.tsx) shares the content pipeline with
previews. Preserve the sanitizer after parsing raw HTML. Load the HTML and math parsers on demand. Split
stable streaming blocks only where the parse stays equivalent to a full document.

- A cut goes only after a blank line, before a line at column 0 that is not a list item; never inside a code
  fence or a `$$` block, never after the first line with an HTML tag outside inline code (a `<details>` or an
  open `<b>` spans blank lines through rehype-raw). A link reference or footnote definition line outside a
  fence (`[guide]: …`, `[^1]: …`) keeps the whole reply one block, since its references may sit in any block;
  `]:` elsewhere (`if items[0]:` in code) does not, or a code-heavy reply would be parsed whole on every
  chunk. `apps/web/src/content/markdown/markdown-blocks.test.mjs` checks that every prefix of a mixed
  document parses the same split as whole; keep that test passing when changing the rules.
- For a single unindented fence, `parseFenceBlock()` can hand code directly to the renderer. Fall back to
  full parsing for math, escaped info strings, trailing text and alternate line endings. Preserve final
  blank lines. Compare every prefix against the parser, including the transition to a closed fence.
- `parseFenceBlock()` also reports `closed`: once a standalone `mermaid`, `svg` or `plantuml` fence has its
  closing line, `MarkdownBody` passes `isStreaming={false}` to that diagram block while the rest of the reply
  still streams (a `diff` or `patch` fence takes its patch view at the same point) — `mermaid` and `svg`
  preview straight away, and `plantuml` enables its "Render on plantuml.com" button (keeping its
  click-to-render consent). Regular code fences and non-final `MarkdownBlock` chunks stay
  `isStreaming={true}` so Prism stays skipped mid-stream (#433). When the reply finishes and `MarkdownBody`
  renders the whole message as one block, diagram blocks remount: `MermaidBlock` keeps a bounded module-level
  SVG cache and in-flight render map keyed on theme + source (`renderMermaidSvg()`), with
  initialize/parse/render serialized across themes, so the remounted diagram shows immediately without a
  second render, loading-box flash, or cross-theme cache poisoning.
- `onNavigateLink` (Settings › Skills) hands a document reader its local links: an anchor with `role="link"`
  and no `href`, so no click, middle-click or "Open in new tab" loads the path on the app's own URL; an empty
  (sanitized) `href` and HTML anchor destinations render as in chat. It also switches to
  `markdownDocumentRehypePlugins`, which give headings github-slugger slugs as `data-heading-anchor` (never
  an id, so two readers cannot collide), set after sanitizing and before KaTeX writes each formula's text
  twice. Chat rendering is unchanged.

### Fragments and file links

- The sanitizer's `defaultSchema` clobbers ids: every `id` in content gains the `user-content-` prefix, so
  untrusted content cannot shadow the page's own elements. GitHub does this on both sides — cmark-gfm also
  rewrites a same-document `href="#x"` to `#user-content-x` — so a hand-written pair (`<a id="s2"></a>` with
  `[S2](#s2)`, the shape of a hand-built table of contents) still lands after rendering. The schema carried
  only the id half, so every in-document anchor pair broke: the element gained the prefix and the link
  pointing at it did not.
- `rehypeMatchClobberedIds` runs after sanitizing and prefixes fragment links exactly as unconditionally as
  sanitizing prefixes ids, so an id and an href that matched before sanitizing still match afterwards.
  Footnotes need it for the same reason: `mdast-util-to-hast` generates both their sides already prefixed and
  sanitizing prefixes the id once more, so an href left as generated would strand the link behind the doubled
  prefix. A bare `#` has no fragment to pair and stays as written; a link from content to one of the page's
  own ids stays unreachable — that is the clobber protection doing its job, not this rule.
- Registered in the chat and file-preview rehype lists, so both read the same rule. The document reader
  (Settings › Skills) keeps its own list: it turns `#headings` into `data-heading-anchor` slugs and hands
  every link to `onNavigateLink` before a URL matters, so it is not given the prefix.
  `apps/web/src/content/markdown/markdown-anchors.test.mjs` pins the hand-written pair, the footnote links, a
  raw-HTML anchor's fragment, and the untouched external fragment and bare `#`.
- A click on a `#fragment` link never leaves the job to the browser (`jumpToMarkdownFragment()`, chat's
  `MarkdownBody` and the file preview): it scrolls to the matching `id` (or `a[name]`) inside the link's own
  closest `.markdown-body`, as the Skills reader does with its headings. The browser's jump searches the
  whole page, and ids repeat there: every chat message with a footnote has its own
  `user-content-user-content-fn-1`, and the preview sits beside the chat, so a click in one landed in the
  other (headless Chrome). It would also put the fragment in the app's `?session=` URL as a history entry,
  and chat links open in a new tab (`target="_blank"`), which for a fragment was a second Pi Web tab that
  never scrolled. A fragment link therefore gets no `target`; a modified click is the browser's. Headings get
  no id in chat or the preview (no slug plugin), so a link to a heading still lands nowhere, as before.

- Markdown `link`, `definition` and `image` destinations matching `^/?[A-Za-z]:/` become `file:///C:/…`
  before rehype sanitization: otherwise a drive letter is rejected as an unknown URL scheme before the in-app
  file handler sees it. Chat, user messages and file previews share this rule. Only the prefix changes;
  Unicode, spaces, percent encoding, line/column suffixes and fragments retain their existing meaning. Image
  destinations get the same rewrite (#2159): the sanitizer allows `file:` in `src`, and both URL filters keep
  an image's `file:` source (`key === "src"`), since the img renderers of `MarkdownBody` and `FileViewer`
  read it through the file API like `/abs/a.png`, with or without an in-app file handler. Raw HTML and code
  are not rewritten (a raw `<img src="file:///C:/…">` now shows through the same renderers, while
  `<img src="C:/…">` is still dropped), and the link scheme allow-list stays fixed; renderers without an
  in-app file handler still filter out `file:` links.
- A click resolves the rewritten link as any `file:///C:/…` one (`resolveLocalFileLink()`):
  `C:/reports/REPORT.md:12` opens at line 12, as does a POSIX `/home/me/a.md:12`. A `/C:/…` destination opens
  as `C:/…` too.
- A file name with a line suffix and no folder (`README.md:10`, `app.ts:42:7`, `app.ts:10-20`) reads as the
  URL scheme `README.md:`. rehype-sanitize dropped its `href` before any URL filter ran, so the link could
  not be clicked. Every pipeline's sanitizer step (`markdownSanitizePlugins`) carries it through behind a
  `file:bare-file-line:` prefix and unwraps it right after, Markdown and raw HTML alike, and only a value
  that is the bare form again is unwrapped. The URL filter then decides: `markdownUrlTransform()` keeps it
  and `resolveLocalFileLink()` opens it against the cwd (`isBareFileLineHref()`: an extension before the
  colon, only line numbers after it); the app-only filter drops it. The scheme allow-list cannot take it
  instead: rehype-sanitize compares the exact text before the first colon, here any file name.
- A URL the app-only filter refuses (`file:`, a bare file name) leaves no `href` (`markdownAppUrlTransform()`
  returns `undefined`), as a sanitizer refusal does. react-markdown's own filter writes `href=""`, a link to
  Pi Web itself that the chat's `target="_blank"` opened in a new tab.
- A link's line suffix is where the file opens (#1792), as an editor opens `file:line`:
  `resolveLocalFileLink()` returns the path and a `FileLinkTarget` — `lines` from `:42` (`:42:7`'s column is
  a place inside the line, so line 42; `:10-20` a range; one written backwards is its first line; `:0` none)
  and a PDF's `page` from `#page=N` — and every `onOpenFile` takes that target. The tab (`openFileTab()`)
  turns to Source with the scroll reset, keeping a wrap choice: line numbers name source lines, so a markdown
  or CSV file does not open in its Preview, nor a Git-changes tab in Diff. Every click remounts the viewer,
  the same lines too, so a reader who scrolled away comes back. `TextFileViewer` keeps the lines for its life
  (`useState`), centres a range that fits in its own box (`scrollToSourceLines()`, never `scrollIntoView()`,
  which also scrolls the panel's `overflow: hidden` ancestors) and marks its rows (`is-link-target`); a line
  beyond the loaded chunks loads more by itself, one past the end opens at the top. The tab drops the lines
  once the viewer reports its state (`saveFileViewerState()`), so switching tabs and back restores the
  reader's own scroll instead of jumping again.
- Local file fragments `#L42`, `#L10-L20`, and `#L10-20` produce the same `lines` target as a colon suffix,
  in chat and Markdown previews. A valid colon suffix wins when both are present. Other anchors and PDF
  `#page=N` links keep their existing behavior.
- Backslash destinations (`C:\reports\a.md`) are not rewritten and still lose their `href`. CommonMark has
  already removed a backslash before punctuation (`C:\proj\.pi` reaches the plugin as `C:\proj.pi`), so the
  path cannot be read back from the url; pi gives the model its cwd with forward slashes.

### Raw content, diagrams and copy

- Treat a leading horizontal rule as ordinary chat Markdown. Only a file preview can split valid front
  matter. User messages render HTML as entered. Preserve sanitized fragments and distinguish app navigation
  from external links.
- Show Mermaid and SVG source until the fence is complete. Keep source, preview, zoom and download actions
  separate. Render an untrusted SVG as an image, never as a live DOM subtree. Do not fetch embedded assets.
  Route valid diff and patch fences to the shared patch viewer.
- PlantUML and PUML start as source. Only send the exact nonempty source to plantuml.com after an explicit
  render action for that source. Do not carry approval over to edited input.
- Copy display math from original LaTeX, independent of rendered KaTeX. Set text direction by the browser's
  first strong character for each prose block and the composer. Keep code and paths readable. Handle
  unavailable or refused clipboard writes through
  [the shared helper](../../apps/web/src/platform/clipboard.ts). Never report a failed copy as successful.
- Preserve the SDK's exported HTML from `/api/sessions/[id]/export`. Run the SDK helper on the server,
  separate from chat rendering.

## Verification

Run the affected chat, [shared content](../../packages/session-content/src/) and stream tests. In Chrome
exercise rapid IME input, opening a long transcript at a search hit, an interrupted parallel tool batch, a
malformed fence, mixed text directions, copy refusal and a phone-width history jump. Check
[performance and E2E instructions](../../tests/README.md) before measuring.
