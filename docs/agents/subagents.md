# Built-in subagents

`runtime/pi/src/tools/subagent-runtime.ts` runs and cancels children.
`runtime/pi/src/tools/subagent-queue.ts` limits concurrency. The host passes worktree operations in
`apps/server/src/services/agent/subagent-runtime.ts`. Keep parent permissions, MCP waits, and turn limits on
the runtime side.

## Activation and profiles

- [ADR 0003](../adr/0003-built-in-subagent-toggle.md) governs activation. Read `builtInEnabled` from the
  agent directory's `agents/settings.json`. Fail closed on a missing field, missing file or malformed data.
  Save atomically, retaining unknown fields. A session needs a reload to see new registrations. Recheck at
  dispatch so a stale tool cannot start a child. Resolve conflicts only with recognized legacy registrations.
- [The extension](../../runtime/pi/src/tools/subagent-extension.ts) exposes `Agent`, `get_subagent_result`,
  `steer_subagent` and `stop_subagent` as model-only tools. A nested code-mode invocation would lose the
  top-level parent's tool call identity. Keep the reserved names in
  [the shared policy](../../runtime/pi/src/tools/subagents.ts).
- [ADR 0005](../adr/0005-built-in-subagent-disable.md) stores disabled built-ins by name. Keep
  `general-purpose`, `explore` and `plan` immutable. The picker, tool description and resolver must agree on
  enabled profiles. If the default is disabled, require a type for new runs. Resume uses the existing child.
- Edit a draft relative to its loaded snapshot or initial creation state. Restoring every field clears dirty
  state. Confirm before switching, duplicating, creating or closing a dirty draft. Keep the draft after a
  failed save. Reuse [settings behavior](settings-ui.md).

### Profile compatibility

- Profile files (`~/.pi/agent/agents/*.md`, project `.pi/agents/*.md`) are shared with other runtimes: a save
  round-trips every frontmatter key outside `MANAGED_FRONTMATTER_KEYS` (`runtime/pi/src/tools/subagents.ts`;
  e.g. `name`, `allowed_subagents`, `exclude_extensions`, `disallowed_tools`) and carries foreign `ext:` tool
  selectors through. The pi-subagents aliases `skills` / `extensions` are seeded on first save and kept in
  step with `load_skills` / `load_extensions` while they hold a boolean (or `none` / `all`); a whitelist such
  as `extensions: pi-advisor-flow` is never rewritten, and the flags fall back to the aliases when
  `load_skills` / `load_extensions` are absent.
- A `skills:` list (`[review, testing]` or `review, testing`) preloads those skills' bodies (frontmatter
  stripped) into the child's prompt in both prompt modes and hides the catalog, as pi-subagents does;
  `runtime/pi/src/tools/subagent-skills.ts`. Names are looked up among the skills the SDK discovered (so
  trust, packages and collisions apply), never used as paths, and `disable-model-invocation` skills may be
  named. A missing or unreadable name becomes one line in the prompt; the rest still load. Parsing is
  lenient: empty and non-string items are dropped and an empty value means no list, because a profile that
  fails to parse disappears from the list and from `Agent`. `true` / `all` / `none` / `false` stay switch
  spellings, `[]` names nothing, and `load_skills: false` wins over a list. Off is pi's `noSkills`, which
  keeps skills an extension provides. Without a list, replace mode appends pi's catalog while `read` or
  `bash` is active, as pi's `--system-prompt` does. The snapshot keeps the names, never bodies or paths, so
  resume and reopen reread current bodies; a malformed snapshot list narrows to what it names and never
  widens to the catalog. The Agents panel has no editor for the list: it shows it read-only under the skills
  switch, and a save keeps the authored spelling.
