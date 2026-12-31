# CI and browser regression tests

Adapted from @Nuctori's CI/E2E proposal in #617 and #599. The performance
scanner, reverse reader, sidebar changes, and timing benchmarks are not included.

With Git and Google Chrome installed, run the suite in its own checkout.

```sh
npm ci
npm run build
export PI_WEB_DESKTOP_E2E_BROWSER_CHANNEL=chrome
npm run test:e2e
```

The script starts the compiled CLI on a free loopback port and stops it
when the checks finish. All fixtures are created before
startup in a temporary `PI_CODING_AGENT_DIR` and removed on completion.
No model credentials or existing Pi sessions are needed: the agent dir's
`models.json` gives one model that is never called, so fresh composers show
as they do for a user with a model rather than the provider list. Git is required for
the linked-worktree fixture.

CI runs lint, type checking, and unit tests in one job. A separate job builds
the application in a clean checkout and runs the same browser tests.
`E2E_SERVER_MODE=dev`, `start` and `cli` all launch the compiled package
with `bin/pi-web.js --no-open`. Set `E2E_SERVER_DIR` to use an installed
package instead of the current checkout.

## Compare launchers

Every run creates a fresh home and agent directory with the same synthetic
sessions, linked worktree, models and extensions. Keep the test checkout
fixed. Change only the target. The runner launches and stops the selected
server and writes its output to `test-results/e2e/server.log`.

```sh
# Already built production checkout, automatic free loopback port
E2E_SERVER_DIR=/tmp/baseline E2E_SERVER_MODE=start npm run test:e2e

# Already built candidate, specific unused loopback address
E2E_SERVER_DIR=/tmp/candidate E2E_SERVER_MODE=start \
  E2E_BASE_URL=http://127.0.0.1:38627 npm run test:e2e

# Installed npm package, through its own launcher with --no-open
E2E_SERVER_DIR=/tmp/install/node_modules/@littlecabbage/pi-web-desktop \
  E2E_SERVER_MODE=cli npm run test:e2e
```

For a different server, set `E2E_BASE_URL=http://127.0.0.1:38627` alone.
The runner prints `E2E_FIXTURES=` followed by a JSON environment map.
Pass those variables to the external server and start it on the selected
address within 120 seconds. Its owner must stop it after the run. The runner
only removes its own temporary data. It refuses occupied ports before making
a request and checks the session catalog and the long session’s unique project
path before any write. These tests create, edit and delete data.

Coverage:

- Browser migration between two profiles exports no login state. When only one
  draft fits, the settings page warns about capacity. Retrying the same file
  after clearing that draft imports only the pending one.
- A 5,000-message session opens with exactly the last 50 entries, bounded
  detail/context responses, and no browser errors.
- Desktop and mobile scrolling load two consecutive older pages. Each response
  has the expected IDs, no gaps or duplicates, and the messages appear once in
  the chat. A small session checks pagination through the root.
- A desktop browser switches branches twice and checks both the navigation
  response and the rendered entries. A pending history read on the long
  session cannot insert rows from another branch.
- Markdown, code blocks, and real tool-call/tool-result blocks render.
- Chat width and font size persist, existing drafts resize, and short settings
  panels keep every language option reachable on desktop and mobile.
- Interface/chat and monospace font lists and weights apply live, survive
  refresh, sync between tabs and reset independently without changing width or
  font size. Headings and Markdown emphasis retain their weights.
- On a desktop the sidebar shows the files below the sessions; Settings ›
  General › File browser brings back the Sessions | Files tabs and returns,
  without remounting the file tree (its file search keeps its query).
- The Files height and both panel widths survive a reload independently in
  each browser tab. A fresh tab starts with the last sizes the user chose.
- Tab and Shift+Tab go through the buttons a sidebar row shows on hover or
  keyboard focus (a project header's, a session's) and skip the file rows'; a
  mouse click leaves them hidden.
- The saved layout is in the first frame that shows the sidebar: the list's
  mode, the folded files, the sidebar's width, the panel with its terminal
  (`sidebar.mjs`, 1400px).
