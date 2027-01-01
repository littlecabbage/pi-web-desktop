# Mobile and browser behavior

`core/src/terminal/manager.ts` owns PTY leases, replay, resize, and cleanup.
`apps/server/src/services/terminal/terminal-manager.ts` chooses the shell and loads node-pty on first use.
`core/src/events/web-push.ts` handles delivery preferences and expired subscriptions.
`apps/server/src/services/notifications/web-push.ts` supplies storage, translations, and the web-push
transport. The global HTTP dispatcher reads settings in `core/src/config/http-settings.ts`.

## Mobile software keyboard

Use [viewport height](../../apps/web/src/hooks/useViewportHeight.ts) for fixed footers, keyboard-aware menus
and the composer queue. Verify Android layout resize, iOS visual viewport changes, pinch zoom and landscape
separately.

- While an editor has focus and the visual viewport is more than `KEYBOARD_MIN_HEIGHT_PX` (60px) shorter than
  `innerHeight / scale`, the hook writes `visualViewport.height` to `--app-viewport-height`; smaller shrinks
  are Safari toolbars. Always compare against that zoom-corrected height, or iOS auto-zoom and pinch zoom
  leave the composer behind the keyboard.
- Android Chrome can shrink the layout viewport with the keyboard as well: on Android 16 / Chrome 133,
  `innerHeight` and `visualViewport.height` both changed from 783px to 471px at 100%. In that case `100dvh`
  already keeps the composer visible and the hook need not set `data-keyboard-open`. Native keyboard checks
  must assert the actual IME state and editor geometry, not require that attribute on every browser.
- WebKit settles the shrunken height only after the keyboard animation, often without another `resize`
  (bugs.webkit.org 265578), and an IME candidate bar resizes the keyboard with no viewport event at all. So
  every trigger, composition/input/keyup events on a focused editor included, starts one non-restarting chain
  of re-reads (`SETTLE_DELAYS_MS`). The chain settles the height, and it may put an unzoomed page shift back
  (`window.scrollTo(0, 0)` only while `visualViewport.scale` is 1). It must never move a zoomed page: a
  pinch-zoomed page is the browser's to pan.
- The root keeps the document's scroll lock at 100%: `html, body` have `overflow: hidden` and
  `overscroll-behavior: none`, so a pane boundary cannot move the app shell or start pull-to-refresh or a
  swipe navigation, and the hook puts a shifted unzoomed page back. Only a zoomed-in page
  (`visualViewport.scale > 1`) gets `html[data-zoomed]`, which returns `html, body` to `overflow: visible`
  and `overscroll-behavior: auto` (#2006): with the lock, macOS Safari's trackpad could not pan a
  pinch-zoomed page at all. Chromium, Android Chrome and iOS Safari pan it either way, so no automated check
  covers the release; check it on macOS Safari.
- The same check sets `<html data-keyboard-open>`. Under
  `(max-width: 640px), (pointer: coarse) and (max-height: 500px)` (phone landscape included; tablets keep
  their controls) CSS hides `.chat-input-controls` (within 640px Stop is in the composer's run row and stays;
  a landscape phone, wider, keeps Stop in this row and loses it with the keyboard up),
  `.extension-status-shelf` and a fresh composer's project bar (`.new-session-context`, its own rule: tapping
  it would close the keyboard anyway) and drops the bottom safe-area padding the keyboard covers.
  `MobilePwaLayout.test.mjs` asserts each targeted class exists on its component, so a rename cannot leave a
  rule silently dead.