- An `extensions:` list (`[codegraph, "@team/adapter"]` or `codegraph, @team/adapter`) limits which
  extensions a child keeps, as pi-subagents does: `scopeSubagentExtensions()`
  (`runtime/pi/src/tools/subagents.ts`) is an `extensionsOverride` that drops the rest after the SDK loaded
  them, together with the providers and models their factories queued. A dropped extension binds no handlers,
  tools or commands, but its factory has already run once, so this scopes the child; it is not a sandbox.
  Selecting paths before import would mean reaching into SDK internals on every reload (#1035). Names resolve
  like `ext:` selectors (directory, file or package name, case-insensitive), and a name two sources claim
  keeps neither. pi assigns package `sourceInfo` only after the override returns, so a package's files still
  read as top-level there and `extensions: some-package` used to drop the package (its files sit in
  `extensions/`, not a folder named after it): `configuredPackageRoots()` reads the configured packages and
  their installed roots through pi's `DefaultPackageManager.listConfiguredPackages()` (settings and
  filesystem only, no install), after the SDK has applied trust and reloaded settings for that pass, and a
  file under a root takes that package's source. For `npm:@team/adapter@1.2.3`, select `@team/adapter` (or
  the unambiguous `adapter`), not the version pin. The list scopes extensions only: a package's skills stay
  whichever of its extensions are dropped, as pi filters a package's resource types independently. Path
  entries load nothing: a project profile must not load code that project trust gates. pi-web's own
  `<inline:…>` extensions always stay. `*` keeps every extension, `none` / `false` switch extensions off, and
  `load_extensions: false` wins over a list; the list parses as leniently as `skills:`. The SDK reapplies the
  override on every reload, and the snapshot keeps the names, so resume and RPC reopen get the same scope
  through `subagentExtensionLoaderOptions()`. `tools: ext:` still picks tools among the extensions that
  remain. The Agents panel shows the list read-only under the extensions switch, and a save keeps it as
  authored. `runtime/pi/src/tools/subagent-extension-scope.integration.test.mjs` pins spawn, reload, resume
  and reopen against a real `AgentSession`;
  `runtime/pi/src/tools/subagent-package-scope.integration.test.mjs` pins package names on the same paths,
  including settings a `session_shutdown` hook changes before a reload and trust revoked before a reopen.
