# Session sidebar

[Catalog](../../apps/web/src/sessions/catalog/useSessionCatalog.ts) loads the summary, details, running,
awaiting-input and subagent sets. Reload on a new list version. Share the results with the sidebar,
navigation and optional [Home](../../components/home/web/DESIGN.zh-CN.md). Drop unread markers only when the
corresponding sessions are known to be gone or hidden. Keep polling sets stable for identical IDs. Hidden
lists must not measure, animate or prefetch rows.

## Search and initial selection

A tab with nothing to open (no `?session=`, `?cwd=` or remembered session) starts in the project of the
newest session (`initialProjectRoot()`, `apps/web/src/workspace/projects/project-groups.ts`), but not from a
summary that still has `detailsPending` rows: their time is the file's mtime, and just opening a session
writes to its file, so the next new tab landed on that project, a deleted folder's red banner included. Such
a tab asks for the details as soon as the summary lands (`detailsAtOnce`; the 750 ms delay is there to let a
selected chat load first) and picks from the summary only if they fail or take over a second
(`detailsSettled`).

[Search](../../core/src/sessions/search.ts) matches every whitespace-separated term in any order across user
and assistant messages. Include full-width whitespace. Double quotes open phrases only at term start. Read an
open quote to the end and treat an empty parse literally. Escape each term separately so punctuation in `C++`
and `JSON.parse` survives. Show the first term's first hit. Test title-only matches separately.