- The mobile model picker opens in a portal. The keyboard rule checks the trigger's `aria-expanded` state to
  keep its row visible for focus return (#1271). The dialog uses `--visual-viewport-inset` to stay inside the
  visible area during keyboard resize and zoom. See
  [models.md](models.md#model-selector-and-the-mobile-keyboard).
- Anything fixed to the bottom of a phone screen sits inside `--app-viewport-height`, never at `bottom: 0`:
  iOS keeps the layout viewport, and with it `bottom: 0`, under the keyboard. The drawer and the right panel
  use `top: 0` with that height; the sidebar's bottom sheet (`.sidebar-sheet-layer` in
  `apps/web/src/workspace/sidebar/sidebar-menu.css`) is a layer of that height with the sheet at its bottom,
  and drops its safe-area padding under `html[data-keyboard-open]`.
- The composer's queued steer/follow-up rows scroll in their own box, `min(180px, 25%)` of
  `--app-viewport-height` (plain `dvh` misses a keyboard that shrinks only the visual viewport), with the
  count and Recall above it (#1428). The composer sits outside the scrolling transcript, so an unbounded list
  pushed the input and its buttons below the screen with no way to scroll them back. The composer's wrapper,
  fieldset and inner column are flex columns that may shrink (`min-height: 0`), so in a window too short even
  for that cap the queue box gives way down to its header and one row (`minHeight: 72`) before the input and
  buttons leave the screen; the 200px draft cap is unchanged.

## Paste and dictation

- Dictation tools (CosyVoice) write the transcript to the clipboard, post Cmd+V and restore the old clipboard
  soon after. When that write lands during the `paste` event, Chrome checks the clipboard again before
  inserting and drops its own insertion: `beforeinput insertFromPaste` with `data: null`, no `input` (#1513).
  The native paste stays in charge; `pasteIntoComposer()` (ChatInput's `handlePaste`) remembers the event's
  text and selection, `handleInput` clears that, and a `setTimeout(0)` inserts the text with
  `replaceTextareaRange()` only when no `input` came and the event was not prevented. Never take over every
  plain-text paste: Chrome's `execCommand("insertText")` takes seconds on a few thousand lines (4,000 lines:
  13.6 s against 28 ms native).
- A paste carrying files is taken over: images go to `processImageFiles()`, other files to `onAttachFiles()`
  (the attach button's path, below in files-and-access), and its clipboard text (often the file name) is not
  inserted. Without `onAttachFiles` other files are ignored; `compact` takes neither. Chrome on Windows hands
  files copied in Explorer over as `File` items.

## Terminal lifetime

- Use [the server's shell selection](../../apps/server/src/services/terminal/terminal-manager.ts). On Windows
  prefer PowerShell 7, then Windows PowerShell, then `ComSpec` or cmd. Keep it interactive without the tool's
  command arguments. On other systems use a login shell from `SHELL`, falling back to `/bin/sh`. Do not
  accept an arbitrary shell field on the HTTP request.
- A missing cwd returns the typed `cwd-missing` response. Preserve other errors. Reconnect by tab ID to the
  original PTY and shell. Assign the lowest unused folder-local number to a new tab, preserve it across
  restart and session storage recovery and never renumber neighbors. Toggling dock position or visibility
  must not reopen the PTY.
- Reuse the first terminal in the current chat folder when appropriate. Keep the mobile full-screen controls.
  Check [terminal use](../terminal.md) for the public behavior.

- A page's terminals share one event stream (`apps/web/src/workspace/terminal/terminal-stream.ts`,
  `GET /api/terminal/events?t=<id>:<offset>`), hidden ones too: over HTTP/1.1 a browser allows six
  connections per host, and one stream per terminal held up every other request (#2323). Opening or closing a
  terminal reopens it with each terminal's offset, and the server replays from there; a terminal already
  attached is not told it reconnected, so a question a program asks in that gap is still answered. A closing
  tab leaves the stream before its `DELETE`.

### Input and touch

- Place extra keys in their own grid row on touch portrait layouts. Let xterm refit above them. Route key
  sequences through `terminal.input(sequence, true)` so connection checks and modifiers apply. Keep PASTE
  available only where the browser supports it. An extension custom panel can share navigation keys without
  automatically opening the soft keyboard.
- Keep xterm's `screenReaderMode` off for the IME regression in
  [TerminalPanel tests](../../apps/web/src/workspace/terminal/TerminalPanel.test.mjs). Check committed
  Chinese punctuation separately from composition text. Avoid inserting the same paste in both xterm and its
  hidden textarea.

- iOS opens its edit menu (Paste) on a press-and-hold only over selectable text or an editable text box.
  xterm 6.0's output is `user-select: none`; its hidden text box is one cell at the cursor, `opacity: 0`
  (WebKit suppresses the edit menu of a transparent text box) and inherits `user-select: none`; and xterm's
  desktop answer, moving the text box under the pointer on `contextmenu`, never runs, since iOS fires no
  `contextmenu` for a touch. xterm.js issue 3727 and its open pull request 5961 fix it inside xterm; when
  that ships, drop this.
- Where any pointer is coarse, `attachTouchPaste()` marks `.xterm` with `touch-paste`: the text box is drawn
  with transparent text, caret and background at `opacity: 1`, and is selectable with the touch callout. Each
  one-finger `touchstart` (capture, passive) moves it, 44px square, under the finger through
  `--touch-paste-x/y` and `touch-paste-held`, whose `!important` rules beat the inline position xterm sets at
  every cursor move. A touch keeps the target it started on, so a drag's events still go to the output; only
  the hold's menu and a tap's mouse events find the text box. Typing, composing, a paste (after its event) or
  a blur lets it go back to the cursor.
- `keepPasteOutOfTextarea()` cancels the browser's own insertion of a text paste into the hidden text box,
  everywhere. xterm sends the text from the `paste` event and leaves the insertion to happen too, so a pasted
  password stayed in the DOM until the next key.
- `tests/e2e/terminal.mjs`'s `touch-paste` part checks both in Chromium with touch emulation: the PASTE key,
  the text box under a touch (with the paste event the menu would send), and a drag's target. Whether iOS
  then shows the menu can be seen only on an iPhone. A touch beside the cursor goes to the text box there
  even without this: the browser's touch adjustment picks a nearby editable element.

### Appearance

Keep `pi-web:terminal-theme` independent of application theme, default dark. Apply storage events to every
open terminal. Update the live xterm theme and font without replacing the shell or scrollback.
`terminalFontSize` follows chat size minus one pixel. Refit and send the new PTY dimensions on font and panel
size changes.

## Sidebar and panel ownership

- [Panel layout](../../apps/web/src/app/layout/usePanelLayout.ts) owns breakpoints. Start with the phone
  drawer closed and close on entry to that breakpoint. Keep `sidebar=collapsed` in the address only when
  applicable, retaining session, cwd, theme and other parameters. Show the chat title in the desktop bar with
  a hidden sidebar.
- Delay hidden-panel optimizations until the close transition completes. Preserve mounted state, scroll and
  focus. Stop hidden tree work without suspending the visible desktop file rail. Follow
  [sidebar rules](session-sidebar.md) for mobile tab and file navigation.
- Preserve split document state as focus moves between chat and viewer. Use the existing workspace segment
  controls, outer spacing and radius. Measure toolbar space rather than screen width before collapsing
  labels.
- Android Back dismisses the topmost overlay first. Use a browser-history fallback where `CloseWatcher`
  exists but cannot receive Back. Preserve unrelated history state and a draft when closing is refused.
  Exercise [back-button regressions](../../tests/e2e/back-button.mjs).
- A single top bar panel is active. Check the composed event path for outside presses. Keep Debug open on
  outside clicks. A click in another frame does not reach the page. Escape dismisses the innermost handler
  first. Restore focus only when appropriate for the dismissal.
- Animate from the trigger side with `translate` and `scale` so positioning transforms survive. Suppress
  transitions for a theme switch and honor reduced motion. Keep navigation possible with animations disabled.

## Global shortcuts

- Ctrl+Alt+N starts a new session where the sidebar's header "+" would
  (`SessionSidebarControl.startNewSession()`, true also when it opens the folder picker for a gone folder,
  session-sidebar.md; the active cwd only while the sidebar has none); `isNewSessionShortcut()` is the one
  place that decides. That button's tooltip names the shortcut (`NEW_SESSION_SHORTCUT`), the only place the
  page mentions it (#2341). The letter (`event.key`) matches, so the shortcut follows the layout. The
  physical key (`code === "KeyN"`) matches only when `key === "Dead"`: macOS treats Option as a
  character-input modifier, so `Option+N` is a dead key (`˜`) in the U.S., ABC and British layouts and Chrome
  reports `key === "Dead"` with `ctrlKey`/`altKey` intact, which a letter-only match never fired on (#1335).
  Never match `code` alone: Windows reports AltGr as Ctrl+Alt, and where AltGr+N types a character (Polish
  `ń`) that keydown is the user's text, which `preventDefault()` would swallow.
- The key that stops the run is pi's own `app.interrupt` (`~/.pi/agent/keybindings.json`, Esc by default;
  #2280), so a person who moved it in the CLI, or bound it to nothing, has the same here with no setting of
  ours. `isInterruptKey()` (`packages/contracts/src/interrupt-key.ts`) answers for the global shortcut and
  the composer; the page reads the binding once (`GET /api/keybindings`,
  `runtime/pi/src/tools/pi-keybindings.ts`), so a change shows after a reload of the page. A binding that
  types or edits (`x`, `enter`) is ignored, and Ctrl/Cmd+C copies while text is selected. The other actions
  of that file are not followed: most name terminal keys a browser keeps for itself. "Esc" below is that key;
  the Esc that closes a menu, a dialog or Settings is always Escape.
- Esc stops the running agent unless the event is already `defaultPrevented` (a nearer Settings, menu or
  viewer closed on it) or the focus is a `TEXTAREA`/`INPUT`, which ChatInput owns. Neither stops it while an
  extension dialog, panel or claimed web card waits on the person (`extensionUiWaiting` in `ChatWindow`: no
  abort handler is registered, and ChatInput's Esc skips `onAbort`; ChatInput's menus follow
  `extensionUiOpen`, which leaves out a waiting card): pi's TUI gives that UI the keys, so Esc is its own (a
  dialog's cancel, a game's quit) and never reaches the editor's interrupt. An Esc meant for something else
  must not end a `custom()` the agent's turns run beside; Stop still stops, and Esc inside the UI still
  reaches it. A command's web card placed in the right panel (tic-tac-toe, [web-plugins.md](web-plugins.md))
  does not wait on the person: the composer is the editor beside it, so Esc there stops the agent's turn, and
  Stop leaves the card open. `tests/e2e/extension-dialog.mjs` checks both Escs against an open panel. See
  [mcp-settings.md](mcp-settings.md) for the Escape stacking that depends on this.

## Loading panels

Use a local Suspense boundary for Settings, the file viewer, terminal and Debug. A missing chunk must leave
the chat usable. [Page loading](../../apps/web/src/app/page-part.ts) checks the page with HEAD, retries the
import and waits during service outages. A redirect counts as a response. Guard against reload loops within
30 seconds. Preserve the leave prompt for unsaved edits. Keep optional syntax, math, diagrams and locale
fallbacks local.

## Startup and process lifetime

Follow [CLI and desktop ownership](../architecture/cli-desktop.md) for data and reuse. Verify the home page
and launcher identity before publishing readiness, even if the port responds.

- `bin/pi-web.js` checks the Node version before loading the built CLI. The child service reports its PID,
  address and actual port after listening, including when given `--port 0`. The launcher verifies those
  fields against the child it started. A response from some other process on the requested port must never
  establish ownership.
- `home()` checks `GET /` before publishing an instance record or opening a browser. A redirect, a timeout
  (30 s), or a response without status 200 and an HTML document fails readiness. Reuse checks the home page
  too. `--no-open` suppresses browser launch.
- `apps/desktop/bootstrap.cjs` listens for `pi-web-desktop-ready`, verifies the launcher record and listener
  ownership, and checks the home page. It reports the verified port and startup token to Tauri. A desktop
  window can join an existing service on a different port.

- Keep the CLI bind decision in `bin/pi-web-options.js`. The old `PI_WEB_HOSTNAME` may supply a loopback
  address only. Fall back to `127.0.0.1` and warn for a legacy network address, even if the old password is
  absent. A deliberate network bind requires `PI_WEB_DESKTOP_HOSTNAME` or an explicit `--hostname`. The web
  service has no built-in sign-in.
- `apps/cli/src/instance.ts` coordinates one owner per agent directory. To reuse an instance, check the live
  launcher through its local socket or named pipe, then compare host, version, configuration and explicit CLI
  port. An incompatible instance reports its URL and leaves the current service alone. Use a separate
  `PI_CODING_AGENT_DIR` for an independent instance.
- For an occupied fixed port, report the conflict and preserve the user's choice. Web storage belongs to the
  origin, so a silent change of port can hide a draft. Restoring the original hostname and port makes the
  browser's saved data visible again.
- The owner forwards termination to its server child. `PI_WEB_DESKTOP_LAUNCHER_IPC=1` enables
  `exitWithLauncher()` from `apps/server/src/services/server-services.ts`. If the launcher dies, IPC
  disconnect sends SIGTERM and a 5 s deadline caps cleanup. The marker is cleared before starting tools. A
  launcher that joined another instance must never terminate that service when its own window closes.
- Keep `windowsHide` on the child process (#2079). Otherwise a launcher without a console can open a visible
  server console, and closing it kills the service.
- Keep `ignoreClosedOutput()` on both sides. A GUI manager or terminal can close its output pipe, leaving
  stdout or stderr writes to fail with EPIPE or EIO.
- `status`, `open` and `stop` use verified instance records. To stop a desktop-owned service, quit the
  desktop app. Never kill a PID based on a stale record or a port probe alone. Only the owning launcher
  signals its own service child.

## Completion sound

- Reuse the [audio context](../../apps/web/src/platform/useAudio.ts) for `pi-sound-enabled`. Prepare after
  load when enabled and unlock from a user gesture. Suspend while idle to release the output device. Do not
  close and recreate outside a gesture on WebKit. A deferred resume on a locked phone must not play stale
  completions on unlock.
- Coordinate a single chime per browser on a best-effort basis, including background tabs. Handle blocked
  storage. Favicon counts remain per page. Only real completions warrant a sound. Keep abort silent and
  classify an error using the final response.

## Notification delivery

- One completion, one alert (#1515). A hidden or unfocused page announces the run itself from its stream
  (`handleAgentEnd()`, through the service worker registration), and the server pushes the same completion to
  every subscription regardless of pages (`notifySessionComplete()`), a few hundred ms later. Both name the
  session as its sidebar row does (`sessionNotificationTitle()` in
  `packages/session-content/src/session-fork-name.ts`: the name, else the first user message with text on one
  line, a skill as its command, cut to the row's 50 code points), "Session complete" only with neither, since
  most sessions are never named and several notifications must be told apart; the push reads it from the live
  session (`runtimeNotificationTitle()` in `apps/server/src/services/agent/rpc-manager.ts`). Both use the tag
  `pi-session-complete:<id>` with `renotify: true` (#701, so a later task re-alerts over an old notification
  still in the tray), so the push replaced the page's notification and alerted twice. Each notification
  carries `data.shownAt`; the service worker shows every push (iOS revokes a subscription whose push shows
  nothing, #728) but with `renotify: false` when a same-tag notification is under `RECENT_NOTIFICATION_MS`
  (10 s) old. A push later than that still alerts twice.
- A run parked on a question is pushed (`scheduleAwaitingInputPush()` in
  `runtime/pi/src/sessions/agent-session-wrapper.ts`, `notifySessionWaiting()`), kept narrow so extension
  dialogs do not become noise. Only a main session's agent run (`isStreaming`; a command's own dialog is
  answered by the person who just typed it, also one typed mid-run: pi runs it at once, so
  `CommandPromptScope.duringRun` tells it from the run's, while a run the command starts from idle counts;
  side chats and subagents use `suppressCompletionNotifications`), only a dialog pi's program status reports
  as blocked on the person (select / confirm / input / editor, and a `custom()` only when the extension
  passes `blocked`: `ExtensionUiHost.blockedMessage()`; the sidebar's amber dot still counts every open
  custom UI), never one with a `timeout` (it answers itself and the run goes on), and only when still
  unanswered after `AWAITING_INPUT_PUSH_DELAY_MS` (20 s), once per request id: a custom UI re-sends its
  request on every render. The title is the session's, as a completion's, the body the first line of the
  dialog's title or of `blocked.message`, as pi reports it. The tag is `pi-extension-ui:<request id>`, the
  page's own attention notification's (`handleAttentionNeeded()`), and the payload's `renotify: false` has
  the service worker replace a notification with that tag quietly however old it is, since the tag names one
  question.
- Notification switches (#2165, Settings › General › Notifications): a master switch and two kinds, Turn
  completion (`handleAgentEnd()`, `notifySessionComplete()`) and Needs input (`handleAttentionNeeded()`,
  `notifySessionWaiting()`), all on by default, kept per browser like the sound
  (`apps/web/src/platform/useNotificationPreferences.ts`, keys in
  `apps/web/src/platform/notification-preferences.ts`). Page notifications check `notificationAllowed()` in
  `deliverSessionNotification()`, before any permission prompt; the favicon badge is not a notification and
  stays. Push is filtered on the server, never in `public/sw.js` (it must show every push, #728): the
  subscribe POST carries `turnComplete` / `needsInput`, the record keeps them (a record without them gets
  both) and `sendAll()` skips a subscription that turned the kind off.
  `apps/web/src/app/notifications/useNotificationSettings.ts` follows the switches in every tab: a kind
  changed re-sends the subscription (`setupPushSubscription()` sends a changed request again, the server
  upserts by endpoint); the master off sends `DELETE /api/push/subscribe` and unsubscribes in the browser
  (`removePushSubscription()`), on every load while it stays off; back on re-subscribes when permission is
  already granted, without prompting. Register is disabled while it is off.
- Only a run owes the "Task finished" push: the wrapper marks one at `agent_start`
  (`agentRunNeedsCompletion`), never when pi accepts a prompt. pi accepts an extension command it ran (and
  input an extension swallowed) as `handled` with no run, and reports a command that calls
  `pi.sendUserMessage()` handled before that run starts, so marking at acceptance pushed for every `command:`
  button and twice for a command that starts a run (#1345).
- A main session's run that ends while one of its subagents can still report back announces nothing: no push,
  no chime, no browser notification, no unread dot (#1434). Each background report starts a run in the parent
  (`notifyParent()`, `triggerTurn`), and the run after the last one is the end of the task. The one test is
  `hasUnsettledSubagentRun()` (`apps/server/src/services/agent/subagent-runtime.ts`), the lease's
  `subagentsActive`: the wrapper skips the push, marks that run's `agent_settled` and `prompt_done`
  `subagentsActive: true` (`onAgentEnd({ subagentsActive })` then plays and shows nothing), and
  `/api/agent/running` lists those sessions as `subagentsActiveSessionIds`, which the sidebar counts with the
  running ones, so a session completes when it leaves both, even if no poll saw its last run. A parent
  notification stops counting once the turn it triggers has started (pi sets the run active before its first
  await, and `sendCustomMessage()` resolves only after that turn settled), or else the turn's own end would
  still find it pending; one whose result the parent already collected with `get_subagent_result` does not
  count, since it is dropped without a turn. A report that cannot be delivered starts no run, so nothing is
  announced for it. A grandchild still running under a subagent that already reported does not hold the main
  session back: the main session never hears from it. A run leaves the run map in `finally`
  (`dropSubagentRun()`), and the queue reports `queued` before an item joins it, so a status write that
  throws (a full disk) cannot leave a run there that holds its parent's completion until a restart. Known
  limit: when an extension's async `agent_settled` handler outlasts the 200 ms parent poll, pi only queues
  the report's turn (`_deferredSettledActions`), the parent is not running yet, the pending entry goes when
  `sendCustomMessage()` returns, and that family is announced twice, as before this rule.

## Verification

Use [Chrome E2E](../../tests/e2e/README.md) with isolated profiles. Verify actual device IME, browser Back,
touch selection and audio behavior separately from desktop emulation. Exercise multiple terminals over
HTTP/1.1 and one run visible in two tabs.