- Unknown sessions and paths outside the fixture project are rejected.
- Settings › Appearance & theme (`themes.mjs`, a desktop and two phone
  widths, each in its own context): each mode and family applies its palette, class and
  `color-scheme`, is stored, and its name fits its swatch. The desktop run also
  checks each palette's text contrast (WCAG AA), a reload keeping the choice,
  System following the browser's scheme, and the arrow keys.
- Sidebar sessions open in browser tabs (`session-navigation.mjs`, desktop
  Chromium, one context so tabs share storage): a plain click and Enter
  select in place without a page load; Ctrl+click, middle-click and the row
  menu's Open in new tab (right-click, ⋯, T; just before Delete) open the clicked row's session in
  a new tab while the original keeps its own; Copy session ID (right-click)
  copies the clicked row's id and opens nothing; both tabs keep their session
  through reloads; pinned and archived rows link the same way; nothing
  creates, copies or prompts a session; a missing session's link selects none
  in a fresh profile; a keyboard Fork puts focus on the copy row's link.
- Project groups offer Open in new tab (`project-navigation.mjs`, desktop
  and mobile Chromium): the current linked worktree, another project's root,
  and a pinned project without sessions open as fresh composers. Reload keeps
  that destination, not a remembered session. The original tab keeps its
  session, directory, draft, files and group expansion; + still opens in the
  same tab, and no session is created, copied, prompted or stopped. An
  unavailable directory shows the validation error instead of another session.
- The model picker, with a synthetic catalog: on a phone, a simulated keyboard
  (visual viewport shrink, pan, a late height with no event) keeps the same
  filter focused and the list in the visible viewport, sideways pan included.
  Native phone keyboards and iOS auto-zoom still need real-device verification.
- Settings › Models drags a custom provider's models within it (never into
  another provider) and moves them with Alt+↑/↓, keeps the moved row focused,
  keeps the selected model open and its row mounted while it is edited, sorts
  shown names once with A–Z, appends later additions, and saves only the changed array order
  while preserving rename tracking (`model-order.mjs`, desktop and phone widths,
  mocked config routes).
- `/compact` leaves the composer focused and accepts the next draft while its
  POST is pending, on desktop and phone widths. The compaction response is mocked;
  no model is called (`composer-focus.mjs`).
- Text typed at full speed reaches the composer with no character lost
  (`composer-focus.mjs`).
- PageUp and PageDown in the composer scroll the transcript, keep the caret, and
  stay with a draft taller than its box (`composer-focus.mjs`).
- A local extension checks dialog keyboard navigation, Esc cancellation,
  collapse/expand draft preservation, countdown display, server-side expiry,
  and that `setEditorText` replaces the composer's draft while `pasteToEditor`
  inserts at the caret.
- A session whose folder is gone shows the "Project folder not found" banner
  with Fork into another folder…; the directory picker's choice forks it there
  (pi 1.5.2's Fork), the copy opens with the refused prompt still in its
  composer, and the source stays (`missing-cwd-fork.mjs`, 1280 and 390px). A
  chat in a removed worktree, whose models load from its repository, shows the
  banner too, before any prompt.
- A new session never starts in a folder the sidebar knows is gone
  (`missing-cwd-new-session.mjs`, 1280 and 390px): from a removed
  `<repo>-worktrees/` worktree's session, New starts in the repository at
  once; from a removed plain project folder's session, New (its tooltip says
  the folder is gone), the project's "+" and Ctrl+Alt+N open "Select
  directory". Cancel keeps the session selected and gives focus back; the
  chosen folder gets the fresh composer. Another project's "+" and New in a
  folder that exists start at once. No session is created.
- The production assistant header keeps its height and numeric columns when streaming metrics appear, update and disappear. Static component renders cover digit boundaries with proportional and monospace fonts, without a live model. Run this check alone with `node e2e/streaming-metrics.mjs` (1280, 390 and 320px).
- The selected-text popover (`quote-selection.mjs`, 1280px): it opens for a drag
  from the transcript released in the margin, over the composer or outside the
  window, quotes only the transcript's text, closes on a click on the selected
  text, and stays closed after Escape on a click elsewhere. In a file's
  Markdown preview (beside the chat, expanded and at 390px) the quote names the
  file and the caret lands after it in the composer.