`truncated` (the "Search limit reached" line) means a session was left out or read in part: 30 results,
`TIME_BUDGET_MS` (10 s, which only a cold cache comes near: the first search after a start, #2178), a file
over `MAX_FILE_BYTES`, or an unreadable one. There is no limit on the number of sessions. Past the newest
`ALWAYS_SEARCHED` (500) the cache is the limit: the first session it has no room for ends the search, since
that one and all older ones would be read from disk again on every keystroke.

Text is cached per session (`SessionScan`) while the listing still reads it as the same kind, side chat or
not: a keystroke usually repeats the same scan, and the reads are what it costs. A scan is kept as far as it
got, with the offset past its last whole line, and `readOn()` goes on from there: a scan that stopped at a
hit, one the time budget cut short, and a file that only grew, which a running session does on every message.
Kept only when complete, a session with a late hit was read again on every keystroke, and so was the open
session after each message. `resumeScan()` decides: the same size and mtime are the same file; a larger file
is the old one plus more when its inode and the 512 bytes before the offset are unchanged; anything else is
read from the start. A last line without its newline is searched but not counted as read. Lines end at `\n`
alone: `node:readline` also breaks at U+2028, which JSON leaves unescaped, and lost such a message. A stored
scan is never changed, since two searches may read the same file on at once. An entry also records whether
the file held the side-chat boundary, since the title fallback needs it, and a file over `MAX_FILE_BYTES`
stays cached with its unsearched tail marked. The cache measures its bound in text plus a flat allowance per
message and block, is pruned to the sessions the current listing shows, and keeps the newest by `modified`
time rather than by access or insertion order: a scan runs newest first, so true LRU would thrash once a
library outgrows the bound. A session is stored only if the sessions older than it can make room; if they
cannot, it is not stored at all.

A side chat's hit never picks it as the main chat (ADR 0007): `sideChatHit()`
(`apps/web/src/workspace/sidebar/session-search-hit.ts`) gives its parent, its own title and the numbered tab
label, and `handleSelectSideChat` in `apps/web/src/app/panels/useSideChatActions.ts` opens the parent chat
with that tab, as the Agents switcher's tab button shows it. The tab takes the way a `/side` fork's does
(`openSideChatTab()`): into the panel while the main chat shows that family, else into the parent's saved
tabs (`appendSideTab`), which the side-tab restore applies as the parent arrives. That restore keeps one tab
per side chat and only listed sessions, so a tab the parent already keeps is shown in its place, and a hit
the page's list does not hold yet (the search read a newer one) is listed at once. A side chat an Agents row
already put in the main chat is a hit like any other (`SessionSearch`): a tab of the session on screen would
be closed again. The row names the parent under the side chat's own title; an untitled side chat is numbered
among its parent's side chats, as in the Agents switcher. The tab opens where a side tab always does, not
scrolled to the hit: only the main chat takes a search target.

## Shared state and concurrent writes

State (`apps/server/src/services/sessions/session-ui-state.ts`, `packages/contracts/src/session-ui-state.ts`,
`apps/server/src/routes/sessions/ui-state.ts`, `apps/web/src/sessions/preferences/useSessionUiState.ts`):
- `core/src/sessions/ui-state.ts` computes the next revision and checks project name capacity.
  `core/src/storage/session-ui-state.ts` reads and replaces the private file under the host lock. The scan
  index can be discarded independently.
- `core/src/storage/seed-session-state.ts` seeds a missing state file from the earlier nightly file, falling
  back to `pi-web-session-state.json` only if the nightly file is absent.
- Pins, archive times, the project order and project display names live in
  `<agentDir>/pi-web-desktop-session-state.json`
  (`{ version: 1, revision, sessions: { <family root id>: { pinnedAt?, archivedAt? } }, projects: { <projectKey>: { pinnedAt, root } }, projectOrder?: [<projectKey>, …], projectNames?: { <projectKey>: name } }`,
  the order top first, the order and the names absent while empty), **never in a `.jsonl`**. A custom entry
  would advance the leaf (a phantom branch), make an idle wrapper's `evictIfDiskAhead()` drop it, and be
  copied by every fork; moving files into an archive folder breaks the children's absolute `parentSession`
  paths; localStorage would keep them in one browser while one server serves several. So the pi CLI sees none
  of it: its `/resume` still lists archived sessions.
- Flags are keyed by the family root id (subagent sessions fold into their root's row); projects by
  `workspaceKeyOf()`, with the root kept so a pinned project with no live sessions still has a path.
- `POST /api/sessions/ui-state` takes one request: `set` (`ids` + exactly one of `pinned` / `archived`, at
  most 500 ids), `restore` (exact prior values, `null` = absent: Undo), `pin-project`, `add-projects`
  (`keys`), `move-project` (`projectKey`, `anchorKey`, `position: "before" | "after"`, `add`),
  `rename-project` (`projectKey`, `name: string | null`). A bigger change (a bulk archive and its Undo) goes
  in parts of 500 (`chunkForSessionUiRequests()`), queued in order; a refused part rolls back alone. Ids are
  not checked against the session list; an orphan is harmless. `applySessionUiStateRequest()` is shared so
  the client applies the change optimistically exactly as the server will: pin and archive exclude each other
  (pinning an archived family restores it; archiving unpins), archiving again refreshes `archivedAt` (so a
  family that came back can be archived again), pinning an already pinned family keeps its `pinnedAt`, an
  entry left empty is deleted. Timestamps are the server's `Date.now()`; the hook replays queued writes with
  the click time only for its local view.
- `projectOrder` is one list for both bands (pinned projects, the others); each band shows its own keys in
  list order. Nobody writes the whole list, so several windows never lose each other's changes:
  `add-projects` puts the keys the list lacks in front, in their order (idempotent: two windows saving the
  same new projects write once); `move-project` first adds `add` the same way, then places `projectKey` right
  before or after `anchorKey` (a missing anchor goes to the top first, where an unsaved project renders). A
  key not shown (an archived-only project, an old key after `git init`) keeps its place, so a project that
  comes back takes its old slot; a neighbour hidden between two shown keys does not change what a
  before/after move shows. Limits: 1000 keys and 256 KiB as UTF-8 JSON (`PROJECT_ORDER_MAX_BYTES`; a
  4096-character key of CJK text is 12 KiB, a Windows `\` doubles, and a file over its 4 MiB read limit would
  take pins and archive down with it). `add-projects` never pushes a key out: what does not fit is not stored
  (the last keys that fit go in, so the unsaved ones keep rendering above them), and the sidebar stops asking
  once the list is full; only `move-project` evicts, from the end, keys it does not name. `pin-project` moves
  the key when its band changes, while a list exists: a pin to the bottom of the pinned band (after the last
  pinned key), an unpin to the top of the others (before the first key not pinned); a new root for a pinned
  project moves nothing, and a full list that lacks the key stays as it is. None of these use `now`, so the
  hook's replay matches the server. A malformed `projectOrder` reads as none; it is no reason to set the file
  aside.
- `projectNames` (#1047) is a label only, keyed by projectKey like the pins: the root, the key, the order,
  pins, expansion and sessions stay as they are, and nothing reaches the project's folder or the pi CLI.
  `projectDisplayName()` is the one rule for requests, the optimistic apply and the file: trimmed, one line
  (no C0/C1 controls, U+2028/2029), at most 80 code points (the field's `maxLength` counts UTF-16 units, so
  it never lets more through); empty or `null` clears. Duplicate names are allowed (the path tooltip tells
  them apart). Limits as for the order (1000 names, 256 KiB as UTF-8 JSON); a new name that does not fit is
  not stored, never pushing another out, and the route answers 409 `full` instead of a state that quietly
  lacks it. A malformed `projectNames` reads as none. The group menu offers Rename… (the header turns into
  the session row's `RenameInput`: Enter or blur saves, Escape cancels; the header's toggle takes focus back
  if it fell to the page) and Reset name while one is set; `projectRenameRequest()` saves nothing for an
  untouched field and clears for an empty one or the folder's own name. `SidebarProject.name` is the display
  name (`customName` the stored one), so group headers, the drag ghost, pinned rows' project label and the
  archive's group headers follow; the pickers get it as `ProjectChoice.alias`
  (`mergeProjectChoices(…, names)`, `withProjectAlias()`, part of `newSessionContextKey()`): the box shows
  the name instead of the path, in the path's code type; the menus show the name alone, no note (in code type
  on a desktop); the full path stays the tooltip, so the filter matches the name, the folder and the path.
- `revision` is bumped only when a write changes something. Writes go through `serializeByKey()` in-process,
  then `proper-lockfile` across processes (about 3 s of retries, then 409 `locked`; `onCompromised` only
  warns, the default would throw from a timer and take the server down), then `writePrivateFileAtomicSync()`
  (0600). Unknown top-level fields of a valid file are kept. An unparsable file reads as empty and is never
  overwritten: the next write renames it to `.corrupt-<ms>` and starts empty with the revision still moving
  forward (the highest revision seen is kept per path), so clients notice.
- `GET /api/agent/running` carries `sessionUiStateRevision` (one `statSync` while the file is unchanged:
  reads are cached by mtime, size and inode); the sidebar's poll passes it to `noteRevision()`, which
  refetches when it differs and no write is queued. That is how a pin or archive made in another browser
  arrives. `useSessionUiState` keeps the last server state with every queued write replayed on top, runs
  writes one at a time in call order (archive then Undo stays ordered), ignores a GET older than a later read
  or write, and on a refused write refetches (rollback) and the sidebar shows `sidebar.uiStateFailed`. The
  tree shows "loading" until the first GET settles (`loaded`, failed or not), so archived rows never flash
  in; `synced` turns true only once server state was adopted (a GET or a write response) and never back, and
  what the sidebar saves on its own waits for it. A tab that adopts a state whose revision moved forward
  broadcasts the revision to this browser's other tabs at once (`pi-web:session-ui-state` BroadcastChannel in
  `apps/web/src/sessions/preferences/useSessionUiState.ts`; a background tab never polls, so the channel
  keeps it current), and each receiver refetches through `noteRevision()`, the visible-tab poll's path; a
  receiver broadcasts in turn only on a further advance, so the tabs converge instead of echoing. Other
  devices keep the visible-tab poll, which the channel cannot reach.
  `apps/web/src/sessions/preferences/useSessionUiState.test.mjs` plays this out against a scripted `fetch`;
  it and `apps/web/src/workspace/sidebar/useGroupDrag.test.mjs` render through
  `apps/web/src/hooks/__fixtures__/react-hook-shim.mjs`, a stand-in for React's hooks that jiti aliases as
  `react`.
- Deleting (`deleteSessions()`, `apps/server/src/services/sessions/session-delete.ts`, behind
  `DELETE /api/sessions/[id]` and `POST /api/sessions/delete`) calls `forgetSessionUiState()` for every
  deleted id (best effort, no lock or file when none had an entry). To find the subagents and side chats
  below a session it reads two lines of each file in the folder (`readSessionHead()`), the header and the
  metadata entry pi-web writes right after it, never the transcripts: parsing them held the event loop for
  over a second in a folder of 60 MB.

## Archive and unread

Use [`isFamilyArchived`](../../packages/contracts/src/workspace.ts) in every view. A running family stays
visible and cannot be archived. Compare `archivedAt` to the root's last message. A newer root message,
including one from pi CLI, restores the family. Subagent activity alone cannot restore it. Keep an archived
family hidden through pending details or an invalid timestamp. A pin is visible only outside the archive.

- Archiving clears the family's unread markers; Undo restores the snapshot and the markers, and so does a
  refused archive write, except on the session open by then. Unread markers are set per browser
  (`pi-web:unread-session-ids` in localStorage, `{ id: markedAt }`; the id list of older builds reads with
  markedAt 0; a tab's read or mark reaches the browser's other tabs through the storage event
  (`applyUnreadMarksStorageEvent()`), which fires only in the tabs that did not write, and a tab whose
  markers are the same keeps its Map, so the adoption never echoes back). Reads are shared (#1559,
  `apps/web/src/sessions/catalog/unread-markers.ts`): the ui state's `readAt` holds, per session id, when
  someone actually looking at a page last saw it, and every browser hides and drops its markers set at or
  before that time. Sharing the marker set itself was declined in #1263: a tab merely left open on a session
  cleared every device's dot for it. So only an attended page writes a read
  (`apps/web/src/platform/user-attention.ts`: visible, focused, and a key press, click, tap or wheel turn
  within 2 minutes; pointer moves do not count, and a reload is unattended until its first input), and only
  when: a session is opened, the open session's run ends (`active` → not), the page turns attended again (the
  first input, a return after the window lapsed, focus back soon after an input), or Mark as read. A look
  skips a running session and one unchanged since its last read (`needsRead()`: its `modified` is not after
  `readAt`, no marker here, no run that ended here unseen); a run's end is written regardless, since the list
  may not show it yet. Both times are the server's: `readAt` is stamped by the request (`action: "read"`,
  never moving back), and a marker is dated by the running poll's `serverNow` at the start of the last
  request that saw the session active, mapped through the page's estimate of the server clock
  (`createServerClock()`), so it is never later than the run's end and the read at that end covers it; a
  reader whose machine clock is off cannot keep or clear dots it should not. A new read drops the markers it
  covers (`useDropReadMarks()`, keyed on `readAt` alone); a marker that comes in already covered is hidden by
  `unreadIdsOf()` until the next read. Never key that effect on the markers it writes: the page's first
  commit runs at Idle priority, so its effects' updates wait on the Idle lane, and until they are applied
  every render replays the markers' queue from before them, the drop removes the covered marker again and
  yields a new Map each time; keyed on the markers, the effect answered every render with another update and
  the page looped for good ("Maximum update depth exceeded", 2026-12-09). Mark as unread and a fork's copy
  stay in this browser, dated after the session's last read (`manualMarkTime()`). A read bumps the revision
  once (every tab refetches the ui state); a finished run writes nothing. `readAt` keeps the newest 2000
  entries, and deleting a session forgets its time. As before, archive clears and Undo restores this
  browser's markers, with their times. Per browser too are the tab, group expand choices, the archive view's
  folded projects, the pinned section's collapse, and the ignored-files switch
  (`apps/web/src/workspace/sidebar/sidebar-prefs.ts`). Read these on the first render. Leave obsolete
  placement, height and fold preferences untouched. Group choices are in `pi-web:sidebar-groups-v2`. The old
  `pi-web:sidebar-groups` also held every group the old keep-open had saved as open, which no entry tells
  from the user's own, so a browser without v2 takes only its collapses: `loadGroupExpansion()` writes them
  to v2 at once (an empty v2 too, so the old key is never read again), then `forgetRetiredSidebarKeys()`
  drops the old key; explicit expansions go back to the defaults once.
- The archive view folds per project: a header's toggle (Alt+click: every archive project follows), or the
  bar's ⋯ (Collapse all / Expand all projects). Open unless folded; the folded project keys are
  `pi-web:sidebar-archive-collapsed` (a list, newest choice last, 300 kept), apart from the main tree's group
  choices, so folding a project's archive never folds its live group. `buildArchiveRows({ collapsed })` drops
  a folded project's session rows and keeps its header and count. Bulk actions, all through
  `archivedFamilyIds()` (every archived family, a project's, or those with `archivedAt` before a time; an
  archived family never runs and always has a file): a header's ⋯ offers Restore all and Delete all…; the
  bar's ⋯ the fold, Restore all, Delete archived over 30 days ago… (by `archivedAt`,
  `ARCHIVED_DELETE_AFTER_MS`) and Delete all…. Restore all goes through `restoreFamilies()` (a row's Restore
  is its one-family case): `set archived: false` in parts of 500, a toast with Undo that restores the
  snapshot in parts. The deletes turn the menu into the same question as a project's Delete all sessions…
  (`archiveDeleteQuestion()` rendered by `deleteQuestionBody()`, focus on Cancel, live counts) and go through
  `deleteFamilyIds()`, the shared runner of `POST /api/sessions/delete` (one run per scope at a time); focus
  that fell with the rows goes to the project's archive header, else the archive's Back. The bar's ⋯ is
  disabled while the archive is empty.

## Row model and virtual scrolling

- [Build the tree](../../apps/web/src/workspace/sidebar/session-tree.ts) independently of the viewport. Pin
  families globally by newest pin first, then group remaining live families by project. Include current and
  pinned projects even when empty. Opening a folder must not pin it. Keep the stored order inside each
  project band. Seed missing keys without displacing ordered projects. Store explicit collapse choices
  separately from automatic reveals.
- [Row layout](../../apps/web/src/workspace/sidebar/row-layout.ts) owns the limits and offsets. Initially
  show eight pinned families and six per group. Project view starts with five groups and reveals three more
  at a time. A selected group outside the window takes the last slot. Search, drag and pickers use the
  complete list.
- Recent mode keeps pinned families, then groups the remainder by local calendar day. Recompute today,
  yesterday, the prior week and earlier at day changes. Changing mode preserves group choices. Sort archive
  by archive date but show the family's activity time.
- Use stable keys qualified by context for sessions, headers, expansion controls and empty rows. Keep the
  focused row, drag origin, menu owner, rename and confirmation mounted. Preserve separate main and archive
  scroll positions. Apply `useTreeReveal` only to the intended tree and request ID. Expand and page before
  scrolling. A selection from search, a link or a fork must be reachable without stealing focus from
  unrelated controls.
- Keep `ROW_SIZES` and CSS heights aligned. Desktop regular and compact rows are 32 and 24 px. Touch uses 44
  and 36 px. Keep scrollbar room stable, align group summaries and row actions and base edge fades on actual
  overflow. Content uses `--text`, labels `--text-muted` and metadata `--text-dim`. Expose actions on
  keyboard focus and touch as well as hover. Keep action hit targets independent of text truncation.
- Show waiting for input before running, unread or time. Keep the spinner visible with actions. Let the
  unread animation stop after three pulses. The favicon counts waiting plus unread in amber when waiting,
  unread alone in blue otherwise. Restore the stock icon when clear. Respect reduced motion and skip updates
  for hidden views.

## Menus, drag and navigation

- Mount menus and toast above virtual rows. Portal menus outside transformed drawers. Restore focus to a
  surviving opener only when focus was lost. Recompute the target after a move, deletion or layout switch.
  Suppress nested context menus except on text inputs.
- Dispatch `pi-web:session-row-contextmenu` before opening the built-in menu. Honor cancellation according to
  [the integration contract](../integrations.md). Support keyboard menus on project headers, including
  archive. Preserve native text editing, modified clicks and middle clicks.

- A saved session's title is a real link, `?session=<id>` (`sessionDeepLink()`,
  `packages/component-sdk/src/session-links.ts`), so the browser opens it in another tab (#1167). It is only
  the row's main control (`a.session-tree-main`, styled as the button it replaced), never the whole row: the
  row's archive and ⋯ buttons are not nested in it. A plain primary click or Enter (`isPlainActivation()`) is
  the page's: the link stops it from reaching the row, cancels the navigation and selects the session as
  before (`onSelectFamily`, no page load). Ctrl/Cmd, Shift, Alt and middle-click are the browser's: nothing
  is cancelled, no `onAuxClick`, no `window.open()`, no `target` (a plain click would leave the tab too). The
  row's own click handler is unchanged: any click on its empty space, or on a transient row's button, selects
  (Ctrl/Cmd-click too), as before. The link is relative on purpose: it keeps origin and path (a sub-path
  deployment) and drops every other parameter and the hash, since a stale `?cwd=` beats `session` in
  `getInitialNavigation()`; the explicit `session` beats the new tab's remembered one (`withTabOpen()`). A
  transient session keeps a `<button>`: no other tab could load it. Focus that a reveal or "show more" puts
  back into a row goes to its first `a[href], button`, the link on a saved row (a bare `button` query found
  the row's archive button).

- Copy ID uses the clicked root without selecting it. Open in new tab uses the same session or cwd deep link
  as normal navigation. Do not start a server-side session just to open a tab. Fork is available in all three
  views, even while running. Coalesce by session ID. Use the latest navigation callback to open the unpinned,
  unarchived copy.
- Separate project identity, ordering and session actions. Folding, Alt-toggle-all, pagination and menus do
  not change cwd. Bulk archive, including the age filter, excludes current, running, pinned and unread
  families. Compute destructive targets again at confirmation. Report partial failures. Never let Undo
  resurrect deleted files.
- Use [pointer drag](../../apps/web/src/workspace/sidebar/useGroupDrag.ts) and equivalent Move commands
  within the current band. Check boundaries again at drop. Mouse starts after 4 px. Touch and pen require a
  350 ms hold within 8 px. Preserve ordinary scrolling and button clicks. Track virtual offsets while
  auto-scrolling. Suppress the click after a drag. Cancel on loss of the group, visibility, focus, pointer
  ownership or a second pointer and release listeners.

## Opening a project or moving a draft

1. [Project navigation](../../apps/web/src/workspace/sidebar/useProjectNavigation.ts) uses the current
   worktree for the current project and the root for another. Resolve identity before switching cwd. The
   group plus action opens a fresh composer immediately. Use the same target for a new tab. Header plus and
   Ctrl+Alt+N keep the current project. A missing folder must remain recoverable.
2. Call `startNewSessionIn` to install project identity and move the sidebar before requesting the new
   session. Park files by project and drafts by cwd. A following cwd hydration must not restore the previous
   chat. Keep single-pane switching distinct from a project switch.
3. [New-session context](../../apps/web/src/app/navigation/useNewSessionContext.ts) can move an empty, fresh
   composer to another directory with `carryComposer`. Carry draft text and ready images. An ordinary Files
   switch parks the draft. Reject a late picker result after sending, changing context or closing. Initial
   onboarding has no draft to carry.
4. Share [the picker](../../apps/web/src/workspace/projects/ProjectWorktreePicker.tsx) across the composer
   bar, desktop rail and mobile Files tab. Use project aliases, distinguish same-name roots, retain full
   paths in tooltips and keep branch selection and worktree creation scoped to the current root. Discard
   responses for superseded roots.

- The remount would reset the fresh composer's own picks, so they travel with the draft: useAgentSession
  reports `NewSessionChoices` (model and reasoning overrides) through `onNewSessionChoicesChange`,
  `handleNewSession` hands the last report to the next composer as `initialNewSessionChoices`, which seeds
  both the selectors and the refs `ensureNewSession()` sends; the new composer's first report clears it. A
  picked model the folder does not list (one carried from another project's `enabledModels`, or one since
  scoped out) goes back to automatic when the model list loads; a kept one gets its own pinned reasoning
  level. An empty list keeps the pick: a failed load answers 200 with no models (`withSafeModelLoadFailure`),
  and a transient failure must not drop the user's choice. The tool preset does not travel: every fresh
  composer starts from the pick stored for its project (`tool-preset-preference`, #2204). Known limits: an
  image still being read at the switch is dropped; an `ensure_session` wrapper already started in the old cwd
  (System or Tools opened) idles out; `@`-mentions move as plain text.
- Focus across the remount: the bar's control that moved the composer goes away with it, so
  `apps/web/src/app/navigation/useNewSessionContext.ts` tracks which one it was (`newSessionBarFocusRef`, set
  only when a move goes ahead) and the next bar focuses its counterpart once, if focus fell to the page. The
  request is used up on mount, so that bar must already have the control: after "New worktree…" the worktree
  button is there in its first commit only because of `newSessionMoveRef`. The folder picker gives focus back
  to the bar's button on Cancel and when its folder is refused. Any other new session (Ctrl+Alt+N, the
  sidebar's New, a group's "+", the header's +) puts the caret in the fresh composer instead, on desktop only
  (#1313): `handleNewSession` calls the new `ChatInputHandle.focus()` (the caret after a parked draft that
  came back, so typing continues it) from a `requestAnimationFrame`, once the `sessionKey` remount has
  mounted it, never when the bar holds the focus request (that flow keeps the bar's control), never while
  focus is in a modal dialog (`[aria-modal='true']`: Ctrl+Alt+N under Settings or a folder picker leaves it
  there) and never on a phone, where focus would raise the software keyboard uninvited, the picker's filter's
  rule since #1012.

## Layout and focus

- On desktop, the open sidebar owns the Hide sidebar button. The workspace bar offers Show sidebar when the
  sidebar closes.
- The mobile toolbar has a Sessions and Files tablist, Sort by date, New and Search. Only the tabs
  participate in arrow-key navigation. Sort by date brings back the sessions from Files or the archive.
  Search follows the active tab and falls back to sessions if there is no folder. On desktop the brand or
  workspace entry occupies the tablist's space. `PiWebTitle` shows the versions for three seconds on click,
  without scrambling under reduced motion. `useHeaderFit` measures before paint, on resize and when the
  active tab, locale, count or brand text changes. At `data-fit="2"` labels stay accessible while visually
  clipped.
- Panel sizes (`useResizablePanel`, #2111): the two widths (`pi-sidebar-width`, `pi-right-panel-width`) are
  read from `sessionStorage` by the first render: the widths transition, so one corrected after mount slid to
  its size on every load. The mount effect then fits them to the window and to each other. A fresh tab starts
  from the same key in `localStorage` or the panel's default. Keep that first size in the tab even before any
  drag, so a reload never adopts another tab's resize. Only a drag that moved, a key or a reset updates the
  browser default. A window changing size can shrink the widths in this tab alone.
- What the browser saved (the tab, the folds, the list's mode, the sizes) is a `useState` initializer's to
  read, never a mount effect's to put back. The server sends the page empty (`I18nProvider waitForLocale`),
  so the first render has no HTML to match; and the app mounts at React's idle priority there, so what a
  mount effect sets waits behind every fetch answer. On a slowed CPU a list by date showed as projects first
  for up to half a second. What cannot be an initializer goes in a layout effect, which runs before the first
  paint: `AppShell`'s saved terminals open the right panel there, after the sidebar's width was restored with
  the panel closed.
- The workspace bar owns the file toggle on wide desktops. Only a compact overlay (641–959px) needs its own
  dismiss button because it covers the toggle. Desktop uses `FilesDestination` to portal the existing picker,
  actions, explorer and toast from `SessionSidebar` into the right rail. Follow `desktopFilesVisible` for
  refresh and focus even when the left list is closed. Files and Changes use one explorer. Graph appears only
  when a component contributes a `GitSection`. Losing that contribution while Graph is open returns the rail
  to Files. Phones keep the sidebar tabs. Crossing the phone breakpoint can remount the explorer, while
  closing either rail preserves it.
- The phone's Sessions and Files panels stay mounted with the inactive panel hidden. On desktop the right
  rail starts at 360px. The sidebar and file rail retain separate saved widths. Reserve the file rail's
  minimum while reading the sidebar width so the previous viewer default cannot truncate a saved size.
- Open in Files and Open another project call `revealFiles`. Wait until the rail or Files tab is visible to
  focus the project button or open its menu. Repeat the request even when the rail is already visible. If a
  breakpoint change hides the focused control, `selectedTabButton()` falls back to the active mobile tab or
  desktop session search. Leave focus outside the sidebar alone.
- `.sidebar-files-head` contains the picker and file actions. Desktop has its own file search and Changes
  view. The mobile drawer keeps the Changes button disabled when nothing changed. If that happens while it
  has focus, move focus to the nearest enabled action before the browser blurs it. Keep `FileExplorer`
  mounted while switching tabs to preserve search, uploads and expanded folders. Restore visible panels'
  scroll positions when the tab, archive or rail visibility changes. The file panel and sessions each have a
  separate toast region.

## Deletion and missing destinations

[Selection changes](../../apps/web/src/app/navigation/useSessionChanges.ts) must compare the latest selected
ID when deletion completes. A pending delete must not clear a session opened meanwhile. Always refresh the
catalog and invalidate pending restores.

- A session deleted from another tab or device: `deleteSessions()` remembers the ids it deleted (the last
  1000, in this process: `wasSessionDeleted()`), and the events route answers such an id, once it has no
  file, with `session_ended` instead of a 404, which the page asked again every second. A page on it then
  leaves as after an extension's `ctx.shutdown()` (sessions.md): a fresh composer in its cwd, which takes
  what was typed there (`handleSessionEnded()`), or its panel tab closes. The file is looked up first, so one
  put back from a backup opens again. A missing file alone is no proof: pi writes a session's file only with
  its first reply, so after a restart mid-reply that id is unknown too and still answers 404.

- When the sidebar's list lacks the `?session=` id (`linkedSessionId()`), it toasts `sidebar.sessionNotFound`
  and `handleInitialRestoreDone` sets `skipWorkspaceRestoreRef`: the next `handleCwdChange` (the sidebar
  adopting its most recent project) shows a fresh composer instead of `restoreWorkspaceContext()`'s last open
  session, which the URL would then name (#1168). Later project switches restore as before; a gone session
  only this tab remembered (`sessionFromTab`, from `withTabOpen()`) still falls back as a fresh tab does.

- Two pointers would ask for a folder again on every reload: the address's `?cwd=`, and this tab's remembered
  composer, which `withTabOpen()` restores once the address names nothing (#1879). `POST /api/cwd/validate`
  answers a path with nothing there (`ENOENT`, `ENOTDIR`) with the typed `cwd-missing` refusal
  (`cwdMissingBody()`), any other `stat` failure (a folder it cannot read) with the error's own text.
- Only that typed answer makes the failure branch forget the folder (`forgetRequestedCwd()`):
  `clearTabOpenNewSession(cwd)` removes only a remembered composer for that same folder, and the address
  drops just its `cwd` (`withoutCwdParameter()`; the instance's path, `sidebar` and `theme` stay). A network
  error, a 500 while the server restarts or an unreadable folder keeps both, so a reload asks again. The
  error screen names the folder and the reason either way.
- Its button is the way out without the sidebar (closed on a phone): it forgets the folder too, drops
  `requestedCwd` from the navigation so the sidebar adopts its most recent project, and sets
  `skipWorkspaceRestoreRef` as a gone linked session does, so that project opens a fresh composer.

## Composer references

Open the `#` picker only at line start or after whitespace, mutually exclusive with `@`. Use the full
catalog, including the current session and subagents. Match every query word across title, first message and
cwd. Keep menu navigation, dismissal and focus consistent with the file picker. Cover pasted tokens, literal
text and drag/drop separately.

- A reference reaches the composer three ways, all through `ChatInputHandle.addSessionReference()`: the row
  menu's Insert into chat (action `insert-into-chat` in `apps/web/src/workspace/sidebar/sidebar-actions.ts`),
  a sidebar row dragged onto the composer (`apps/web/src/sessions/catalog/session-drag.ts` +
  `apps/web/src/chat/composer/useDragDrop.ts`: the row writes the session under
  `application/x-pi-web-session`, so a file or a link dropped there is still a file or a link), and the
  picker. It shows as a chip beside the image attachments
  (`apps/web/src/storage/session-reference-target.ts`), removed with its ×, its tooltip naming the project
  and when the session last changed; at most 8, one per session. Its title is the session's name, else its
  first message, on one line (`referenceTitle()` folds whitespace): the token's link text cannot hold a line
  break, so an unnamed session whose first message spans lines would otherwise send a token that never
  expands. The token's link text also turns brackets and backticks into spaces (`sessionReferenceToken()`): a
  `]` would end it early, and an odd backtick (a first message cut mid-span) would open an inline code span
  over the next token, which the server leaves unexpanded as code. A first message that quoted other sessions
  reaches the list as `#title` per block, not the transcripts (`sessionReferencesAsMentions()` in
  `catalogFirstMessage()`), so the sidebar row, the picker and a chip never show the tags. The chip never
  enters the textarea: the draft stays the user's own words, and the tokens are written into the message when
  it is sent.
- Picking a session adds that chip and removes the `#…` query from the text. The query reads several words
  and every one must match (name / first message / cwd basename), the way the sidebar's search narrows
  instead of widening; one word matching two fields still scores above two weak matches. At send time the
  wrapper's `case "prompt"` expands every unprotected token once (`expandSessionReferences()` in
  `packages/session-content/src/session-reference.ts`) into a
  `<session-reference title="…" id="…" path="…" cwd="…" modified="…" messages="N" omitted="K">` block around
  the transcript: one line saying the quote is background from another conversation and naming the session
  file, then the transcript. The attributes are escaped (`& < > "` and line breaks) and are what the chat
  reads back to label and link the block; `path` is the session file the body's first line names, which the
  agent can `read` for whatever the quote left out (in the body, so the expanded block shows it too), `cwd`
  and `modified` (the session file's last change, the same instant the sidebar shows) make the block's
  tooltip, and `omitted` is the count the row prints when the quote was cut. `cwd` and `modified` are left
  out when the header or the file cannot be read; a block written before `omitted` existed reads back without
  a count. The block's prose is English, like every other message the app writes into a prompt
  (`SIDE_BOUNDARY_TEXT` in `runtime/pi/src/sessions/side.ts`): the app has no locale where it expands a
  token, and UI copy stays in `packages/i18n/src`. The expansion reads the referenced file through
  `resolveSessionReferenceForSend()` (the same disk path as the session GET, never a wrapper); a file that
  vanished becomes `(A referenced session could not be read: title)` instead of a dead token. A token inside
  fenced code, indented code, inline backticks or escaped with a backslash stays as text (the same protection
  rules pi-session-mentions uses), so pasted examples never expand. The expansion covers every prompt path —
  send, steer, follow-up, side chat, `/api/agent/new`'s first message, and a prompt parked behind compaction
  (the parked entry stores the expanded text). The transcript stores the expanded block, so B's history
  really contains A's content; only the optimistic bubble shows the token until the delivered message
  replaces it.
- The renderer (`sessionToMarkdown()`) walks the `parentId` chain from the file's leaf (a sibling entry after
  the leaf never leaks in) and quotes only what a reader would call the conversation: the user's messages and
  each assistant turn's final reply (`stopReason !== "toolUse"`). Tool calls, their results, thinking, model
  switches and compaction summaries stay out (#1716) — an intermediate turn's text narrates calls the quote
  does not carry, so it goes too. Images become an `[image]` marker. A session under both caps (300 messages,
  40,000 characters) is quoted whole. Over a cap the quote keeps the beginning and the recent end with
  `… N messages omitted …` between them (#1716), in whole turns (a turn is a user message plus the replies up
  to the next one), so a question is never kept without the reply it got. The beginning takes turns while
  they fit in a quarter of the room, the recent end then takes the newest turns while they fit in the rest,
  and what the recent end could not use goes back to the beginning; the note's length is set aside first, so
  the quote with its note stays inside the cap. A newest turn that does not fit beside the beginning takes
  the room first (the beginning gives way); one over the char cap on its own is quoted alone, its messages
  cut to share the cap (the shortest keeps all it needs). All of a message's references then share one budget
  (`TOTAL_REFERENCE_MAX_CHARS`, 60,000): they spend it in the order they appear (`min(40,000, what is left)`
  each), and a reference that arrives with too little left becomes
  `(A referenced session was not quoted: this message's reference budget is used up: title)` instead of a
  silent gap. `messages` counts the branch's messages, the elided ones included, so it matches what the
  collapsed block shows. A quoted message that itself carried a `<session-reference>` block keeps it nested,
  and the outer block's closing tag is the block's last line: the chat must pair the outermost tag, not the
  first one it finds. The picker is deliberately the full catalogue, current session and subagents included:
  the sidebar's rows and filters would have threaded AppShell → ChatWindow → ChatInput for the same data.

- A sent message's blocks come back collapsed (`apps/web/src/chat/messages/SessionReferenceBlock.tsx`,
  `packages/session-content/src/session-reference-block.ts`): one line reading the tag's own `title` and
  `messages` around a link to that session, plus `omitted` when the quote was cut ("14 omitted"), expanding
  to the body the model read; the link's tooltip names the project folder and when the session last changed
  (`cwd` / `modified`), falling back to the session file path when a block carries neither. A plain click on
  that link opens the session in this page, as its sidebar row does (`OpenSessionContext` from AppShell,
  through the sidebar's `openSession()`: a side chat opens as its parent's tab, like a search hit);
  Ctrl/Cmd-click and middle-click stay the browser's, and a session the sidebar does not list falls back to
  the link's own load. Quoting a long conversation must not push the rest of the transcript off screen, which
  is why the block is not rendered as its text. `splitSessionReferences()` splits a message at its blocks and
  leaves everything else to `SafeMarkdownBody`; a message without one renders exactly as before. Only a tag
  **carrying attributes** opens a block: the server always writes `title`, `id`, `path` and `messages`, while
  a conversation about this feature writes the bare `<session-reference>` in prose, and reading that as an
  opening tag would swallow the message. A real block nested inside a quoted message is body text (the
  pairing counts depth); an unclosed tag stays as typed. Deleting the reference in the composer is not
  possible from the transcript: the block is the message's own text, as pi CLI sees it, so "copy" copies the
  block.
- With a `/skill:` command: a bare command takes the tokens after a space, not a blank line
  (`withSessionReferences()`), since pi reads a skill's or an extension command's name up to the first space
  and would otherwise read `docx\n\n<session-reference` and send the command unexpanded. When shown, a skill
  is its own collapsed block and its arguments are the user's text (next section), so a quote there is a
  block too, not its raw tags and transcript.

## Verification

Run `node --test apps/web/src/workspace/sidebar/*.test.mjs` and the affected catalog, navigation, search and
storage tests. Exercise two windows with delayed writes, a CLI message to an archived family, a hidden
selection, keyboard and pointer reordering, a missing cwd and a new selection while deletion is pending.