- A child that loads extensions without `ext:` selectors (the Agents panel's extensions switch) gets no
  `tools` allowlist: the SDK fixes one when the session is created, so a tool an extension registers at
  `session_start` or later (pi's `dynamic-tools` example) would never be callable (#883).
  `subagentToolOptions()` (`runtime/pi/src/tools/subagents.ts`) passes `noTools: "builtin"` with the
  profile's built-ins as `+name` entries and excludes the reserved tools and the SDK's other built-ins
  (`SDK_BUILTIN_TOOLS` mirrors pi's unexported list), so no extension can switch on one the profile leaves
  out. The snapshot's `allExtensionTools` makes reopen do the same; an older snapshot keeps its allowlist.
  `ext:` selectors still pass the names resolved at spawn: the SDK admits tools by name, with no source-aware
  hook, so a selected extension's late tools stay out. Such an allowlist also excludes every MCP tool it does
  not name (`mcp__*` and the resource tools): pi keeps those registered for codemode and `tool_search` unless
  the list names one, so a script could otherwise call an unselected extension's MCP tool; `ext:` selectors
  that `disallowed_tools` cancels out admit no extension tool.
  `runtime/pi/src/tools/subagent-codemode-scope.integration.test.mjs` pins this.
  `runtime/pi/src/tools/subagent-late-tools.integration.test.mjs` pins spawn, reload and reopen.
- Profiles in append mode (the built-ins included) load Pi's discovered context files (`AGENTS.md`,
  `CLAUDE.md`, and overrides, from the agent dir down to the child's cwd, with no trust gate), so an isolated
  run reads its worktree's copy (#1849); Chat-only profiles and `prompt_mode: replace` keep their exact
  system prompt and load none (`subagentPromptLoaderOptions()`, `runtime/pi/src/tools/subagent-prompt.ts`,
  shared by spawn and reopen). Passing `appendSystemPrompt` still replaces `APPEND_SYSTEM.md` discovery, as
  `--append-system-prompt` does. `runtime/pi/src/tools/subagent-context-files.integration.test.mjs` pins
  spawn, isolated worktrees, resume and reopen.
- `inherit_context: true` copies the parent's conversation as JSON at spawn (`serializeParentContext()`):
  `buildSessionContext().messages` through pi's `convertToLlm()`, then only what a child reads
  (`parentContextMessages()`): text, tool calls (id, name, arguments) and tool result text. System messages
  are dropped (the parent's prompt sections, its context files, tool schemas), and so are thinking (the
  parent's private reasoning, which its answers and calls already act on), signatures, `details`, usage and
  model fields; images become `[mime image omitted]`. A tool's text over 4,000 characters (a result, or a
  string argument such as a written file) keeps its start and end around an `[… N characters omitted …]` note
  (`clipToolText()`): the child can read the file again, and one read file could otherwise fill the budget
  and push out the request before it. Over 50,000 characters it keeps the newest whole messages and a first
  line says how many older ones were cut, since the delegated task follows from the latest turns; the head
  used to survive, and with the parent's prompt and raw fields counted a long parent sent none of them
  (#2005). Append mode adds the copy to `appendSystemPrompt`; an exact prompt (Chat only,
  `prompt_mode: replace`) sends the profile body alone, so the copy follows the task in the child's first
  user message and replace still loads no context files.

## Parent policy and isolation

- `Agent` permits profile, task, description, background mode, wait timeout, resume, input files, model and
  isolation. Turn limit, thinking and context inheritance belong to the profile except for an explicit level
  on a requested model. Resolve the requested model before the profile default. Keep a resumed child's
  identity and limits. A new description must be reflected in its recorded name.
- A child uses the parent's model runtime so extension-provided models remain available even with extensions
  off. Read project trust at the parent's cwd. Pass that decision to the child's settings manager without
  writing trust. Project and workspace profiles can grant tools and prompts. Exclude them while untrusted,
  including direct lookup.
- Refuse worktree isolation in read-only sessions and below a repository root. A child may read trusted
  context at its actual checkout. Record worktree existence at settlement, report retained paths in the
  model-visible result and preserve user changes. See
  [worktree guards](../../runtime/pi/src/tools/subagent-worktree-guards.integration.test.mjs).
- Keep [the command environment](../adr/0001-isolate-project-command-environments.md) isolated. Preserve the
  parent's tool restrictions when loading shell adapters, project extensions or additional resources.
  Enabling an extension must never silently grant all its tools.
- `codemode` defaults off. `inherit` follows the parent's active tool at spawn. The child owns its mode and
  budget. MCP defaults off, accepts explicit on or legacy true and has no inherit setting. When enabled use
  the child's own MCP host, tool search and trusted servers. Apply the same cancellation and read-only rules
  as [session MCP](mcp-runtime.md).

## Dispatch, wait and settlement

1. Record the queued child immediately and keep it live through writing the terminal entry. Protect a waiting
   wrapper from idle eviction. Check the wrapper again when a slot opens. Stop must cancel pending work as
   well as running work.
2. Wait for `session_start` through `prepareMcpForRun` even with MCP disabled. A resumed model switch or a
   dialog may still be pending. Show the dialog in the child's own view. Abort must release the wait.
3. Reinstall the profile turn limiter on resume with a fresh count. Chain the SDK's awaited `finishTurn`.
   Permit a single wrap-up only when work would continue. During manual compaction wait for its promise and
   any continuation before deciding which turn actually finished.
4. Validate `wait_timeout` before dispatch or lookup. Accept integral seconds from 1 to 2,147,483, default
   1,800. A foreground wait starts after dispatch. A result wait includes lookup. Background and nonwaiting
   calls return immediately. Expiry leaves the child running. `stop_subagent` checks the parent ID, aborts
   the child and waits up to 60 seconds including cleanup.
5. Build a run's result from assistant replies appended during that run that ended without tool calls. Keep
   earlier runs out of a resume result. Treat persisted queued or running records without a result, live run
   or active wrapper as interrupted. Use the same status in details and list responses. A direct user turn in
   an interrupted child can settle the record without waking the parent. Suggest candidates only from the
   caller's own family when an ID is missing.

### Reporting once

- `notifyParent` skips a run's completion notification when the parent already collected that result with
  `get_subagent_result`, which marks every terminal result consumed, including originally foreground runs
  whose wait may have expired. The mark names the run (`sessionId` + `completedAt`), never just the session,
  since `resume` reuses the session id; `resume` keeps the mark. An idle parent is notified at once
  (`followUp`, `triggerTurn`). A running parent gets the report in that run (#1727): `steerIntoRun()` sends
  it with `deliverAs: "steer"` only at a `turn_end` whose queue is empty, right before pi polls steering, so
  the next model call sees it in either `steeringMode`; a queued follow-up holds it back too, since pi's
  public API (`hasQueuedMessages()`) cannot tell the steering queue alone. Every `get_subagent_result` call
  of the batch has returned and set its mark by then, and the mark is re-checked there, so a report collected
  in that batch is dropped, not steered. No steer follows an error or aborted response or a Stop, nor goes
  into a subagent parent that has used its `max_turns` (`turnsUsed`): it would buy a turn past the limit, and
  the limiter could fail a run that had answered. A custom steer is no composer row (`getSteeringMessages()`
  lists texts), so Stop never hands it back as the user's text, but Stop's `clearQueue()` drops it: a report
  with no `message_end` by the time the run ends (that, an error, or no turn boundary left) wakes the idle
  parent as above. Still possible: an abort that skips `clearQueue()` (`abortSubagent` on a parent that is
  itself a subagent) landing in the microtasks between that steer and pi's poll would leave it queued for the
  wake-up run too. `runtime/pi/src/tools/subagent-parent-completion.integration.test.mjs` pins the steer, the
  collected report and Stop against a real `AgentSession`.
- The notification is a `custom` message, which pi's `convertToLlm` replays as a plain `user` turn, so
  `subagentNotificationText()` prefixes `SUBAGENT_NOTIFICATION_PREFIX`; otherwise compaction files the report
  under the user's Goal / Constraints. Keep the prefix in code, never in a profile prompt, so the model
  cannot drop it. A `resume`d run's notification adds a line saying it supersedes the earlier report, which
  it would otherwise repeat word for word. Foreground `Agent` and `get_subagent_result` results are
  `toolResult`s and keep the bare `subagentFinalText()`.
- A background run's report reaches the parent on its own, so the background `Agent` answer says it need not
  be collected with `get_subagent_result`, and that tool's description does not read as a status check: a
  model that polls it gets `is running` back each time and spends turns until the run ends. `wait` stays for
  a parent that has nothing else to do, such as one collecting several parallel runs; its notification is
  then skipped as above.

## Switcher and tabs

- Read model and reasoning level from recorded active-branch settings with an assistant fallback for older
  files. Show the task, actual settings and usage. Read live stats first, sum per-agent duration, tokens and
  cost and preserve the breakdown. A fresh composer has no available family. While children run, count active
  children in the badge.
- Keep the main agent and children in creation order in the
  [compact strip](../../apps/web/src/chat/side-chat/AgentMiniStrip.tsx). Distinguish the selected member from
  running members. Preserve the strip lock preference and keep the selected chip visible when collapsing the
  switcher.
- A child gets at most one mounted chat. Opening in the main area closes the matching `agent:<sessionId>`
  panel. Keep completed sessions inspectable through the normal stream. Do not delete a running member or a
  family root by a member action. Recheck at confirmation, close deleted tabs and move the selection through
  [family navigation](../../apps/web/src/app/navigation/useFamilyNavigation.ts).

## Verification

Run `node --test runtime/pi/src/tools/subagent*.test.mjs` and relevant service, settings and family tests.
Include a queued cancellation, a foreground timeout followed by collection, a resumed run after compaction, a
denied project profile and a restart before settlement.