- Android's Back in a browser that never passes it to a `CloseWatcher`
  (`back-button.mjs`, 390px with Opera's user agent): one Back each closes the
  file panel, a menu sheet, the drawer, Settings' levels and the diagram
  viewer; Forward opens nothing; a session picked in the drawer keeps its
  address through a reload; with nothing open, Back leaves the page.

Model prompts, live model streaming, and agent execution are outside this suite.
Failures save a screenshot, Playwright trace, and server log under
`test-results/e2e/`; CI uploads that directory. Open a trace with
`npx playwright show-trace test-results/e2e/trace.zip`.

## Active session lifecycle

Run this separate check with Google Chrome and Bash installed. Point it at a
production build or an installed package containing `bin/pi-web.js` and
its compiled assets. It launches that CLI on a free loopback port with a temporary
home, two synthetic sessions and a local pi extension. No model is needed.

```sh
E2E_SERVER_DIR=/tmp/install/node_modules/@littlecabbage/pi-web-desktop \
  node e2e/session-lifecycle.mjs
```

The script answers and cancels a `session_start` choice, reloads the page
while a shell command is blocked, then releases it and reopens the transcript.
It checks the execution count, saved output and rendered result, then stops
a second command. A native Chrome tab stays hidden for two real renewal ticks
so that the 45-second idle deadline passes. The extension records how often
each session starts. Allow about 70 seconds and inspect the screenshots and
server log under `test-results/p1-2/demo/run-*/`.

## File access and concurrent edits

Use Git and Google Chrome with a production build or an installed CLI.
Point `E2E_SERVER_DIR` at the directory containing `bin/pi-web.js` and
its compiled assets.

```sh
E2E_SERVER_DIR=/tmp/install/node_modules/@littlecabbage/pi-web-desktop \
  node e2e/file-access.mjs
```

Chrome selects a temporary project and uses the composer's `@../other/`
completion menu. The test checks that the suggested name is visible and a
direct content request returns 403. It creates a linked checkout from the
file panel, opens `记录 [1].txt` there and edits a draft. A second process
uses the installation's pi write tool to change that file. The test holds
background rereads until the editor sees the Save response, so that a
fast watch update cannot disable Save before the real 409. Both the
draft and pi's write must survive. Logs and screenshots are under
`test-results/p1-3/demo/run-*/`. No provider is contacted.

For Git API timings, pass two independent production package directories.
The script creates a single temporary linked checkout of 6,002 tracked
files. Each server gets one warmup per operation. It then alternates
30 requests per server for status and 30 for a single-file diff, timing
through JSON parsing. It checks every response against the fixture and
the first result. Any failure or a p95 increase over the larger of 20 ms
and 10% sets a nonzero exit status.

```sh
node tests/performance/git-files.mjs "$BASE" "$CANDIDATE" > git-files.json
```

## Session search and concurrent sidebar edits

Point `E2E_SERVER_DIR` at the installed package containing `bin/pi-web.js`
and its compiled assets. The test uses Google Chrome, a temporary agent
directory, two synthetic sessions and a local model entry. No prompt is sent.

```sh
E2E_SERVER_DIR=/tmp/install/node_modules/@littlecabbage/pi-web-desktop \
  node e2e/session-catalog.mjs
```

After the first search, a second process uses the installed pi SDK to
append a matching message to the older session. The test forces a catalog
refresh and searches from the sidebar. It checks the result order, session
and entry IDs, text block and navigation to the new message.

Two tabs then use the row menus to pin a session and rename the project.
Both POST requests wait until both tabs have submitted their edits. The
test releases them together and checks for two consecutive revisions.
After the CLI exits, the test deletes only the temporary index and starts
the CLI again with a fresh Chrome profile. It verifies that the index
rebuilds, the hits and sidebar state survive, and the session files still
match the expected bytes. Screenshots and logs are in
`test-results/p1-4/demo/run-*/`.
